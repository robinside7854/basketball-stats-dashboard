'use client'
// 드래프트 소리 칸 하나(2026-12-04 운영진 — 「소리 끄기」 단추와 「배경음악 크기」 단추가 따로 있었다).
//   단추 하나 → 창: 이 기기 소리 전체 끄기/켜기(배경음악·효과음·사회자 목소리) + 배경음악 크기.
//   드래프트 머리와 추첨 화면에 같이 둔다 — 두 곳이 같은 값을 보게 창을 열 때마다 모듈 값을 다시 읽는다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { getBgmUserVolume, setBgmUserVolume, setBgmMuted } from '@/lib/draftSound'
import { isMuted, setMuted } from '@/lib/draftSounds'
import { stopVoice } from '@/lib/draftVoice'

const EVT = 'draft-sound-change'
// 창은 단추 오른쪽 끝에 맞추되 화면 안(가장자리 8px)으로 끌어온다(2026-12-04 — 폰에서 단추가 왼쪽에 있으면 창이 화면 밖으로 나갔다)
// 폭은 그려진 창을 재서 쓴다(2026-12-17 — 240 으로 어림했는데 글씨 크기 때문에 270 이라 PC 오른쪽으로 30px 나갔다)
// 아래 자리가 모자라면 단추 위로 연다(2026-12-17 — 폰 끝난 화면에서 창 아래가 화면 밖으로 나갔다)
function popupPos(b: DOMRect, w: number, h = 0) {
  const vw = document.documentElement.clientWidth || window.innerWidth
  const vh = window.innerHeight
  const ww = Math.min(w, vw - 16)
  const left = Math.min(Math.max(8, b.right - ww), vw - ww - 8)
  const below = b.bottom + 6
  const top = h && below + h > vh - 8 ? Math.max(8, b.top - 6 - h) : below
  return { top, left }
}

export default function BgmVolumeControl({ dark = false }: { dark?: boolean }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const [vol, setVol] = useState(100)
  const [muted, setMutedUi] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  // 창이 열리면 실제 폭으로 자리를 다시 잡는다 — 그리기 전에 맞춰 깜빡임 없음
  useLayoutEffect(() => {
    if (!open || !popRef.current || !btnRef.current) return
    { const r = popRef.current.getBoundingClientRect(); setPos(popupPos(btnRef.current.getBoundingClientRect(), r.width, r.height)) }
  }, [open])
  useEffect(() => {
    // 기억해 둔 음소거를 배경음악에도 맞추고, 다른 칸(머리 ↔ 추첨 화면)에서 바꾸면 따라간다
    const sync = () => { const m = isMuted(); setMutedUi(m); setBgmMuted(m) }
    sync()
    window.addEventListener(EVT, sync)
    return () => window.removeEventListener(EVT, sync)
  }, [])
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  function toggleMute() {
    const next = !muted
    setMuted(next)
    setBgmMuted(next)
    if (next) stopVoice()
    setMutedUi(next)
    window.dispatchEvent(new Event(EVT))
  }
  const silent = muted
  return (
    <div ref={ref} className="relative shrink-0" onClick={e => e.stopPropagation()}>
      <button ref={btnRef} type="button" onClick={e => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPos(popupPos(b, 270)); setVol(Math.round(getBgmUserVolume() * 100)); setMutedUi(isMuted()); setOpen(o => !o) }} aria-label="소리 조절" aria-expanded={open} title="소리 조절"
        className={`relative min-w-11 min-h-11 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] cursor-pointer mm-press ${dark ? 'bg-[#000000b3] border border-[#ffffff55] text-[#fff]' : 'border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-[var(--mm-ink)]'}`}>
        {silent ? <VolumeX size={20} aria-hidden /> : <Volume2 size={20} aria-hidden />}
      </button>
      {open && (
        <div ref={popRef} style={pos ? { top: pos.top, left: pos.left } : undefined} className="fixed z-[300] w-60 max-w-[calc(100vw-16px)] rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] p-16px shadow-[var(--mm-shadow-md)]">
          <button type="button" onClick={toggleMute} aria-pressed={muted}
            className={`w-full min-h-11 rounded-[var(--mm-radius-ctl)] border text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2 ${muted ? 'border-[var(--mm-yellow-strong)] bg-[var(--mm-yellow)] text-[var(--mm-black)]' : 'border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-[var(--mm-ink)]'}`}>
            {muted ? <><Volume2 size={16} aria-hidden /> 소리 다시 켜기</> : <><VolumeX size={16} aria-hidden /> 이 기기 소리 끄기</>}
          </button>
          <div className={`mt-16px flex items-center justify-between gap-8px ${muted ? 'opacity-40' : ''}`}>
            <p className="text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap">배경음악</p>
            <p className="text-sm font-bold tabular-nums text-[var(--mm-ink)] whitespace-nowrap">{vol === 0 ? '끔' : `${vol}`}</p>
          </div>
          <input type="range" min={0} max={100} step={5} value={vol} aria-label="배경음악 크기" disabled={muted}
            onChange={e => { const v = Number(e.target.value); setVol(v); setBgmUserVolume(v / 100) }}
            className="mt-8px w-full accent-[var(--mm-yellow-strong)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40" />
          <p className="mt-8px text-xs text-[var(--mm-muted)] break-keep">빔·스피커 한 대에서만 켜기.</p>
        </div>
      )}
    </div>
  )
}
