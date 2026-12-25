'use client'
// 재생 속도 고르기(2026-12-25 운영진) — 누르면 그 원에서 동그라미 셋(0.5 · 1.0 · 1.5)이 아래로 튀어나와 고른다.
//   전체화면 무대 밖으로는 못 나가므로(Fullscreen API) 포털 없이 단추에 매달고, 자리를 재서 화면 안으로 끌어온다.
import { useEffect, useRef, useState, type CSSProperties } from 'react'

export const RATES = [0.5, 1, 1.5]
const label = (r: number) => `${r.toFixed(1)}×`
const SIZE = 48, GAP = 8, EDGE = 8, W = RATES.length * SIZE + (RATES.length - 1) * GAP

export default function SpeedPicker({ rate, onRate, onOpen, dark = false, className, style }: {
  rate: number; onRate: (r: number) => void
  onOpen?: () => void
  /** 전체화면(검은 바탕) */
  dark?: boolean
  className: string; style: CSSProperties
}) {
  const root = useRef<HTMLSpanElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<{ x: number; y: number; cx: number; cy: number } | null>(null)
  const open = !!at

  const toggle = () => {
    if (open) { setAt(null); return }
    const b = btn.current?.getBoundingClientRect(); if (!b) return
    const left = Math.max(EDGE, Math.min(b.left + b.width / 2 - W / 2, window.innerWidth - W - EDGE))
    // 아래 자리가 모자라면(폰을 눕혔을 때) 위로
    const up = b.bottom + GAP + SIZE + EDGE > window.innerHeight
    const y = up ? -(SIZE + GAP) : b.height + GAP
    onOpen?.()
    setAt({ x: left - b.left, y, cx: b.width / 2, cy: b.height / 2 })
  }

  useEffect(() => {
    if (!open) return
    const close = () => setAt(null)
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close() }
    // 속도 칸만 닫는다 — 전체화면 · 창까지 같이 닫히지 않게 먼저 받는다
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } }
    document.addEventListener('pointerdown', down)
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', close)
    return () => { document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key, true); window.removeEventListener('resize', close) }
  }, [open])

  return (
    <span ref={root} className="relative inline-flex shrink-0">
      <button ref={btn} type="button" onClick={toggle} aria-expanded={open} aria-label={`재생 속도 ${rate.toFixed(1)}배 — 누르면 고르기`} className={className} style={style}>
        {label(rate)}
      </button>
      {at && (
        <span role="group" aria-label="재생 속도" className="absolute z-40 flex" style={{ left: at.x, top: at.y, gap: GAP }}>
          {RATES.map((r, i) => {
            const on = r === rate
            return (
              <button key={r} type="button" aria-pressed={on} aria-label={`${r.toFixed(1)}배`}
                onClick={() => { onRate(r); setAt(null) }}
                className="mm-speed-pop shrink-0 inline-flex items-center justify-center rounded-full text-sm font-black tabular-nums whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
                style={{
                  width: SIZE, height: SIZE, animationDelay: `${i * 45}ms`,
                  // 처음 자리 = 누른 원의 한가운데
                  '--fx': `${at.cx - at.x - i * (SIZE + GAP) - SIZE / 2}px`, '--fy': `${at.cy - at.y - SIZE / 2}px`,
                  background: on ? 'var(--mm-yellow)' : dark ? '#3a3a3a' : 'var(--mm-panel)',
                  color: on ? '#111' : dark ? '#fff' : 'var(--mm-ink)',
                  border: on ? '1px solid var(--mm-yellow)' : dark ? '1px solid rgba(255,255,255,0.3)' : '1px solid var(--mm-rule)',
                } as CSSProperties}>
                {label(r)}
              </button>
            )
          })}
        </span>
      )}
    </span>
  )
}
