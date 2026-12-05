'use client'
import { PlayCircle } from 'lucide-react'
import SeekBar from '@/components/record/VideoSeekBar'

// 폰 기록 집중 화면의 영상 조작 줄 — 화면 **맨 아래 고정**(2026-11-22 운영진: 영상 아래 줄은 위쪽이라
//   한 손으로 기록하면 엄지가 닿지 않았다). 세로 화면에서만 보인다(가로는 영상 아래 줄).
//   보이고 숨기는 규칙은 globals.css 의 .mm-rec-bottombar.
//   2026-12-05 운영진: 재생 속도·쿼터 고르기를 뺐다 — 진행 막대 + 다섯 단추만.

export default function RecBottomBar({ seekRelative, togglePlay }: {
  seekRelative: (delta: number) => void
  togglePlay: () => void
}) {
  const btn = 'flex-1 min-h-12 rounded-lg text-base font-bold text-[color:var(--mm-ink)] inline-flex items-center justify-center cursor-pointer'
  return (
    <div
      className="mm-rec-bottombar flex-wrap fixed inset-x-0 bottom-0 z-30 gap-1 px-2 pt-1.5 border-t border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)]"
      style={{ paddingBottom: 'calc(6px + env(safe-area-inset-bottom, 0px))' }}
      role="group" aria-label="영상 조작"
    >
      <SeekBar />
      <button type="button" className={btn} onClick={() => seekRelative(-10)} aria-label="10초 뒤로">−10</button>
      <button type="button" className={btn} onClick={() => seekRelative(-5)} aria-label="5초 뒤로">−5</button>
      <button type="button" className={btn} onClick={togglePlay} aria-label="재생/일시정지"><PlayCircle size={28} aria-hidden /></button>
      <button type="button" className={btn} onClick={() => seekRelative(5)} aria-label="5초 앞으로">+5</button>
      <button type="button" className={btn} onClick={() => seekRelative(10)} aria-label="10초 앞으로">+10</button>
    </div>
  )
}
