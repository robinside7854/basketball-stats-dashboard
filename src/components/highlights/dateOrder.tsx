'use client'
// 여러 날짜가 섞인 하이라이트 목록의 날짜 순서 (2026-12-14 운영진 「옛날 것부터 최신까지도 보고 싶다」).
//   · 최신순(기본) = 서버가 준 순서 그대로(최근 날 먼저) · 오래된순 = 날짜 묶음만 뒤집는다.
//   · 하루 안 순서(그날 첫 장면 → 마지막, lib/highlights/order.ts)는 어느 쪽이든 그대로.
//   · 주소 `order=asc` 로 공유되고, 이 기기에 기억한다(localStorage — 공유 링크·클립 번호가 있으면 주소가 먼저).
import { useEffect, useState } from 'react'
import { SegBoard } from '@/components/league/ui/SegBoard'

export type DateOrder = 'desc' | 'asc'
const KEY = 'hl:dateOrder'

export function orderParam(sp: URLSearchParams | { get(k: string): string | null }): DateOrder {
  return sp.get('order') === 'asc' ? 'asc' : 'desc'
}

export function orderClipsByDate<T extends { game_date?: string | null }>(clips: T[], order: DateOrder): T[] {
  if (order === 'desc') return clips
  const groups: { key: string; items: T[] }[] = []
  for (const c of clips) {
    const key = c.game_date ?? ''
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(c)
    else groups.push({ key, items: [c] })
  }
  // 같은 날짜가 떨어져 있어도 붙도록 날짜로 묶은 뒤 오래된 날부터(정렬은 안정적이라 하루 안 순서는 그대로)
  return groups.sort((a, b) => a.key.localeCompare(b.key)).flatMap(g => g.items)
}

/** 날짜가 둘 이상 섞였는지 */
export function spansDays(clips: { game_date?: string | null }[]): boolean {
  const first = clips[0]?.game_date
  return clips.some(c => c.game_date !== first)
}

export function readStoredOrder(): DateOrder | null {
  try { return localStorage.getItem(KEY) === 'asc' ? 'asc' : null } catch { return null }
}
export function storeOrder(o: DateOrder) {
  try { if (o === 'asc') localStorage.setItem(KEY, 'asc'); else localStorage.removeItem(KEY) } catch { /* 저장 못 해도 화면은 그대로 */ }
}

/** 주소에 순서·클립 번호·공유 클립이 없을 때만 이 기기에 기억한 순서를 마운트 뒤 한 번 적용 */
export function useStoredOrder(sp: { get(k: string): string | null }, apply: (o: DateOrder) => void) {
  useEffect(() => {
    if (sp.get('order') || sp.get('clip') || sp.get('e')) return
    if (readStoredOrder() === 'asc') apply('asc')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 마운트 때 한 번만
  }, [])
}

export function DateOrderToggle({ order, onChange, className = '' }: { order: DateOrder; onChange: (o: DateOrder) => void; className?: string }) {
  return (
    <div className={`flex items-center justify-end gap-8px ${className}`}>
      <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>날짜</span>
      <SegBoard<DateOrder> size="sm" ariaLabel="날짜 순서"
        items={[{ key: 'desc', label: '최신순' }, { key: 'asc', label: '오래된순' }]}
        value={order} onChange={o => { storeOrder(o); onChange(o) }} />
    </div>
  )
}

/** 날짜 카드 목록용 — 기억한 순서를 마운트 뒤 읽는다 */
export function useDayListOrder(): [DateOrder, (o: DateOrder) => void] {
  const [order, setOrder] = useState<DateOrder>('desc')
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장소는 마운트 뒤에만 읽을 수 있다
    if (readStoredOrder() === 'asc') setOrder('asc')
  }, [])
  return [order, setOrder]
}
