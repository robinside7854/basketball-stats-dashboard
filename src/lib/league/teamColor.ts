// 팀 색 = 유니폼 색 (2026-12-04 운영진 「팀 색이란 개념은 유니폼 색 외엔 쓰지 않는다」)
//
// 동호회가 고르던 팀 상징색(league_teams.color · 분기 override color)은 화면에 더는 나가지 않는다.
// API 가 내려주는 팀 `color` 는 전부 이 파일을 거친다:
//   · 그 경기(날짜)의 달 유니폼 색 — `league_team_month_uniforms`
//   · 여러 달(분기)을 덮는 화면은 그 기간 마지막 달(지정된 달 중 가장 늦은 달)
//   · 지정이 없으면 중립색(남색·회색·나무색 …, 팀 순서대로)
// ⚠ 색을 화면·라우트에서 다시 정하지 말 것 — 두 벌이 되면 화면마다 팀 색이 갈린다.
import type { SupabaseClient } from '@supabase/supabase-js'

export const UNIFORM_HEX: Record<string, string> = { yellow: '#f5c400', white: '#ffffff', black: '#151515' }

/** 유니폼이 정해지지 않은 팀의 중립색 — 팀 순서대로 돌려 쓴다 */
export const NEUTRAL_TEAM_HEX = ['#2b3d66', '#8a8f98', '#b07a45', '#5b6b7f', '#7a5c3e', '#c9b79c']

export interface TeamColorFns {
  /** 그 날짜(YYYY-MM-DD) 달의 유니폼 색 → 없으면 중립색 */
  forDate(teamId: string | null | undefined, date: string | null | undefined): string
  /** 그 분기의 마지막 지정 달 유니폼 색 → 없으면 중립색 */
  forQuarter(teamId: string | null | undefined, quarterId: string | null | undefined): string
  /** 기간 [from, to] 의 마지막 지정 달 유니폼 색(둘 다 없으면 오늘까지 전체) → 없으면 중립색 */
  forRange(teamId: string | null | undefined, from?: string | null, to?: string | null): string
}

type UniformRow = { team_id: string; month: string; uniform: string }
type QuarterRow = { id: string; start_date: string | null; end_date: string | null }
type TeamRow = { id: string; name?: string | null }

/** 순수 함수 — 시험·재사용용 */
export function makeTeamColorFns(teams: TeamRow[], uniforms: UniformRow[], quarters: QuarterRow[]): TeamColorFns {
  const order = new Map<string, number>()
  ;[...teams]
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ko'))
    .forEach((t, i) => order.set(t.id, i))
  // team_id → [month, hex] (달 오름차순)
  const byTeam = new Map<string, Array<[string, string]>>()
  for (const r of uniforms) {
    const hex = UNIFORM_HEX[r.uniform]
    if (!hex) continue
    const arr = byTeam.get(r.team_id) ?? []
    arr.push([String(r.month).slice(0, 7), hex])
    byTeam.set(r.team_id, arr)
  }
  for (const arr of byTeam.values()) arr.sort((a, b) => a[0].localeCompare(b[0]))
  const qMap = new Map(quarters.map(q => [q.id, q]))

  const neutral = (teamId: string) => NEUTRAL_TEAM_HEX[(order.get(teamId) ?? 0) % NEUTRAL_TEAM_HEX.length]
  const lastIn = (teamId: string, from: string | null, to: string | null): string | null => {
    const arr = byTeam.get(teamId)
    if (!arr) return null
    const lo = from ? from.slice(0, 7) : null
    const hi = to ? to.slice(0, 7) : null
    for (let i = arr.length - 1; i >= 0; i--) {
      const m = arr[i][0]
      if (hi && m > hi) continue
      if (lo && m < lo) break
      return arr[i][1]
    }
    return null
  }
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)

  return {
    forDate(teamId, date) {
      if (!teamId) return NEUTRAL_TEAM_HEX[0]
      if (!date) return lastIn(teamId, null, today) ?? neutral(teamId)
      const m = date.slice(0, 7)
      const hit = byTeam.get(teamId)?.find(([mm]) => mm === m)
      return hit?.[1] ?? neutral(teamId)
    },
    forQuarter(teamId, quarterId) {
      if (!teamId) return NEUTRAL_TEAM_HEX[0]
      const q = quarterId ? qMap.get(quarterId) : undefined
      if (!q) return lastIn(teamId, null, today) ?? neutral(teamId)
      const end = q.end_date && q.end_date < today ? q.end_date : today
      return lastIn(teamId, q.start_date, end) ?? lastIn(teamId, q.start_date, q.end_date) ?? neutral(teamId)
    },
    forRange(teamId, from, to) {
      if (!teamId) return NEUTRAL_TEAM_HEX[0]
      return lastIn(teamId, from ?? null, to ?? today) ?? neutral(teamId)
    },
  }
}

/** 리그(묶음) 하나의 팀 색 함수. 표가 없거나 실패하면 중립색만 쓴다. */
export async function loadTeamColors(sb: SupabaseClient, leagueId: string): Promise<TeamColorFns> {
  const [{ data: teams }, { data: uni }, { data: qs }] = await Promise.all([
    sb.from('league_teams').select('id, name').eq('league_id', leagueId).is('exhibition_date', null),
    sb.from('league_team_month_uniforms').select('team_id, month, uniform').eq('league_id', leagueId),
    sb.from('league_quarters').select('id, start_date, end_date').eq('league_id', leagueId),
  ])
  return makeTeamColorFns((teams ?? []) as TeamRow[], (uni ?? []) as UniformRow[], (qs ?? []) as QuarterRow[])
}
