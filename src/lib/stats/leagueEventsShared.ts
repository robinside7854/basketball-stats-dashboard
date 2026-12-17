// 리그 경기 기록 한 번 읽기 — 같은 시각에 여러 집계가 같이 읽을 때 나눠 쓴다 (2026-12-06 운영진 「선수 카드 대기가 길다」).
//
// 선수 카드 묶음 캐시가 비면 시즌 스탯(기간마다) · 이벤트 색인 · 하루 집계 · 연속 기록 · 슛 존 평균이
//   **각자** 리그 경기 기록(약 2만 5천 줄)을 처음부터 읽었다 — 다섯~일곱 번, 그중 둘은 한 쪽씩 차례로(왕복 25번).
//   그래서 빈 캐시에서 카드가 10~14초 걸렸다(계산 CPU 는 1초 안팎 — DB 를 기다린 시간).
//
// 이 함수는 리그의 경기 기록 전부(모든 칸)를 **한 번** 읽고, 같은 시각에 들어온 다른 집계가 그 결과를 같이 쓴다.
//   각 집계는 받은 줄을 자기 경기 목록·조건으로 거른다(순서 = id 순 그대로).
//   ⚠ 결과를 오래 들고 있지 않는다 — 읽기가 끝나고 몇 초 뒤 버린다. 기록을 고친 뒤 다시 계산할 때 옛 기록을 쓰지 않게.
//   ⚠ 실패하면 바로 버리고 던진다 — 중간에 끊긴 기록으로 집계하면 뒷경기가 통째로 빠진 채 캐시된다.

import { createClient } from '@/lib/supabase/admin'
import { fetchAllPaged } from '@/lib/supabase/paged'

export type LeagueEventRow = {
  id: number | string
  league_player_id: string | null
  related_player_id: string | null
  team_id: string | null
  type: string
  result: string | null
  points: number | null
  league_game_id: string
  video_timestamp: number | null
  quarter: number | null
  /** 턴오버 종류(152) — pass·catch·dribble·violation·offensive_foul */
  tov_kind?: string | null
}

const KEEP_MS = 5_000
const shared = new Map<string, Promise<LeagueEventRow[]>>()

/** 이 리그 경기의 기록 전부(id 순). 같은 시각 같은 리그 요청은 한 번만 읽는다. */
export function loadLeagueEvents(leagueId: string): Promise<LeagueEventRow[]> {
  const hit = shared.get(leagueId)
  if (hit) return hit
  const sb = createClient()
  const p = fetchAllPaged<LeagueEventRow & { league_games?: unknown }>((from, to) => sb
    .from('league_game_events')
    .select('id, league_player_id, related_player_id, team_id, type, result, points, league_game_id, video_timestamp, quarter, tov_kind, league_games!inner(league_id)')
    .eq('league_games.league_id', leagueId)
    // ⚠ 정렬 없이 나눠 읽으면 페이지 사이에서 줄이 빠지거나 겹친다
    .order('id', { ascending: true })
    .range(from, to))
    .then(rows => { for (const r of rows) delete r.league_games; return rows as LeagueEventRow[] })
  shared.set(leagueId, p)
  p.then(
    () => { setTimeout(() => { if (shared.get(leagueId) === p) shared.delete(leagueId) }, KEEP_MS) },
    () => { if (shared.get(leagueId) === p) shared.delete(leagueId) },
  )
  return p
}

/** 경기 목록으로 거른 기록 — 읽은 순서(id 순) 그대로 */
export async function loadLeagueEventsFor(leagueId: string, gameIds: Iterable<string>): Promise<LeagueEventRow[]> {
  const ids = gameIds instanceof Set ? gameIds as Set<string> : new Set(gameIds)
  const rows = await loadLeagueEvents(leagueId)
  return rows.filter(r => ids.has(r.league_game_id))
}
