'use client'
// 맞붙은 판의 고른 칸이 「미끄러져」 옮겨 가는 남색 칸 (2026-12-09 운영진 — 반응성 개선 ②).
//
// 쓰는 법: 판(한 줄짜리 맞붙은 판) 칸에 className="mm-slide" 를 더하고 맨 앞에 <SlideMark /> 하나.
//   고른 칸 = aria-pressed="true" · aria-selected="true" · aria-current="page" 인 자식.
//   판이 준비되면(data-slide-ready) 칸 바탕은 투명해지고, 이 칸이 그 밑을 0.2초 동안 옮겨 간다.
//   준비 전(서버 그림)은 종전처럼 칸이 직접 남색이라 깜빡임이 없다. 동작 줄이기 기기에서는 옮기지 않고 바로 놓인다.
//   ⚠ 여러 줄(wrap) 판에는 쓰지 않는다 — 한 줄 판 전용.
import { useLayoutEffect, useRef } from 'react'

const ACTIVE = '[aria-pressed="true"],[aria-selected="true"],[aria-current="page"]'

export default function SlideMark() {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const mark = ref.current
    const board = mark?.parentElement
    if (!mark || !board) return
    const place = () => {
      const on = Array.from(board.children).find(c => c !== mark && c.matches(ACTIVE)) as HTMLElement | undefined
      if (!on) { mark.style.opacity = '0'; return }
      mark.style.opacity = '1'
      mark.style.width = `${on.offsetWidth}px`
      mark.style.height = `${on.offsetHeight}px`
      mark.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`
    }
    place()
    board.dataset.slideReady = ''
    // 처음 자리는 움직이지 않고 놓은 뒤, 다음 그림부터 옮겨 간다
    const raf = requestAnimationFrame(() => { mark.dataset.moving = '' })
    const mo = new MutationObserver(place)
    mo.observe(board, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected', 'aria-current'], childList: true })
    const ro = new ResizeObserver(place)
    ro.observe(board)
    // 칸 폭이 글자 폭을 따라가는 판(mm-seg-full)은 판 크기가 그대로여도 글꼴이 늦게 오면 칸 폭이 바뀐다 — 칸도 지켜본다(2026-12-20)
    for (const c of Array.from(board.children)) if (c !== mark) ro.observe(c)
    return () => { cancelAnimationFrame(raf); mo.disconnect(); ro.disconnect(); delete board.dataset.slideReady }
  }, [])
  return <span ref={ref} className="mm-slide-mark" aria-hidden />
}
