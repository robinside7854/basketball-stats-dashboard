// 경기별 선수 기록 묶음 — 시즌 리캡의 재료(승률 · 하루 최고 · 절친 · 라이벌).
//   2026-11-29 AI 분석용으로 만들었고, AI 분석은 2026-12-26 삭제했다(이 계산만 남김).
//
// 경기마다 선수 한 줄(BoxLine) + 그 선수가 뛴 쪽 팀. 마감된 정규전만(친선 제외 · 외부 팀 이벤트 제외).
//   득점 = scorePoints + isPlusOneFor(정본) · 팀 판정 = 이벤트 team_id → 경기 한정 배정 → 분기 소속 중 이 경기 두 팀(daily-boxscore 와 같은 원칙).
//   팀 이름 = 경기 날짜의 분기로 푼 정체성(teamIdentity) — 미라클은 분기마다 팀 이름이 바뀐다.
// 개인 정보 없음(이름·기록만). 리그 단위 캐시 — 경기·이벤트 수정 태그로 무효화.
import { unstable_cache } from 'next/cache'
import { createClient } from '@/lib/supabase/admin'
import { fetchAllPaged } from '@/lib/supabase/paged'
import { loadLeagueEventsFor } from '@/lib/stats/leagueEventsShared'
import { resolveTeamId } from '@/lib/league/teamScope'
import { loadIdentityResolver } from '@/lib/stats/teamIdentity'
import { gameDateRange } from '@/lib/league/currentQuarter'
import { loadLeagueQuarters } from '@/lib/league/loadQuarters'
import { fetchExternalTeamIds } from '@/lib/league/externalPlayers'
import { scorePoints, fetchScoringRules, isPlusOneFor, type GamePlusOne } from '@/lib/stats/scoring'
import { fastBreakIds } from '@/lib/stats/fastBreak'
import { emptyBoxLine, applyEventToBoxLine, isAssistEvent, type BoxLine } from '@/lib/stats/boxLine'

export type LogGame = {
  id: string; date: string; slot: number | null
  home: string; away: string; homeName: string; awayName: string; hs: number; as: number
  /** 선수 id → [팀 id, 한 줄] */
  lines: Record<string, [string, BoxLine]>
}
export type GameLog = {
  games: LogGame[]; names: Record<string, string>
}

async function build(leagueId: string): Promise<GameLog> {
  const sb = createClient()
  const [{ data: games, error }, resolver, rules, teamId, external, ql] = await Promise.all([
    sb.from('league_games')
      .select('id, date, slot_num, home_team_id, away_team_id, home_score, away_score, quarter_id, plus_one_player_id, plus_one_extra_ids, plus_one_quarters')
      .eq('league_id', leagueId).eq('is_complete', true).eq('is_exhibition', false)
      .not('home_team_id', 'is', null).not('away_team_id', 'is', null)
      .order('date').order('slot_num'),
    loadIdentityResolver(sb, leagueId),
    fetchScoringRules(sb, leagueId),
    resolveTeamId(leagueId),
    fetchExternalTeamIds(sb, leagueId),
    loadLeagueQuarters(sb, leagueId),
  ])
  if (error) throw new Error(error.message)
  if (!games?.length) return { games: [], names: {} }
  const ids = games.map(g => g.id as string)
  type Ev = { id: number | string; video_timestamp: number | null; league_game_id: string; league_player_id: string; related_player_id: string | null; team_id: string | null; type: string; result: string | null; quarter: number | null }
  const [events, gpRows, { data: mem }, { data: players }] = await Promise.all([
    // 리그 기록 한 번 읽기를 같이 쓴다(2026-12-22 — 리캡·선수 카드가 같은 기록을 따로 읽어 오래 걸렸다)
    loadLeagueEventsFor(leagueId, ids).then(rs => rs.filter(e => e.league_player_id != null) as Ev[]),
    fetchAllPaged<{ league_game_id: string; league_player_id: string; team_id: string }>((f, t) => sb.from('league_game_players')
      .select('league_game_id, league_player_id, team_id').in('league_game_id', ids).order('id').range(f, t)),
    sb.from('league_player_quarters').select('league_player_id, quarter_id, team_id').eq('league_id', leagueId),
    sb.from('league_players').select('id, name, plus_one').eq('team_id', teamId),
  ])
  const plusOne = new Set((players ?? []).filter(p => p.plus_one).map(p => p.id as string))
  const names: Record<string, string> = {}
  for (const p of players ?? []) names[p.id as string] = p.name as string
  const gpTeam = new Map((gpRows ?? []).map(r => [`${r.league_game_id}:${r.league_player_id}`, r.team_id]))
  const qTeam = new Map((mem ?? []).filter(m => m.quarter_id).map(m => [`${m.quarter_id}:${m.league_player_id}`, m.team_id as string]))
  const qs = (ql.quarters ?? []) as unknown as { id: string; year: number; quarter: number; start_date: string | null; end_date: string | null; kind?: string | null }[]
  const ranges = qs.filter(q => q.kind !== 'tournament').map(q => ({ id: q.id, r: gameDateRange({ ...q, label: '' }) }))
  const qOf = (g: { date: unknown; quarter_id: unknown }) =>
    ranges.find(x => x.r && (g.date as string) >= x.r.from && (g.date as string) <= x.r.to)?.id ?? (g.quarter_id as string | null)
  const fb = fastBreakIds(events)

  const out = new Map<string, LogGame>()
  const gById = new Map(games.map(g => [g.id as string, g]))
  for (const g of games) {
    const qid = qOf(g)
    out.set(g.id as string, {
      id: g.id as string, date: g.date as string, slot: (g.slot_num as number | null) ?? null,
      home: g.home_team_id as string, away: g.away_team_id as string,
      homeName: resolver(g.home_team_id as string, qid)?.display_name ?? '팀',
      awayName: resolver(g.away_team_id as string, qid)?.display_name ?? '팀',
      hs: (g.home_score as number) ?? 0, as: (g.away_score as number) ?? 0, lines: {},
    })
  }
  const lineOf = (lg: LogGame, pid: string, tid: string) => (lg.lines[pid] ??= [tid, emptyBoxLine()])[1]
  for (const e of events) {
    const g = gById.get(e.league_game_id); const lg = out.get(e.league_game_id)
    if (!g || !lg) continue
    if (e.team_id && external.has(e.team_id)) continue
    const both = [lg.home, lg.away]
    const qid = qOf(g)
    const tid = [e.team_id, gpTeam.get(`${g.id}:${e.league_player_id}`), qid ? qTeam.get(`${qid}:${e.league_player_id}`) : undefined]
      .find(c => c && both.includes(c)) as string | undefined
    if (!tid) continue
    const pts = scorePoints(e.type, e.result, isPlusOneFor(e.league_player_id, g as GamePlusOne, plusOne, e.quarter ?? null), rules)
    applyEventToBoxLine(lineOf(lg, e.league_player_id, tid), e.type, e.result, pts, fb.has(String(e.id)))
    if (isAssistEvent(e.type, e.result, e.related_player_id)) lineOf(lg, e.related_player_id!, tid).ast++
  }
  return { games: [...out.values()], names }
}

export function getGameLog(leagueId: string): Promise<GameLog> {
  return unstable_cache(() => build(leagueId), ['game-log', leagueId, 'v1'], {
    tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`], revalidate: 3600,
  })()
}
