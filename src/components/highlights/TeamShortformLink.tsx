'use client'
// 파란날개 하이라이트 첫 화면의 「숏폼 모음」 바로가기 (2026-12-19 사용자) — 팀 PIN 편집 모드에서만 보인다.
import Link from 'next/link'
import { Star, ChevronRight } from 'lucide-react'
import { useEditMode } from '@/contexts/EditModeContext'

export default function TeamShortformLink({ href }: { href: string }) {
  const { isEditMode } = useEditMode()
  if (!isEditMode) return null
  return (
    <Link href={href}
      className="mm-press flex items-center gap-3 min-h-11 px-4 py-3 font-bold text-sm break-keep"
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', color: 'var(--mm-ink)' }}>
      <Star size={18} aria-hidden style={{ color: 'var(--mm-yellow-strong)' }} fill="currentColor" />
      <span className="flex-1">숏폼 모음 · 담은 장면 이어 보기</span>
      <ChevronRight size={16} aria-hidden style={{ color: 'var(--mm-muted)' }} />
    </Link>
  )
}
