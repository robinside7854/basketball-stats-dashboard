'use client'
// 폰 전역 「AI 분석」 떠 있는 단추 (2026-11-29 운영진) — 왼쪽 아래(오른쪽은 「맨 위로」·회원 보기 토글 자리),
//   하단 메뉴 바로 위. 작게(44px) 두고 기록·드래프트·분석 화면에서는 숨긴다. PC 는 상단 「분석」 탭.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { track } from '@vercel/analytics'
import { useClub } from '@/contexts/ClubContext'

export default function FloatingChatButton({ base }: { base: string }) {
  const pathname = usePathname()
  const { features } = useClub()
  if (!features.ai) return null
  if (['/analysis', '/record', '/draft'].some(p => pathname.startsWith(base + p))) return null
  return (
    <Link href={`${base}/analysis`} onClick={() => track('ai_fab_open')} aria-label="AI 분석 열기" title="AI 분석"
      className="mm-draft-hide lg:hidden fixed left-3 z-40 inline-flex items-center justify-center w-11 h-11 rounded-full"
      style={{ bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))', background: 'var(--mm-ink)', color: 'var(--mm-yellow)', boxShadow: 'var(--mm-shadow-md)', opacity: 0.92 }}>
      <Sparkles size={20} aria-hidden />
    </Link>
  )
}
