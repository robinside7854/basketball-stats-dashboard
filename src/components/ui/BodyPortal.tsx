'use client'
// 화면 전체를 덮는 창은 body 바로 아래로 옮겨 그린다.
// 리그 화면 상자 안에 그대로 두면, 상자의 효과(transform 등) 때문에 「화면 고정」이 상자 기준이 돼
// 창이 페이지 위쪽에 붙고 스크롤해서 올라가야 보였다(2026-12-03 드래프트 지명 공개).
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export default function BodyPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저에서만 body 가 있다
  useEffect(() => { setMounted(true) }, [])
  if (!mounted) return null
  return createPortal(<div className="mm-portal">{children}</div>, document.body)
}
