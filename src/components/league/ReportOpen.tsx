'use client'
// 박스스코어 = 리포트를 펼치는 느낌 (2026-12-25 운영진)
//   박스스코어로 가는 링크를 누르면 누른 자리에서 크림색 표지(날짜)가 커져 본문 자리를 덮고,
//   화면이 준비되면 종이가 휘며 왼쪽으로 넘어가고(PaperPage) 박스스코어가 드러난다.
//   · 이동 자체는 건드리지 않는다(링크는 그대로 동작) — 표지는 위에 덮는 그림일 뿐이라 늦어지지 않는다.
//   · 절대 남지 않게: 뒤로가기 → 바로 치움 · 표지를 누르면 바로 넘김 · 4초가 지나면 무조건 치움.
//   · 새 창 열기·하이라이트 바로가기(?hl=)·동작 줄이기 기기에서는 하지 않는다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import PaperPage, { turnPaper } from './PaperPage'
import { EASE, holdStill, motionOk } from '@/lib/motion/pressOrigin'

type Cover = { id: number; date: string; box: { left: number; top: number; width: number; height: number }; flush: boolean; src: DOMRect }

const GROW_MS = 340
const TURN_MS = 950
const DATA_WAIT_MS = 1200
const CALM_MS = 400
const MAX_MS = 4000
const EVENT = 'mm-report-open'
const DATE_RE = /\/boxscore\/(\d{4}-\d{2}-\d{2})\/?$/

/** 링크가 아닌 줄(표의 한 줄 등)에서 박스스코어로 보낼 때 부른다 */
export function openReport(el: Element, date: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { el, date } }))
}

export function mainBox(): Cover['box'] | null {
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
function flushBox(): Cover['box'] | null {
  const nav = document.querySelector('nav[aria-label="주요 메뉴"]')?.getBoundingClientRect()
  if (!nav || nav.height === 0) return null
  const top = Math.max(0, document.querySelector('[data-mm-topbar]')?.getBoundingClientRect().bottom ?? 0)
  return nav.top - top > 100 ? { left: 0, top, width: document.documentElement.clientWidth, height: nav.top - top } : null
}

export default function ReportOpen() {
  const [cover, setCover] = useState<Cover | null>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const dim = useRef<HTMLDivElement>(null)
  const skip = useRef<() => void>(() => {})

  useEffect(() => {
    let id = 0
    const start = (el: Element, date: string) => {
      if (!motionOk() || DATE_RE.exec(window.location.pathname)?.[1] === date) return
      const flush = flushBox()
      const box = flush ?? mainBox()
      if (box) setCover({ id: ++id, date, box, flush: !!flush, src: el.getBoundingClientRect() })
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
    const el = sheet.current
    if (!cover || !el) return
    const { box, src } = cover
    const release = holdStill()
    // 누른 자리만 한 종이에서 시작해 커진다 — transform 만 쓴다(기준점 = 왼쪽 가운데). 글자는 다 커진 뒤에 나타나 찌그러지지 않는다
    const grow = el.animate(
      [
        { transform: `translate(${src.left - box.left}px, ${src.top + src.height / 2 - box.top - box.height / 2}px) scale(${src.width / box.width}, ${src.height / box.height})` },
        { transform: 'translate(0px, 0px) scale(1, 1)' },
      ],
      { duration: GROW_MS, easing: EASE },
    )
    const words = el.querySelector('[data-words]')?.animate(
      [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }],
      { duration: GROW_MS + 120 },
    )
    const t0 = performance.now()
    let pageAt = 0
    let turn: Animation[] | null = null
    // 다 커진 뒤에 넘길 종이를 표지 바로 밑에 미리 그려 둔다 — 넘기는 순간에 그리면 첫 장면이 끊긴다
    grow.finished.then(() => { if (paper.current) paper.current.style.visibility = 'visible' }, () => {})
    const arrived = () => DATE_RE.exec(window.location.pathname)?.[1] === cover.date && !!document.querySelector('[data-report]')
    const leave = () => {
      if (turn) return
      clearInterval(timer)
      clearTimeout(endTimer)
      const end = () => setCover(c => (c?.id === cover.id ? null : c))
      const page = paper.current
      if (arrived() && page) {
        page.style.visibility = 'visible'
        el.style.visibility = 'hidden'
        turn = turnPaper(page, TURN_MS)
        // 종이가 드리운 그늘 — 넘어가며 걷힌다
        const d = dim.current?.animate([{ opacity: 0.22 }, { opacity: 0.16, offset: 0.4 }, { opacity: 0 }], { duration: TURN_MS, fill: 'forwards' })
        if (d) turn.push(d)
      } else {
        turn = [el.animate([{ opacity: 0 }], { duration: 160, fill: 'forwards' })]
        if (page) page.style.visibility = 'hidden'
      }
      turn[0].finished.then(end, () => {})
      endTimer = setTimeout(end, TURN_MS + 200)
    }
    let endTimer: ReturnType<typeof setTimeout> | undefined
    const timer = setInterval(() => {
      const now = performance.now()
      if (now - t0 > MAX_MS) { leave(); return }
      if (now - t0 < GROW_MS || !arrived()) return
      if (!pageAt) {
        pageAt = now
        // 표지가 덮고 있을 때 맨 위로 옮겨 둔다 — 넘길 때 제목이 머리 줄에 가려 있지 않게
        if (window.scrollY > 0 && !document.querySelector('[data-report-ready]')) window.scrollTo({ top: 0, behavior: 'instant' })
      }
      if (document.querySelector('[data-report-ready]') || now - pageAt > DATA_WAIT_MS) { clearInterval(timer); whenCalm() }
    }, 50)
    // 표를 다 그린 뒤에 넘긴다 — 그리는 중에 넘기면 끊겨 보인다. 고른 장면이 세 번 이어지면 시작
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
    return () => { release(); clearInterval(timer); clearTimeout(endTimer); cancelAnimationFrame(raf); grow.cancel(); words?.cancel(); turn?.forEach(a => a.cancel()) }
  }, [cover])

  if (!cover) return null
  const [y, m, d] = cover.date.split('-')
  const { width, height } = cover.box
  const face = (
    <div className="w-full h-full flex" style={cover.flush ? { borderRight: '1px solid var(--mm-rule)' } : { border: '1px solid var(--mm-rule)' }}>
      {/* 책등 */}
      <span className="shrink-0 w-3 sm:w-5" style={{ background: 'var(--mm-ink)' }} />
      <div data-words className="flex-1 min-w-0 flex flex-col items-center justify-center gap-8px px-16px text-center">
        <span className="text-sm font-black tracking-[0.24em] whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>BOX SCORE</span>
        <span className="h-1 w-12" style={{ background: 'var(--mm-yellow)' }} />
        <span className="font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)', fontSize: 'clamp(32px, 10vw, 60px)', lineHeight: 1.1 }}>{Number(m)}월 {Number(d)}일</span>
        <span className="text-base font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{y}</span>
      </div>
    </div>
  )
  return (
    <div
      key={cover.id}
      aria-hidden
      data-report-cover
      onClick={() => skip.current()}
      // 칸 밖은 자른다 — 넘어가는 종이가 위 로고 줄과 아래 메뉴 위를 쓸고 지나갔다. 폰의 아래 메뉴·떠 있는 단추(z 40)는 그 위에 그대로 둔다
      className={`fixed overflow-hidden ${cover.flush ? 'z-[39]' : 'z-[48]'}`}
      style={{ ...cover.box, perspective: Math.max(1800, width * 2.5) }}
    >
      <div ref={dim} className="absolute inset-0" style={{ background: 'var(--mm-ink)', opacity: 0 }} />
      <div ref={paper} className="absolute inset-0" style={{ visibility: 'hidden', transformStyle: 'preserve-3d' }}>
        <PaperPage width={width} height={height}>{face}</PaperPage>
      </div>
      <div
        ref={sheet}
        className="absolute inset-0"
        style={{ transformOrigin: 'left center', willChange: 'transform', outline: '1px solid transparent', background: 'var(--mm-panel)' }}
      >
        {face}
      </div>
    </div>
  )
}
