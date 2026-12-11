'use client'
// 하나만 고르는 것 = 칸이 맞붙은 판 (2026-12-08 운영진 「드롭다운 지양 · 같은 기능은 같은 모양」).
// 리더보드의 분기·평균/누적·순위 범위 판과 같은 모양 — 고른 칸 남색 바탕, 나머지 크림.
// 고르기 상자(<select>)를 새로 만들지 말고 이걸 쓴다. 칸이 많으면 wrap 으로 줄을 넘긴다(가로 밀기 없음).
import type { ReactNode } from 'react'
import SlideMark from './SlideMark'

export type SegItem<K extends string> = { key: K; label: ReactNode; title?: string; disabled?: boolean; dot?: boolean }

export const segWrapStyle = { background: 'var(--mm-rule)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' } as const
export const segBtnStyle = (on: boolean) => on
  ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }
  : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)' }

export function SegBoard<K extends string>({
  items, value, onChange, ariaLabel, full = false, wrap = false, cols, size = 'md', className = '', disabled = false,
}: {
  items: SegItem<K>[]
  value: K | null
  onChange: (k: K) => void
  ariaLabel: string
  /** 줄을 꽉 채운다(mm-seg-full) */
  full?: boolean
  /** 칸이 많을 때 — 격자로 여러 줄 (cols 칸씩) */
  wrap?: boolean
  cols?: string
  size?: 'sm' | 'md'
  className?: string
  disabled?: boolean
}) {
  const layout = wrap
    ? `grid ${cols ?? 'grid-cols-3 sm:grid-cols-4'}`
    : full ? 'mm-seg-full' : 'mm-seg'
  return (
    // 여러 줄(wrap)일 때는 칸 테두리(outline)로 선을 긋는다 — 바탕색으로 선을 내면 마지막 줄 빈자리가 선 색으로 칠해졌다.
    <div role="group" aria-label={ariaLabel} className={`${layout} gap-px overflow-hidden ${wrap ? '' : 'mm-joined mm-slide'} ${className}`}
      style={wrap ? { ...segWrapStyle, background: 'var(--mm-panel)' } : segWrapStyle}>
      {!wrap && <SlideMark />}
      {items.map(it => {
        const on = value === it.key
        return (
          <button key={it.key} type="button" aria-pressed={on} title={it.title}
            disabled={disabled || it.disabled}
            onClick={() => { if (!on) onChange(it.key) }}
            className={`relative min-w-0 px-1.5 sm:px-3 min-h-11 font-bold whitespace-nowrap tabular-nums tracking-tight sm:tracking-normal cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)] ${size === 'sm' ? 'text-xs' : 'text-xs sm:text-sm'}`}
            style={wrap ? { ...segBtnStyle(on), outline: '1px solid var(--mm-rule)' } : segBtnStyle(on)}>
            {it.label}
            {it.dot && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full" aria-hidden
                style={{ background: 'var(--mm-yellow)', boxShadow: '0 0 0 1px color-mix(in srgb, var(--mm-yellow) 55%, var(--mm-ink))' }} />
            )}
          </button>
        )
      })}
    </div>
  )
}

/** 이름처럼 길이가 정해지지 않은 목록에서 하나 고르기 — 줄을 넘기는 칩(가로 밀기 없음).
 *  고른 칩 = 남색, 다시 누르면 해제(allowClear). 고르기 상자(<select>) 대신 쓴다(2026-12-08 운영진). */
export function NamePicker<K extends string>({
  items, value, onChange, ariaLabel, allowClear = false, disabled = false, className = '',
}: {
  items: { key: K; label: ReactNode }[]
  value: K | '' | null
  onChange: (k: K | '') => void
  ariaLabel: string
  allowClear?: boolean
  disabled?: boolean
  className?: string
}) {
  return (
    <div role="group" aria-label={ariaLabel} className={`flex flex-wrap gap-1.5 ${className}`}>
      {items.map(it => {
        const on = value === it.key
        return (
          <button key={it.key} type="button" aria-pressed={on} disabled={disabled}
            onClick={() => onChange(on && allowClear ? '' : it.key)}
            className="min-h-11 px-3 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{ ...segBtnStyle(on), border: `1px solid ${on ? 'var(--mm-ink)' : 'var(--mm-rule)'}`, borderRadius: 'var(--mm-radius-chip)' }}>
            {it.label}
          </button>
        )
      })}
    </div>
  )
}
