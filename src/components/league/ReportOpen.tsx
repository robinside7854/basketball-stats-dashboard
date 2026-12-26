'use client'
// 날짜 카드 → 박스스코어 (2026-12-26 운영진 6차 — 흰 바탕이 먼저 커지고 날짜만 먼저 뜨던 것을 뺐다, 되살리지 말 것)
//   누르기 전 화면을 그대로 붙잡아 두고(누른 카드만 살짝 눌림), 박스스코어가 다 그려지면
//   완성된 화면 전체가 누른 카드 자리에서 한 번에 떠오른다. 중간에 끼는 판·따로 움직이는 글자는 없다.
//   · 붙잡아 둔 화면 = 본문(#mm-main)을 그대로 베낀 것. 그동안 진짜 본문은 숨긴다(html.mm-report-hold, globals.css)
//   · 카드 = 가장 가까운 [data-report-card], 없으면 누른 단추·줄
//   · 이동 자체는 건드리지 않는다(링크는 그대로 동작) · transform·opacity 만 움직인다(pressOrigin.ts 머리말)
//   · 절대 남지 않게: 뒤로가기·다른 화면으로 이동 → 바로 치움 · 4초가 지나면 무조건 치움.
//   · 새 창 열기·하이라이트 바로가기(?hl=)·동작 줄이기 기기에서는 하지 않는다.
import { useEffect } from 'react'
import { EASE, holdStill, motionOk } from '@/lib/motion/pressOrigin'
import { prefetchDayBox } from '@/lib/league/dayBoxFetch'

type Box = { left: number; top: number; width: number; height: number }

const RISE_MS = 320
const FROM_SCALE = 0.92
/** 누른 뒤 이만큼 지나도 기록이 안 오면 불러오는 모양 그대로 보여 준다 */
const DATA_WAIT_MS = 1500
const CALM_MS = 200
const MAX_MS = 4000
const HOLD = 'mm-report-hold'
const EVENT = 'mm-report-open'
const PATH_RE = /\/league\/[^/]+\/([^/]+)\/boxscore\/(\d{4}-\d{2}-\d{2})\/?$/

/** 링크가 아닌 줄(표의 한 줄 등)에서 박스스코어로 보낼 때 부른다 */
export function openReport(el: Element, date: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { el, date } }))
}

const barBottom = () => Math.max(0, document.querySelector('[data-mm-topbar]')?.getBoundingClientRect().bottom ?? 0)
const navRect = () => document.querySelector('nav[aria-label="주요 메뉴"]')?.getBoundingClientRect()

export function mainBox(): Box | null {
  const main = document.getElementById('mm-main')
  if (!main) return null
  const r = main.getBoundingClientRect()
  const cs = getComputedStyle(main)
  const top = barBottom() + 8
  const nav = navRect()
  const bottom = (nav && nav.height > 0 ? nav.top : window.innerHeight) - 8
  const left = Math.max(0, r.left + parseFloat(cs.paddingLeft))
  const right = Math.min(document.documentElement.clientWidth, r.right - parseFloat(cs.paddingRight))
  return right - left > 100 && bottom - top > 100 ? { left, top, width: right - left, height: bottom - top } : null
}

/** 지금 본문을 베껴 같은 자리에 붙인다. 위 머리 줄과 아래 메뉴는 덮지 않는다 */
function freeze(main: HTMLElement, card: Element): { layer: HTMLElement; pressed: HTMLElement | null } | null {
  const shell = main.closest('.mm-shell')
  if (!shell) return null
  const r = main.getBoundingClientRect()
  const top = barBottom()
  const nav = navRect()
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.setAttribute('data-report-cover', '')
  layer.inert = true
  Object.assign(layer.style, {
    position: 'fixed', zIndex: '39', left: '0', right: '0', top: `${top}px`,
    height: `${(nav && nav.height > 0 ? nav.top : window.innerHeight) - top}px`, overflow: 'hidden', willChange: 'opacity',
  })
  card.setAttribute('data-report-pressed', '')
  const copy = main.cloneNode(true) as HTMLElement
  card.removeAttribute('data-report-pressed')
  copy.removeAttribute('id')
  copy.querySelectorAll('iframe,video,script').forEach(x => x.remove())
  Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${r.left}px`, top: `${r.top - top}px`, width: `${r.width}px`, maxWidth: 'none' })
  layer.appendChild(copy)
  shell.appendChild(layer)
  return { layer, pressed: copy.querySelector<HTMLElement>('[data-report-pressed]') }
}

function open(card: Element, date: string): (() => void) | null {
  const main = document.getElementById('mm-main')
  if (!main) return null
  const c = card.getBoundingClientRect()
  const cx = c.left + c.width / 2
  const cy = Math.max(barBottom(), Math.min(window.innerHeight, c.top + c.height / 2))
  const held = freeze(main, card)
  if (!held) return null
  const { layer, pressed } = held
  const root = document.documentElement
  root.classList.add(HOLD)
  pressed?.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.97)' }], { duration: 140, easing: EASE, fill: 'forwards' })
  const dim = layer.animate([{ opacity: 1 }, { opacity: 0.7 }], { duration: 300, fill: 'forwards' })

  const from = window.location.pathname
  const t0 = performance.now()
  let release = () => {}
  let raf = 0
  let last: ReturnType<typeof setTimeout> | undefined
  let rise: Animation | null = null
  let topped = false
  const drop = () => {
    clearInterval(timer); clearTimeout(last); cancelAnimationFrame(raf)
    root.classList.remove(HOLD)
    rise?.cancel()
    layer.remove()
    release()
  }
  const reveal = () => {
    if (rise) return
    clearTimeout(last); cancelAnimationFrame(raf)
    const page = document.getElementById('mm-main')
    if (!page) { drop(); return }
    release = holdStill()
    const r = page.getBoundingClientRect()
    page.style.animation = 'none' // 본문이 스스로 밝아지는 효과와 겹치지 않게(이 칸은 화면마다 새로 만들어진다)
    page.style.transformOrigin = `${cx - r.left}px ${cy - r.top}px`
    root.classList.remove(HOLD)
    rise = page.animate([{ transform: `scale(${FROM_SCALE})` }, { transform: 'scale(1)' }], { duration: RISE_MS, easing: EASE })
    // 앞 화면을 먼저 비우고 새 화면이 든다 — 같이 바꾸면 앞뒤 글자가 겹쳐 지저분하다
    page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, delay: 50, fill: 'backwards' })
    const now = getComputedStyle(layer).opacity
    dim.cancel()
    layer.animate([{ opacity: now }, { opacity: 0 }], { duration: 90, fill: 'forwards' })
    const done = () => { page.style.transformOrigin = ''; drop() }
    rise.finished.then(done, () => {})
    last = setTimeout(done, RISE_MS + 300)
  }
  /** 표를 다 그린 뒤에 떠오른다 — 그리는 중이면 끊겨 보인다. 고른 장면이 세 번 이어지면 시작 */
  const whenCalm = () => {
    const start = performance.now()
    let prev = start, calm = 0
    const tick = (now: number) => {
      calm = now - prev < 30 ? calm + 1 : 0
      prev = now
      if (calm >= 3 || performance.now() - start > CALM_MS) reveal()
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    last = setTimeout(reveal, CALM_MS + 300)
  }
  const timer = setInterval(() => {
    const passed = performance.now() - t0
    const path = window.location.pathname
    const here = PATH_RE.exec(path)?.[2] === date
    if (passed > MAX_MS || (!here && path !== from)) { drop(); return }
    const page = document.getElementById('mm-main')
    if (!here || !page?.querySelector('[data-report]')) return
    const ready = !!page.querySelector('[data-report-ready]')
    if (!topped) {
      topped = true
      // 숨겨 둔 동안 맨 위로 옮긴다 — 기록이 이미 왔으면 화면이 스스로 정한 자리(내 줄 등)를 건드리지 않는다
      if (window.scrollY > 0 && !ready) window.scrollTo({ top: 0, behavior: 'instant' })
    }
    if (ready || passed > DATA_WAIT_MS) { clearInterval(timer); whenCalm() }
  }, 16)
  return drop
}

export default function ReportOpen() {
  useEffect(() => {
    let drop: (() => void) | null = null
    const back = () => { drop?.(); drop = null }
    const start = (el: Element, leagueId: string, date: string) => {
      const here = PATH_RE.exec(window.location.pathname)
      if (!motionOk() || here?.[2] === date || document.querySelector('#mm-main.mm-rec-main')) return
      drop?.()
      prefetchDayBox(leagueId, date)
      drop = open(el.closest('[data-report-card]') ?? el, date)
    }
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href*="/boxscore/"]') : null
      // 기다리는 중에 다른 메뉴를 누르면 바로 비켜 준다
      if (!a && e.target instanceof Element && e.target.closest('a[href]')) back()
      if (!a || (a.target && a.target !== '_self')) return
      const url = new URL(a.href, window.location.href)
      const m = PATH_RE.exec(url.pathname)
      if (m && url.origin === window.location.origin && !url.searchParams.has('hl')) start(a, m[1], m[2])
    }
    const onOpen = (e: Event) => {
      const { el, date } = (e as CustomEvent<{ el: Element; date: string }>).detail
      const leagueId = /\/league\/[^/]+\/([^/]+)/.exec(window.location.pathname)?.[1]
      if (leagueId) start(el, leagueId, date)
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener(EVENT, onOpen)
    window.addEventListener('popstate', back)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener(EVENT, onOpen)
      window.removeEventListener('popstate', back)
      back()
    }
  }, [])
  return null
}
