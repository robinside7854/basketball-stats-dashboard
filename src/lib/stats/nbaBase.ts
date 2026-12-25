// 「닮은 NBA 선수」 비교 재료 — 시즌 누적 한 벌(2026-12-25 운영진: 분기를 바꿀 때마다 닮은 선수가 달라져 시즌 누적으로).
//   카드의 다른 숫자는 고른 분기를 따르지만 이것만 그 해 전체 기록이다(리캡의 닮은꼴과 같은 기간·같은 모집단).
import { buildHexRadar, toHexInput } from './hexRadar'
import { leagueMinRounds } from './eligibility'
import type { PlayerStat } from '@/types/league'

export type NbaBase = { year: number; axes: (number | null)[]; shots: number[] }
export type NbaBaseBundle = { year: number; byId: Record<string, Omit<NbaBase, 'year'>> }
type SeasonStats = { players: PlayerStat[]; total_rounds?: number }

/** 새 시즌이 이만큼(약 한 분기) 열리기 전에는 지난 시즌 기록으로 비교한다 */
export const NBA_MIN_SEASON_ROUNDS = 10

/** 올해가 아직 짧고 지난해가 충분히 쌓였으면 지난해. prevRounds = null 이면 지난해로 돌아가지 않는다(지난 시즌을 직접 고른 카드 등) */
export function pickNbaYear(year: number, rounds: number, prevRounds: number | null): number {
  return rounds < NBA_MIN_SEASON_ROUNDS && (prevRounds ?? 0) >= NBA_MIN_SEASON_ROUNDS ? year - 1 : year
}

/** 순위 자격을 채운 선수마다 6축 값 + 슛 시도 [레이업, 골밑, 미드, 3점] — 묶음 캐시에 담게 작게 */
export function buildNbaBase(year: number, cur: SeasonStats, prev: SeasonStats | null): NbaBaseBundle {
  const picked = pickNbaYear(year, cur.total_rounds ?? 0, prev ? prev.total_rounds ?? 0 : null)
  const stats = picked === year || !prev ? cur : prev
  const min = leagueMinRounds(stats.total_rounds ?? 0, stats.players)
  const pool = stats.players.filter(p => p.gp >= min)
  const inputs = pool.map(toHexInput)
  const byId: NbaBaseBundle['byId'] = {}
  pool.forEach((p, i) => {
    const radar = buildHexRadar(inputs, inputs[i])
    if (radar.qualified) byId[p.player_id] = { axes: radar.axes.map(a => a.value), shots: [p.lu_a, p.ds_a, p.md_a, p.fg3a] }
  })
  return { year: picked, byId }
}
