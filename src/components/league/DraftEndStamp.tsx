'use client'
// 드래프트 종료 도장(2026-12-17 운영진) — 마지막 지명이 끝나면 결과 창 대신 먼저
//   「쿵」 소리와 함께 「드래프트 종료」 도장이 위에서 쾅 찍힌다. 그 뒤 단추:
//   총무 = [드래프트 다시하기](어디서부터 고르는 메뉴) · [결과 보기] / 그 밖의 사람 = [결과 보기]만.
import { useEffect, useState } from 'react'
import { RotateCcw, Trophy } from 'lucide-react'
import { playSfx } from '@/lib/draftSound'

const SLAM_MS = 520      // 도장이 떨어져 찍히는 시간
const BUTTONS_AT = 1100  // 단추가 나오는 때

export default function DraftEndStamp({ onShowResult, onRedo, sound, title }: {
  /** 위 작은 줄(예: 「27.1Q DRAFT」) */
  title: string
  onShowResult: () => void
  /** 총무만 — 없으면 단추를 그리지 않는다 */
  onRedo?: () => void
  sound: boolean
}) {
  const [phase, setPhase] = useState<'drop' | 'hit' | 'ready'>('drop')
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const hit = window.setTimeout(() => {
      setPhase('hit')
      if (sound) playSfx('stamp', 0.9)
      try { navigator.vibrate?.(60) } catch { /* ignore */ }
    }, reduced ? 0 : SLAM_MS)
    const ready = window.setTimeout(() => setPhase('ready'), reduced ? 200 : BUTTONS_AT)
    return () => { window.clearTimeout(hit); window.clearTimeout(ready) }
  }, [sound])

  return (
    <div role="dialog" aria-modal="true" aria-label="드래프트 종료"
      className={`mm-endstamp fixed inset-0 z-[90] flex flex-col items-center justify-center gap-8 px-4 bg-[#05060a]/80 ${phase !== 'drop' ? 'is-hit' : ''}`}>
      <div className="mm-endstamp-mark select-none" aria-hidden={false}>
        <div className="rounded-2xl border-[6px] sm:border-[8px] border-[#e11d48] px-6 sm:px-10 py-3 sm:py-5 text-center text-[#e11d48]"
          style={{ background: '#fff7ed14', boxShadow: 'inset 0 0 0 3px #e11d4855' }}>
          <p className="font-black leading-none whitespace-nowrap tracking-widest" style={{ fontSize: 'clamp(14px, 3.6vw, 28px)' }}>{title}</p>
          <p className="mt-2 font-black leading-none whitespace-nowrap" style={{ fontSize: 'clamp(44px, 13vw, 120px)' }}>드래프트 종료</p>
        </div>
      </div>
      <div className={`flex flex-wrap justify-center gap-3 transition-opacity duration-300 ${phase === 'ready' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        {onRedo && (
          <button type="button" onClick={onRedo}
            className="mm-press min-h-14 px-6 inline-flex items-center gap-2 rounded-full border-2 border-[#ffffff66] bg-[#000000b3] text-[#fff] text-lg font-black whitespace-nowrap cursor-pointer">
            <RotateCcw size={20} aria-hidden />드래프트 다시하기
          </button>
        )}
        <button type="button" onClick={onShowResult} autoFocus={phase === 'ready'}
          className="mm-press min-h-14 px-8 inline-flex items-center gap-2 rounded-full bg-[#fbbf24] text-[#111827] text-lg font-black whitespace-nowrap cursor-pointer"
          style={{ boxShadow: '0 4px 0 #92400e, 0 0 24px #fbbf2499' }}>
          <Trophy size={20} aria-hidden />결과 보기
        </button>
      </div>
      <style>{`
        .mm-endstamp-mark { animation: mmStampDrop ${SLAM_MS}ms cubic-bezier(.55,0,1,.45) both; transform-origin: 50% 50%; }
        .mm-endstamp.is-hit { animation: mmStampShake 380ms linear both; }
        .mm-endstamp.is-hit .mm-endstamp-mark { animation: mmStampSettle 360ms cubic-bezier(.2,.9,.3,1.2) both; }
        @keyframes mmStampDrop { 0% { opacity: 0; transform: translateY(-60vh) scale(2.6) rotate(-2deg); } 60% { opacity: 1; } 100% { opacity: 1; transform: translateY(0) scale(1.08) rotate(-8deg); } }
        @keyframes mmStampSettle { 0% { transform: scale(1.08) rotate(-8deg); filter: brightness(1.6); } 40% { transform: scale(.94) rotate(-8deg); } 100% { transform: scale(1) rotate(-8deg); filter: none; } }
        @keyframes mmStampShake { 0%,100% { transform: none; } 20% { transform: translate(-6px, 4px); } 40% { transform: translate(5px, -3px); } 60% { transform: translate(-3px, 2px); } 80% { transform: translate(2px, -1px); } }
        @media (prefers-reduced-motion: reduce) {
          .mm-endstamp-mark, .mm-endstamp.is-hit, .mm-endstamp.is-hit .mm-endstamp-mark { animation: none !important; transform: rotate(-8deg); }
          .mm-endstamp.is-hit { transform: none; }
        }
      `}</style>
    </div>
  )
}
