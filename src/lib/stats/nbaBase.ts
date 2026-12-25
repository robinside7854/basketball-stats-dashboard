// 「닮은 NBA 선수」 비교 재료 — 시즌 누적 한 벌(2026-12-25 운영진: 분기를 바꿀 때마다 닮은 선수가 달라져 시즌 누적으로).
//   카드의 다른 숫자는 고른 분기를 따르지만 이것만 그 해 전체 기록이다(리캡의 닮은꼴과 같은 기간·같은 모집단).
import { buildHexRadar, toHexInput } from './hexRadar'
import { leagueMinRounds, STATS_MIN_ROUND_RATIO } from './eligibility'
import { NBA_PINS } from './nbaPins'
import type { PlayerStat } from '@/types/league'

export type NbaBase = { year: number; axes: (number | null)[]; shots: number[]; /** 운영진이 정한 1위 */ pin?: string }
/** 출전일이 모자란 선수에게 보일 안내(2026-12-25 운영진 — 빈칸 대신 「N일 더 나오면」으로 참가를 권한다)
 *   open = 올해 안에 채울 수 있음 · missed = 그 해는 끝남(또는 남은 경기일로는 못 채움) · next = 새 시즌 초반(지난 시즌도 미달) */
export type NbaLock = { kind: 'open' | 'missed' | 'next'; year: number; gp: number; need: number; more: number; nextYear: number; nextNeed: number }
export type NbaBaseBundle = { year: number; byId: Record<string, Omit<NbaBase, 'year'>>
  /** 기준 미달 선수의 출전일 — cur = 보고 있는 해(새 시즌 초반이면 새 시즌) */
  short: { year: number; total: number; min: number; gp: Record<string, number> } }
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
    if (radar.qualified) byId[p.player_id] = { axes: radar.axes.map(a => a.value), shots: [p.lu_a, p.ds_a, p.md_a, p.fg3a], ...(NBA_PINS[p.player_id] ? { pin: NBA_PINS[p.player_id] } : {}) }
  })
  const gp: Record<string, number> = {}
  for (const p of [...(prev?.players ?? []), ...cur.players]) if (!byId[p.player_id]) gp[p.player_id] = 0
  for (const p of cur.players) if (!byId[p.player_id]) gp[p.player_id] = p.gp
  return { year: picked, byId, short: { year, total: cur.total_rounds ?? 0, min: leagueMinRounds(cur.total_rounds ?? 0, cur.players), gp } }
}

/** 새 시즌이 열리는 날(경기일 10일)까지 나와야 하는 날 수 */
const NEXT_NEED = Math.ceil(NBA_MIN_SEASON_ROUNDS * STATS_MIN_ROUND_RATIO)

/** 앞으로 빠짐없이 나올 때 기준을 채우는 날 수 — 경기일이 늘면 기준(30%)도 같이 늘어나므로 하루씩 세어 본다 */
export function daysToQualify(gp: number, total: number): number {
  let n = 0
  while (gp + n < Math.max(1, Math.ceil((total + n) * STATS_MIN_ROUND_RATIO))) n++
  return n
}

/** today = KST 날짜(YYYY-MM-DD). 게스트·기록 없는 선수·이미 자격이 있는 선수는 null */
export function nbaLockOf(b: NbaBaseBundle, pid: string, today: string): NbaLock | null {
  const gp = b.short.gp[pid]
  if (gp == null) return null
  const { year, total, min } = b.short
  const base = { year, gp, nextYear: Math.max(year + 1, Number(today.slice(0, 4))), nextNeed: NEXT_NEED }
  // 새 시즌 초반 — 지난 시즌 기준도 못 채운 사람은 새 시즌 3일부터
  if (b.year !== year) return { ...base, kind: 'next', need: NEXT_NEED, more: Math.max(0, NEXT_NEED - gp) }
  const more = daysToQualify(gp, total)
  // 남은 주 수로 어림 — 못 채울 약속은 하지 않는다
  const weeksLeft = Math.floor((Date.parse(`${year}-12-31`) - Date.parse(today)) / (7 * 86_400_000))
  if (more <= weeksLeft) return { ...base, kind: 'open', need: gp + more, more }
  return { ...base, kind: 'missed', need: min, more: Math.max(1, min - gp) }
}
