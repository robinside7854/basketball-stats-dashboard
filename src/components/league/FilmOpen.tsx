'use client'
// 하이라이트 날짜 카드 → 재생 화면 (2026-12-25 운영진)
//   날짜 카드(data-film-open)를 누르면 카드 속 장면 그림이 떠올라 재생기 크기로 커지고,
//   재생 화면이 준비되면 진짜 재생기(data-film-stage) 자리에 앉으며 스며든다.
//   · 이동은 건드리지 않는다(링크 그대로) · transform·opacity 만 움직인다(pressOrigin.ts 머리말)
//   · 뒤로가기 · 그림 누르기 · 4초 = 바로 치움 · 새 창 열기·동작 줄이기 기기에서는 하지 않는다.
import { useEffect } from 'react'
import { EASE, holdStill, motionOk } from '@/lib/motion/pressOrigin'
import { mainBox } from './ReportOpen'

const GROW_MS = 380
const MAX_MS = 4000

function fly(thumb: HTMLElement, date: string): (() => void) | null {
  const main = document.getElementById('mm-main')
  const box = mainBox()
  const img = thumb.querySelector('img')
  const r = thumb.getBoundingClientRect()
  if (!main || !box || !img || !img.naturalWidth || r.width === 0) return null
  // PC 재생기는 왼쪽 7/12 칸(FEED_PLAYER_COL) — 도착할 크기로 미리 만들어 두고 줄여서 시작한다
  const w = window.innerWidth >= 1024 ? box.width * 7 / 12 : box.width
  const h = w * 9 / 16
  const top = box.top + Math.min(140, Math.max(0, (box.height - h) / 3))
  const ghost = document.createElement('div')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.setAttribute('data-film-ghost', '')
  Object.assign(ghost.style, {
    position: 'fixed', zIndex: '48', left: `${box.left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px`,
    transformOrigin: '0 0', overflow: 'hidden', borderRadius: '12px', background: '#000', willChange: 'transform',
  })
  const copy = document.createElement('img')
  copy.src = img.currentSrc || img.src
  copy.alt = ''
  Object.assign(copy.style, { width: '100%', height: '100%', objectFit: 'cover', display: 'block' })
  const shade = document.createElement('span')
  Object.assign(shade.style, { position: 'absolute', inset: '0', background: 'rgba(0,0,0,0.28)' })
  ghost.append(copy, shade)
  document.body.appendChild(ghost)

  const at = (q: { left: number; top: number; width: number }) => `translate(${q.left - box.left}px, ${q.top - top}px) scale(${q.width / w})`
  const HOME = 'translate(0px, 0px) scale(1)'
  const grow = ghost.animate([{ transform: at(r) }, { transform: HOME }], { duration: GROW_MS, easing: EASE })
  // 뒤 화면은 옅게 — 목록이 재생 화면으로 바뀌는 순간이 어수선하지 않게
  const dim = main.animate([{ opacity: 1 }, { opacity: 0.2 }], { duration: 200, fill: 'forwards' })
  const release = holdStill()
  const t0 = performance.now()
  let over = false
  let settle: Animation | null = null
  let last: ReturnType<typeof setTimeout> | undefined
  const drop = () => {
    release()
    over = true
    clearInterval(timer); clearTimeout(last)
    grow.cancel(); settle?.cancel(); dim.cancel(); ghost.remove()
  }
  const land = (stage: Element | null) => {
    if (over || settle) return
    clearInterval(timer)
    const s = stage?.getBoundingClientRect()
    const seen = s && s.bottom > 0 && s.top < window.innerHeight
    dim.cancel()
    main.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 220 })
    settle = seen
      ? ghost.animate([{ transform: HOME, opacity: 1 }, { transform: at(s), opacity: 1, offset: 0.6 }, { transform: at(s), opacity: 0 }], { duration: 380, easing: EASE, fill: 'forwards' })
      : ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' })
    settle.finished.then(drop, () => {})
    last = setTimeout(drop, 600)
  }
  const timer = setInterval(() => {
    const now = performance.now()
    if (now - t0 > MAX_MS) { land(null); return }
    if (now - t0 < GROW_MS || new URLSearchParams(window.location.search).get('date') !== date) return
    const stage = document.querySelector('[data-film-stage]')
    if (stage) land(stage)
  }, 40)
  ghost.addEventListener('click', () => land(null))
  return drop
}

export default function FilmOpen() {
  useEffect(() => {
    let drop: (() => void) | null = null
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !motionOk()) return
      const a = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-film-open]') : null
      const thumb = (a?.closest('[data-film-card]') ?? a)?.querySelector<HTMLElement>('[data-film-thumb]')
      if (!a?.dataset.filmOpen || !thumb) return
      drop?.()
      drop = fly(thumb, a.dataset.filmOpen)
    }
    const onBack = () => { drop?.(); drop = null }
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', onBack)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('popstate', onBack)
      drop?.()
    }
  }, [])
  return null
}
