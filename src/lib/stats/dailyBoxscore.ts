// 일별 박스스코어 계산 — daily-boxscore 라우트와 홈 묶음(getCachedHome · 「지난 토요일 나」)이 같이 쓴다.
//   (2026-11-30 성능 점검) 라우트 파일 안에 있던 것을 옮겼다 — 라우트 파일은 다른 곳에서 함수를 가져다 쓸 수 없다.
//   캐시 키·콜백이 이 한 곳이라 박스스코어 화면과 홈이 같은 항목을 쓴다. 규칙 설명은 각 블록 주석 그대로.
import { loadTeamColors } from '@/lib/league/teamColor'
import { createClient } from '@/lib/supabase/admin'
import { fetchAllPaged } from '@/lib/supabase/paged'
import { unstable_cache } from 'next/cache'
import { makeIdentityResolver, type QuarterOverride, type TeamBase } from '@/lib/stats/teamIdentity'
import { scorePoints, fetchScoringRules, isPlusOneFor, type GamePlusOne } from '@/lib/stats/scoring'
import { resolveTeamId } from '@/lib/league/teamScope'
import { fetchQuarterVideos } from '@/lib/youtube/gameVideo'
import { fastBreakIds } from '@/lib/stats/fastBreak'
import { emptyBoxLine, applyEventToBoxLine, isAssistEvent, type BoxLine } from '@/lib/stats/boxLine'
import { assistPairOf, pickGameSideTeam, assistTeamOf } from '@/lib/stats/gameInsights'
import { minutesOnlyPlayed } from '@/lib/stats/minutesOnly'
import { computeQuarterStandings } from '@/lib/stats/quarterStandings'


/** 리그·날짜 단위 캐시(2026-10-26 점검 MVP 3). 캐시에는 로그인과 무관한 리그 공용 데이터만 — 인가는 부르는 쪽이 요청마다. */
export function getCachedDailyBoxscore(leagueId: string, date: string) {
  return unstable_cache(
    () => computeDailyBoxscore(leagueId, date),
    ['daily-boxscore', leagueId, date, 'v11'],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`], revalidate: 3600 },
  )()
}

export type DailyBoxscoreBody = Awaited<ReturnType<typeof computeDailyBoxscore>>

/** 홈 「지난 토요일 나」(HomeMeContext buildDay)가 쓰는 칸만 — 홈 화면에 실을 크기로 줄인다. */
export function homeDaySlim(body: DailyBoxscoreBody) {
  const b = body as unknown as {
    games?: Array<{ id: string; slot_ids?: string[]; is_exhibition?: boolean; is_complete?: boolean; home_score: number | null; away_score: number | null; home_team: { id: string } | null; away_team: { id: string } | null; players?: Array<{ player_id: string; team_id?: string | null }> }>
    daily_stats?: Array<{ player_id: string; gp: number; pts: number; reb: number; ast: number; stl: number; blk: number; fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number; tov: number }>
  }
  return {
    games: (b.games ?? []).map(g => ({
      id: g.id, slot_ids: g.slot_ids, is_exhibition: g.is_exhibition, is_complete: g.is_complete,
      home_score: g.home_score, away_score: g.away_score,
      home_team: g.home_team ? { id: g.home_team.id } : null, away_team: g.away_team ? { id: g.away_team.id } : null,
      players: (g.players ?? []).map(p => ({ player_id: p.player_id, team_id: p.team_id ?? null })),
    })),
    daily_stats: (b.daily_stats ?? []).map(r => ({ player_id: r.player_id, gp: r.gp, pts: r.pts, reb: r.reb, ast: r.ast, stl: r.stl, blk: r.blk, fgm: r.fgm, fga: r.fga, fg3m: r.fg3m, fg3a: r.fg3a, ftm: r.ftm, fta: r.fta, tov: r.tov })),
  }
}
export type HomeDaySlim = ReturnType<typeof homeDaySlim>

async function computeDailyBoxscore(leagueId: string, date: string) {
  const supabase = createClient()

  // (2026-11-30 성능 점검) 경기 기록 직후 캐시가 빈 첫 방문이 느렸다 — 서로 기다릴 필요가 없는 조회를 묶어 보낸다.
  const [
    // 이 파일에도 득점 계산이 있었다 — 공용 룰 하나로 통일
    scoringRules,
    { data: games },
    { data: players },
    { data: teams },
    { data: memberships },
    { data: overrides },
    teamColors,
  ] = await Promise.all([
    fetchScoringRules(supabase, leagueId),
    supabase
      .from('league_games')
      .select('id, slot_num, date, home_team_id, away_team_id, home_score, away_score, is_complete, is_started, is_exhibition, youtube_url, youtube_start_offset, quarter_id, round_num, plus_one_player_id, plus_one_extra_ids, plus_one_quarters')
      .eq('league_id', leagueId)
      .eq('date', date)
      .eq('is_started', true)
      .order('slot_num'),
    // 선수는 팀에 매달려 있다(087) — league_id 로 찾으면 대회 묶음에서 0명이 나와
    //   plus_one 맵이 비고, 가산점이 에러 없이 조용히 빠진다.
    resolveTeamId(leagueId).then(tid => supabase.from('league_players').select('id, name, number, plus_one, photo_url').eq('team_id', tid)),
    supabase.from('league_teams').select('id, name, color').eq('league_id', leagueId),
    supabase.from('league_player_quarters').select('league_player_id, quarter_id, team_id').eq('league_id', leagueId),
    supabase.from('league_team_quarter_overrides').select('quarter_id, team_id, name, color').eq('league_id', leagueId),
    loadTeamColors(supabase, leagueId),
  ])

  // 프랜차이즈 정체성 resolver — game 의 quarter_id 기준으로 팀명/색상 override 적용
  const identityResolver = makeIdentityResolver(
    (teams ?? []) as TeamBase[],
    (overrides ?? []) as QuarterOverride[],
    // 팀 색 = 이 날짜 달의 유니폼 색(2026-12-04 운영진)
    tid => teamColors.forDate(tid, date),
  )

  if (!games || games.length === 0) return { games: [], daily_stats: [], rolled_up: false, assist_links: [] }

  const gameIds = games.map(g => g.id)
  // 쿼터별 영상 — 경기 하나에 쿼터 영상이 붙어 있으면 카드에 쿼터 탭으로 내려준다.
  //   붙은 게 없으면 빈 Map 이라 종전대로 대표 영상 하나만 나간다.
  //   (2026-11-30) 영상 · 이벤트 · 경기 한정 배정 · 분기 누적 순위는 경기 id(또는 정체성)만 있으면 되므로 같이 출발한다.
  const quarterStandingsP = computeQuarterStandings(supabase, leagueId, date, identityResolver).catch(() => null)
  const gamePlayerRowsP = fetchAllPaged<{ league_game_id: string; league_player_id: string; team_id: string }>((from, to) => supabase
    .from('league_game_players')
    .select('league_game_id, league_player_id, team_id')
    .in('league_game_id', gameIds)
    .order('id', { ascending: true })
    .range(from, to))
  gamePlayerRowsP.catch(() => {})
  const quarterVideosP = fetchQuarterVideos(supabase, gameIds)
  quarterVideosP.catch(() => {})
  // ⚠ 하루 9경기면 이벤트가 1,000건을 넘는다 — 끝까지 나눠 읽는다(넘치면 뒤쪽 경기가 조용히 빠졌다).
  const events = await fetchAllPaged<{
    id: number | string
    league_game_id: string; league_player_id: string; related_player_id: string | null
    type: string; result: string | null; points: number | null; quarter: number | null; team_id: string | null
    video_timestamp: number | null; tov_kind: string | null
  }>((from, to) => supabase
    .from('league_game_events')
    .select('id, league_game_id, league_player_id, related_player_id, type, result, points, quarter, team_id, video_timestamp, tov_kind')
    .in('league_game_id', gameIds)
    .not('league_player_id', 'is', null)
    .order('id', { ascending: true })
    .range(from, to))

  // 속공 판정 — 정본 fastBreak.ts(수비 리바운드·스틸 뒤 10초 안 득점)
  const fbIds = fastBreakIds(events)

  // teamMap 제거 — identityResolver 로 대체 (Q3 override 반영)
  const playerMap = Object.fromEntries((players ?? []).map(p => [p.id, p]))
  const plusOneSet = new Set((players ?? []).filter(p => p.plus_one).map(p => p.id))
  const gamePlusOneMap: Record<string, GamePlusOne> = {}
  for (const g of games ?? []) gamePlusOneMap[g.id] = g as GamePlusOne

  // quarter_id → team_id for each player (정규 선수)
  const qTeamMap: Record<string, Record<string, string>> = {}
  for (const m of memberships ?? []) {
    if (!m.quarter_id) continue
    if (!qTeamMap[m.quarter_id]) qTeamMap[m.quarter_id] = {}
    qTeamMap[m.quarter_id][m.league_player_id] = m.team_id
  }

  // 비정규 선수: league_game_players (game_id → player_id → team_id) — 위에서 이벤트와 같이 출발
  const [gamePlayerRows, quarterVideos] = await Promise.all([gamePlayerRowsP, quarterVideosP])
  const gpTeamMap: Record<string, Record<string, string>> = {}
  for (const r of gamePlayerRows ?? []) {
    if (!gpTeamMap[r.league_game_id]) gpTeamMap[r.league_game_id] = {}
    gpTeamMap[r.league_game_id][r.league_player_id] = r.team_id
  }

  // 한 줄 누적 규칙은 lib/stats/boxLine.ts — 누적 맞대결(head-to-head)과 공용
  type GS = BoxLine
  const emptyGS = emptyBoxLine

  // per game → per player stats
  const gamePlayerStats: Record<string, Record<string, GS>> = {}
  for (const g of games) gamePlayerStats[g.id] = {}
  // 코트에 나왔는데 기록이 0개인 선수도 그 경기에 줄을 만든다(2026-12-05 운영진 — 선발로 들어갔는데
  //   기록이 없으면 「뛴 경기」에서 빠졌다). 근거 = 출전 시간 기록(선발·교체 때 생긴다).
  //   시즌 출전일(computeLeagueStats)도 같은 표를 세므로 두 화면이 맞는다.
  const minuteRows = await fetchAllPaged<{ league_game_id: string; league_player_id: string }>((from, to) => supabase
    .from('league_player_minutes')
    .select('league_game_id, league_player_id')
    .in('league_game_id', gameIds)
    .order('id', { ascending: true })
    .range(from, to)).catch(() => [])
  const noRecord = new Set<string>()   // 출전 시간 줄로만 만든 칸 — 기록이 나오면 뺀다
  for (const m of minuteRows) {
    const bucket = gamePlayerStats[m.league_game_id]
    if (bucket && m.league_player_id && !bucket[m.league_player_id]) {
      bucket[m.league_player_id] = emptyGS()
      noRecord.add(`${m.league_game_id}|${m.league_player_id}`)
    }
  }

  // 쿼터별 스코어 — 1~4쿼터(+연장)로 치른 정식 경기에서만 의미가 있다.
  //   미라클의 짧은 슬롯 경기는 전부 quarter=1 이라 항목이 1개뿐이고, 화면이 그때는 줄을 그리지 않는다.
  //   팀 판정은 이벤트의 team_id(트리거가 경기별 배정 → 분기 소속 순으로 채운다)를 쓰고,
  //   비어 있으면 아래 게임별/분기별 배정 맵으로 되짚는다.
  const gameById = Object.fromEntries(games.map(g => [g.id, g]))
  const quarterScores: Record<string, Record<number, { home: number; away: number }>> = {}

  for (const e of events ?? []) {
    const gId = e.league_game_id as string
    const pid = e.league_player_id as string
    const isP1 = isPlusOneFor(pid, gamePlusOneMap[gId], plusOneSet, (e.quarter as number | null) ?? null)
    const pts = scorePoints(e.type as string, e.result as string | null, isP1, scoringRules)
    if (!gamePlayerStats[gId]) continue
    if (!gamePlayerStats[gId][pid]) gamePlayerStats[gId][pid] = emptyGS()
    const s = gamePlayerStats[gId][pid]
    noRecord.delete(`${gId}|${pid}`)

    applyEventToBoxLine(s, e.type as string, e.result as string | null, pts, fbIds.has(String(e.id)), (e.tov_kind as string | null) ?? null)
    // 쿼터별 스코어 — 득점이 난 이벤트만 홈/어웨이로 가른다.
    if (pts > 0) {
      const gm = gameById[gId] as { quarter_id: string | null; home_team_id: string | null; away_team_id: string | null } | undefined
      const teamId = (e.team_id as string | null)
        ?? gpTeamMap[gId]?.[pid]
        ?? (gm?.quarter_id ? qTeamMap[gm.quarter_id]?.[pid] : null)
        ?? null
      const side = teamId && gm
        ? (teamId === gm.home_team_id ? 'home' : teamId === gm.away_team_id ? 'away' : null)
        : null
      if (side) {
        const q = Math.min(Math.max(Number(e.quarter) || 1, 1), 6)
        const bucket = (quarterScores[gId] ||= {})
        ;(bucket[q] ||= { home: 0, away: 0 })[side] += pts
      }
    }

    // assists
    if (isAssistEvent(e.type as string, e.result as string | null, e.related_player_id as string | null)) {
      const ap = e.related_player_id as string
      if (!gamePlayerStats[gId][ap]) gamePlayerStats[gId][ap] = emptyGS()
      gamePlayerStats[gId][ap].ast++
      noRecord.delete(`${gId}|${ap}`)
    }
  }

  // 이벤트에 박힌 team_id — **선수가 어느 편이었는지에 대한 가장 확실한 근거**다.
  //   기록원이 득점을 남길 때마다 팀을 함께 저장하므로 배정 행이 없어도 판정할 수 있다.
  //   (2026-08-23: 친선전에서 명단 상속이 응답 전용이라 league_game_players 행이 없는 슬롯이
  //    많았고, 그 선수들이 아래 분기 소속으로 떨어져 **락다운/굿모닝 같은 이 경기와 무관한 팀**에
  //    붙었다. 팀 비교 차트가 한쪽만 나오던 원인이 이것이다.)
  const eventTeamMap: Record<string, Record<string, string>> = {}
  for (const e of events ?? []) {
    const gid = e.league_game_id as string
    const pid = e.league_player_id as string | null
    const tid = e.team_id as string | null
    if (!gid || !pid || !tid) continue
    if (!eventTeamMap[gid]) eventTeamMap[gid] = {}
    if (!eventTeamMap[gid][pid]) eventTeamMap[gid][pid] = tid
  }

  // 쉬는 팀 선수가 선발로 잘못 저장된 줄은 「나온 경기」에서 뺀다(2026-12-26 — 판정 minutesOnly.ts)
  const dayTeams = new Map<string, Set<string>>()
  for (const byPlayer of Object.values(eventTeamMap)) {
    for (const [pid, tid] of Object.entries(byPlayer)) dayTeams.set(pid, (dayTeams.get(pid) ?? new Set()).add(tid))
  }
  for (const key of noRecord) {
    const [gid, pid] = key.split('|')
    const g = gameById[gid]
    if (g && !minutesOnlyPlayed(gpTeamMap[gid]?.[pid], dayTeams.get(pid), g.home_team_id, g.away_team_id)) delete gamePlayerStats[gid][pid]
  }

  const pct = (m: number, a: number) => a > 0 ? +(m / a * 100).toFixed(1) : null

  // Build game list with boxscores (슬롯 단위 — 아래에서 대진별로 롤업한다)
  const slotList = games.map(g => {
    const qId = g.quarter_id as string | null
    // game.quarter_id 를 기준으로 identity 해결 (Q3 게임이면 굿모닝/챗지피지기 등으로)
    const homeIdentity = g.home_team_id ? identityResolver(g.home_team_id, qId) : null
    const awayIdentity = g.away_team_id ? identityResolver(g.away_team_id, qId) : null
    const gps = gamePlayerStats[g.id] ?? {}

    const rows = Object.entries(gps).map(([pid, s]) => {
      const p = playerMap[pid]
      // 1차: league_game_players (이 경기 한정 배정 — 비정규/타팀 임시 출전) → 2차: league_player_quarters (정규 분기 소속)
      // 이 경기에서 **실제로 어느 편이었나**. 후보를 모아 "이 경기의 두 팀 중 하나" 를 먼저 고른다.
      //   순서만 정해 놓고 첫 값을 그냥 쓰면, 분기 소속(qTeamMap)이 이 경기와 무관한 팀을 돌려줘도
      //   그대로 박힌다 — 그 선수는 홈도 어웨이도 아닌 팀이 되어 박스스코어·팀비교에서 사라진다.
      //   판정은 lib/stats/gameInsights.ts — 시즌 어시스트·공격 유형(team-insights)과 공용.
      const teamId = pickGameSideTeam([
        gpTeamMap[g.id]?.[pid],                 // 이 경기 한정 배정
        eventTeamMap[g.id]?.[pid],              // 기록에 남은 팀
        qId ? qTeamMap[qId]?.[pid] : null,      // 분기 소속 (정규전 폴백)
      ], g.home_team_id, g.away_team_id)
      // 선수 팀 표시도 identity 기반 (락다운 vs 굿모닝 분리)
      const playerIdentity = teamId ? identityResolver(teamId, qId) : null
      return {
        player_id: pid,
        name: p?.name ?? '?',
        number: p?.number ?? null,
        // 표의 이름 옆 얼굴(2026-10-12 「글자·숫자만 너무 많다」) — 없으면 화면이 첫 글자로 대체
        photo_url: (p as { photo_url?: string | null } | undefined)?.photo_url ?? null,
        team_id: teamId ?? null,
        team_name: playerIdentity?.display_name ?? null,
        team_color: playerIdentity?.color ?? null,
        pts: s.pts, reb: s.reb, oreb: s.oreb, dreb: s.dreb,
        ast: s.ast, stl: s.stl, blk: s.blk, tov: s.tov, pf: s.pf,
        fgm: s.fgm, fga: s.fga, fg3m: s.fg3m, fg3a: s.fg3a, ftm: s.ftm, fta: s.fta,
        fb_pts: s.fb_pts,
        lay_m: s.lay_m, lay_a: s.lay_a, post_m: s.post_m, post_a: s.post_a, mid_m: s.mid_m, mid_a: s.mid_a,
        tov_pass: s.tov_pass, tov_catch: s.tov_catch, tov_dribble: s.tov_dribble, tov_viol: s.tov_viol, tov_off: s.tov_off,
        fg_pct: pct(s.fgm, s.fga),
        fg3_pct: pct(s.fg3m, s.fg3a),
      }
    }).sort((a, b) => b.pts - a.pts)

    return {
      id: g.id, slot_num: g.slot_num, round_num: g.round_num,
      is_complete: g.is_complete, is_started: g.is_started,
      // 그날 팀 승패(lib/stats/dayRecord.ts)가 친선전을 빼고 센다 — 경기 목록에는 그대로 남는다
      is_exhibition: g.is_exhibition === true,
      home_score: g.home_score, away_score: g.away_score,
      home_team: homeIdentity ? { id: homeIdentity.team_id, name: homeIdentity.display_name, color: homeIdentity.color } : null,
      away_team: awayIdentity ? { id: awayIdentity.team_id, name: awayIdentity.display_name, color: awayIdentity.color } : null,
      youtube_url: g.youtube_url ?? null,
      youtube_start_offset: g.youtube_start_offset ?? 0,
      // 쿼터 오름차순. 항목이 1개면 쿼터를 나누지 않은 경기라는 뜻이라 화면에서 감춘다.
      //   ⚠ 쿼터 합이 저장된 스코어와 어긋나면 아예 내보내지 않는다. 팀 판정이 안 되는 이벤트가
      //   섞이면(team_id 가 비고 경기별·분기별 배정에도 없는 옛 기록) 그 득점만 쿼터에서 빠져
      //   "9+12+8 = 29 인데 합계 31" 같은 표가 된다. 숫자가 맞지 않는 표는 없는 편이 낫다.
      quarter_scores: (() => {
        const list = Object.entries(quarterScores[g.id] ?? {})
          .map(([q, s]) => ({ quarter: Number(q), home: s.home, away: s.away }))
          .sort((a, b) => a.quarter - b.quarter)
        if (list.length < 2) return []
        const sum = list.reduce((t, s) => ({ home: t.home + s.home, away: t.away + s.away }), { home: 0, away: 0 })
        return sum.home === (g.home_score ?? 0) && sum.away === (g.away_score ?? 0) ? list : []
      })(),
      players: rows,
    }
  })

  // ── 대진 롤업 ───────────────────────────────────────────────────────
  //   같은 대진(팀 조합)이 **연속된 슬롯**으로 이어지면 한 경기로 본다.
  //
  //   왜 필요한가 (2026-08-22)
  //     영상이 쿼터별로 쪼개져 올라오는 날은 슬롯을 쿼터 단위로 쓴다(3경기 → 슬롯 10칸).
  //     그대로 두면 화면에 경기가 10개로 보이고, 승패도 10경기로 세고, 선수 `gp` 가 쿼터 수가 된다.
  //
  //   왜 "연속" 조건이 붙는가
  //     정규전은 승자 잔류 로테이션이라 **같은 대진이 하루에 여러 번** 나온다. 대진만으로 묶으면
  //     서로 다른 경기가 합쳐진다. 다만 로테이션 규칙상 2연속 뛴 팀은 강제 휴식이라 같은 대진이
  //     연속될 수 없다 — 즉 이 조건 아래에서 **정규전은 한 칸도 묶이지 않고 종전과 똑같이 보인다.**
  //
  //   홈/어웨이가 쿼터마다 뒤집혀 있어도 묶는다. 대신 점수·쿼터표는 첫 슬롯의 좌우 기준으로 맞춘다 —
  //   안 맞추면 2쿼터에 코트를 바꾼 경기의 합계가 서로 반대편에 쌓인다.
  type SlotGame = (typeof slotList)[number]
  type PlayerRow = SlotGame['players'][number]
  type GroupGame = Omit<SlotGame, 'players'> & {
    players: PlayerRow[]
    /** 이 경기를 이루는 슬롯 번호 (롤업 안 된 경기는 1개) */
    slot_nums: number[]
    /** 슬롯 id 전부 — 딥링크(?game=)가 중간 슬롯을 가리켜도 찾을 수 있어야 한다 */
    slot_ids: string[]
    /**
     * 이 경기를 볼 수 있는 영상들. 두 갈래가 같은 배열로 들어온다.
     *   - 슬롯을 쿼터 단위로 쓴 날(친선전) → 슬롯마다 하나씩, `quarter` 는 null
     *   - 경기 하나에 쿼터 영상을 단 경우(대회) → 쿼터마다 하나씩, `quarter` 有
     * 화면은 `quarter` 가 있으면 "N쿼터", 없으면 "N경기" 로 라벨을 만든다.
     */
    videos: { slot_num: number; quarter: number | null; url: string; start_offset: number }[]
  }

  /** 이 슬롯에서 볼 수 있는 영상 목록. 쿼터 영상이 있으면 그것들, 없으면 대표 영상 하나. */
  const videosOf = (g: SlotGame): GroupGame['videos'] => {
    const qs = quarterVideos.get(g.id)
    if (qs && qs.size > 0) {
      return [...qs.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([quarter, v]) => ({ slot_num: g.slot_num, quarter, url: v.url, start_offset: v.startOffset }))
    }
    return g.youtube_url
      ? [{ slot_num: g.slot_num, quarter: null, url: g.youtube_url, start_offset: g.youtube_start_offset }]
      : []
  }

  const pairKey = (a: string | null | undefined, b: string | null | undefined) =>
    a && b ? [a, b].sort().join('|') : null

  const groups: GroupGame[] = []
  const groupKeys: (string | null)[] = []

  for (const g of slotList) {
    const key = pairKey(g.home_team?.id, g.away_team?.id)
    const prev = groups[groups.length - 1]
    const prevKey = groupKeys[groupKeys.length - 1]
    // 슬롯 **번호**가 바로 다음일 때만 잇는다. 이 목록은 기록이 시작된 슬롯만 담고 있어서
    //   목록상 이웃이 곧 슬롯상 이웃은 아니다 — 중간 슬롯이 미기록이면 3경기와 5경기가 붙는다.
    //   3팀 로테이션에서 같은 대진은 한 칸 건너 다시 나올 수 있으므로(A-B, A-C, A-B) 실제로 위험하다.
    //   한 쿼터를 기록 안 한 날은 대신 경기가 둘로 갈려 보인다 — 조용히 잘못 합치는 것보다 낫다.
    const adjacent = prev ? g.slot_num === prev.slot_nums[prev.slot_nums.length - 1] + 1 : false
    // key 가 null(팀 미배정)이면 절대 묶지 않는다 — 빈 슬롯끼리 한 덩어리가 되면 표가 거짓말을 한다
    // 친선·정규가 섞인 칸은 묶지 않는다 — 묶으면 정규전 승패에 친선 점수가 들어간다
    const sameKind = prev ? prev.is_exhibition === g.is_exhibition : false
    if (!prev || !key || key !== prevKey || !adjacent || !sameKind) {
      groups.push({
        ...g,
        players: g.players.map(r => ({ ...r })),
        slot_nums: [g.slot_num],
        slot_ids: [g.id],
        videos: videosOf(g),
      })
      groupKeys.push(key)
      continue
    }

    // 같은 대진이 이어진다 → 합친다. 좌우가 뒤집혀 있으면 첫 슬롯 기준으로 되돌려 더한다.
    const flipped = g.home_team?.id !== prev.home_team?.id
    const addHome = flipped ? (g.away_score ?? 0) : (g.home_score ?? 0)
    const addAway = flipped ? (g.home_score ?? 0) : (g.away_score ?? 0)
    prev.home_score = (prev.home_score ?? 0) + addHome
    prev.away_score = (prev.away_score ?? 0) + addAway
    prev.slot_nums.push(g.slot_num)
    prev.slot_ids.push(g.id)
    prev.videos.push(...videosOf(g))
    prev.is_started = prev.is_started || g.is_started
    prev.is_complete = prev.is_complete && g.is_complete

    const byId = new Map(prev.players.map(r => [r.player_id, r]))
    for (const r of g.players) {
      const cur = byId.get(r.player_id)
      if (!cur) { const copy = { ...r }; prev.players.push(copy); byId.set(r.player_id, copy); continue }
      cur.pts += r.pts; cur.reb += r.reb; cur.oreb += r.oreb; cur.dreb += r.dreb
      cur.ast += r.ast; cur.stl += r.stl; cur.blk += r.blk; cur.tov += r.tov; cur.pf += r.pf
      cur.fgm += r.fgm; cur.fga += r.fga; cur.fg3m += r.fg3m; cur.fg3a += r.fg3a
      cur.ftm += r.ftm; cur.fta += r.fta; cur.fb_pts += r.fb_pts
      cur.lay_m += r.lay_m; cur.lay_a += r.lay_a; cur.post_m += r.post_m; cur.post_a += r.post_a; cur.mid_m += r.mid_m; cur.mid_a += r.mid_a
      cur.tov_pass += r.tov_pass; cur.tov_catch += r.tov_catch; cur.tov_dribble += r.tov_dribble; cur.tov_viol += r.tov_viol; cur.tov_off += r.tov_off
    }
  }

  for (const grp of groups) {
    if (grp.slot_nums.length > 1) {
      // 슬롯 하나가 곧 한 쿼터인 날 — 쿼터표는 슬롯 순서로 다시 만든다.
      //   슬롯 자체에 들어 있던 쿼터표는 의미가 겹치므로 버린다(전부 1Q 로 기록돼 있다).
      grp.quarter_scores = grp.slot_nums.map((sn, i) => {
        const slot = slotList.find(x => x.slot_num === sn)!
        const flipped = slot.home_team?.id !== grp.home_team?.id
        return {
          quarter: i + 1,
          home: flipped ? (slot.away_score ?? 0) : (slot.home_score ?? 0),
          away: flipped ? (slot.home_score ?? 0) : (slot.away_score ?? 0),
        }
      })
      grp.players.sort((a, b) => b.pts - a.pts)
      for (const r of grp.players) {
        r.fg_pct = pct(r.fgm, r.fga)
        r.fg3_pct = pct(r.fg3m, r.fg3a)
      }
    }
  }

  // 롤업 결과가 곧 "경기" 다. 아래 daily_stats 의 gp 도 이걸 세므로 쿼터 수가 아니라 경기 수가 된다.
  const gameList = groups
  const rolledUp = groups.some(g => g.slot_nums.length > 1)

  // Aggregate daily stats per player (팀 정보 포함)
  // photo_url: 히어로(2026-08-10) · 하루 합산표 · 리더 카드 · 어시스트 네트워크의 얼굴.
  //   경기별 row 에도 같은 값이 실려 있다(2026-10-12 — 펼친 경기 표의 이름 옆 얼굴).
  type DailyEntry = GS & { gp: number; name: string; number: number | null; team_id: string | null; team_name: string | null; team_color: string | null; photo_url: string | null }
  const dailyMap: Record<string, DailyEntry> = {}
  for (const g of gameList) {
    for (const row of g.players) {
      if (!dailyMap[row.player_id]) dailyMap[row.player_id] = {
        ...emptyGS(), gp: 0, name: row.name, number: row.number,
        team_id: row.team_id ?? null, team_name: row.team_name ?? null, team_color: row.team_color ?? null,
        photo_url: row.photo_url,
      }
      const d = dailyMap[row.player_id]
      d.gp++; d.pts+=row.pts; d.reb+=row.reb; d.oreb+=row.oreb; d.dreb+=row.dreb
      d.ast+=row.ast; d.stl+=row.stl; d.blk+=row.blk; d.tov+=row.tov; d.pf+=row.pf
      d.fgm+=row.fgm; d.fga+=row.fga; d.fg3m+=row.fg3m; d.fg3a+=row.fg3a; d.ftm+=row.ftm; d.fta+=row.fta; d.fb_pts+=row.fb_pts
      d.lay_m+=row.lay_m; d.lay_a+=row.lay_a; d.post_m+=row.post_m; d.post_a+=row.post_a; d.mid_m+=row.mid_m; d.mid_a+=row.mid_a
      d.tov_pass+=row.tov_pass; d.tov_catch+=row.tov_catch; d.tov_dribble+=row.tov_dribble; d.tov_viol+=row.tov_viol; d.tov_off+=row.tov_off
    }
  }
  const dailyStats = Object.entries(dailyMap)
    .map(([pid, d]) => ({
      player_id: pid, name: d.name, number: d.number, gp: d.gp,
      team_id: d.team_id, team_name: d.team_name, team_color: d.team_color, photo_url: d.photo_url,
      pts: d.pts, reb: d.reb, oreb: d.oreb, dreb: d.dreb, ast: d.ast, stl: d.stl, blk: d.blk, tov: d.tov, pf: d.pf,
      fgm: d.fgm, fga: d.fga, fg3m: d.fg3m, fg3a: d.fg3a, ftm: d.ftm, fta: d.fta, fb_pts: d.fb_pts,
      lay_m: d.lay_m, lay_a: d.lay_a, post_m: d.post_m, post_a: d.post_a, mid_m: d.mid_m, mid_a: d.mid_a,
      tov_pass: d.tov_pass, tov_catch: d.tov_catch, tov_dribble: d.tov_dribble, tov_viol: d.tov_viol, tov_off: d.tov_off,
      fg_pct: pct(d.fgm, d.fga), fg3_pct: pct(d.fg3m, d.fg3a),
    }))
    .sort((a, b) => b.pts - a.pts)

  // ── 어시스트 연결 (2026-10-12) ─────────────────────────────────────
  //   패스한 선수(related_player_id) → 득점한 선수(league_player_id). 판정은 박스스코어의
  //   어시스트 수와 같은 `isAssistEvent` 하나 — 갈라지면 네트워크의 합과 표의 AST 가 어긋난다.
  //   팀은 위 슬롯 표의 판정(이 경기의 두 팀 중 하나)을 그대로 쓴다. 같은 팀끼리의 패스이므로
  //   득점자의 팀을 먼저, 없으면 패스한 선수의 팀을 본다.
  //   경기 단위는 롤업 결과(= 화면의 경기 카드) — 화면이 경기별로 거를 수 있게 game_id 를 붙인다.
  const slotToGame = new Map<string, string>()
  for (const grp of groups) for (const sid of grp.slot_ids) slotToGame.set(sid, grp.id)
  const slotRowTeam = new Map<string, Map<string, { team_id: string | null; team_name: string | null; team_color: string | null }>>()
  for (const sg of slotList) {
    slotRowTeam.set(sg.id, new Map(sg.players.map(r => [r.player_id, { team_id: r.team_id, team_name: r.team_name, team_color: r.team_color }])))
  }
  type AssistLink = { game_id: string; from: string; to: string; team_id: string | null; team_name: string | null; team_color: string | null; count: number }
  const linkMap = new Map<string, AssistLink>()
  for (const e of events ?? []) {
    const pair = assistPairOf(e)
    if (!pair) continue
    const { from, to } = pair
    const gameId = slotToGame.get(e.league_game_id)
    if (!gameId) continue
    const teams = slotRowTeam.get(e.league_game_id)
    const t = assistTeamOf(teams?.get(to), teams?.get(from)) ?? { team_id: null, team_name: null, team_color: null }
    const key = `${gameId}|${from}|${to}|${t.team_id ?? ''}`
    const cur = linkMap.get(key)
    if (cur) cur.count++
    else linkMap.set(key, { game_id: gameId, from, to, team_id: t.team_id, team_name: t.team_name, team_color: t.team_color, count: 1 })
  }
  const assistLinks = [...linkMap.values()].sort((a, b) => b.count - a.count)

  // 공격 유형(슛 유형별 야투)은 2026-10-31 운영진 결정으로 박스스코어에서 뺐다 — 팀 탭 인사이트(team-insights)에는 남아 있다.

  // games 는 이미 대진 롤업 결과(= 경기)다. 슬롯 단위 원본은 내려보내지 않는다 —
  //   화면에 "슬롯별 보기" 가 없고(2026-08-23 요청), 응답만 두 배로 불린다.
  // 그 분기 누적 순위(그날까지) — 2026-11-04 운영진. 같은 캐시 항목 안에서 계산해 읽기 횟수를 늘리지 않는다.
  const quarterStandings = await quarterStandingsP
  return { games: gameList, daily_stats: dailyStats, rolled_up: rolledUp, assist_links: assistLinks, quarter_standings: quarterStandings }
}
