// 어워즈 시즌 탭 — 「하루 최다」 기록 (2026-12-12 운영진).
//   · 하루(경기일) 합계 기준 — 그날 여러 경기를 뛰면 더한다. 재료 = computePerDayStats(친선 제외 · 외부 팀 제외 ·
//     득점은 scorePoints+isPlusOneFor) — 연속 기록·마일스톤과 같은 하루 집계.
//   · 부문 = 득점 · 리바운드 · 어시스트 · 스틸 · 블록 · 3점슛 성공. 부문마다 3위까지(값이 같으면 공동 · 같은 선수가
//     여러 날 들어갈 수 있다 — 「그날」 기록이라서). 게스트 제외(eligible 로 거른다).
//   ⚠ 화면에서 다시 세지 말 것 — 여기 한 곳.
import { unstable_cache } from 'next/cache'
import { createClient } from '@/lib/supabase/admin'
import { computePerDayStats, type PerDayStats } from './perDayStats'
import { loadPeriodStats } from './playerTotals'
import type { LeagueStatsResult } from './leagueStats'

export type DayBestEntry = { player_id: string; date: string; value: number; rank: number }
export type DayBest = { key: string; title: string; unit: string; entries: DayBestEntry[] }

const DEFS: Array<{ key: keyof PerDayStats; title: string; unit: string }> = [
  { key: 'pts', title: '하루 최다 득점', unit: '점' },
  { key: 'reb', title: '하루 최다 리바운드', unit: '개' },
  { key: 'ast', title: '하루 최다 어시스트', unit: '개' },
  { key: 'stl', title: '하루 최다 스틸', unit: '개' },
  { key: 'blk', title: '하루 최다 블록', unit: '개' },
  { key: 'fg3m', title: '하루 최다 3점슛 성공', unit: '개' },
]

/** 선수 → 날짜 → 그날 합계 에서 부문별 상위 (순수). 값 내림차순 · 같으면 이른 날 먼저 · 같은 값은 공동 순위 */
export function pickDayBests(
  days: Record<string, Record<string, Partial<PerDayStats>>>,
  from: string, to: string,
  eligible: ReadonlySet<string>,
  limit = 3,
): DayBest[] {
  return DEFS.map(d => {
    const all: Array<{ player_id: string; date: string; value: number }> = []
    for (const [pid, byDate] of Object.entries(days)) {
      if (!eligible.has(pid)) continue
      for (const [date, st] of Object.entries(byDate)) {
        if (date < from || date > to) continue
        const v = Number(st[d.key] ?? 0)
        if (v > 0) all.push({ player_id: pid, date, value: v })
      }
    }
    all.sort((a, b) => b.value - a.value || a.date.localeCompare(b.date))
    const entries: DayBestEntry[] = []
    for (let i = 0; i < all.length; i++) {
      const rank = i > 0 && all[i].value === all[i - 1].value ? entries[i - 1].rank : i + 1
      if (rank > limit) break
      entries.push({ ...all[i], rank })
    }
    return { key: d.key, title: d.title, unit: d.unit, entries }
  })
}

/** 분기 어워즈 묶음 — 그 분기 스탯 + 그 분기 안 하루 최다를 캐시 **1회**로(2026-12-18 운영진 — 하루 최다를 분기 아래로) */
export function getCachedRangeAwards(leagueId: string, from: string, to: string): Promise<{ stats: LeagueStatsResult; bests: DayBest[] }> {
  return unstable_cache(
    async () => {
      const [stats, perDay] = await Promise.all([
        loadPeriodStats(leagueId, { from, to }),
        computePerDayStats(createClient(), leagueId),
      ])
      const days: Record<string, Record<string, PerDayStats>> = {}
      for (const [p, byDate] of perDay.dayStats) days[p] = Object.fromEntries(byDate)
      const eligible = new Set((stats.players ?? []).map(p => p.player_id))
      return { stats, bests: pickDayBests(days, from, to, eligible) }
    },
    ['awards-range-v1', leagueId, from, to],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`], revalidate: 3600 },
  )()
}

// ── 커리어 하이 갱신(2026-12-26 운영진 — 일별 박스스코어 맨 위) ──
//   그날 하루 합계가 그 선수의 지난 모든 경기일 최고보다 크면 「커리어 하이」. 같으면 아님.
//   첫 출전처럼 비교할 날이 적으면 의미가 없어 지난 경기일 3일 이상인 선수만. 부문은 하루 최다와 같은 여섯.
export type CareerHigh = { player_id: string; key: string; title: string; value: number; prev: number }
const CH_TITLE: Record<string, string> = { pts: '득점', reb: '리바운드', ast: '어시스트', stl: '스틸', blk: '블록', fg3m: '3점슛' }

export function pickCareerHighs(days: Record<string, Record<string, Partial<PerDayStats>>>, date: string): CareerHigh[] {
  const out: CareerHigh[] = []
  for (const [pid, byDate] of Object.entries(days)) {
    const today = byDate[date]
    if (!today) continue
    const before = Object.entries(byDate).filter(([d]) => d < date)
    if (before.length < 3) continue
    for (const d of DEFS) {
      const v = Number(today[d.key] ?? 0)
      const prev = Math.max(0, ...before.map(([, s]) => Number(s[d.key] ?? 0)))
      if (v > 0 && v > prev) out.push({ player_id: pid, key: d.key, title: CH_TITLE[d.key], value: v, prev })
    }
  }
  return out
}

export function getCachedCareerHighs(leagueId: string, date: string): Promise<CareerHigh[]> {
  return unstable_cache(
    async () => {
      const perDay = await computePerDayStats(createClient(), leagueId)
      const days: Record<string, Record<string, PerDayStats>> = {}
      for (const [p, byDate] of perDay.dayStats) days[p] = Object.fromEntries(byDate)
      return pickCareerHighs(days, date)
    },
    ['career-highs-v1', leagueId, date],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`], revalidate: 3600 },
  )()
}
