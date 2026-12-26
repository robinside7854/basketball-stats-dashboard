import { minutesOnlyPlayed } from '@/lib/stats/minutesOnly'
import { createClient } from '@/lib/supabase/admin'
import { loadTeamColors } from '@/lib/league/teamColor'
import { NextResponse } from 'next/server'
import { canViewStats } from '@/lib/auth/guard'
import { scorePoints, fetchScoringRules, isPlusOneFor, type GamePlusOne } from '@/lib/stats/scoring'
import { resolveTeamId } from '@/lib/league/teamScope'
import { computeLastPlayed } from '@/lib/stats/lastPlayed'
import { buildPercentileBars, type PercentileInput } from '@/lib/stats/percentileBars'
import { buildHexRadar, toHexInput } from '@/lib/stats/hexRadar'
import { nbaLockOf } from '@/lib/stats/nbaBase'
import { buildQuarterRow, type QuarterTableRow } from '@/lib/stats/quarterTable'
import { rateIfQualified } from '@/lib/stats/eligibility'
import { isAssistEvent, FIELD_SHOT_TYPES } from '@/lib/stats/boxLine'
import { fetchExternalTeamIds } from '@/lib/league/externalPlayers'
import {
  loadPeriodStats, loadPeriodStatsMany, quarterPeriod, gameInPeriod, pickPlayerRow, type StatsPeriod,
} from '@/lib/stats/playerTotals'
import { leagueMinRounds, competitionRank, meetsAttemptMin, type PctStatKey } from '@/lib/stats/eligibility'
import { ongoingStreaksFor, type OngoingStreak } from '@/lib/stats/dashboardBase'
import { unpackLeagueEventIndex } from '@/lib/stats/leagueEventIndex'
import { getPlayerCardBundle, type CardQuarter } from '@/lib/stats/playerCardBundle'
import { makeIdentityResolver, type TeamBase, type QuarterOverride } from '@/lib/stats/teamIdentity'
import { pickCurrentQuarter } from '@/lib/league/currentQuarter'
import { courtGroupOf as positionGroupOf, courtGroupLabel as positionGroupLabel, type CourtGroupCode as PositionGroupCode } from '@/lib/league/positionGroup'
import type { PlayerStat } from '@/types/league'
import type { SupabaseClient } from '@supabase/supabase-js'
import { tovPct } from '@/lib/stats/advanced'

/** 턴오버율 — 집계 행 값(캐시 v5)을 쓰고, 옛 행이면 같은 식으로 계산 */
const tovPctOf = (p: PlayerStat): number | null => p.tov_pct !== undefined ? p.tov_pct : tovPct(p)
import { buildPlayerForm, type PlayerForm } from '@/lib/stats/playerForm'
import { buildPlayStyle, pairBlockedShots, toStyleInput } from '@/lib/stats/playStyle'

// 「선수 숫자는 한 벌」(2026-10-14) — 이 라우트의 합계·하루 평균·순위·백분위는 전부
//   computeLeagueStats(스탯 탭과 같은 결과)에서 나온다(playerTotals.ts). 아래 자체 이벤트 루프는
//   **그 결과에 없는 것**(커리어 하이·슛 분포·최근 경기·월별·연속 기록·승패·듀오)만 만든다 —
//   그래서 같은 경기 집합(친선 제외·같은 기간·외부 팀 이벤트 제외·출전시간만 있는 날 포함)을 쓴다.

export async function GET(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; playerId: string }> }
) {
  const { leagueId, playerId } = await params
  // 스탯 게이팅 — 승인 회원 또는 편집 PIN 전용 (2026-07-28)
  if (!(await canViewStats(req, leagueId))) {
    return NextResponse.json({ error: 'login_required' }, { status: 401 })
  }
  const { searchParams } = new URL(req.url)
  const quarterId = searchParams.get('quarterId') ?? undefined
  // 시즌(연도) 전체 — 2026-12-03 운영진 「시즌 고르기」. 분기를 고르지 않았을 때만.
  const seasonRaw = searchParams.get('season')
  const season = !quarterId && seasonRaw && /^\d{4}$/.test(seasonRaw) ? Number(seasonRaw) : null
  const seasonPeriod: StatsPeriod | null = season ? { from: `${season}-01-01`, to: `${season}-12-31` } : null
  // (2026-10-26 카드 속도) `profile=1` — 선수 카드의 **첫 요청**. 머리에 쓸 선수 기본 정보(이름·사진·번호·포지션·+1·인증)와
  //   기간과 무관한 값(마지막 출전·진행 중 연속 기록)을 같이 싣는다. 카드가 이 한 명 때문에 `/players` 전원 명단을
  //   따로 받던 요청을 없앴다. 분기를 고른 채 열면 그 분기 요청 하나에 이것이 실린다(전체 기간 요청을 건너뛴다).
  const withProfile = searchParams.get('profile') === '1'
  // `lite=1` — 「나와 비교」 시트용. 합계·하루 평균·순위·6축 레이더만 쓰므로 플레이스타일(추가 조회 2회)·
  //   요즘 흐름 분기 비교(분기 집계 2회)·듀오·백분위·같은 포지션 순위를 건너뛴다.
  const lite = searchParams.get('lite') === '1'
  const withTimeless = !lite && (!quarterId || withProfile)
  // 라운드(R) 기준 고정 — 경기 슬롯 단위는 2026-08-10 삭제했다.
  // 쿼리파라미터를 그대로 읽으면 옛 화면의 unit=game 요청이 여기서만 되살아난다.
  const unit = 'round'
  const supabase = createClient()

  // (2026-10-14) 분기별 기록표만 따로 — `?quarterRows=only`. 분기마다 computeLeagueStats 를 병렬로 돌려
  //   무겁다(분기 수는 한 자릿수). 선수 카드가 첫 화면을 그린 뒤 따로 받는다 — 본 응답을 늦추지 않으려고.
  if (searchParams.get('quarterRows') === 'only') {
    // 분기 N개 + 전체를 캐시 **1회**로 읽는다(2026-11-03 ISR Reads — 종전 N+1회)
    const { quarter_rows, quarter_total } = await loadQuarterTable(supabase, leagueId, playerId)
      .catch(() => ({ quarter_rows: [] as QuarterTableRow[], quarter_total: null }))
    return NextResponse.json({ quarter_rows, quarter_total })
  }

  // ── 조회는 전부 한 번에 띄운다 (2026-10-16 속도 개선) ──
  //   종전엔 룰 → 분기 → 외부팀 → 팀 id → 6종 → override → 이벤트 3종(리그 전체 이벤트 수십 페이지를 순서대로)
  //   → 출전시간 → 핀 순으로 **차례로** 기다려 카드가 3초쯤 걸렸다. 서로 기다릴 이유가 없는 것은 같이 출발시키고,
  //   리그 전체 이벤트(승률 순위·듀오)는 리그 단위 캐시(leagueEventIndex.ts)에서 읽는다.
  //   내 이벤트·어시·출전시간은 경기 id 목록을 기다리지 않고 선수 id 로 읽은 뒤 이 묶음 경기(gameMap)로 거른다
  //   (선수는 팀 소유라 대회 묶음 이벤트도 섞여 나온다 — 그래서 반드시 거른다).
  const teamIdP = resolveTeamId(leagueId)
  const scoringRulesP = fetchScoringRules(supabase, leagueId)
  const externalTeamIdsP = fetchExternalTeamIds(supabase, leagueId)
  // Promise.resolve — 아래 묶음 캐시와 큰 조회 묶음이 같이 기다린다(Supabase 조회는 then 할 때마다 다시 나간다)
  const quartersP = Promise.resolve(supabase
    .from('league_quarters')
    .select('id, year, quarter, is_current, start_date, end_date, kind')
    .eq('league_id', leagueId))
  // ── 선수 카드 묶음 캐시(2026-11-30 성능 점검) ── 종전엔 카드 한 번에 캐시 4번(이벤트 색인 · 연속 기록 · 기간 스탯 · 분기 비교).
  //   넷 다 리그 단위 값이라 한 항목에 담는다(선수 수만큼 늘지 않는다 · 안쪽 캐시는 묶음이 비었을 때만 읽힌다).
  //   기간·분기는 분기 목록만 있으면 정해지므로 큰 조회를 기다리지 않고 분기 목록 뒤에 바로 출발한다.
  const bundleP = quartersP.then(({ data }) => getPlayerCardBundle(leagueId, (data ?? []) as CardQuarter[], {
    quarterId, season, lite,
  }))
  const eventIndexP = bundleP.then(b => unpackLeagueEventIndex(b.packed))
  // (2026-10-14) 마지막 출전일 + 그 뒤 결장 경기일 — 분기와 무관한 값이라 분기 없는 요청에서만 계산한다
  //   (선수 카드는 분기 없는 첫 응답에서 읽는다). ⚠ 이 값만 친선일 포함 — computeLastPlayed 머리 주석. 실패하면 null.
  const lastPlayedP = withTimeless ? computeLastPlayed(supabase, leagueId, playerId) : Promise.resolve(undefined)
  // (2026-10-15) 진행 중 연속 기록 — /me 와 **같은 캐시·같은 판정**(lib/stats/dashboardBase.ts · computeStreaks).
  //   「진행 중」은 기간과 무관한 값이라 분기 없는 요청에서만 싣는다(카드는 분기 없는 첫 응답의 값을 읽는다).
  const streaksP: Promise<OngoingStreak[] | undefined> = withTimeless
    ? bundleP.then(b => (b.base ? ongoingStreaksFor(b.base, playerId) : [])).catch(() => [])
    : Promise.resolve(undefined)
  // 인증 뱃지 — `/players` 의 has_account 와 같은 판정(승인된 계정이 이 선수에 붙어 있는가). 실패하면 뱃지만 빠진다.
  const hasAccountP: Promise<boolean> = withProfile
    ? Promise.resolve(supabase.from('league_user_accounts').select('league_player_id').eq('league_player_id', playerId).eq('status', 'approved').limit(1))
        .then(r => (r.data?.length ?? 0) > 0).catch(() => false)
    : Promise.resolve(false)
  // 미처리 거부 방지 — 아래에서 조기 반환할 수 있다
  for (const pr of [eventIndexP, lastPlayedP, streaksP, hasAccountP, teamIdP, scoringRulesP, externalTeamIdsP]) (pr as Promise<unknown>).catch(() => {})

  type PlayerEventRow = { league_game_id: string; type: string; result: string | null; points: number | null; team_id: string | null; quarter: number | null }
  type AssistEventRow = { league_game_id: string; team_id: string | null; type: string; result: string | null; related_player_id: string | null }
  const CHUNK = 1000
  // 서버측 db-max-rows(=1000) 우회 — 페이지네이션 청크 조회
  const fetchPaged = async <T,>(
    build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error?: { message: string } | null }>,
  ): Promise<T[]> => {
    const out: T[] = []
    for (let pg = 0; ; pg++) {
      const { data: chunk, error } = await build(pg * CHUNK, (pg + 1) * CHUNK - 1)
      if (error) throw new Error(error.message)
      if (!chunk || chunk.length === 0) break
      out.push(...chunk)
      if (chunk.length < CHUNK) break
    }
    return out
  }

  const [
    scoringRules,
    externalTeamIds,
    { data: quarterRowsAll },
    { data: leaguePlayers },
    { data: allGames },
    { data: teams },
    { data: allOverridesData },
    { data: memberships },
    { data: monthRowsRaw },
    { data: gpRows },
    playerEventsRaw,
    assistEventsRaw,
    { data: minRowsRaw },
  ] = await Promise.all([
    scoringRulesP,
    externalTeamIdsP,
    quartersP,
    // 선수는 팀에 매달려 있다(087) — league_id 로 찾으면 대회 묶음에서 0명이 나와
    //   plus_one 맵이 비고, 가산점이 에러 없이 조용히 빠진다. 핀(pinned_event_ids)도 이 조회에서 같이 읽는다.
    teamIdP.then(tid => supabase.from('league_players').select('id, name, number, position, photo_url, plus_one, pinned_event_ids, birth_date, height_cm').eq('team_id', tid)),
    supabase
      .from('league_games')
      .select('id, date, quarter_id, home_team_id, away_team_id, home_score, away_score, round_num, plus_one_player_id, plus_one_extra_ids, plus_one_quarters, is_exhibition, is_complete')
      .eq('league_id', leagueId)
      .eq('is_started', true)   // 마감 여부와 무관하게 기록 시작된 게임 전체 포함
      // 친선전(비공식)은 제외 — 이 라우트는 순위·통산최고·월별·승패·스트릭을 만드는 스탯 페이지다.
      //   빠뜨리면 비공식 경기로 개인 최고 기록이 갱신되고 순위가 흔들린다.
      //   (2026-08-23 발견: 8/22 친선전 10경기·592이벤트가 그대로 섞여 있었다)
      .eq('is_exhibition', false)
      .order('date', { ascending: false }),
    // id → 이름 매핑용이라 임시팀(exhibition_date)을 거르지 않는다
    supabase.from('league_teams').select('id, name, color').eq('league_id', leagueId),
    supabase.from('league_team_quarter_overrides').select('quarter_id, team_id, name, color').eq('league_id', leagueId),
    supabase
      .from('league_player_quarters')
      .select('quarter_id, team_id, is_regular')
      .eq('league_player_id', playerId)
      .eq('league_id', leagueId),
    // 달별 정규 소속(120) — 분기 소속 행이 없어도 이 달 정규면 카드에 그 팀을 보인다(2026-12-11).
    supabase
      .from('league_player_months')
      .select('month, team_id, is_regular')
      .eq('league_player_id', playerId)
      .eq('league_id', leagueId),
    // 게임별 비정규/타팀 임시 출전 배정 (정규 팀보다 우선 적용)
    supabase
      .from('league_game_players')
      .select('league_game_id, team_id')
      .eq('league_player_id', playerId)
      .eq('league_id', leagueId),
    fetchPaged<PlayerEventRow>((from, to) =>
      supabase
        .from('league_game_events')
        .select('league_game_id, type, result, points, team_id, quarter')
        .eq('league_player_id', playerId)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchPaged<AssistEventRow>((from, to) =>
      supabase
        .from('league_game_events')
        .select('league_game_id, team_id, type, result, related_player_id')
        .eq('related_player_id', playerId)
        .eq('result', 'made')
        .in('type', FIELD_SHOT_TYPES as string[])
        .order('id', { ascending: true })
        .range(from, to)
    ),
    supabase.from('league_player_minutes').select('league_game_id').eq('league_player_id', playerId),
  ])

  // 기간 — 분기는 **날짜 범위**(gameDateRange 와 같은 규칙), 기간이 없는 분기만 quarter_id 폴백.
  //   예전엔 이 라우트만 `g.quarter_id === quarterId` 로 골라, 분기별 기록표(날짜 기준)와 숫자가 갈렸다.
  type QuarterRow = { id: string; year: number; quarter: number; is_current: boolean | null; start_date: string | null; end_date: string | null; kind: string | null }
  const quarterList = (quarterRowsAll ?? []) as QuarterRow[]
  let period: StatsPeriod = seasonPeriod ?? 'all'
  if (quarterId) {
    const qRow = quarterList.find(q => q.id === quarterId)
    period = qRow ? quarterPeriod(qRow) : { quarterId }
  }
  // 스탯 탭과 같은 전원 집계(캐시) — 기간을 알아야 띄울 수 있다. 아래 이벤트 정리와 겹쳐 돌린다.
  const statsP = bundleP.then(b => b.stats)
  statsP.catch(() => {})

  // 기간 필터 — computeLeagueStats 와 같은 경기 집합
  const games = (allGames ?? []).filter(g => gameInPeriod(g, period))

  // 팀 이름·색 — (team_id, quarter_id) 정체성 정본(teamIdentity.ts)으로 푼다. league_teams 이름을 직접 읽지 않는다.
  const teamColors = await loadTeamColors(supabase, leagueId)
  const resolveIdentity = makeIdentityResolver(
    (teams ?? []) as TeamBase[],
    (allOverridesData ?? []) as QuarterOverride[],
    (tid, qid) => teamColors.forQuarter(tid, qid),   // 팀 색 = 그 분기 유니폼 색(2026-12-04)
  )

  // ── 현 소속팀 + 분기별 소속 (2026-10-16) ── 카드 머리에 가장 먼저 보인다.
  //   지금 분기 = pickCurrentQuarter(날짜 → is_current → 최근). 대회 분기는 리그 소속 이력이 아니라 뺀다.
  //   이름은 그 분기 id 로 정체성 resolver 를 거친다(미라클은 분기마다 팀명이 바뀐다).
  type Membership = { quarter_id: string | null; team_id: string | null; is_regular: boolean | null }
  const memberRows = (memberships ?? []) as Membership[]
  const leagueQuarters = quarterList.filter(q => q.kind !== 'tournament')
    .sort((a, b) => a.year - b.year || a.quarter - b.quarter)
  const qLabel = (q: { year: number; quarter: number }) => `${String(q.year).slice(2)}.${q.quarter}Q`
  // 달별 정규(league_player_months)를 분기 소속 위에 덮는다(2026-12-11 운영진 — 4분기에 정규권을 사
  //   12월 정규가 됐는데 분기 소속 행이 없어 카드에 4Q 가 비었다). 지금 분기 = 이 달 행이 먼저,
  //   그 밖의 분기 = 분기 소속이 없거나 팀이 비었을 때만 그 기간의 마지막 정규 달 행.
  type MonthRow = { month: string; team_id: string | null; is_regular: boolean | null }
  const monthRows = ((monthRowsRaw ?? []) as MonthRow[])
    .filter(r => r.team_id && r.is_regular !== false)
    .sort((a, b) => a.month.localeCompare(b.month))
  const thisMonth = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7) + '-01'
  const curQForMonth = pickCurrentQuarter(leagueQuarters)
  const membershipFor = (q: QuarterRow): Membership | null => {
    const base = memberRows.find(r => r.quarter_id === q.id) ?? null
    const inQ = q.start_date
      ? monthRows.filter(r => r.month >= q.start_date!.slice(0, 7) + '-01' && (!q.end_date || r.month <= q.end_date))
      : []
    if (curQForMonth?.id === q.id) {
      const now = inQ.find(r => r.month === thisMonth)
      if (now) return { quarter_id: q.id, team_id: now.team_id, is_regular: true }
    }
    if ((!base || !base.team_id) && inQ.length > 0) {
      const last = inQ[inQ.length - 1]
      return { quarter_id: q.id, team_id: last.team_id, is_regular: true }
    }
    return base
  }
  const team_history = leagueQuarters.flatMap(q => {
    const m = membershipFor(q)
    if (!m) return []
    const ident = m.team_id ? resolveIdentity(m.team_id, q.id) : null
    return [{
      quarter_id: q.id,
      label: qLabel(q),
      team_name: ident?.display_name ?? null,
      color: ident?.color ?? null,
      is_regular: m.is_regular !== false,
    }]
  })
  const curQ = pickCurrentQuarter(leagueQuarters)
  const current_team = (() => {
    if (!curQ) return null
    const h = team_history.find(r => r.quarter_id === curQ.id)
    if (!h) return null
    return { ...h }
  })()

  const plusOneSet = new Set((leaguePlayers ?? []).filter(p => p.plus_one).map(p => p.id))
  // 듀오 파트너 표시용 메타 (이름/등번호/사진)
  type LPMeta = { id: string; name: string | null; number: number | null; position?: string | null; photo_url: string | null; pinned_event_ids?: string[] | null; plus_one?: boolean | null; birth_date?: string | null }
  const playerMetaMap: Record<string, LPMeta> = Object.fromEntries(
    ((leaguePlayers ?? []) as unknown as LPMeta[]).map(p => [p.id, p])
  )
  // 이 선수 행은 이제 팀 소유다 — 대회 화면에서 보는 선수카드도 team_id 로 소속을 확인해야 찾아진다.
  const pinned_event_ids: string[] = playerMetaMap[playerId]?.pinned_event_ids ?? []
  // 카드 머리용 선수 기본 정보 — 첫 요청(profile=1)에만. 명단에 없으면(외부 선수 등) null → 카드가 `/players` 로 폴백하지 않고 이름만 보인다.
  const player = withProfile ? (() => {
    const m = playerMetaMap[playerId]
    if (!m) return null
    return Promise.resolve(hasAccountP).then(has_account => ({
      id: m.id, name: m.name ?? '', number: m.number ?? null, position: m.position ?? null,
      birth_date: m.birth_date ?? null, plus_one: !!m.plus_one, photo_url: m.photo_url ?? null, has_account,
    }))
  })() : null
  const gameIds = (games ?? []).map(g => g.id)
  const gameMap = Object.fromEntries((games ?? []).map(g => [g.id, g]))
  const gamePlusOneMap: Record<string, GamePlusOne> = {}
  for (const g of games ?? []) gamePlusOneMap[g.id] = g as GamePlusOne

  const qTeamMap: Record<string, string> = {}
  for (const m of memberRows) {
    if (m.quarter_id && m.team_id) qTeamMap[m.quarter_id] = m.team_id
  }
  // 게임별 배정 (비정규/타팀 임시 출전) — 정규 팀보다 우선
  const gpTeamMap: Record<string, string> = {}
  for (const r of gpRows ?? []) {
    if (r.league_game_id && r.team_id) gpTeamMap[r.league_game_id] = r.team_id
  }

  if (gameIds.length === 0) {
    return NextResponse.json({
      rankings: {}, career_high: {}, shot_breakdown: {}, game_log: [], player_stats: null,
      last_played: await lastPlayedP, active_streaks: await streaksP, current_team, team_history, pinned_event_ids,
      ...(withProfile ? { player: await player } : {}),
    })
  }

  // 이 묶음·이 기간 경기만 — 선수 id 로 읽었으므로 다른 묶음(대회 등)·다른 기간 이벤트를 여기서 뺀다
  const playerEvents = playerEventsRaw.filter(e => gameMap[e.league_game_id])
  const assistEvents = assistEventsRaw.filter(e => gameMap[e.league_game_id])

  // 이벤트의 team_id 기반 게임별 출전 팀 결정 (진실의 원천 — 실제 발생한 사건 기준)
  // 같은 게임 안에서 다수결 (정상 데이터는 모두 동일하지만 데이터 일관성 보호 차원)
  const eventTeamCount: Record<string, Record<string, number>> = {}
  for (const e of (playerEvents ?? [])) {
    if (e.type === 'sub_in' || e.type === 'sub_out') continue
    const tid = (e as { team_id?: string | null }).team_id
    if (!tid) continue
    if (!eventTeamCount[e.league_game_id]) eventTeamCount[e.league_game_id] = {}
    eventTeamCount[e.league_game_id][tid] = (eventTeamCount[e.league_game_id][tid] ?? 0) + 1
  }
  // 어시스트 이벤트도 반영 (관전 안 한 게임에서 어시스트만 있을 수 있음)
  for (const e of (assistEvents ?? [])) {
    const tid = (e as { team_id?: string | null }).team_id
    if (!tid) continue
    if (!eventTeamCount[e.league_game_id]) eventTeamCount[e.league_game_id] = {}
    eventTeamCount[e.league_game_id][tid] = (eventTeamCount[e.league_game_id][tid] ?? 0) + 1
  }
  const eventTeamMap: Record<string, string> = {}
  for (const [gId, counts] of Object.entries(eventTeamCount)) {
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
    if (top) eventTeamMap[gId] = top[0]
  }

  // 헬퍼: 게임 g 에서 이 선수가 실제로 뛴 팀 ID
  // 우선순위: ① 이벤트 team_id 다수결 (진실) → ② league_game_players → ③ league_player_quarters
  //   후보(이벤트 팀 → 경기 한정 배정 → 분기 소속) 가운데 **그 경기의 두 팀 중 하나**를 고른다(박스스코어 판정과 같은 규칙, 2026-11-10).
  //   분기 소속이 그 경기 팀이 아니면(임대·친선 상속) 원정 점수를 내 점수로 잘못 읽었다.
  function teamForGame(g: { id: string; quarter_id?: string | null; home_team_id?: string | null; away_team_id?: string | null } | null | undefined): string | undefined {
    if (!g) return undefined
    const cands = [eventTeamMap[g.id], gpTeamMap[g.id], g.quarter_id ? qTeamMap[g.quarter_id] : undefined]
    if (g.home_team_id || g.away_team_id) return cands.find(t => !!t && (t === g.home_team_id || t === g.away_team_id))
    return cands.find(t => !!t)
  }
  /** 승패에 셀 경기 — 마감된 경기만(기록 중인 0:0 이 「무」로 세어지던 것, 2026-11-10). 스탯 합계는 진행 중 경기도 그대로 센다. */
  const countsForRecord = (g: { is_complete?: boolean | null } | undefined) => !!g?.is_complete

  // ── Per-game stats ───────────────────────────────────────────
  type GS = {
    pts: number; reb: number; oreb: number; dreb: number
    ast: number; stl: number; blk: number; tov: number; pf: number
    fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number
  }
  const perGame: Record<string, GS> = {}
  const ensureG = (gId: string): GS => {
    if (!perGame[gId]) perGame[gId] = {
      pts: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
      fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0,
    }
    return perGame[gId]
  }

  const sb = {
    layup: { m: 0, a: 0 }, mid:   { m: 0, a: 0 }, post:  { m: 0, a: 0 },
    three: { m: 0, a: 0 }, ft:    { m: 0, a: 0 },
  }

  for (const e of playerEvents ?? []) {
    // sub_in/sub_out은 실제 출전 기록이 아니므로 perGame 엔트리 생성 안 함 (GP 인플레이션 방지)
    if (e.type === 'sub_in' || e.type === 'sub_out') continue
    // 외부(상대) 팀 이벤트는 우리 기록이 아니다 — computeLeagueStats 와 같은 거름
    if (e.team_id && externalTeamIds.has(e.team_id)) continue
    const s = ensureG(e.league_game_id)
    const made = e.result === 'made'
    const isPlusOne = isPlusOneFor(playerId, gamePlusOneMap[e.league_game_id], plusOneSet, (e as { quarter?: number | null }).quarter ?? null)
    const pts = scorePoints(e.type, e.result, isPlusOne, scoringRules)
    switch (e.type) {
      case 'shot_3p':
        s.fg3a++; s.fga++; sb.three.a++
        if (made) { s.fg3m++; s.fgm++; s.pts += pts; sb.three.m++ }
        break
      case 'shot_2p_mid': s.fga++; sb.mid.a++; if (made) { s.fgm++; s.pts += pts; sb.mid.m++ }; break
      case 'shot_layup':  s.fga++; sb.layup.a++; if (made) { s.fgm++; s.pts += pts; sb.layup.m++ }; break
      case 'shot_post':   s.fga++; sb.post.a++; if (made) { s.fgm++; s.pts += pts; sb.post.m++ }; break
      case 'and_one':
        if (made) { s.pts += pts }; break
      case 'ft_2pt':
        s.fta++; sb.ft.a++; if (made) { s.ftm++; s.pts += pts; sb.ft.m++ }; break
      case 'ft_3pt_1':
        s.fta++; sb.ft.a++; if (made) { s.ftm++; s.pts += pts; sb.ft.m++ }; break
      case 'free_throw': case 'ft_3pt_2':
        s.fta++; sb.ft.a++; if (made) { s.ftm++; s.pts += pts; sb.ft.m++ }; break
      case 'oreb': s.oreb++; s.reb++; break
      case 'dreb': s.dreb++; s.reb++; break
      case 'steal': s.stl++; break
      case 'block': s.blk++; break
      case 'turnover': s.tov++; break
      case 'foul': s.pf++; break
    }
  }
  for (const e of assistEvents ?? []) {
    if (e.team_id && externalTeamIds.has(e.team_id)) continue
    if (!isAssistEvent(e.type, e.result, e.related_player_id)) continue
    ensureG(e.league_game_id).ast++
  }

  // 출전시간만 기록되고 이벤트가 없는 경기도 출전이다 — computeLeagueStats 의 gp 보정과 같은 규칙
  //   (기간 안에 이벤트가 하나라도 있는 선수에 한해). 빠뜨리면 위쪽 출전일과 최근 경기·월별이 어긋난다.
  if ((playerEvents?.length ?? 0) > 0 || (assistEvents?.length ?? 0) > 0) {
    const dayTeams = new Map<string, Set<string>>()
    for (const [gId, tid] of Object.entries(eventTeamMap)) {
      const d = (gameMap[gId] as { date?: string } | undefined)?.date
      if (d) dayTeams.set(d, (dayTeams.get(d) ?? new Set()).add(tid))
    }
    for (const m of (minRowsRaw ?? []) as { league_game_id: string }[]) {
      const g = gameMap[m.league_game_id] as { date?: string; home_team_id?: string | null; away_team_id?: string | null } | undefined
      // 쉬는 팀인데 선발로 잘못 저장된 경기는 뺀다(2026-12-26 — 박스스코어와 같은 판정)
      if (!g || (!perGame[m.league_game_id] && !minutesOnlyPlayed(gpTeamMap[m.league_game_id], dayTeams.get(g.date ?? ''), g.home_team_id, g.away_team_id))) continue
      ensureG(m.league_game_id)
    }
  }

  const playedGames = Object.keys(perGame)

  // ── unit(라운드/게임) 단위 승패 판정 — 일별 기록(game_log)의 그날 전적이 쓴다 (연승은 2026-10-15 부터 dashboardBase 의 computeStreaks) ──
  //   과거엔 일별 기록이 "그 unit의 첫 경기" 하나만으로 승패를 판정해, 스탯은 하루
  //   합산인데 승패만 첫 경기인 사고가 났다(2026-08-09, 김로빈 8/8 2승4패인데 W로 표시됨).
  //   이제 이 함수 하나로 두 곳 모두 "그 unit에 속한 모든 게임"을 합산해 판정한다.
  //   unit === 'game' 모드에서는 unitKey 가 gId 자체라 게임 하나 = 판정 하나로 기존과 동일.
  function computeUnitRecord(unitKey: string): { wins: number; losses: number; draws: number; games: number; result: 'W' | 'L' | 'D' } {
    let wins = 0, losses = 0, draws = 0
    for (const gId of playedGames) {
      const g = gameMap[gId] as { date?: string; home_team_id?: string; away_team_id?: string; home_score?: number; away_score?: number; is_complete?: boolean } | undefined
      if (!g || !countsForRecord(g)) continue
      const thisUnitKey = unit === 'round' ? (g.date ?? gId) : gId
      if (thisUnitKey !== unitKey) continue
      const tid = teamForGame(gameMap[gId] as { id: string; quarter_id?: string | null; home_team_id?: string; away_team_id?: string })
      if (!tid) continue
      const isHome = g.home_team_id === tid
      const my = isHome ? (g.home_score ?? 0) : (g.away_score ?? 0)
      const opp = isHome ? (g.away_score ?? 0) : (g.home_score ?? 0)
      if (my > opp) wins++
      else if (my < opp) losses++
      else draws++
    }
    const result: 'W' | 'L' | 'D' = wins > losses ? 'W' : wins < losses ? 'L' : 'D'
    return { wins, losses, draws, games: wins + losses + draws, result }
  }

  // ── 집계 단위 (aggregateMap): round=라운드별, game=경기별 ──────
  const aggregateMap: Record<string, GS> = {}
  const unitToFirstGame: Record<string, string> = {}  // unitKey → first gameId
  const unitGames: Record<string, number> = {}        // unitKey → 그날 뛴 경기 수(요즘 흐름의 경기당 흔들림 재료)
  for (const gId of playedGames) {
    const g = gameMap[gId] as { date?: string } | undefined
    // '라운드' = 경기일(date) 기준 그룹핑 (round_num은 하루 내 슬롯 번호라 부정확)
    const unitKey = unit === 'round' ? (g?.date ?? gId) : gId
    if (!aggregateMap[unitKey]) {
      aggregateMap[unitKey] = { pts:0, reb:0, oreb:0, dreb:0, ast:0, stl:0, blk:0, tov:0, pf:0, fgm:0, fga:0, fg3m:0, fg3a:0, ftm:0, fta:0 }
      unitToFirstGame[unitKey] = gId
    }
    unitGames[unitKey] = (unitGames[unitKey] ?? 0) + 1
    const s = perGame[gId]
    aggregateMap[unitKey].pts  += s.pts;  aggregateMap[unitKey].reb   += s.reb
    aggregateMap[unitKey].oreb += s.oreb; aggregateMap[unitKey].dreb  += s.dreb
    aggregateMap[unitKey].ast  += s.ast;  aggregateMap[unitKey].stl   += s.stl
    aggregateMap[unitKey].blk  += s.blk;  aggregateMap[unitKey].tov   += s.tov
    aggregateMap[unitKey].pf   += s.pf;   aggregateMap[unitKey].fgm   += s.fgm
    aggregateMap[unitKey].fga  += s.fga;  aggregateMap[unitKey].fg3m  += s.fg3m
    aggregateMap[unitKey].fg3a += s.fg3a; aggregateMap[unitKey].ftm   += s.ftm
    aggregateMap[unitKey].fta  += s.fta
  }
  const playedUnits = Object.keys(aggregateMap).sort((a, b) => {
    const da = (gameMap[unitToFirstGame[a]] as {date?:string})?.date ?? a
    const db = (gameMap[unitToFirstGame[b]] as {date?:string})?.date ?? b
    return da.localeCompare(db)
  })

  // ── Career High Day (unit 파라미터와 무관하게 항상 "일자" 기준 집계) ──
  // 같은 날의 여러 경기를 합산한 하루치 스탯에서 최고점 선정
  type CHDay = { value: number; date: string; extra?: string }
  const chDay: Record<string, CHDay | null> = {
    pts: null, reb: null, ast: null, stl: null, blk: null, fgPct: null, fg3m: null, ftm: null,
  }
  const dayMap: Record<string, GS> = {}
  for (const gId of playedGames) {
    const g = gameMap[gId] as { date?: string } | undefined
    if (!g?.date) continue
    if (!dayMap[g.date]) dayMap[g.date] = {
      pts:0, reb:0, oreb:0, dreb:0, ast:0, stl:0, blk:0, tov:0, pf:0,
      fgm:0, fga:0, fg3m:0, fg3a:0, ftm:0, fta:0,
    }
    const s = perGame[gId]
    const d = dayMap[g.date]
    d.pts += s.pts; d.reb += s.reb; d.oreb += s.oreb; d.dreb += s.dreb
    d.ast += s.ast; d.stl += s.stl; d.blk += s.blk; d.tov += s.tov
    d.pf += s.pf;   d.fgm += s.fgm; d.fga += s.fga
    d.fg3m += s.fg3m; d.fg3a += s.fg3a; d.ftm += s.ftm; d.fta += s.fta
  }
  for (const [date, s] of Object.entries(dayMap)) {
    const upd = (key: string, val: number, extra?: string) => {
      if (val > (chDay[key]?.value ?? -1)) chDay[key] = { value: val, date, extra }
    }
    upd('pts', s.pts, s.fga > 0 ? `야투율 ${+(s.fgm / s.fga * 100).toFixed(1)}% (${s.fgm}/${s.fga})` : undefined)
    upd('reb', s.reb, `공격 ${s.oreb} · 수비 ${s.dreb}`)
    upd('ast', s.ast)
    upd('stl', s.stl)
    upd('blk', s.blk)
    upd('fg3m', s.fg3m, s.fg3a > 0 ? `3점률 ${+(s.fg3m / s.fg3a * 100).toFixed(1)}% (${s.fg3m}/${s.fg3a})` : undefined)
    upd('ftm', s.ftm, s.fta > 0 ? `자유투율 ${+(s.ftm / s.fta * 100).toFixed(1)}% (${s.ftm}/${s.fta})` : undefined)
    if (s.fga >= 5) upd('fgPct', +(s.fgm / s.fga * 100).toFixed(1), `${s.fgm}/${s.fga}`)
  }

  const careerHigh: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(chDay)) {
    if (!entry) continue
    // Career High Day: date + extra (opponent/result는 일자 기반이라 의미 모호 — 제외)
    careerHigh[key] = { value: entry.value, date: entry.date, extra: entry.extra }
  }

  // ── 일별 기록 (오래된 → 최근, 전부) ── 추세 차트·요즘 흐름·일별 기록 표가 함께 쓴다.
  //   (2026-10-26) 종전엔 같은 하루 기록을 recent_games(최근 → 과거, 상대·점수 포함)와 game_log 로 두 번 보냈다.
  //   화면은 상대·점수를 쓰지 않아(하루에 상대가 여럿이다) game_log 하나로 합치고, 그날 팀 전적(record)만 얹는다.
  //   승패는 그 하루의 **모든 경기**를 합산해 판정한다 — 첫 경기 하나로 정하면 어긋난다(2026-08-09 사고).
  // 그날 뛴 팀(2026-12-13 운영진 「팀별 일별 성적」) — 그날 경기마다 teamForGame 다수결.
  //   이름 = 그 날짜가 든 분기의 정체성(분기마다 팀명이 바뀐다) · 색 = 그 달 유니폼 색.
  const dayTeamOf = (unitKey: string, date: string | null): { id: string; name: string; color: string } | null => {
    const cnt = new Map<string, number>()
    for (const gId of playedGames) {
      const g = gameMap[gId] as { id: string; date?: string; quarter_id?: string | null; home_team_id?: string; away_team_id?: string } | undefined
      if (!g) continue
      if ((unit === 'round' ? (g.date ?? gId) : gId) !== unitKey) continue
      const tid = teamForGame(g)
      if (tid) cnt.set(tid, (cnt.get(tid) ?? 0) + 1)
    }
    const tid = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (!tid) return null
    const q = date ? leagueQuarters.find(q => q.start_date && q.start_date <= date && (!q.end_date || date <= q.end_date)) : undefined
    const ident = resolveIdentity(tid, q?.id ?? null)
    if (!ident) return null
    return { id: tid, name: ident.display_name, color: teamColors.forDate(tid, date) }
  }
  const gameLog = playedUnits.map(unitKey => {
    const s = aggregateMap[unitKey]
    const firstGId = unitToFirstGame[unitKey]
    const g = firstGId ? (gameMap[firstGId] as { date?: string } | undefined) : undefined
    const rec = computeUnitRecord(unitKey)
    return {
      date: g?.date ?? unitKey,
      games: unitGames[unitKey] ?? 1,
      record: { wins: rec.wins, losses: rec.losses, draws: rec.draws },
      team: dayTeamOf(unitKey, g?.date ?? null),
      pts: s.pts, reb: s.reb, ast: s.ast, stl: s.stl, blk: s.blk,
      fgm: s.fgm, fga: s.fga, fg3m: s.fg3m, fg3a: s.fg3a,
    }
  })

  // ── 요즘 흐름 (2026-10-24) ── 평소 범위·꾸준함·지난 경기일은 이 카드 기간의 하루 기록으로,
  //   분기 비교 문장은 정본(computeLeagueStats) 분기 하루 평균으로 만든다. 규칙은 lib/stats/playerForm.ts.
  const formCompareP = (async (): Promise<PlayerForm['compare']> => {
    if (lite) return null
    const target = quarterId ? leagueQuarters.find(q => q.id === quarterId) : curQ
    if (!target) return null
    const idx = leagueQuarters.findIndex(q => q.id === target.id)
    const prev = idx > 0 ? leagueQuarters[idx - 1] : null
    if (!prev) return null
    // 두 분기 — 선수 카드 묶음 캐시 안에 같이 있다(2026-11-30). 묶음의 분기 판정과 어긋나면(그럴 일 없음) 비교를 빼고 넘긴다.
    const pair = (await bundleP).pair
    if (!pair) return null
    const [cr, pr] = pair
    const c = pickPlayerRow(cr, playerId), p = pickPlayerRow(pr, playerId)
    if (!c || !p || c.gp <= 0 || p.gp <= 0) return null
    const avg = (r: PlayerStat) => ({ pts: +(r.pts / r.gp).toFixed(1), reb: +(r.reb / r.gp).toFixed(1), ast: +(r.ast / r.gp).toFixed(1) })
    return { curLabel: `${qLabel(target)} · ${c.gp}일`, prevLabel: `지난 분기(${qLabel(prev)})`, cur: avg(c), prev: avg(p) }
  })().catch(() => null)

  // ── 순위 · 백분위 · 비슷한 선수 — 스탯 탭과 같은 computeLeagueStats 결과 한 벌 ──
  //   모집단 = 게스트를 뺀 선수(스탯 탭 표와 같다), 자격 = leagueMinRounds(리그 순위 단일 규칙 — eligibility.ts).
  //   예전엔 여기서 이벤트를 다시 세어 게스트가 섞이고 출전시간만 있는 날이 gp 에서 빠져, 스탯 탭과 순위가 갈렸다.
  //   순위는 전부 공동 순위(1, 2, 2, 4 — competitionRank). 종전엔 정렬 순서로 매겨 동점자가 서로 다른 순위였다.
  const [periodStats, eventIndex] = await Promise.all([statsP, eventIndexP])
  const pool: PlayerStat[] = periodStats.players
  const myRow = pickPlayerRow(periodStats, playerId)
  const effectiveMinGp = leagueMinRounds(periodStats.total_rounds ?? 0, pool)
  const eligibleForRank = pool.filter(p => p.gp >= effectiveMinGp)

  // ── 세부 능력치 백분위 (2026-10-14) ── 레이더와 같은 자격 집단·같은 하루 평균.
  //   성공률·비율은 PCT_MIN_ATTEMPTS 미달이면 「–」 — 규칙은 lib/stats/percentileBars.ts 머리 주석.
  const toPctInput = (p: PlayerStat): PercentileInput => ({
    pid: p.player_id, gp: p.gp, pts: p.pts, reb: p.reb, oreb: p.oreb, dreb: p.dreb, ast: p.ast, stl: p.stl, blk: p.blk,
    tov: p.tov, fgm: p.fgm, fga: p.fga, fg3m: p.fg3m, fg3a: p.fg3a, ftm: p.ftm, fta: p.fta,
  })
  const percentile_bars = lite ? undefined : buildPercentileBars(eligibleForRank.map(toPctInput), myRow ? toPctInput(myRow) : null)

  // ── 6축 레이더 (2026-10-14) ── 공격·수비·리바운드·슈팅·리딩·효율. 막대와 같은 모집단·같은 기간·같은 최소 시도.
  //   정의·식의 정본은 lib/stats/hexRadar.ts — 여기서 축을 다시 만들지 말 것.
  //   team_fgm_in_games 는 옛 캐시 항목에 없을 수 있다(60초) → null 이면 어시 점유율만 빠진다.
  const hex_radar = buildHexRadar(eligibleForRank.map(toHexInput), myRow ? toHexInput(myRow) : null)

  // ── 플레이스타일 (2026-10-26) ── 공격·수비·리바운드 성향. 규칙은 lib/stats/playStyle.ts.
  //   막아낸 슛 위치 = 같은 경기·쿼터에서 상대가 놓친 슛 중 영상 시각이 가장 가까운 것(친선 제외).
  const play_style = await (async () => {
    if (!myRow || lite) return null
    const regularIds = (games ?? []).filter(g => !g.is_exhibition).map(g => g.id)
    const regularSet = new Set(regularIds)
    const { data: blockRows } = await supabase.from('league_game_events')
      .select('league_game_id, quarter, video_timestamp, team_id')
      .eq('league_player_id', playerId).eq('type', 'block')
    const blocks = (blockRows ?? [])
      .filter(b => regularSet.has(b.league_game_id) && b.video_timestamp != null)
      .map(b => ({ game: b.league_game_id as string, quarter: b.quarter as number | null, t: Number(b.video_timestamp), team: b.team_id as string | null }))
    const blockGames = [...new Set(blocks.map(b => b.game))]
    const missed = blockGames.length === 0 ? [] : (await supabase.from('league_game_events')
      .select('league_game_id, quarter, video_timestamp, team_id, type')
      .in('league_game_id', blockGames).eq('result', 'missed').in('type', FIELD_SHOT_TYPES as string[])
      .not('video_timestamp', 'is', null)).data ?? []
    const blocked = pairBlockedShots(blocks, missed.map(s => ({
      game: s.league_game_id as string, quarter: s.quarter as number | null, t: Number(s.video_timestamp), team: s.team_id as string | null, type: s.type as string,
    })))
    // 블록 수는 정본(myRow.blk)과 맞춘다 — 짝을 못 찾은 블록·영상 시각 없는 블록은 「위치 모름」
    blocked.unknown += Math.max(0, myRow.blk - blocked.total)
    blocked.total = Math.max(blocked.total, myRow.blk)
    return buildPlayStyle(eligibleForRank.map(toStyleInput), toStyleInput(myRow), blocked)
  })().catch(() => null)

  // 승률 — 선수별 (승, 패). 모집단은 아래 순위 자격(eligibleForRank — 종전엔 따로 「출전 3일 이상」), 승패는 경기 단위.
  //   선수마다 뛴 경기와 그 경기의 팀은 이벤트 team_id 로 안다(본인은 teamForGame 폴백).
  //   ⚠ 예전 구현은 경기 id 자리에 날짜를 넣어 찾느라 **아무도 승패가 잡히지 않아** 순위가 늘 0 이었다.
  //   (2026-10-16) 선수별 「뛴 경기 → 팀」은 리그 단위 캐시(leagueEventIndex.ts)에서 읽는다 — 종전엔 요청마다
  //   리그 전체 이벤트를 다시 읽었다. 판정(외부 팀 제외·교체 제외·어시스트 포함·처음 본 팀)은 그대로 옮겼다.
  const winRateOf = (p: PlayerStat) => {
    let wins = 0, losses = 0
    for (const [gId, evTid] of eventIndex.playedBy(p.player_id)) {
      const g = gameMap[gId]
      if (!g || !countsForRecord(g as { is_complete?: boolean })) continue
      const tid = evTid ?? (p.player_id === playerId ? teamForGame(g) : undefined)
      if (!tid || (tid !== g.home_team_id && tid !== g.away_team_id)) continue
      const isHome = g.home_team_id === tid
      const myPts = isHome ? (g.home_score as number) : (g.away_score as number)
      const oppPts = isHome ? (g.away_score as number) : (g.home_score as number)
      if (myPts > oppPts) wins++
      else if (myPts < oppPts) losses++
    }
    return { player_id: p.player_id, wins, losses, rate: wins + losses > 0 ? wins / (wins + losses) * 100 : 0 }
  }

  // 순위 한 벌 — 모집단만 바꿔 「전체」와 「같은 포지션」을 같은 규칙으로 만든다(자격·공동 순위·최소 시도 동일).
  //   elig = 순위 자격을 채운 선수(같은 leagueMinRounds), gpSel = 출전일 순위 모집단(자격 없이 gp>=1).
  const buildRankings = (elig: PlayerStat[], gpSel: PlayerStat[]) => {
    const getRank = (stat: 'ppg' | 'rpg' | 'apg' | 'spg' | 'bpg') => competitionRank(elig, playerId, p => p[stat])
    const winRateEligible = elig.map(winRateOf).filter(w => w.wins + w.losses > 0)
    // 성공률 순위 — 순위 자격(출전일) + **스탯 탭과 같은 최소 시도**(eligibility.ts meetsAttemptMin · 하루 평균 기준).
    //   세부 능력치 막대도 같은 기준이라(rateIfQualified) 칩 순위와 막대 백분위의 모집단이 같다.
    //   종전엔 「시도 1개 이상」이면 순위에 넣어 1/1(100%) 선수가 1위에 앉았다.
    const pctRank = (key: PctStatKey & ('fg_pct' | 'fg3_pct' | 'ft_pct')): { rank: number; total: number } => {
      const sel = elig.filter(p => meetsAttemptMin(p, key))
      return { rank: competitionRank(sel, playerId, p => p[key]), total: sel.length }
    }
    return {
      ppg: getRank('ppg'), rpg: getRank('rpg'), apg: getRank('apg'),
      spg: getRank('spg'), bpg: getRank('bpg'),
      // 턴오버 하루 평균(2026-12-04 운영진) — 낮을수록 좋다(1위 = 가장 적음)
      topg: competitionRank(elig, playerId, p => p.topg, false),
      total: elig.length,     // 자격 요건(min GP) 통과 인원. rank 표시 계산의 분모로 사용됨
      /** 순위 자격 최소 출전일 — 카드가 「N일 이상 출전하면 순위」를 안내한다 */
      min_rounds: effectiveMinGp,
      win_rate_rank: competitionRank(winRateEligible, playerId, w => w.rate),
      win_rate_total: winRateEligible.length,
      // 출전일 순위 — 자격 없이 모집단 전원(gp>=1). 「얼마나 자주 나왔나」 자체가 순위라 출전 자격을 걸 수 없다.
      gp:      { rank: competitionRank(gpSel, playerId, p => p.gp), total: gpSel.length },
      // 출석률 순위(2026-12-06 운영진 — 출전도 주요 지표) — 처음 뛴 날부터 열린 날 중 나온 비율(명단 탭 출석과 같은 분모).
      att: (() => {
        const sel = gpSel.filter(p => (p.rounds_since_join ?? 0) > 0)
        return { rank: competitionRank(sel, playerId, p => p.gp / (p.rounds_since_join as number)), total: sel.length }
      })(),
      fg_pct:  pctRank('fg_pct'),
      fg3_pct: pctRank('fg3_pct'),
      ft_pct:  pctRank('ft_pct'),
      // 턴오버율(2026-11-08 운영진) — 낮을수록 좋다. 공격 기회 20 미만(null)은 순위에서 빠진다(advanced.ts tovPct)
      tov_pct: (() => {
        const sel = elig.filter(p => tovPctOf(p) != null)
        return { rank: competitionRank(sel, playerId, tovPctOf, false), total: sel.length }
      })(),
    }
  }
  const gpPool = pool.filter(p => p.gp >= 1)
  const rankings = buildRankings(eligibleForRank, gpPool)

  // ── 같은 포지션 순위 (2026-10-17) ── 카드의 「전체 | 같은 포지션」 토글.
  //   포지션은 세 그룹(가드·포워드·센터, positionGroup.ts)으로 묶는다. 모집단만 그 그룹으로 좁히고
  //   자격(effectiveMinGp — 리그 전체 기준 그대로)·공동 순위·최소 시도·기간은 위와 같다.
  //   포지션은 명단(league_players)의 지금 값을 먼저 본다 — 집계 캐시(60초)의 값은 폴백.
  //   이 선수에게 포지션이 없으면 null → 화면이 토글을 숨긴다.
  const groupOfPlayer = (pid: string, row?: PlayerStat): PositionGroupCode | null =>
    positionGroupOf(playerMetaMap[pid]?.position ?? row?.position ?? null)
  const myGroup = groupOfPlayer(playerId, myRow ?? undefined)
  const position_ranks = myGroup && !lite ? (() => {
    const sameGroup = (p: PlayerStat) => groupOfPlayer(p.player_id, p) === myGroup
    const eligPos = eligibleForRank.filter(sameGroup)
    return {
      group: myGroup,
      label: positionGroupLabel(myGroup),
      rankings: buildRankings(eligPos, gpPool.filter(sameGroup)),
      percentile_bars: buildPercentileBars(eligPos.map(toPctInput), myRow ? toPctInput(myRow) : null),
    }
  })() : null

  // ── Win/Loss impact ──────────────────────────────────────────
  type WLS = { pts: number; reb: number; ast: number; stl: number; blk: number; gp: number }
  const winS:  WLS = { pts:0, reb:0, ast:0, stl:0, blk:0, gp:0 }
  const lossS: WLS = { pts:0, reb:0, ast:0, stl:0, blk:0, gp:0 }
  // 무승부 버킷 — 예전엔 `won ? winS : lossS` 라 **무승부가 전부 패로 셌다**
  //   (2026-08-09: 김로빈 실제 78승 37패 7무인데 78W 44L 로 표시, 승률 67.8%→63.9%).
  //   이 리그는 짧은 쿼터 경기라 동점이 실제로 나온다. 승률 순위(winRateMap)는 이미
  //   무를 분모에서 빼고 있었으므로, 표시값도 같은 기준으로 맞춘다.
  const drawS: WLS = { pts:0, reb:0, ast:0, stl:0, blk:0, gp:0 }
  let playerPtsTotal = 0, teamPtsTotal = 0

  for (const gId of playedGames) {
    const s = perGame[gId]
    const g = gameMap[gId]
    if (!g || !countsForRecord(g as { is_complete?: boolean })) continue
    const tid = teamForGame(g)
    if (!tid) continue
    const isHome = g.home_team_id === tid
    const myPts  = isHome ? (g.home_score as number) : (g.away_score as number)
    const oppPts = isHome ? (g.away_score as number) : (g.home_score as number)
    playerPtsTotal += s.pts
    teamPtsTotal   += myPts
    const bucket = myPts > oppPts ? winS : myPts < oppPts ? lossS : drawS
    bucket.pts += s.pts; bucket.reb += s.reb; bucket.ast += s.ast
    bucket.stl += s.stl; bucket.blk += s.blk; bucket.gp++
  }
  // 상대팀별 전적(2026-12-13 운영진 「내가 어느 팀에 강하고 약한지」) — 마감된 정규전 한 경기마다 상대 팀으로 묶는다.
  //   (같은 날 2차) 기록은 하루 평균 — days = 그 상대와 붙은 날 수.
  //   상대 이름 = 그 날짜가 든 분기의 정체성(분기마다 팀명이 바뀐다) · 색 = 그 경기 달 유니폼 색. 고른 기간(분기 칩) 안 경기만.
  type VsAgg = { id: string; name: string; color: string; last: string; games: number; wins: number; losses: number; draws: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fgm: number; fga: number; dates: Set<string> }
  const vsMap = new Map<string, VsAgg>()
  for (const gId of playedGames) {
    const g = gameMap[gId] as { id: string; date?: string; quarter_id?: string | null; home_team_id?: string; away_team_id?: string; home_score?: number; away_score?: number; is_complete?: boolean } | undefined
    if (!g || !countsForRecord(g)) continue
    const tid = teamForGame(g)
    if (!tid) continue
    const oppTid = g.home_team_id === tid ? g.away_team_id : g.home_team_id
    if (!oppTid) continue
    const date = g.date ?? null
    const q = date ? leagueQuarters.find(q => q.start_date && q.start_date <= date && (!q.end_date || date <= q.end_date)) : undefined
    const ident = resolveIdentity(oppTid, q?.id ?? g.quarter_id ?? null)
    if (!ident) continue
    const key = `${oppTid}::${ident.display_name}`
    const a = vsMap.get(key) ?? { id: oppTid, name: ident.display_name, color: '', last: '', games: 0, wins: 0, losses: 0, draws: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, dates: new Set<string>() }
    const isHome = g.home_team_id === tid
    const my = isHome ? (g.home_score ?? 0) : (g.away_score ?? 0)
    const opp = isHome ? (g.away_score ?? 0) : (g.home_score ?? 0)
    a.games++
    if (my > opp) a.wins++; else if (my < opp) a.losses++; else a.draws++
    const s = perGame[gId]
    a.pts += s.pts; a.reb += s.reb; a.ast += s.ast
    a.stl += s.stl; a.blk += s.blk; a.tov += s.tov; a.fgm += s.fgm; a.fga += s.fga
    a.dates.add(date ?? gId)
    if ((date ?? '') >= a.last) { a.last = date ?? ''; a.color = teamColors.forDate(oppTid, date) }
    vsMap.set(key, a)
  }
  const vsTeams = [...vsMap.values()].map(({ last: _l, dates, ...v }) => ({ ...v, days: dates.size }))

  // 승/패 split 스탯(이길 때·질 때)은 2026-08-03 선수카드 개편에서 제거 — 전적/승률/기여도만 유지
  const winLoss = {
    wins: winS.gp, losses: lossS.gp, draws: drawS.gp,
    // 무는 분모에서 제외 — 승률 순위(winRateMap)와 같은 기준이라야 옆에 붙는 순위와 안 어긋난다.
    // (팀 순위표는 무를 분모에 넣는 다른 관행을 쓴다 — 선수와 팀은 별개 지표로 둔다.)
    win_rate: (winS.gp + lossS.gp) > 0 ? +(winS.gp / (winS.gp + lossS.gp) * 100).toFixed(1) : 0,
    pts_share:  teamPtsTotal > 0 ? +(playerPtsTotal / teamPtsTotal * 100).toFixed(1) : 0,
  }

  // ── Shot breakdown ───────────────────────────────────────────
  const totalFGA = sb.layup.a + sb.mid.a + sb.post.a + sb.three.a
  const pct = (m: number, a: number) => a > 0 ? +(m / a * 100).toFixed(1) : 0
  const dist = (a: number) => totalFGA > 0 ? +(a / totalFGA * 100).toFixed(1) : 0
  const shotBreakdown = {
    layup: { ...sb.layup, dist: dist(sb.layup.a), fg_pct: pct(sb.layup.m, sb.layup.a) },
    mid:   { ...sb.mid,   dist: dist(sb.mid.a),   fg_pct: pct(sb.mid.m,   sb.mid.a)   },
    post:  { ...sb.post,  dist: dist(sb.post.a),  fg_pct: pct(sb.post.m,  sb.post.a)  },
    three: { ...sb.three, dist: dist(sb.three.a), fg_pct: pct(sb.three.m, sb.three.a) },
    ft:    { ...sb.ft,    ft_pct: pct(sb.ft.m, sb.ft.a) },
    total_fga: totalFGA,
    // 이 기간 리그 전체 존 평균(코트 그림의 기준) — zoneBaseline.ts
    zone_avg: (await bundleP).zoneAvg ?? null,
  }

  // player_stats — 스탯 탭 그 선수 행 그대로(computeLeagueStats). 게스트도 자기 줄은 있다.
  const player_stats = myRow ? {
    gp: myRow.gp, pts: myRow.pts, reb: myRow.reb, ast: myRow.ast, stl: myRow.stl, blk: myRow.blk, tov: myRow.tov,
    fgm: myRow.fgm, fga: myRow.fga, fg3m: myRow.fg3m, fg3a: myRow.fg3a, ftm: myRow.ftm, fta: myRow.fta,
    ppg: myRow.ppg, rpg: myRow.rpg, apg: myRow.apg, spg: myRow.spg, bpg: myRow.bpg, topg: myRow.topg,
    fg_pct: myRow.fg_pct, fg3_pct: myRow.fg3_pct, ft_pct: myRow.ft_pct,
    // 턴오버율(2026-11-08) — 스탯 탭과 같은 값. 공격 기회 20 미만이면 null
    tov_pct: tovPctOf(myRow),
    // 속공(2026-11, fastBreak.ts) — 옛 캐시 행에는 없을 수 있어 0
    fb_pts: myRow.fb_pts ?? 0, fbpg: myRow.fbpg ?? 0,
    // 더블더블·트리플더블 날 수(2026-11-04, 하루 합계 기준 — leagueStats.ts)
    dd2: myRow.dd2 ?? 0, td3: myRow.td3 ?? 0,
    // 출석 분모 — 처음 뛴 날부터 이 기간에 열린 날 수(2026-12-06)
    att_rounds: myRow.rounds_since_join ?? 0,
  } : null

  // ── Monthly stats — aggregateMap 기반 단위별 → 월별 그룹 ──────────────
  //   하루(라운드) 단위 합계를 달로 묶는다. 같은 경기 집합(친선 제외 · 이 기간 · 외부 팀 이벤트 제외)이고
  //   득점은 위 루프의 scorePoints/isPlusOneFor 그대로다. 출전일 = 그 달에 뛴 날 수(출전시간만 있는 날 포함).
  //   성공률은 스탯 탭과 같은 최소 시도(하루 평균 × 그 달 출전일 — rateIfQualified)를 못 채우면 null(「–」).
  type MonthAcc = { pts: number; reb: number; ast: number; stl: number; blk: number; fgm: number; fga: number; fg3m: number; fg3a: number; days: number }
  const monthlyMap: Record<string, MonthAcc> = {}
  for (const unitKey of playedUnits) {
    const date = (gameMap[unitToFirstGame[unitKey]] as {date?:string})?.date ?? ''
    const month = date.slice(0, 7) // YYYY-MM
    if (!month) continue
    if (!monthlyMap[month]) monthlyMap[month] = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, days: 0 }
    const m = monthlyMap[month]
    const s = aggregateMap[unitKey]
    m.pts += s.pts;   m.reb += s.reb
    m.ast += s.ast;   m.stl += s.stl
    m.blk += s.blk;   m.fgm += s.fgm
    m.fga += s.fga;   m.fg3m += s.fg3m
    m.fg3a += s.fg3a; m.days++
  }

  const round1 = (v: number | null) => (v === null ? null : +v.toFixed(1))
  const monthlyRows = Object.entries(monthlyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, s]) => ({
      month,
      label: `${parseInt(month.slice(5))}월`,
      gp: s.days,
      ppg:     +(s.pts / s.days).toFixed(1),
      rpg:     +(s.reb / s.days).toFixed(1),
      apg:     +(s.ast / s.days).toFixed(1),
      spg:     +(s.stl / s.days).toFixed(1),
      bpg:     +(s.blk / s.days).toFixed(1),
      fgm: s.fgm, fga: s.fga, fg3m: s.fg3m, fg3a: s.fg3a,
      fg_pct:  round1(rateIfQualified(s.fgm, s.fga, s.days, 'fg_pct')),
      fg3_pct: round1(rateIfQualified(s.fg3m, s.fg3a, s.days, 'fg3_pct')),
      best: false,
    }))
  // 「최고의 달」 = 하루 평균 득점이 가장 높은 달(동점이면 출전일이 많은 달 → 이른 달). 두 달 이상일 때만.
  if (monthlyRows.length >= 2) {
    let bi = 0
    monthlyRows.forEach((r, i) => {
      const b = monthlyRows[bi]
      if (r.ppg > b.ppg || (r.ppg === b.ppg && r.gp > b.gp)) bi = i
    })
    if (monthlyRows[bi].ppg > 0) monthlyRows[bi].best = true
  }
  const monthly_stats = monthlyRows

  // ── 다이나믹 듀오 (Dynamic Duo) ───────────────────────────────
  //   정의: 나와 상대 선수 사이의 "어시스트 → 득점" 합작 점수 합계 (양방향 모두 합산).
  //         pair_pts = Σ points  WHERE (scorer, assister) ∈ {(me, X), (X, me)}
  //   범위: 어워즈 BEST_DUO 와 동일하게 필드 야투(자유투/앤드원 제외) · made 만.
  //   출력: 합작 점수 상위 3조합 + 각 방향별 기여 분해.
  const dynamic_duo = lite ? [] : (() => {
    type DuoAcc = { total: number; iScored: number; partnerScored: number; iAssists: number; partnerAssists: number }
    const acc: Record<string, DuoAcc> = {}

    // 리그 단위 캐시의 「어시스트가 붙은 야투 성공」 — 이 기간 경기(gameMap)만
    for (const e of eventIndex.duoShotsOf(playerId)) {
      if (!gameMap[e.gameId]) continue
      const { scorer, assister } = e

      // 저장된 points 폴백은 6건이 틀린 것으로 확인되어 룰 계산으로 통일 (득점자 scorer 기준 plus-one 판정).
      const isPlusOneForEvent = isPlusOneFor(scorer, gamePlusOneMap[e.gameId], plusOneSet, e.quarter)
      const pts = scorePoints(e.type, 'made', isPlusOneForEvent, scoringRules)
      const partnerId = scorer === playerId ? assister : scorer
      if (!acc[partnerId]) acc[partnerId] = { total: 0, iScored: 0, partnerScored: 0, iAssists: 0, partnerAssists: 0 }
      const a = acc[partnerId]
      a.total += pts
      if (scorer === playerId) {
        // 파트너 어시 → 내 득점
        a.iScored += pts
        a.partnerAssists += 1
      } else {
        // 내 어시 → 파트너 득점
        a.partnerScored += pts
        a.iAssists += 1
      }
    }

    return Object.entries(acc)
      .map(([partner_id, a]) => {
        const meta = playerMetaMap[partner_id]
        return {
          partner_id,
          partner_name: meta?.name ?? '알 수 없음',
          partner_number: meta?.number ?? null,
          partner_photo_url: meta?.photo_url ?? null,
          total_pts: a.total,
          // 파트너의 어시스트로 내가 넣은 점수
          pts_from_partner: a.iScored,
          assists_from_partner: a.partnerAssists,
          // 내 어시스트로 파트너가 넣은 점수
          pts_to_partner: a.partnerScored,
          assists_to_partner: a.iAssists,
        }
      })
      .sort((x, y) => y.total_pts - x.total_pts)
      .slice(0, 5)  // 2026-12-03 운영진 — 듀오 탭 5명
  })()

  return NextResponse.json({
    rankings, career_high: careerHigh, shot_breakdown: shotBreakdown,
    game_log: gameLog,
    vs_teams: vsTeams,
    form: buildPlayerForm(gameLog.map(d => ({ date: d.date, games: d.games, pts: d.pts, reb: d.reb, ast: d.ast })), await formCompareP),
    win_loss: winLoss, player_stats, monthly_stats,
    active_streaks: await streaksP,
    dynamic_duo,
    pinned_event_ids,
    last_played: await lastPlayedP,
    percentile_bars,
    position_ranks,
    hex_radar,
    nba_base: await bundleP.then(b => { const x = b.nba?.byId[playerId]; return x ? { year: b.nba!.year, ...x } : null }),
    // 출전일이 모자란 선수 — 「N일 더 나오면 볼 수 있어요」
    nba_lock: await bundleP.then(b => b.nba ? nbaLockOf(b.nba, playerId, new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)) : null),
    play_style,
    current_team,
    team_history,
    ...(withProfile ? { player: await player } : {}),
  })
}

// 분기별 기록표 — 정규 분기마다 그 분기 전원 스탯(computeLeagueStats)을 받아 이 선수 한 줄을 만든다.
//   분기 경기는 **날짜 범위**로 고른다(gameDateRange). 기간이 없는 분기만 quarter_id 로 폴백.
async function loadQuarterTable(supabase: SupabaseClient, leagueId: string, playerId: string) {
  const { data } = await supabase
    .from('league_quarters')
    .select('id, year, quarter, start_date, end_date, kind')
    .eq('league_id', leagueId)
  type QRow = { id: string; year: number; quarter: number; start_date: string | null; end_date: string | null; kind: string | null }
  const quarters = ((data ?? []) as QRow[])
    .filter(q => q.kind !== 'tournament')
    .sort((a, b) => a.year - b.year || a.quarter - b.quarter)
  const results = await loadPeriodStatsMany(leagueId, [...quarters.map(quarterPeriod), 'all'])
  const rows = quarters.map((q, i) => {
    const res = results[i]
    return buildQuarterRow(q, res.players, res.total_rounds ?? 0, playerId, res.guests)
  })
  return {
    quarter_rows: rows.filter((r): r is QuarterTableRow => r !== null),
    quarter_total: quarterTotalFrom(results[results.length - 1], playerId),
  }
}

// 분기별 기록표의 「전체」 줄 — 이 묶음 전체 기간('all') 의 그 선수 줄(스탯 탭 전체 기간 행과 같은 숫자).
//   ⚠ 분기 줄을 더하지 않는다 — 분기 밖 날짜 경기·출전일 중복 없이 정본(computeLeagueStats) 한 벌에서 가져온다.
//   대회 묶음은 다른 league_id 라 여기 섞이지 않는다(리그 통산에 대회를 더하지 않는 규칙 그대로).
//   avg = 하루 평균 줄(분기 줄과 같은 형식 · 굵게 = 전체 기간 리그 최고), sums = 누적 합계.
function quarterTotalFrom(res: Awaited<ReturnType<typeof loadPeriodStats>>, playerId: string) {
  const avg = buildQuarterRow({ id: 'all', year: 0, quarter: 0 }, res.players, res.total_rounds ?? 0, playerId, res.guests)
  const me = pickPlayerRow(res, playerId)
  if (!avg || !me) return null
  return {
    avg: { ...avg, label: '전체' },
    sums: { gp: me.gp, pts: me.pts, reb: me.reb, ast: me.ast, stl: me.stl, blk: me.blk, tov: me.tov, fgm: me.fgm, fga: me.fga, fg3m: me.fg3m, fg3a: me.fg3a },
  }
}
