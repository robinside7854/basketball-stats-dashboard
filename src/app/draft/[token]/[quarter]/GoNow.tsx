'use client'
// 짧은 링크로 들어온 사람을 드래프트 탭으로 바로 옮긴다(뒤로 가기에 이 화면이 남지 않게 replace).
import { useEffect } from 'react'

export default function GoNow({ to, label }: { to: string; label: string }) {
  useEffect(() => { window.location.replace(to) }, [to])
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-base font-bold break-keep">{label}로 이동 중</p>
      <a href={to} className="min-h-11 inline-flex items-center px-4 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-yellow)] text-[var(--mm-black)] text-sm font-bold">바로 가기</a>
    </main>
  )
}
