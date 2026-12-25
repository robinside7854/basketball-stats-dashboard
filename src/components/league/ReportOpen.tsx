'use client'
// 박스스코어 = 리포트를 펼치는 느낌 (2026-12-25 운영진)
//   박스스코어로 가는 링크를 누르면 누른 자리에서 크림색 표지(날짜)가 커져 본문 자리를 덮고,
//   화면이 준비되면 책 표지처럼 왼쪽으로 넘어가며 박스스코어가 드러난다.
//   · 이동 자체는 건드리지 않는다(링크는 그대로 동작) — 표지는 위에 덮는 그림일 뿐이라 늦어지지 않는다.
//   · 절대 남지 않게: 뒤로가기 → 바로 치움 · 표지를 누르면 바로 넘김 · 4초가 지나면 무조건 치움.
//   · 새 창 열기·하이라이트 바로가기(?hl=)·동작 줄이기 기기에서는 하지 않는다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motionOk } from '@/lib/motion/pressOrigin'

type Cover = { id: number; date: string; box: { left: number; top: number; width: number; height: number }; src: DOMRect }

const GROW_MS = 340
const TURN_MS = 520
const DATA_WAIT_MS = 800
const MAX_MS = 4000
const EVENT = 'mm-report-open'
const DATE_RE = /\/boxscore\/(\d{4}-\d{2}-\d{2})\/?$/

/** 링크가 아닌 줄(표의 한 줄 등)에서 박스스코어로 보낼 때 부른다 */
export function openReport(el: Element, date: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { el, date } }))
}

function mainBox(): Cover['box'] | null {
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

export default function ReportOpen() {
  const [cover, setCover] = useState<Cover | null>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const skip = useRef<() => void>(() => {})

  useEffect(() => {
    let id = 0
    const start = (el: Element, date: string) => {
      if (!motionOk() || DATE_RE.exec(window.location.pathname)?.[1] === date) return
      const box = mainBox()
      if (box) setCover({ id: ++id, date, box, src: el.getBoundingClientRect() })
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
    const cut = (v: number, max: number) => Math.max(0, Math.min(v, max))
    // 누른 자리 모양의 창에서 시작 — 표지 밖으로 걸친 부분은 잘라 낸다
    const t = cut(src.top - box.top, box.height - 24), l = cut(src.left - box.left, box.width - 24)
    const b = cut(box.top + box.height - src.bottom, box.height - 24 - t), r = cut(box.left + box.width - src.right, box.width - 24 - l)
    const grow = el.animate(
      [{ clipPath: `inset(${t}px ${r}px ${b}px ${l}px round 12px)` }, { clipPath: 'inset(0px 0px 0px 0px round 12px)' }],
      { duration: GROW_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
    const words = el.querySelector('[data-words]')?.animate(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 0, transform: 'translateY(10px)', offset: 0.35 }, { opacity: 1, transform: 'none' }],
      { duration: GROW_MS },
    )
    const t0 = performance.now()
    let pageAt = 0
    let turn: Animation | null = null
    const arrived = () => DATE_RE.exec(window.location.pathname)?.[1] === cover.date && !!document.querySelector('[data-report]')
    const leave = () => {
      if (turn) return
      clearInterval(timer)
      turn = arrived()
        ? el.animate(
          [{ transform: 'rotateY(0deg)', opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: 'rotateY(-104deg)', opacity: 0 }],
          { duration: TURN_MS, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' },
        )
        : el.animate([{ opacity: 0 }], { duration: 160, fill: 'forwards' })
      const end = () => setCover(c => (c?.id === cover.id ? null : c))
      turn.finished.then(end, () => {})
      endTimer = setTimeout(end, TURN_MS + 200)
    }
    let endTimer: ReturnType<typeof setTimeout> | undefined
    const timer = setInterval(() => {
      const now = performance.now()
      if (now - t0 > MAX_MS) { leave(); return }
      if (now - t0 < GROW_MS || !arrived()) return
      if (!pageAt) pageAt = now
      if (document.querySelector('[data-report-ready]') || now - pageAt > DATA_WAIT_MS) leave()
    }, 50)
    skip.current = leave
    return () => { clearInterval(timer); clearTimeout(endTimer); grow.cancel(); words?.cancel(); turn?.cancel() }
  }, [cover])

  if (!cover) return null
  const [y, m, d] = cover.date.split('-')
  return (
    <div
      key={cover.id}
      aria-hidden
      data-report-cover
      onClick={() => skip.current()}
      className="fixed z-[48]"
      style={{ ...cover.box, perspective: Math.max(1800, cover.box.width * 3) }}
    >
      <div
        ref={sheet}
        className="w-full h-full flex overflow-hidden"
        style={{ transformOrigin: 'left center', backfaceVisibility: 'hidden', background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}
      >
        {/* 책등 */}
        <span className="shrink-0 w-3 sm:w-5" style={{ background: 'var(--mm-ink)' }} />
        <div data-words className="flex-1 min-w-0 flex flex-col items-center justify-center gap-8px px-16px text-center">
          <span className="text-sm font-black tracking-[0.24em] whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>BOX SCORE</span>
          <span className="h-1 w-12" style={{ background: 'var(--mm-yellow)' }} />
          <span className="font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)', fontSize: 'clamp(32px, 10vw, 60px)', lineHeight: 1.1 }}>{Number(m)}월 {Number(d)}일</span>
          <span className="text-base font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{y}</span>
        </div>
      </div>
    </div>
  )
}
