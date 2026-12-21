'use client'
// 홈 「2026 리캡」 단추 (2026-12-21 운영진) — 지금은 운영진에게만 보인다(lib/recap/config.ts 의 RECAP_AUDIENCE).
//   회원 화면으로 보기(미리보기)를 켜면 회원과 똑같이 사라진다. 서버 입구(/recap)도 같은 규칙으로 막는다.
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { track } from '@vercel/analytics'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { RECAP_AUDIENCE, RECAP_YEAR } from '@/lib/recap/config'

export default function RecapHomeCard({ base, isMember }: { base: string; isMember: boolean }) {
  const { isEditMode } = useLeagueEditMode()
  const open = RECAP_AUDIENCE === 'member'
  if (!isEditMode && !(open && isMember)) return null
  return (
    <Link href={`${base}/recap`} prefetch={false} onClick={() => track('recap_click', { what: 'open' })}
      className="mm-press flex items-center gap-3 px-4 py-3.5"
      style={{ background: 'var(--mm-ink)', color: '#fff', borderRadius: 'var(--mm-radius-card)' }}>
      <span className="text-3xl font-black tabular-nums leading-none whitespace-nowrap" style={{ color: 'var(--mm-yellow)' }}>{RECAP_YEAR}</span>
      <span className="min-w-0 flex-1 break-keep">
        <span className="block text-base font-black">나의 한 해 리캡</span>
        <span className="block text-xs" style={{ color: 'rgba(255,255,255,0.78)' }}>{open ? '올해 내 농구 돌아보기' : '운영진에게만 보여요'}</span>
      </span>
      <ChevronRight size={20} aria-hidden className="shrink-0" />
    </Link>
  )
}
