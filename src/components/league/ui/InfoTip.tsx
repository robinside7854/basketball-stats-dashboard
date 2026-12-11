'use client'
// 용어 설명 인라인 툴팁 — ⓘ 아이콘 hover/tap 시 짧은 설명 팝오버.
// (2026-12-10 운영진 「툴팁이 잘린다」) 창 안 스크롤 상자에 갇혀 잘렸다 → body 로 빼서(포털) 늘 맨 위 레이어에 그리고,
//   단추 위치에 맞추되 좌우를 화면 안(가장자리 8px)으로 끌어온다. 글은 짧게 — 줄마다 한 가지(`lines`).
import type React from 'react'
import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { Info } from 'lucide-react'

const W = 232

export default function InfoTip({ text, lines, label = '설명 보기', children, buttonClassName }: {
  text?: string; lines?: string[]; label?: string
  /** 있으면 ⓘ 대신 이것을 누르는 자리로 쓴다(2026-12-11 수상 아이콘) */
  children?: React.ReactNode; buttonClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || tipRef.current?.contains(t)) return
      setOpen(false)
    }
    const close = () => setOpen(false)
    window.addEventListener('mousedown', h)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => { window.removeEventListener('mousedown', h); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [open])

  useLayoutEffect(() => {
    if (!open || !ref.current) { setPos(null); return }
    const r = ref.current.getBoundingClientRect()
    const vw = document.documentElement.clientWidth, vh = window.innerHeight
    const w = Math.min(W, vw - 16)
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - 8 - w)
    const h = tipRef.current?.offsetHeight ?? 120
    const up = r.bottom + 6 + h > vh - 8 && r.top - 6 - h > 8
    setPos({ left, top: up ? r.top - 6 - h : r.bottom + 6, up })
  }, [open])

  return (
    <span
      ref={ref}
      className="relative inline-flex align-middle"
      onPointerEnter={e => { if (e.pointerType === 'mouse') setOpen(true) }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') setOpen(false) }}
    >
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        aria-expanded={open}
        className={buttonClassName ?? 'inline-flex items-center justify-center cursor-pointer text-[color:var(--mm-muted)] hover:text-[color:var(--mm-ink)] transition-colors min-h-[24px] min-w-[24px]'}
      >
        {children ?? <Info size={16} />}
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <span
          ref={tipRef}
          role="tooltip"
          className="fixed p-2.5 rounded-md text-xs leading-relaxed font-normal normal-case tracking-normal text-left break-keep"
          style={{
            zIndex: 2147483000,
            left: pos?.left ?? -9999, top: pos?.top ?? 0,
            width: W, maxWidth: 'calc(100vw - 16px)',
            visibility: pos ? 'visible' : 'hidden',
            background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)', boxShadow: 'var(--mm-shadow-md)',
          }}
        >
          {lines ? lines.map((l, i) => <span key={i} className={i === 0 && children ? 'block font-black text-[color:var(--mm-ink)]' : 'block'}>{l}</span>) : text}
        </span>,
        document.body,
      )}
    </span>
  )
}
