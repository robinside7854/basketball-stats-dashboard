'use client'
// 배경음악 크기 — 사람마다(이 기기) 0(끔)~100. 드래프트 머리와 추첨 화면에 같이 둔다(2026-12-04 운영진).
import { useEffect, useRef, useState } from 'react'
import { Music } from 'lucide-react'
import { getBgmUserVolume, setBgmUserVolume } from '@/lib/draftSound'

export default function BgmVolumeControl({ dark = false }: { dark?: boolean }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const [vol, setVol] = useState(100)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { setVol(Math.round(getBgmUserVolume() * 100)) }, [open])
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const off = vol === 0
  return (
    <div ref={ref} className="relative shrink-0" onClick={e => e.stopPropagation()}>
      <button type="button" onClick={e => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPos({ top: b.bottom + 6, right: Math.max(8, window.innerWidth - b.right) }); setOpen(o => !o) }} aria-label="배경음악 크기" aria-expanded={open} title="배경음악 크기"
        className={`relative min-w-11 min-h-11 inline-flex items-center justify-center rounded-md cursor-pointer ${dark ? 'bg-[#000000b3] border border-[#ffffff55] text-[#fff]' : 'text-[var(--mm-muted)] hover:text-[var(--mm-ink)] hover:bg-[var(--mm-panel-alt)]'}`}>
        <Music size={18} aria-hidden />
        {off && <span aria-hidden className="absolute w-6 h-0.5 rotate-45 bg-current" />}
      </button>
      {open && (
        <div style={pos ? { top: pos.top, right: pos.right } : undefined} className="fixed z-[300] w-56 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] p-3 shadow-[var(--mm-shadow-md)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap">배경음악</p>
            <p className="text-sm font-bold tabular-nums text-[var(--mm-ink)] whitespace-nowrap">{off ? '끔' : `${vol}`}</p>
          </div>
          <input type="range" min={0} max={100} step={5} value={vol} aria-label="배경음악 크기"
            onChange={e => { const v = Number(e.target.value); setVol(v); setBgmUserVolume(v / 100) }}
            className="mt-2 w-full accent-[var(--mm-yellow-strong)] cursor-pointer" />
          <button type="button" onClick={() => { const v = off ? 100 : 0; setVol(v); setBgmUserVolume(v / 100) }}
            className="mt-2 w-full min-h-11 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-sm font-bold text-[var(--mm-ink)] cursor-pointer">
            {off ? '다시 켜기' : '끄기'}
          </button>
        </div>
      )}
    </div>
  )
}
