// 선수 개인 프로필 대시보드 재료 (2026-12-26) — teams.settings.solo_player_id 가 있는 대회 묶음의 홈.
//
// 동호회 화면과 다른 점
//   · 주인공은 한 명 — 순위·자격 기준이 없다(비교 대상 = 지난 대회의 나).
//   · 평균의 단위는 「경기」다(리그의 「하루 평균」이 아니다). 분모 = 그 선수 기록이 있는 경기 수.
//   · 팀 점수는 기록 합이 아니라 손으로 적은 최종 점수(league_games.scores_manual) — 마감한 경기만 승패에 넣는다.
//   · 동료는 등번호뿐이고, 나와 엮인 장면(패스를 주고받은 골)만 센다.
// 한 줄 누적은 boxLine.ts, 득점은 scorePoints + isPlusOneFor — 다른 화면과 같은 정본.
import { unstable_cache } from 'next/cache'
import { createClient } from '@/lib/supabase/admin'
import { fetchAllPaged } from '@/lib/supabase/paged'
import { resolveTeamId } from '@/lib/league/teamScope'
import { fetchScoringRules, isPlusOneFor, scorePoints } from '@/lib/stats/scoring'
import { addBoxLine, applyEventToBoxLine, emptyBoxLine, isAssistEvent, type BoxLine } from '@/lib/stats/boxLine'
import { tournamentFinish } from '@/lib/tournament/finish'

export interface SoloGame {
  id: string
  date: string
  round_label: string | null
  oppName: string
  ourScore: number
  oppScore: number
  /** 마감한 경기 — 최종 점수가 확정됐다 */
  complete: boolean
  hasVideo: boolean
  /** 이 선수 기록이 하나라도 있는 경기 */
  recorded: boolean
  line: BoxLine
}
export interface SoloTournament {
  id: string
  name: string
  year: number | null
  start: string | null
  end: string | null
  games: SoloGame[]
  /** 기록이 있는 경기 수(평균의 분모) */
  gp: number
  total: BoxLine
  wins: number
  losses: number
  placement: string
}
export interface SoloMate { id: string; label: string; toMe: number; fromMe: number }
export interface SoloProfile {
  player: { id: string; name: string; number: number | null; position: string | null; height_cm: number | null; photo_url: string | null; birth_year: number | null }
  teamName: string | null
  /** 최근 대회 먼저 */
  tournaments: SoloTournament[]
  gp: number
  total: BoxLine
  wins: number
  losses: number
  /** 마감한 경기에서 팀 득점 중 내 득점 비중(%) — 재료가 없으면 null */
  share: number | null
  mates: SoloMate[]
}

type GameRow = {
  id: string; date: string; quarter_id: string | null; round_label: string | null; slot_num: number | null
  home_team_id: string | null; away_team_id: string | null; home_score: number | null; away_score: number | null
  is_complete: boolean | null; youtube_url: string | null
  plus_one_player_id: string | null; plus_one_extra_ids: string[] | null; plus_one_quarters: Record<string, number[]> | null
}
type EventRow = {
  league_game_id: string; league_player_id: string | null; related_player_id: string | null
  type: string; result: string | null; quarter: number | null; tov_kind: string | null
}

async function build(leagueId: string, playerId: string): Promise<SoloProfile | null> {
  const sb = createClient()
  const teamId = await resolveTeamId(leagueId)
  const [playersR, teamsR, quartersR, gamesR, rules] = await Promise.all([
    sb.from('league_players').select('id, name, number, position, height_cm, photo_url, birth_date, plus_one').eq('team_id', teamId),
    sb.from('league_teams').select('id, name, is_external').eq('league_id', leagueId),
    sb.from('league_quarters').select('id, name, year, start_date, end_date, kind').eq('league_id', leagueId).eq('kind', 'tournament'),
    sb.from('league_games')
      .select('id, date, quarter_id, round_label, slot_num, home_team_id, away_team_id, home_score, away_score, is_complete, youtube_url, plus_one_player_id, plus_one_extra_ids, plus_one_quarters')
      .eq('league_id', leagueId).order('date', { ascending: true }).order('slot_num', { ascending: true }),
    fetchScoringRules(sb, leagueId),
  ])
  for (const r of [playersR, teamsR, quartersR, gamesR]) if (r.error) throw new Error(r.error.message)
  const players = playersR.data ?? []
  const me = players.find(p => p.id === playerId)
  if (!me) return null
  const teams = new Map((teamsR.data ?? []).map(t => [t.id, t]))
  const games = (gamesR.data ?? []) as GameRow[]
  const globalPlus = new Set(players.filter(p => p.plus_one).map(p => p.id))

  const gameIds = games.map(g => g.id)
  const events = gameIds.length === 0 ? [] : await fetchAllPaged<EventRow>((from, to) => sb
    .from('league_game_events')
    .select('league_game_id, league_player_id, related_player_id, type, result, quarter, tov_kind')
    .in('league_game_id', gameIds)
    .or(`league_player_id.eq.${playerId},related_player_id.eq.${playerId}`)
    .order('id', { ascending: true })
    .range(from, to))

  const gameById = new Map(games.map(g => [g.id, g]))
  const lines = new Map<string, BoxLine>()
  const mateCount = new Map<string, { toMe: number; fromMe: number }>()
  for (const e of events) {
    const g = gameById.get(e.league_game_id)
    if (!g) continue
    const line = lines.get(g.id) ?? emptyBoxLine()
    lines.set(g.id, line)
    const assist = isAssistEvent(e.type, e.result, e.related_player_id)
    if (e.league_player_id === playerId) {
      const pts = scorePoints(e.type, e.result, isPlusOneFor(playerId, g, globalPlus, e.quarter), rules)
      applyEventToBoxLine(line, e.type, e.result, pts, false, e.tov_kind)
      if (assist && e.related_player_id && e.related_player_id !== playerId) {
        const m = mateCount.get(e.related_player_id) ?? { toMe: 0, fromMe: 0 }
        m.toMe++; mateCount.set(e.related_player_id, m)
      }
    } else if (e.related_player_id === playerId && assist) {
      line.ast++
      if (e.league_player_id) {
        const m = mateCount.get(e.league_player_id) ?? { toMe: 0, fromMe: 0 }
        m.fromMe++; mateCount.set(e.league_player_id, m)
      }
    }
  }

  const toGame = (g: GameRow): SoloGame => {
    const home = g.home_team_id ? teams.get(g.home_team_id) : null
    const away = g.away_team_id ? teams.get(g.away_team_id) : null
    const oppIsHome = home?.is_external === true
    const opp = oppIsHome ? home : away
    return {
      id: g.id, date: g.date, round_label: g.round_label,
      oppName: opp?.is_external ? (opp.name ?? '상대') : '상대',
      ourScore: (oppIsHome ? g.away_score : g.home_score) ?? 0,
      oppScore: (oppIsHome ? g.home_score : g.away_score) ?? 0,
      complete: g.is_complete === true,
      hasVideo: !!g.youtube_url,
      recorded: lines.has(g.id),
      line: lines.get(g.id) ?? emptyBoxLine(),
    }
  }

  const tournaments: SoloTournament[] = (quartersR.data ?? []).map(q => {
    const gs = games.filter(g => g.quarter_id === q.id).map(toGame)
    const total = emptyBoxLine()
    for (const g of gs) if (g.recorded) addBoxLine(total, g.line)
    const fin = tournamentFinish(gs.filter(g => g.complete).map(g => ({ round: g.round_label, our_score: g.ourScore, opponent_score: g.oppScore })))
    const dates = gs.map(g => g.date).sort()
    return {
      id: q.id, name: q.name ?? '대회', year: q.year ?? null,
      start: q.start_date ?? dates[0] ?? null, end: q.end_date ?? dates[dates.length - 1] ?? null,
      games: gs, gp: gs.filter(g => g.recorded).length, total,
      wins: fin?.wins ?? 0, losses: fin?.losses ?? 0, placement: fin?.placement ?? '',
    }
  }).sort((a, b) => (b.end ?? b.start ?? '').localeCompare(a.end ?? a.start ?? ''))

  const total = emptyBoxLine()
  let gp = 0, wins = 0, losses = 0, sharePts = 0, shareTeam = 0
  for (const t of tournaments) {
    addBoxLine(total, t.total); gp += t.gp; wins += t.wins; losses += t.losses
    for (const g of t.games) if (g.recorded && g.complete && g.ourScore > 0) { sharePts += g.line.pts; shareTeam += g.ourScore }
  }

  const nameOf = new Map(players.map(p => [p.id, p]))
  const mates: SoloMate[] = [...mateCount.entries()].map(([id, c]) => {
    const p = nameOf.get(id)
    return { id, label: p ? (p.number != null ? `${p.number}번` : p.name) : '동료', ...c }
  }).sort((a, b) => (b.toMe + b.fromMe) - (a.toMe + a.fromMe)).slice(0, 5)

  const ourTeam = (teamsR.data ?? []).find(t => t.is_external === false)
  return {
    player: {
      id: me.id, name: me.name, number: me.number ?? null, position: me.position ?? null, height_cm: me.height_cm ?? null,
      photo_url: me.photo_url ?? null, birth_year: me.birth_date ? Number(String(me.birth_date).slice(0, 4)) : null,
    },
    teamName: ourTeam?.name ?? null,
    tournaments, gp, total, wins, losses,
    share: shareTeam > 0 ? Math.round(sharePts / shareTeam * 1000) / 10 : null,
    mates,
  }
}

/** 화면당 캐시 읽기 1회 — 기록·경기·선수 정보가 바뀌면 태그로 비워진다 */
export function getSoloProfile(leagueId: string, playerId: string): Promise<SoloProfile | null> {
  return unstable_cache(
    () => build(leagueId, playerId),
    ['solo-profile-v1', leagueId, playerId],
    { revalidate: 3600, tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`] },
  )()
}
