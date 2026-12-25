'use client'
// 아래 메뉴 · 위 탭 · 서브탭 = 짧게 흐려졌다 나타남 (2026-12-25 운영진)
//   누르면 지금 화면이 바로 옅어지고(눌린 티), 새 화면은 globals.css 의 mm-view-enter 로 밝아진다.
//   새 화면은 본문 칸이 새로 만들어지므로(key=경로) 되돌릴 것이 없다. 이동이 안 되면 4초 뒤 되돌린다.
import { useEffect } from 'react'
import { motionOk } from '@/lib/motion/pressOrigin'

export default function TabFade() {
  useEffect(() => {
    let undo = () => {}
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !motionOk()) return
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('nav[aria-label="주요 메뉴"] a, nav[aria-label="섹션 서브 메뉴"] a, [data-mm-tabs] a') : null
      const main = document.getElementById('mm-main')
      // 기록 화면은 나가기 전에 확인을 묻는다 — 흐려진 채 남지 않게 하지 않는다
      if (!a || !main || main.classList.contains('mm-rec-main') || new URL(a.href).pathname === window.location.pathname) return
      undo()
      const fade = main.animate([{ opacity: 1 }, { opacity: 0.25 }], { duration: 100, fill: 'forwards' })
      const t = setTimeout(() => fade.cancel(), 4000)
      undo = () => { clearTimeout(t); fade.cancel() }
    }
    const back = () => undo()
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', back)
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('popstate', back); undo() }
  }, [])
  return null
}
