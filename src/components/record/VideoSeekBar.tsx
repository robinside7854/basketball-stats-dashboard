'use client'
import { useEffect, useState } from 'react'
import { useGameStore } from '@/store/gameStore'

// 기록 화면 영상 진행 막대 — 미라클(RecBottomBar)과 파란날개 기록기가 같이 쓴다(2026-12-02).
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

/** 영상 진행 막대 — 폰 기록 화면은 유튜브 자체 막대를 꺼 뒀으므로(2026-11-22) 구간 점프를 여기서 한다(2026-11-28 운영진). */
export default function SeekBar() {
  const yt = useGameStore(st => st.ytPlayer) as unknown as {
    getCurrentTime?: () => number; getDuration?: () => number; seekTo?: (t: number, a: boolean) => void
  } | null
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  const [drag, setDrag] = useState<number | null>(null)
  useEffect(() => {
    const id = window.setInterval(() => {
      try { setCur(yt?.getCurrentTime?.() ?? 0); setDur(yt?.getDuration?.() ?? 0) } catch { /* 준비 전 */ }
    }, 500)
    return () => window.clearInterval(id)
  }, [yt])
  const shown = drag ?? cur
  const commit = () => {
    if (drag == null) return
    try { yt?.seekTo?.(drag, true) } catch { /* 준비 전 */ }
    setCur(drag); setDrag(null)
  }
  return (
    <div className="basis-full flex items-center gap-2 px-1 pb-1 text-xs font-bold tabular-nums text-[color:var(--mm-ink)]">
      <span>{mmss(shown)}</span>
      <input type="range" min={0} max={Math.max(1, Math.floor(dur))} step={1} value={Math.floor(shown)}
        disabled={!dur} aria-label="영상 위치"
        onChange={e => setDrag(Number(e.target.value))}
        onPointerUp={commit} onTouchEnd={commit} onKeyUp={commit} onBlur={commit}
        className="flex-1 h-8 accent-[color:var(--mm-ink)] cursor-pointer" />
      <span className="text-[color:var(--mm-muted)]">{mmss(dur)}</span>
    </div>
  )
}

