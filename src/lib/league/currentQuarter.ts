// 홈의 "지금 분기" 판정 — 순위표·리그 리더·최근 라운드가 **같은 분기**를 보게 한다 (2026-10-10).
//
// 배경: 4분기(10월)로 넘어가면서 홈 리더보드가 시즌 누적 그대로였고, 순위표는 `is_current` 하나에
//   기대고 있어 그 깃발을 늦게 옮기면 3분기 순위가 계속 떠 있었다.
//
// 고르는 순서
//   1. **오늘이 기간(start_date~end_date) 안에 드는 분기** — 운영자가 깃발을 안 옮겨도 날짜로 넘어간다
//   2. `is_current=true` 분기
//   3. 가장 최근 분기(year, quarter 내림차순)
//   대회(kind='tournament') 행은 분기가 아니므로 뺀다.
//
// 그 분기의 경기를 고를 때도 **기간이 있으면 날짜로** 고른다(`gameDateRange`).
//   경기의 quarter_id 는 기록 화면을 열 때 뒤늦게 채워지고, 4분기 행을 만들기 전에 기록한 경기는
//   `is_current`(=3분기)로 채워진다. 날짜는 틀릴 수가 없다.

import type { SupabaseClient } from '@supabase/supabase-js'

export interface CurrentQuarter {
  id: string
  year: number
  quarter: number
  /** `26.4Q` */
  label: string
  start_date: string | null
  end_date: string | null
}

type Row = {
  id: string; year: number; quarter: number; is_current: boolean | null
  start_date: string | null; end_date: string | null; kind?: string | null
}

/** 한국 시간 기준 오늘 `YYYY-MM-DD` — 서버(UTC)에서 토요일 오전 경기가 금요일로 읽히지 않게 */
function todayKst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
}

/**
 * 분기 목록에서 지금 분기를 고른다 — 서버(홈)·클라이언트(스탯·팀 탭·분기 컨텍스트) 공용.
 * 순서는 파일 머리 주석. 대회 행은 뺀다. 정렬 순서와 무관하게 동작한다.
 */
export function pickCurrentQuarter<T extends {
  year: number; quarter: number; is_current?: boolean | null
  start_date?: string | null; end_date?: string | null; kind?: string | null
}>(all: T[], today: string = todayKst()): T | null {
  const rows = all.filter(q => q.kind !== 'tournament')
    .sort((a, b) => b.year - a.year || b.quarter - a.quarter)
  if (rows.length === 0) return null
  return rows.find(q => q.start_date && q.end_date && q.start_date <= today && today <= q.end_date)
    ?? rows.find(q => q.is_current)
    ?? rows[0]
}

/**
 * 이미 시작한 분기만 — 고르기 칩에 쓴다 (2026-12-05 운영진 「27년 1분기 칩은 아직 보이면 안 된다」).
 * 올해 분기는 미리 자동으로 만들어지므로, 시작일이 오늘(KST) 뒤인 분기는 칩에서 뺀다.
 * 기간이 비어 있는 분기·지금 분기 깃발이 선 분기·`keepId`(이미 고른 분기)는 남긴다.
 */
export function startedQuarters<T extends { id: string; start_date?: string | null; is_current?: boolean | null }>(
  all: T[], keepId?: string | null, today: string = todayKst(),
): T[] {
  return all.filter(q => !q.start_date || q.start_date <= today || !!q.is_current || q.id === keepId)
}

/** 고르기 값 「2026 시즌 전체」 — `season:2026`. 분기 id·'all'(통산)과 같은 자리에 쓴다(2026-12-26 — 해가 둘 이상일 때). */
export const seasonKey = (year: number) => `season:${year}`
export function seasonOf(value: string | null | undefined): number | null {
  const m = /^season:(\d{4})$/.exec(value ?? '')
  return m ? Number(m[1]) : null
}

/**
 * 기록 화면이 처음 보여 줄 분기 — 새 분기에 아직 마감된 경기가 없으면(`empty`) 바로 앞 분기.
 * 1월 1일부터 첫 경기까지 리더보드·팀 탭·선수 카드가 텅 비는 것을 막는다(2026-12-26). 첫 경기가 마감되면 저절로 새 분기.
 */
export function pickStatsQuarter<T extends {
  id: string; year: number; quarter: number; is_current?: boolean | null
  start_date?: string | null; end_date?: string | null; kind?: string | null; empty?: boolean
}>(all: T[], today: string = todayKst()): T | null {
  const cur = pickCurrentQuarter(all, today)
  if (!cur?.empty) return cur
  const prev = all.filter(q => q.kind !== 'tournament' && (q.year < cur.year || (q.year === cur.year && q.quarter < cur.quarter)))
    .sort((a, b) => b.year - a.year || b.quarter - a.quarter)[0]
  return prev ?? cur
}

/** 끝난 분기인가 — 마지막 날이 지났거나, 남은 경기일 없이 마지막 경기까지 마감(`closed`, loadQuarters 가 붙인다) */
export function isQuarterOver(q: { end_date?: string | null; closed?: boolean }, today: string = todayKst()): boolean {
  return !!q.closed || (!!q.end_date && q.end_date < today)
}

/** 끝난 시즌인가 — 그 해 12월 31일이 지났거나 4분기가 끝남 */
export function isSeasonOver(year: number, all: { year: number; quarter: number; end_date?: string | null; closed?: boolean; kind?: string | null }[], today: string = todayKst()): boolean {
  if (year < Number(today.slice(0, 4))) return true
  const q4 = all.find(q => q.kind !== 'tournament' && q.year === year && q.quarter === 4)
  return !!q4 && isQuarterOver(q4, today)
}

/** `from`~`to` 안에서 그 요일의 마지막 날. 없으면 null */
export function lastWeekdayIn(from: string, to: string, weekday: number): string | null {
  const d = new Date(`${to}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - weekday + 7) % 7))
  const s = d.toISOString().slice(0, 10)
  return s >= from ? s : null
}

export async function loadCurrentQuarter(
  supabase: SupabaseClient,
  leagueId: string,
  /** 기준 날짜(YYYY-MM-DD) — 없으면 오늘(KST). 참가신청은 경기일을 넘긴다(2026-11-10 운영진). */
  onDate?: string,
): Promise<CurrentQuarter | null> {
  const { data } = await supabase
    .from('league_quarters')
    .select('id, year, quarter, is_current, start_date, end_date, kind')
    .eq('league_id', leagueId)
    .order('year', { ascending: false })
    .order('quarter', { ascending: false })
  const rows = ((data ?? []) as Row[]).filter(q => q.kind !== 'tournament')
  if (rows.length === 0) return null

  const pick = pickCurrentQuarter(rows, onDate)!

  return {
    id: pick.id,
    year: pick.year,
    quarter: pick.quarter,
    label: `${String(pick.year).slice(2)}.${pick.quarter}Q`,
    start_date: pick.start_date,
    end_date: pick.end_date,
  }
}

/** 기간이 둘 다 있으면 날짜 범위, 아니면 null(→ quarter_id 로 거른다). */
export function gameDateRange(q: CurrentQuarter): { from: string; to: string } | null {
  return q.start_date && q.end_date ? { from: q.start_date, to: q.end_date } : null
}
