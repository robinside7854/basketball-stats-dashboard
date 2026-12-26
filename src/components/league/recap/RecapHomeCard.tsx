'use client'
// 홈 「2026 리캡」 단추 (2026-12-21 운영진) — 운영진은 늘, 회원은 올해 마지막 경기일 기록이 끝나면 저절로(lib/recap/gate.ts).
//   회원 화면으로 보기(미리보기)를 켜면 회원과 똑같이 사라진다. 서버 입구(/recap)도 같은 규칙으로 막는다.
//   두근거림(2026-12-26 운영진) — 회원에게 열렸고 이 기기에서 아직 안 눌러 봤을 때만. CSS 만 쓰므로 서버 요청은 없다.
import { useSyncExternalStore } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { track } from '@vercel/analytics'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { RECAP_LAST_DAY, RECAP_YEAR } from '@/lib/recap/config'
import type { RecapGate } from '@/lib/recap/gate'

const SEEN_KEY = `mm_recap_opened:${RECAP_YEAR}`
const subscribe = (cb: () => void) => { window.addEventListener('storage', cb); return () => window.removeEventListener('storage', cb) }
const readSeen = () => { try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return true } }

export default function RecapHomeCard({ base, isMember, gate }: { base: string; isMember: boolean; gate: RecapGate }) {
  const { isEditMode } = useLeagueEditMode()
  const open = gate.open
  const seen = useSyncExternalStore(subscribe, readSeen, () => true)
  const beat = open && !seen
  const [, m, d] = RECAP_LAST_DAY.split('-').map(Number)
  // 운영진에게만 보이는 줄 — 언제 열리는지(그날은 마감한 경기 수까지)
  const wait = gate.total > 0 ? `기록 ${gate.done}/${gate.total} · 끝나면 회원 공개` : `${m}/${d} 기록 끝나면 회원 공개`
  if (!isEditMode && !(open && isMember)) return null
  return (
    <Link href={`${base}/recap`} prefetch={false} onClick={() => {
      track('recap_click', { what: 'open', beat })
      try { localStorage.setItem(SEEN_KEY, '1') } catch { /* 저장이 막힌 기기 */ }
    }}
      className="mm-press relative flex items-center gap-16px px-16px lg:px-24px py-16px"
      style={{ background: 'var(--mm-ink)', color: '#fff', borderRadius: 'var(--mm-radius-card)' }}>
      {beat && <span aria-hidden className="mm-beat-ring" />}
      <span className={`text-3xl font-black tabular-nums leading-none whitespace-nowrap ${beat ? 'mm-beat' : ''}`} style={{ color: 'var(--mm-yellow)' }}>{RECAP_YEAR}</span>
      <span className="min-w-0 flex-1 break-keep">
        <span className="block text-base font-black">나의 한 해 리캡</span>
        <span className="block text-xs" style={{ color: 'rgba(255,255,255,0.78)' }}>{open ? `${RECAP_YEAR}년 내 농구 돌아보기` : wait}</span>
      </span>
      {/* PC 는 누르는 자리가 보이게 노란 단추 모양(2026-12-26 운영진) · 폰은 화살표만 */}
      <span className="shrink-0 inline-flex items-center gap-1 text-sm font-bold whitespace-nowrap lg:min-h-11 lg:px-5 lg:bg-[color:var(--mm-yellow)] lg:text-[color:var(--mm-black)] lg:rounded-[var(--mm-radius-ctl)]">
        <span className="hidden lg:inline">리캡 보기</span>
        <ChevronRight size={20} aria-hidden className={`shrink-0 ${beat ? 'mm-beat-go' : ''}`} />
      </span>
    </Link>
  )
}
