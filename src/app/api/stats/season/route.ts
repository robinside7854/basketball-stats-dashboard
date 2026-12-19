import { createClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'
import { calculateBoxScore, calculateTeamTotals, calculateQuarterPoints } from '@/lib/stats/calculator'
import type { PlayerBoxScore, GameEvent, PlayerMinutes } from '@/types/database'
import { roundSequence } from '@/lib/tournament/rounds'

export async function GET(req: Request) {
  const supabase = createClient()
  const { searchParams } = new URL(req.url)
  const tournamentId = searchParams.get('tournamentId')
  const team = searchParams.get('team')

  // 팀을 알면 그 팀 대회의 경기만 읽는다(2026-12-19) — 종전엔 「전체 경기」에 다른 팀(청년부·장년부) 경기까지 섞여
  //   기록된 경기 수(total_games)가 부풀고 경기별 요약에 빈 경기가 끼었다.
  let teamId: string | null = null
  if (team) {
    const { getTeamId } = await import('@/lib/supabase/get-team-id')
    const org = new URL(req.url).searchParams.get('org') ?? 'paranalgae'
    teamId = await getTeamId(org, team)
  }
  let gamesQuery = supabase.from('games').select('id, date, opponent, our_score, opponent_score, round')
  if (tournamentId) gamesQuery = gamesQuery.eq('tournament_id', tournamentId)
  else if (teamId) {
    const { data: ts } = await supabase.from('tournaments').select('id').eq('team_id', teamId)
    const tIds = (ts ?? []).map(t => t.id)
    if (tIds.length === 0) return NextResponse.json({ players: [], teamTotals: {}, total_games: 0, game_summaries: [] })
    gamesQuery = gamesQuery.in('tournament_id', tIds)
  }
  const { data: games, error: gamesError } = await gamesQuery.order('date', { ascending: true })
  if (gamesError) return NextResponse.json({ error: gamesError.message }, { status: 500 })

  const gameIds = games.map((g) => g.id)
  if (gameIds.length === 0) return NextResponse.json({ players: [], teamTotals: {}, total_games: 0, game_summaries: [] })

  // 게임별 개별 조회로 Supabase max_rows(1000) 우회
  let playersQuery = supabase.from('players').select('*').eq('is_active', true).order('number')
  if (teamId) playersQuery = playersQuery.eq('team_id', teamId)
  const [playersRes, ...gameResults] = await Promise.all([
    playersQuery,
    ...gameIds.map(gid => Promise.all([
      supabase.from('game_events').select('*').eq('game_id', gid),
      supabase.from('player_minutes').select('*').eq('game_id', gid),
    ]))
  ])

  if (playersRes.error) return NextResponse.json({ error: 'Failed to fetch players' }, { status: 500 })

  const allEvents: GameEvent[] = []
  const allMinutes: PlayerMinutes[] = []
  for (const [evRes, minRes] of gameResults as Array<[{ data: GameEvent[] | null }, { data: PlayerMinutes[] | null }]>) {
    if (evRes.data) allEvents.push(...evRes.data)
    if (minRes.data) allMinutes.push(...minRes.data)
  }

  const boxScores = calculateBoxScore(allEvents, allMinutes, playersRes.data)
  const teamTotals = calculateTeamTotals(boxScores)

  // 실제 기록된 경기 수 (player_minutes 존재하는 게임만)
  const recordedGameIds = new Set(allMinutes.map(m => m.game_id))
  const totalGames = recordedGameIds.size

  // 어시스트 유형별 집계 (뱃지용)
  const ast3ptsMap: Record<string, number> = {}
  const astPaintMap: Record<string, number> = {}
  for (const e of allEvents) {
    if (e.type === 'shot_3p' && e.result === 'made' && e.related_player_id) {
      ast3ptsMap[e.related_player_id] = (ast3ptsMap[e.related_player_id] ?? 0) + 1
    }
    if ((e.type === 'shot_post' || e.type === 'shot_layup') && e.result === 'made' && e.related_player_id) {
      astPaintMap[e.related_player_id] = (astPaintMap[e.related_player_id] ?? 0) + 1
    }
  }

  // 리더보드용 재료(2026-12-19 — 미라클 리더보드처럼): 사진·포지션 · 슛 종류(레이업·골밑·미들) · 더블더블·트리플더블 경기 수
  const playerInfo = new Map((playersRes.data as { id: string; photo_url?: string | null; position?: string | null }[])
    .map(p => [p.id, { photo_url: p.photo_url ?? null, position: p.position ?? null }]))
  const shotMap: Record<string, { lu_m: number; lu_a: number; ds_m: number; ds_a: number; md_m: number; md_a: number }> = {}
  for (const e of allEvents) {
    if (!e.player_id || !playerInfo.has(e.player_id)) continue
    const k = e.type === 'shot_layup' ? 'lu' : e.type === 'shot_post' ? 'ds' : e.type === 'shot_2p_mid' ? 'md' : null
    if (!k) continue
    const r = (shotMap[e.player_id] ??= { lu_m: 0, lu_a: 0, ds_m: 0, ds_a: 0, md_m: 0, md_a: 0 })
    r[`${k}_a`]++
    if (e.result === 'made') r[`${k}_m`]++
  }
  // 경기마다 선수 한 줄 — 더블더블(트리플더블인 경기는 빼고)·트리플더블 경기 수. 아래 경기별 요약도 같은 값을 쓴다.
  const eventsByGame = new Map<string, GameEvent[]>()
  for (const e of allEvents) { const a = eventsByGame.get(e.game_id); if (a) a.push(e); else eventsByGame.set(e.game_id, [e]) }
  const minutesByGame = new Map<string, PlayerMinutes[]>()
  for (const m of allMinutes) { const a = minutesByGame.get(m.game_id); if (a) a.push(m); else minutesByGame.set(m.game_id, [m]) }
  const gameBox = new Map<string, PlayerBoxScore[]>()
  const dd2: Record<string, number> = {}, td3: Record<string, number> = {}
  for (const gid of recordedGameIds) {
    const rows = calculateBoxScore(eventsByGame.get(gid) ?? [], minutesByGame.get(gid) ?? [], playersRes.data)
    gameBox.set(gid, rows)
    for (const r of rows) {
      if (r.triple_double) td3[r.player_id] = (td3[r.player_id] ?? 0) + 1
      else if (r.double_double) dd2[r.player_id] = (dd2[r.player_id] ?? 0) + 1
    }
  }

  // 선수별 실제 출전 경기 수 (player_minutes 기준)
  const withAverages = boxScores.map((s: PlayerBoxScore) => {
    const playerGames = new Set(
      allMinutes.filter(m => m.player_id === s.player_id).map(m => m.game_id)
    ).size
    return {
      ...s,
      pts_avg: playerGames > 0 ? Math.round((s.pts / playerGames) * 10) / 10 : 0,
      reb_avg: playerGames > 0 ? Math.round((s.reb / playerGames) * 10) / 10 : 0,
      ast_avg: playerGames > 0 ? Math.round((s.ast / playerGames) * 10) / 10 : 0,
      games_played: playerGames,
      ast3pts: ast3ptsMap[s.player_id] ?? 0,
      astPaint: astPaintMap[s.player_id] ?? 0,
      photo_url: playerInfo.get(s.player_id)?.photo_url ?? null,
      position: playerInfo.get(s.player_id)?.position ?? null,
      ...(shotMap[s.player_id] ?? { lu_m: 0, lu_a: 0, ds_m: 0, ds_a: 0, md_m: 0, md_a: 0 }),
      dd2: dd2[s.player_id] ?? 0,
      td3: td3[s.player_id] ?? 0,
    }
  })

  // 상대별 팀 스탯 요약 (기록된 경기만)
  const game_summaries = games
    .filter(g => recordedGameIds.has(g.id))
    .map(g => {
      const gameEvents = eventsByGame.get(g.id) ?? []
      const gameBoxScores = gameBox.get(g.id) ?? []
      const totals = calculateTeamTotals(gameBoxScores)
      const qPts = calculateQuarterPoints(gameEvents)
      const teamQPts: Record<number, number> = {}
      Object.values(qPts).forEach((qmap) => {
        Object.entries(qmap).forEach(([q, p]) => {
          teamQPts[Number(q)] = (teamQPts[Number(q)] || 0) + p
        })
      })
      return {
        game_id: g.id,
        date: g.date,
        opponent: g.opponent,
        our_score: g.our_score,
        opponent_score: g.opponent_score,
        round: g.round ?? null,
        totals,
        team_quarter_pts: teamQPts,
      }
    })
    // 날짜만으로는 같은 날 경기의 순서가 정해지지 않는다 — 라운드 진행 순서로 2차 정렬한다.
    .sort((a, b) => a.date.localeCompare(b.date) || roundSequence(a.round) - roundSequence(b.round))

  // ── 팀 슛 zone 집계 ──────────────────────────────────────
  const PAINT_AUTO = new Set(['shot_layup', 'shot_post'])
  const SHOT_TYPES = new Set(['shot_3p', 'shot_2p_mid', 'shot_layup', 'shot_post'])
  const ALL_ZONES = [
    'paint',
    'mid_baseline_l', 'mid_elbow_l', 'mid_top', 'mid_elbow_r', 'mid_baseline_r',
    '3p_corner_l', '3p_wing_l', '3p_top', '3p_wing_r', '3p_corner_r',
  ] as const
  const teamZoneAgg: Record<string, { made: number; attempted: number }> = {}
  for (const z of ALL_ZONES) teamZoneAgg[z] = { made: 0, attempted: 0 }
  let teamZoneUntagged = 0
  // 팀 선수 ID 집합 (필터링이 적용된 경우)
  const teamPlayerIds = new Set(playersRes.data.map(p => p.id))
  for (const e of allEvents) {
    if (!SHOT_TYPES.has(e.type)) continue
    if (!e.player_id || !teamPlayerIds.has(e.player_id)) continue
    let zone = (e as { shot_zone?: string | null }).shot_zone ?? null
    if (!zone && PAINT_AUTO.has(e.type)) zone = 'paint'
    if (!zone) { teamZoneUntagged++; continue }
    if (!teamZoneAgg[zone]) continue
    teamZoneAgg[zone].attempted++
    if (e.result === 'made') teamZoneAgg[zone].made++
  }
  const teamShotZones = Object.fromEntries(
    Object.entries(teamZoneAgg).map(([k, v]) => [k, {
      ...v,
      pct: v.attempted > 0 ? Math.round((v.made / v.attempted) * 1000) / 10 : 0,
    }])
  )
  const teamZonedTotal = Object.values(teamZoneAgg).reduce((s, v) => s + v.attempted, 0)

  return NextResponse.json({
    players: withAverages, teamTotals, total_games: totalGames, game_summaries,
    teamShotZones, teamZonedTotal, teamZoneUntagged,
  })
}
