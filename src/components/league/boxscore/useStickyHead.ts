'use client'

import { useEffect, type RefObject } from 'react'

/**
 * 표 머리 줄을 화면 위에 붙여 둔다(2026-12-19 운영진 「스크롤을 내려도 헤더 고정」).
 *
 * CSS sticky 를 못 쓰는 이유: 폰 표는 옆으로 미는 칸(overflow-x-auto) 안에 있어 세로 sticky 가
 * 그 칸 기준이 되고, PC 표는 둥근 모서리용 overflow-hidden 이 같은 일을 한다.
 * 그래서 스크롤마다 머리 칸을 아래로 옮긴다(transform) — 칸 폭·옆 밀기는 그대로 맞는다.
 *
 * 표 안 `tr[data-sticky-head]` 마다 그 줄이 든 묶음(thead 면 표 전체 · tbody 면 그 tbody) 안에서만 따라온다.
 * 위 기준 = 리그 머리 줄(`[data-mm-topbar]`)의 아래 끝(없거나 숨으면 0).
 */
export function useStickyHead(tableRef: RefObject<HTMLTableElement | null>) {
  useEffect(() => {
    const table = tableRef.current
    if (!table) return
    let raf = 0
    const run = () => {
      raf = 0
      const bar = document.querySelector('[data-mm-topbar]') as HTMLElement | null
      const top = bar && bar.offsetParent !== null ? Math.max(0, bar.getBoundingClientRect().bottom) : 0
      table.querySelectorAll<HTMLTableRowElement>('tr[data-sticky-head]').forEach(row => {
        const sec = row.parentElement?.tagName === 'THEAD' ? table : row.parentElement
        if (!sec) return
        const r = sec.getBoundingClientRect()
        const h = row.offsetHeight
        const y = Math.round(Math.max(0, Math.min(top - r.top, r.height - h)))
        const v = y > 0 ? `translateY(${y}px)` : ''
        for (const cell of Array.from(row.cells)) {
          if (cell.style.transform !== v) cell.style.transform = v
          cell.style.boxShadow = y > 0 ? '0 1px 0 var(--mm-rule)' : ''
        }
      })
    }
    const ask = () => { if (!raf) raf = requestAnimationFrame(run) }
    window.addEventListener('scroll', ask, { passive: true })
    window.addEventListener('resize', ask)
    const ro = new ResizeObserver(ask)
    ro.observe(table)
    ask()
    return () => {
      window.removeEventListener('scroll', ask)
      window.removeEventListener('resize', ask)
      ro.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [tableRef])
}
