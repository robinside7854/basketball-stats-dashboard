'use client'
// 부드럽게 펼치고 접는 칸 (2026-12-09 운영진 — 반응성 개선 ④).
//   접힌 동안은 안을 그리지 않는다(박스스코어 「접힌 동안 내용을 그리지 않는다」 그대로) — 접히는 0.2초 뒤에 뗀다.
//   여는 동안만 넘친 것을 자른다(다 열리면 초점 테두리·떠 있는 것이 잘리지 않게).
//   동작 줄이기 기기에서는 움직이지 않고 바로 열고 닫는다.
import { useEffect, useState, type ReactNode } from 'react'

type Phase = 'closed' | 'opening' | 'open' | 'closing'
const MS = 220
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function Fold({ open, children, className = '' }: { open: boolean; children: ReactNode; className?: string }) {
  const [phase, setPhase] = useState<Phase>(open ? 'open' : 'closed')
  useEffect(() => {
    if (reduced()) { setPhase(open ? 'open' : 'closed'); return }
    let t: ReturnType<typeof setTimeout> | undefined
    let raf = 0
    if (open) {
      setPhase(p => (p === 'open' ? p : 'opening'))
      // 0 높이로 한 번 그린 뒤 펼친다
      raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => setPhase(p => (p === 'opening' ? 'open' : p))) })
    } else {
      setPhase(p => (p === 'closed' ? p : 'closing'))
      t = setTimeout(() => setPhase(p => (p === 'closing' ? 'closed' : p)), MS)
    }
    return () => { cancelAnimationFrame(raf); if (t) clearTimeout(t) }
  }, [open])
  if (phase === 'closed') return null
  return (
    <div className="mm-fold" data-open={phase === 'open' ? 'true' : 'false'}>
      <div className={`min-w-0 min-h-0 ${phase === 'open' ? '' : 'overflow-hidden'} ${className}`}>{children}</div>
    </div>
  )
}
