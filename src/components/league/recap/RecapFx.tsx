'use client'
// 리캡 그림 · 움직임 조각 (2026-12-22 운영진 「글 대신 그림 · 아이콘 · 움직임」)
//   · 1~2초 안에 끝난다. 끝난 모양이 기본값이라 동작 줄이기 기기 · 저장 그림은 처음부터 끝난 모양이다.
//   · 저장 그림(StillCtx)에서는 부르는 쪽이 still 을 넘겨 움직임 클래스를 뺀다.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDownToLine, Flame, Hand, PersonStanding, Share2, Shield, Target, Zap } from 'lucide-react'
import { CREW } from '@/lib/recap/crew'

/** 던진 공의 길 — 앞 1초는 포물선(가로는 일정 · 세로는 중력), 뒤 0.36초는 그물 속으로 떨어짐.
 *  1/40 마다 자리를 찍고 그 사이는 일정한 빠르기로 잇는다 — 다섯 자리만 찍고 자리마다 늦췄다 빨라지게 했더니 뚝뚝 끊겨 보였다(2026-12-22 운영진) */
const SHOT_MS = 1360, FLY = 1000 / SHOT_MS
const SHOT_FRAMES = Array.from({ length: 41 }, (_, i) => {
  const p = i / 40, f = Math.min(1, p / FLY), n = Math.max(0, (p - FLY) / (1 - FLY))
  const x = -150 * (1 - f), y = n > 0 ? 50 * n : 62 - 357 * f + 295 * f * f
  return `${(p * 100).toFixed(1)}%{transform:translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${(1.5 - 0.5 * f).toFixed(3)});opacity:${n > 0.55 ? ((1 - n) / 0.45).toFixed(2) : Math.min(1, i / 4)}}`
}).join('')

/** 두 사람이 공을 주고받는 길 — 높이만 21자리로 찍은 포물선(가로는 일정하게), 받을 때 잠깐 머문다(2026-12-22 운영진) */
const PASS_MS = 2400
const PASS_UP = Array.from({ length: 41 }, (_, i) => {
  const h = (i / 20) % 1, f = Math.min(1, h / 0.84), y = i === 40 ? 0 : -34 * 4 * f * (1 - f)
  return `${(i * 2.5).toFixed(1)}%{transform:translate3d(0,${y.toFixed(2)}px,0)}`
}).join('')

export const FX_CSS = `@media (prefers-reduced-motion:no-preference){
@keyframes fxShot{${SHOT_FRAMES}}.fx-shot{will-change:transform;animation:fxShot ${SHOT_MS}ms linear .45s both}
@keyframes fxSpin{to{transform:rotate(-660deg)}}.fx-spin{will-change:transform;animation:fxSpin ${SHOT_MS}ms linear .45s both}
@keyframes fxNet{0%{transform:none}18%{transform:scale(.9,1.16)}36%{transform:scale(.84,1.28)}54%{transform:scale(1.07,.9)}70%{transform:scale(.97,1.07)}85%{transform:scale(1.02,.97)}100%{transform:none}}
.fx-net{will-change:transform;transform-origin:50% 57%;animation:fxNet .72s ease-out 1.47s both}
@keyframes fxOld{0%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-60%)}}
@keyframes fxNew{0%{opacity:0;transform:translateY(60%)}70%{opacity:1;transform:translateY(-6%)}100%{opacity:1;transform:none}}
.fx-old{animation:fxOld .22s ease-in 1.62s both}.fx-new{animation:fxNew .4s cubic-bezier(.2,.8,.3,1) 1.74s both}
@keyframes fxSlam{0%{opacity:0;transform:scale(1.7)}70%{opacity:1;transform:scale(.96)}100%{opacity:1;transform:none}}
.fx-tag{animation:fxSlam .35s cubic-bezier(.3,0,.2,1) 2.05s both}
@keyframes fxPassX{0%{transform:translate3d(-50%,0,0)}42%,50%{transform:translate3d(50%,0,0)}92%,100%{transform:translate3d(-50%,0,0)}}.fx-pass-x{will-change:transform;animation:fxPassX ${PASS_MS}ms linear .6s infinite both}
@keyframes fxPassY{${PASS_UP}}.fx-pass-y{will-change:transform;animation:fxPassY ${PASS_MS}ms linear .6s infinite both}
@keyframes fxPassR{0%{transform:none}42%,50%{transform:rotate(540deg)}92%,100%{transform:none}}.fx-pass-r{animation:fxPassR ${PASS_MS}ms linear .6s infinite both}
@keyframes fxCatch{0%,7%,100%{transform:none}2.5%{transform:scale(.93,.96)}}.fx-catch-r{animation:fxCatch ${PASS_MS}ms ease-out 1.608s infinite both}.fx-catch-l{animation:fxCatch ${PASS_MS}ms ease-out 2.808s infinite both}
@keyframes fxPaint{from{opacity:0}}.fx-paint{animation:fxPaint .55s ease-out both}
@keyframes fxRub{0%,100%{transform:translate(-34px,8px) rotate(-8deg)}50%{transform:translate(34px,-8px) rotate(8deg)}}.fx-rub{animation:fxRub 1.3s ease-in-out infinite}
@keyframes fxFromL{0%{opacity:0;transform:translateX(-150%)}62%{opacity:1;transform:translateX(26%) rotate(5deg)}100%{opacity:1;transform:none}}
@keyframes fxFromR{0%{opacity:0;transform:translateX(150%)}62%{opacity:1;transform:translateX(-26%) rotate(-5deg)}100%{opacity:1;transform:none}}
.fx-from-l{animation:fxFromL .62s cubic-bezier(.5,0,.3,1) .4s both}.fx-from-r{animation:fxFromR .62s cubic-bezier(.5,0,.3,1) .4s both}
.fx-vs{animation:fxSlam .38s cubic-bezier(.3,0,.2,1) .78s both}
@keyframes fxTug{0%{width:50%}22%{width:60%}46%{width:39%}70%{width:55%}}.fx-tug{animation:fxTug 1.25s ease-in-out 1s both}
@keyframes fxUp{0%{opacity:0;transform:translateY(26px)}70%{opacity:1;transform:translateY(-4px)}100%{opacity:1;transform:none}}.fx-up{animation:fxUp .5s ease-out both}
@keyframes fxHop{0%{opacity:0;transform:translateY(40px) scale(1.06,.9)}45%{opacity:1;transform:translateY(-16px) scale(.97,1.05)}72%{transform:translateY(0) scale(1.05,.94)}100%{opacity:1;transform:none}}.fx-hop{transform-origin:50% 100%;animation:fxHop .55s ease-out both}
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

/** 골대로 공이 날아 들어가는 그림 — 뒤 백보드 · 공 · 앞 그물을 겹쳐 공이 그물 속을 지난다. 겹마다 따로 움직여 폰에서도 부드럽다 */
export function HoopShot({ still }: { still: boolean }) {
  const box = 'absolute inset-0 w-full h-full overflow-visible'
  return (
    <div aria-hidden className="relative mx-auto w-[92px] h-[74px] tiny:[zoom:0.84]">
      <svg viewBox="0 0 92 74" className={box}>
        <rect x="14" y="2" width="64" height="42" rx="3" fill="rgba(255,255,255,0.10)" stroke="#fff" strokeWidth="2.5" />
        <rect x="35" y="18" width="22" height="18" fill="none" stroke="#fff" strokeWidth="2" />
      </svg>
      {!still && <span className="fx-shot absolute left-[34px] top-[28px] w-6 h-6 opacity-0"><span className="fx-spin block w-6 h-6"><Ball size={24} /></span></span>}
      <svg viewBox="0 0 92 74" className={`${box} ${still ? '' : 'fx-net'}`}>
        <path d="M31 43l6 28M39 43l3 28M46 43v28M53 43l-3 28M61 43l-6 28M33 52h26M35 61h22" fill="none" stroke="#fff" strokeWidth="1.6" />
      </svg>
      <svg viewBox="0 0 92 74" className={box}><path d="M29 42h34" stroke="var(--mm-yellow)" strokeWidth="4" strokeLinecap="round" /></svg>
    </div>
  )
}

/** 두 얼굴 사이로 공이 오가는 그림 — 가운데 아래에 글(children). 멈춘 그림에서는 공이 길 한가운데 떠 있다 */
export function PassPlay({ still, left, right, children }: { still: boolean; left: ReactNode; right: ReactNode; children: ReactNode }) {
  return (
    <div className="relative flex items-end justify-between pt-24px tiny:pt-6 max-w-[340px] mx-auto">
      <span className={`flex rounded-full p-0.5 ${still ? '' : 'fx-catch-l'}`} style={{ background: 'var(--mm-ink)' }}>{left}</span>
      <div className="pb-4px text-center whitespace-nowrap">{children}</div>
      <span className={`flex rounded-full p-0.5 ${still ? '' : 'fx-catch-r'}`} style={{ background: 'var(--mm-yellow)' }}>{right}</span>
      <span aria-hidden className="absolute pointer-events-none left-[60px] right-[60px] top-[40px] tiny:top-[32px] h-0">
        <svg viewBox="0 0 100 34" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 w-full h-[34px] overflow-visible"><path d="M0 34Q50 -34 100 34" fill="none" stroke="var(--rc-line)" strokeWidth="2.5" strokeDasharray="2 7" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
        <span className={`absolute inset-x-0 top-0 flex justify-center ${still ? '' : 'fx-pass-x'}`}>
          <span className={`-mt-3 h-6 ${still ? '' : 'fx-pass-y'}`} style={{ transform: 'translateY(-34px)' }}><span className={`block ${still ? '' : 'fx-pass-r'}`}><Ball size={24} /></span></span>
        </span>
      </span>
    </div>
  )
}

/** 다섯 명이 함께 — 가운데 노란 사람이 나(그림 파일, 2026-12-22 운영진 「선으로 그린 사람은 조잡하다」) */
export function FivePlayers({ still, me, mates }: { still: boolean; me: { id: string; name: string }; mates: { id: string; name: string }[] }) {
  const [bad, setBad] = useState(false)
  // 내 그림이 없으면(새로 온 선수) 예전 어깨동무 그림
  if (bad || !CREW.has(me.id)) {
    // eslint-disable-next-line @next/next/no-img-element -- 그림 저장(html-to-image)이 원본 주소를 다시 읽는다
    return <img src="/recap/team.webp" width={880} height={496} alt="어깨동무한 다섯 명 가운데 노란 유니폼이 나" className={`block w-full max-w-[330px] short:max-w-[290px] mx-auto h-auto ${still ? '' : 'fx-up'}`} style={{ animationDelay: '.3s' }} />
  }
  const m = mates.filter(x => CREW.has(x.id)).slice(0, 4)
  // 많이 이긴 순서대로 내 옆부터 바깥으로
  const row = [m[2], m[0], me, m[1], m[3]].filter(x => !!x)
  return (
    <ul className="flex justify-center items-end mx-auto max-w-[400px]" aria-label="나와 함께 가장 많이 이긴 동료들">
      {row.map((p, i) => {
        const mine = p.id === me.id
        return (
          <li key={p.id} className={`relative min-w-0 text-center ${still ? '' : 'fx-hop'}`} style={{ flex: mine ? '1.3 1 0' : '1 1 0', zIndex: mine ? 2 : 1, animationDelay: `${0.3 + (mine ? 0.5 : i * 0.1)}s` }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- 그림 저장이 원본 주소를 다시 읽는다 */}
            <img src={`/recap/crew/${p.id}${mine ? '-me' : ''}.png?v=2`} width={72} height={120} alt="" onError={mine ? () => setBad(true) : undefined} className="block h-auto" style={{ width: mine ? '112%' : '118%', marginLeft: mine ? '-6%' : '-9%', maxWidth: 'none', imageRendering: 'pixelated' }} />
            <span className={`mt-4px inline-block text-xs whitespace-nowrap ${mine ? 'px-2 py-0.5 font-black' : 'font-bold'}`} style={mine ? { background: 'var(--mm-yellow)', color: 'var(--mm-ink)', borderRadius: 999 } : { color: 'var(--rc-sub)' }}>{p.name}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** 복권처럼 긁는 덮개 — 절반 넘게 긁으면 onDone. 긁은 넓이는 칸(16×12)으로 센다 */
const COLS = 16, ROWS = 12, BRUSH = 27
export function Scratch({ done, onDone, children }: { done: boolean; onDone: () => void; children: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null), last = useRef<{ x: number; y: number } | null>(null), hit = useRef(new Set<number>())
  const [touched, setTouched] = useState(false), [gone, setGone] = useState(done)
  // 덮개는 화면에 나타나기 전에 칠한다 — 답이 먼저 스치지 않게
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const paint = () => {
      const w = el.offsetWidth, h = el.offsetHeight, k = Math.min(3, window.devicePixelRatio || 1), c = el.getContext('2d')
      if (!c || !w || el.width === Math.round(w * k)) return
      el.width = Math.round(w * k); el.height = Math.round(h * k); hit.current.clear()
      const css = getComputedStyle(el), ink = css.getPropertyValue('--mm-ink').trim() || '#1B2A4A'
      c.scale(k, k)
      c.fillStyle = css.getPropertyValue('--mm-yellow').trim() || '#F2C230'; c.fillRect(0, 0, w, h)
      c.strokeStyle = 'rgba(255,255,255,0.34)'; c.lineWidth = 9
      for (let x = -h; x < w; x += 30) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + h, 0); c.stroke() }
      c.fillStyle = ink; c.textAlign = 'center'
      c.font = `900 ${Math.round(h * 0.42)}px ${css.fontFamily}`; c.fillText('?', w / 2, h * 0.47)
      c.font = `900 20px ${css.fontFamily}`; c.fillText('문질러서 긁어 보세요', w / 2, h * 0.9)
    }
    paint()
    const ro = new ResizeObserver(paint); ro.observe(el)
    return () => ro.disconnect()
  }, [gone])
  useEffect(() => { if (!done || gone) return; const t = setTimeout(() => setGone(true), 520); return () => clearTimeout(t) }, [done, gone])
  const rub = (cx: number, cy: number) => {
    const el = ref.current, c = el?.getContext('2d'); if (!el || !c || done) return
    const r = el.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, from = last.current ?? { x, y }
    c.globalCompositeOperation = 'destination-out'; c.strokeStyle = '#000'; c.lineCap = 'round'; c.lineWidth = BRUSH * 2
    c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(x + 0.01, y); c.stroke()
    const n = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / 8)), cw = r.width / COLS, ch = r.height / ROWS
    for (let i = 0; i <= n; i++) {
      const px = from.x + ((x - from.x) * i) / n, py = from.y + ((y - from.y) * i) / n
      for (let a = 0; a < COLS; a++) for (let b = 0; b < ROWS; b++) if (Math.hypot((a + 0.5) * cw - px, (b + 0.5) * ch - py) <= BRUSH) hit.current.add(a * ROWS + b)
    }
    last.current = { x, y }
    if (hit.current.size > (COLS * ROWS) / 2) onDone()
  }
  return (
    <div className="relative overflow-hidden" style={{ borderRadius: 'var(--mm-radius-card)' }}>
      <div aria-hidden={!done}>{children}</div>
      {!gone && (
        <>
          {/* 덮개 위에서 문지르는 손짓은 장 넘기기로 치지 않는다 */}
          <canvas ref={ref} data-own-swipe data-no-tap aria-hidden className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing transition-opacity duration-500"
            style={{ touchAction: 'none', opacity: done ? 0 : 1, pointerEvents: done ? 'none' : 'auto' }}
            onPointerDown={e => { if (!e.isPrimary || e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); last.current = null; setTouched(true); rub(e.clientX, e.clientY) }}
            onPointerMove={e => { if (!last.current || !e.isPrimary) return; const all = e.nativeEvent.getCoalescedEvents?.() ?? []; for (const p of all.length ? all : [e]) rub(p.clientX, p.clientY) }}
            onPointerUp={() => { last.current = null }} onPointerCancel={() => { last.current = null }} />
          {!touched && !done && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-[56%] flex justify-center" style={{ color: 'var(--mm-ink)' }}><Hand size={38} strokeWidth={2.2} className="fx-rub" style={{ fill: '#fff' }} /></span>}
        </>
      )}
    </div>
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
