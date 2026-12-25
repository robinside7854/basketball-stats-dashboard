'use client'
// 날짜 카드 → 박스스코어 (2026-12-25 운영진 5차 — 표지·책장 넘기기는 조잡해 보여 뺐다, 되살리지 말 것)
//   누른 카드가 그대로 커져 박스스코어 화면이 된다. 카드의 날짜 글자는 박스스코어 제목 자리로 옮겨 가고,
//   화면이 준비되면 커진 카드가 스며들 듯 사라진다. 늦으면 불러오는 모양을 먼저 보인다.
//   · 카드 = 가장 가까운 [data-report-card], 없으면 누른 단추·줄. 날짜 글자 = 그 안의 [data-report-date]
//   · 바탕을 위·가운데·아래 세 조각으로 나눠 가운데만 늘린다 — 통째로 늘리면 둥근 모서리가 찌그러진다
//   · 이동 자체는 건드리지 않는다(링크는 그대로 동작) · transform·opacity 만 움직인다(pressOrigin.ts 머리말)
//   · 절대 남지 않게: 뒤로가기 → 바로 치움 · 누르면 바로 치움 · 4초가 지나면 무조건 치움.
//   · 새 창 열기·하이라이트 바로가기(?hl=)·동작 줄이기 기기에서는 하지 않는다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EASE, holdStill, motionOk } from '@/lib/motion/pressOrigin'

type Box = { left: number; top: number; width: number; height: number }
type Label = { text: string; size: number; left: number; top: number }
type Cover = { id: number; date: string; box: Box; flush: boolean; src: Box; label: Label | null }

const GROW_MS = 350
const LEAVE_MS = 180
const DATA_WAIT_MS = 600
const CALM_MS = 250
const MAX_MS = 4000
/** 둥근 모서리가 들어가는 위·아래 조각 높이 */
const CAP = 16
const EVENT = 'mm-report-open'
const DATE_RE = /\/boxscore\/(\d{4}-\d{2}-\d{2})\/?$/

/** 링크가 아닌 줄(표의 한 줄 등)에서 박스스코어로 보낼 때 부른다 */
export function openReport(el: Element, date: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { el, date } }))
}

export function mainBox(): Box | null {
  const main = document.getElementById('mm-main')
  if (!main) return null
  const r = main.getBoundingClientRect()
  const cs = getComputedStyle(main)
  const top = Math.max(0, document.querySelector('[data-mm-topbar]')?.getBoundingClientRect().bottom ?? 0) + 8
  const nav = document.querySelector('nav[aria-label="주요 메뉴"]')?.getBoundingClientRect()
  const bottom = (nav && nav.height > 0 ? nav.top : window.innerHeight) - 8
  const left = Math.max(0, r.left + parseFloat(cs.paddingLeft))
  const right = Math.min(document.documentElement.clientWidth, r.right - parseFloat(cs.paddingRight))
  return right - left > 100 && bottom - top > 100 ? { left, top, width: right - left, height: bottom - top } : null
}

/** 폰·태블릿 — 위 머리 줄과 아래 메뉴 사이를 틈 없이 덮는다. 틈이 있으면 뒤 화면이 바뀌는 게 그 사이로 보였다(2026-12-25) */
function flushBox(): Box | null {
  const nav = document.querySelector('nav[aria-label="주요 메뉴"]')?.getBoundingClientRect()
  if (!nav || nav.height === 0) return null
  const top = Math.max(0, document.querySelector('[data-mm-topbar]')?.getBoundingClientRect().bottom ?? 0)
  return nav.top - top > 100 ? { left: 0, top, width: document.documentElement.clientWidth, height: nav.top - top } : null
}

function labelIn(card: Element): Label | null {
  const el = card.querySelector<HTMLElement>('[data-report-date]')
  const text = el?.innerText.trim()
  if (!el || !text) return null
  const r = el.getBoundingClientRect()
  return { text, size: parseFloat(getComputedStyle(el).fontSize), left: r.left, top: r.top }
}

export default function ReportOpen() {
  const [cover, setCover] = useState<Cover | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const skip = useRef<() => void>(() => {})

  useEffect(() => {
    let id = 0
    const start = (el: Element, date: string) => {
      if (!motionOk() || DATE_RE.exec(window.location.pathname)?.[1] === date) return
      const flush = flushBox()
      const box = flush ?? mainBox()
      if (!box) return
      const card = el.closest('[data-report-card]') ?? el
      const { left, top, width, height } = card.getBoundingClientRect()
      setCover({ id: ++id, date, box, flush: !!flush, src: { left, top, width, height }, label: labelIn(card) })
    }
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href*="/boxscore/"]') : null
      if (!a || (a.target && a.target !== '_self')) return
      const url = new URL(a.href, window.location.href)
      const m = DATE_RE.exec(url.pathname)
      if (m && url.origin === window.location.origin && !url.searchParams.has('hl')) start(a, m[1])
    }
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<{ el: Element; date: string }>).detail
      start(d.el, d.date)
    }
    const drop = () => setCover(null)
    document.addEventListener('click', onClick, true)
    window.addEventListener(EVENT, onOpen)
    window.addEventListener('popstate', drop)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener(EVENT, onOpen)
      window.removeEventListener('popstate', drop)
    }
  }, [])

  useLayoutEffect(() => {
    const el = root.current
    if (!cover || !el) return
    const { box, src, label } = cover
    const release = holdStill()
    const anims: Animation[] = []
    const run = (target: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      if (target) anims.push(target.animate(frames, opts))
    }
    const part = (name: string) => el.querySelector<HTMLElement>(`[data-part="${name}"]`)
    const grow = { duration: GROW_MS, easing: EASE }

    // ① 누른 카드가 커진다
    const x = src.left - box.left, y = src.top - box.top, sx = src.width / box.width
    const mid = Math.max(1, src.height - 2 * CAP + 2) / (box.height - 2 * CAP + 2)
    run(part('top'), [{ transform: `translate(${x}px, ${y}px) scale(${sx}, 1)` }, { transform: 'translate(0px, 0px) scale(1, 1)' }], grow)
    run(part('mid'), [{ transform: `translate(${x}px, ${y}px) scale(${sx}, ${mid})` }, { transform: 'translate(0px, 0px) scale(1, 1)' }], grow)
    run(part('bottom'), [{ transform: `translate(${x}px, ${y + src.height - box.height}px) scale(${sx}, 1)` }, { transform: 'translate(0px, 0px) scale(1, 1)' }], grow)
    run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 40 })
    // ② 날짜가 제목 자리로 옮겨 가며 박스스코어 제목 글로 바뀐다
    const title = part('date')
    if (title && label) {
      const t = title.getBoundingClientRect()
      const k = label.size / parseFloat(getComputedStyle(title).fontSize)
      run(title, [{ transform: `translate(${label.left - t.left}px, ${label.top - t.top}px) scale(${k})` }, { transform: 'translate(0px, 0px) scale(1)' }], grow)
      run(part('from'), [{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], { duration: GROW_MS })
      run(part('to'), [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { duration: GROW_MS })
    } else {
      run(title, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: GROW_MS })
    }
    run(part('rest'), [{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], { duration: GROW_MS })
    // ③ 뒤 화면은 옅어진다 — 새 화면은 새로 그려지므로 되돌릴 것이 없다
    run(document.getElementById('mm-main'), [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' })
    // ④ 다 커졌는데 아직 안 왔으면 불러오는 모양
    run(part('wait'), [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: GROW_MS + 80, fill: 'both' })

    const t0 = performance.now()
    let pageAt = 0
    let leaving = false
    let endTimer: ReturnType<typeof setTimeout> | undefined
    const arrived = () => DATE_RE.exec(window.location.pathname)?.[1] === cover.date && !!document.querySelector('[data-report]')
    const leave = () => {
      if (leaving) return
      leaving = true
      clearInterval(timer)
      clearTimeout(endTimer)
      const end = () => setCover(c => (c?.id === cover.id ? null : c))
      const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, fill: 'forwards' })
      anims.push(fade)
      fade.finished.then(end, () => {})
      endTimer = setTimeout(end, LEAVE_MS + 200)
    }
    const timer = setInterval(() => {
      const now = performance.now()
      if (now - t0 > MAX_MS) { leave(); return }
      if (now - t0 < GROW_MS || !arrived()) return
      if (!pageAt) {
        pageAt = now
        // 덮고 있을 때 맨 위로 옮겨 둔다 — 사라질 때 제목이 같은 자리에 있게
        if (window.scrollY > 0 && !document.querySelector('[data-report-ready]')) window.scrollTo({ top: 0, behavior: 'instant' })
      }
      if (document.querySelector('[data-report-ready]') || now - pageAt > DATA_WAIT_MS) { clearInterval(timer); whenCalm() }
    }, 30)
    // 표를 다 그린 뒤에 사라진다 — 그리는 중이면 끊겨 보인다. 고른 장면이 세 번 이어지면 시작
    let raf = 0
    const whenCalm = () => {
      const from = performance.now()
      let prev = from, calm = 0
      const tick = (now: number) => {
        calm = now - prev < 30 ? calm + 1 : 0
        prev = now
        if (calm >= 3 || performance.now() - from > CALM_MS) leave()
        else raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      endTimer = setTimeout(leave, CALM_MS + 300)
    }
    skip.current = leave
    return () => { release(); clearInterval(timer); clearTimeout(endTimer); cancelAnimationFrame(raf); anims.forEach(a => a.cancel()) }
  }, [cover])

  if (!cover) return null
  const piece = { position: 'absolute', left: 0, right: 0, transformOrigin: '0 0', background: 'var(--mm-panel)', willChange: 'transform' } as const
  const radius = 'var(--mm-radius-card)'
  return (
    <div
      key={cover.id}
      ref={root}
      aria-hidden
      data-report-cover
      onClick={() => skip.current()}
      // 칸 밖은 자른다 — 위 로고 줄과 아래 메뉴는 그대로 둔다. 폰의 아래 메뉴·떠 있는 단추(z 40)는 그 위에
      className={`fixed overflow-hidden ${cover.flush ? 'z-[39]' : 'z-[48]'}`}
      style={cover.box}
    >
      <div data-part="mid" style={{ ...piece, top: CAP - 1, bottom: CAP - 1 }} />
      <div data-part="top" style={{ ...piece, top: 0, height: CAP, borderRadius: `${radius} ${radius} 0 0` }} />
      <div data-part="bottom" style={{ ...piece, bottom: 0, height: CAP, borderRadius: `0 0 ${radius} ${radius}` }} />
      {/* 박스스코어 화면 머리(boxscore/[date]/page.tsx)와 같은 자리·크기 — 거기를 바꾸면 여기도 같이 */}
      <div className={`relative ${cover.flush ? 'px-16px lg:px-24px pt-24px' : 'pt-16px'}`}>
        <div className="px-16px py-16px lg:px-24px lg:py-24px flex items-center gap-8px sm:gap-16px" style={{ border: '1px solid transparent' }}>
          <span className="shrink-0 min-w-11 min-h-11" />
          <p className="font-black" style={{ color: 'var(--mm-ink)', fontSize: 'clamp(20px, 5vw, 28px)', letterSpacing: '-0.005em', lineHeight: 1.15 }}>
            <span data-part="date" className="relative block w-fit whitespace-nowrap" style={{ transformOrigin: '0 0', willChange: 'transform' }}>
              {cover.label && <span data-part="from" className="absolute left-0 top-0 whitespace-nowrap" style={{ opacity: 0 }}>{cover.label.text}</span>}
              <span data-part="to">{cover.date}</span>
            </span>
            <span data-part="rest" className="block whitespace-nowrap">박스스코어</span>
          </p>
        </div>
        <div data-part="wait" className="mt-16px px-16px lg:px-24px space-y-8px" style={{ opacity: 0 }}>
          {[44, 72, 72, 72, 120].map((h, i) => <div key={i} style={{ height: h, background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }} />)}
        </div>
      </div>
    </div>
  )
}
