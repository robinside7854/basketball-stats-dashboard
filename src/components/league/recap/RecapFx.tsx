'use client'
// 리캡 그림 · 움직임 조각 (2026-12-22 운영진 「글 대신 그림 · 아이콘 · 움직임」)
//   · 1~2초 안에 끝난다. 끝난 모양이 기본값이라 동작 줄이기 기기 · 저장 그림은 처음부터 끝난 모양이다.
//   · 저장 그림(StillCtx)에서는 부르는 쪽이 still 을 넘겨 움직임 클래스를 뺀다.
import { Flame, ArrowDownToLine, PersonStanding, Share2, Shield, Target, Zap } from 'lucide-react'

export const FX_CSS = `@media (prefers-reduced-motion:no-preference){
@keyframes fxShot{0%{transform:translate(-118px,58px) rotate(0)}30%{transform:translate(-66px,-26px) rotate(150deg)}58%{transform:translate(-14px,-34px) rotate(280deg)}76%{transform:translate(0,2px) rotate(340deg);opacity:1}100%{transform:translate(0,40px) rotate(380deg);opacity:0}}
.fx-shot{animation:fxShot 1.05s cubic-bezier(.35,.1,.6,.9) .45s both}
@keyframes fxNet{0%,100%{transform:none}35%{transform:scale(.86,1.22)}65%{transform:scale(1.05,.95)}}
.fx-net{transform-box:fill-box;transform-origin:50% 0;animation:fxNet .45s ease-out 1.28s both}
@keyframes fxOld{0%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-60%)}}
@keyframes fxNew{0%{opacity:0;transform:translateY(60%)}70%{opacity:1;transform:translateY(-6%)}100%{opacity:1;transform:none}}
.fx-old{animation:fxOld .22s ease-in 1.4s both}.fx-new{animation:fxNew .4s cubic-bezier(.2,.8,.3,1) 1.52s both}
@keyframes fxSlam{0%{opacity:0;transform:scale(1.7)}70%{opacity:1;transform:scale(.96)}100%{opacity:1;transform:none}}
.fx-tag{animation:fxSlam .35s cubic-bezier(.3,0,.2,1) 1.85s both}
@keyframes fxPaint{from{opacity:0}}.fx-paint{animation:fxPaint .5s ease-out 1.5s both}
@keyframes fxFromL{0%{opacity:0;transform:translateX(-150%)}62%{opacity:1;transform:translateX(26%) rotate(5deg)}100%{opacity:1;transform:none}}
@keyframes fxFromR{0%{opacity:0;transform:translateX(150%)}62%{opacity:1;transform:translateX(-26%) rotate(-5deg)}100%{opacity:1;transform:none}}
.fx-from-l{animation:fxFromL .62s cubic-bezier(.5,0,.3,1) .4s both}.fx-from-r{animation:fxFromR .62s cubic-bezier(.5,0,.3,1) .4s both}
.fx-vs{animation:fxSlam .38s cubic-bezier(.3,0,.2,1) .78s both}
@keyframes fxTug{0%{width:50%}22%{width:60%}46%{width:39%}70%{width:55%}}.fx-tug{animation:fxTug 1.25s ease-in-out 1s both}
@keyframes fxUp{0%{opacity:0;transform:translateY(26px)}70%{opacity:1;transform:translateY(-4px)}100%{opacity:1;transform:none}}.fx-up{animation:fxUp .42s ease-out both}
}`

/** 농구공 */
export function Ball({ size, className = '' }: { size: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden>
      <circle cx="16" cy="16" r="15" fill="#E8752A" stroke="#7A3410" strokeWidth="1.6" />
      <path d="M16 1v30M1 16h30M5 5.5c6 5 6 16 0 21M27 5.5c-6 5-6 16 0 21" fill="none" stroke="#7A3410" strokeWidth="1.5" />
    </svg>
  )
}

/** 골대로 공이 날아 들어가는 그림 */
export function HoopShot({ still }: { still: boolean }) {
  return (
    <div aria-hidden className="relative mx-auto w-[92px] h-[74px] tiny:h-[62px]">
      <svg viewBox="0 0 92 74" className="absolute inset-x-0 bottom-0 w-[92px] h-[74px] tiny:h-[62px]">
        <rect x="14" y="2" width="64" height="42" rx="3" fill="rgba(255,255,255,0.10)" stroke="#fff" strokeWidth="2.5" />
        <rect x="35" y="18" width="22" height="18" fill="none" stroke="#fff" strokeWidth="2" />
        <g className={still ? '' : 'fx-net'} fill="none" stroke="#fff" strokeWidth="1.6">
          <path d="M31 43l6 28M39 43l3 28M46 43v28M53 43l-3 28M61 43l-6 28M33 52h26M35 61h22" />
        </g>
        <path d="M29 42h34" stroke="var(--mm-yellow)" strokeWidth="4" strokeLinecap="round" />
      </svg>
      {!still && <span className="fx-shot absolute left-[33px] top-[26px] opacity-0"><Ball size={26} /></span>}
    </div>
  )
}

/** 다섯 명이 함께 — 가운데 노란 사람이 나 */
export function FivePlayers({ still }: { still: boolean }) {
  const X = [30, 88, 150, 212, 270]
  return (
    <svg viewBox="0 0 300 104" className="block w-full max-w-[320px] mx-auto h-auto" role="img" aria-label="함께 뛰는 다섯 명 가운데 나">
      <path d="M8 98h284" stroke="var(--mm-rule)" strokeWidth="3" strokeLinecap="round" />
      {X.map((x, i) => {
        const me = i === 2, s = me ? 1 : 0.86
        return (
          <g key={x} transform={`translate(${x} 97) scale(${s})`}>
            <g className={still ? '' : 'fx-up'} style={{ animationDelay: `${me ? 0.85 : 0.35 + [0, 1, 0, 2, 3][i] * 0.1}s` }} fill={me ? 'var(--mm-yellow)' : 'var(--mm-ink)'} stroke={me ? 'var(--mm-ink)' : 'none'} strokeWidth="2.4" strokeLinejoin="round">
              <path d={me ? 'M9 -65L24 -77L28 -72L13 -57ZM-10 -65L-19 -49L-16 -35L-11 -36L-13 -48L-7 -56Z' : 'M10 -65L19 -49L16 -35L11 -36L13 -48L7 -56ZM-10 -65L-19 -49L-16 -35L-11 -36L-13 -48L-7 -56Z'} />
              <path d="M-9 -20h7l-1 19h-7ZM2 -20h7l1 19h-7Z" />
              <path d="M-4 -72h8v10h-8Z" />
              <circle cx="0" cy="-79" r="9.5" />
              {/* 민소매 유니폼과 반바지 — 크림 선으로 몸과 가른다 */}
              <path d="M-12 -40H12L14 -17H1.5L0 -27L-1.5 -17H-14Z" stroke={me ? 'var(--mm-ink)' : 'var(--mm-panel-alt)'} strokeWidth={me ? 2.4 : 1.8} />
              <path d="M-11 -67H-6Q0 -57 6 -67H11Q8 -58 13 -53V-38H-13V-53Q-8 -58 -11 -67Z" stroke={me ? 'var(--mm-ink)' : 'var(--mm-panel-alt)'} strokeWidth={me ? 2.4 : 1.8} />
            </g>
          </g>
        )
      })}
      <g className={still ? '' : 'fx-up'} style={{ animationDelay: '1s' }}><g transform="translate(171 6)"><svg width="21" height="21" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#E8752A" stroke="#7A3410" strokeWidth="2" /><path d="M16 1v30M1 16h30M5 5.5c6 5 6 16 0 21M27 5.5c-6 5-6 16 0 21" fill="none" stroke="#7A3410" strokeWidth="1.8" /></svg></g></g>
    </svg>
  )
}

const TOTAL_ICON: Record<string, typeof Flame> = { pts: Flame, reb: ArrowDownToLine, ast: Share2, stl: Zap, blk: Shield, fgm: Target, ftm: PersonStanding }
/** 쌓은 숫자 줄 앞 아이콘 — 선수 카드 수상 아이콘과 같은 그림 */
export function TotalIcon({ k }: { k: string }) {
  const Icon = TOTAL_ICON[k]
  return (
    <span aria-hidden className="shrink-0 inline-flex items-center justify-center w-7 h-7 tiny:w-6 tiny:h-6 rounded-full" style={{ background: 'var(--mm-ink)', color: 'var(--mm-yellow)' }}>
      {Icon ? <Icon size={15} strokeWidth={2.6} /> : <b className="text-sm font-black leading-none">3</b>}
    </span>
  )
}
