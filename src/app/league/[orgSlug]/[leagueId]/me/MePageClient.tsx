'use client'
// "내 기록" 탭 본문(Task 4-A/4-B) — 상단 네비에서 라커룸이 빠지고 유저 칩·로그아웃·접속현황·
// 테마 토글이 이 페이지로 내려오면서 생긴 유일한 계정/개인 화면.
//   비로그인: LoginTeaser(홈 위젯과 달리 닫기 없이 항상 노출 — 여기가 목적지이므로)
//   로그인: PersonalDashboard 를 그대로 재사용(새로 만들지 않음)
//   바로가기: 드래프트(진행 중 · 어드민만) — 내 하이라이트는 대시보드 「내 베스트샷」 카드로(2026-10-12)
//     — 선수 명단·팀 순위는 스탯 탭으로, 설정은 상단 바 어드민 버튼으로 이동했다(둘 다 여기서 제거,
//       2026-08-08 stats-umbrella-move 기준 갱신).
//   계정: 아이디 · 비밀번호 변경 · 앱 설치 · 로그아웃을 AccountCard 한 장으로(2026-10-17 — 종전엔 프로필 카드
//     아래와 페이지 맨 아래로 갈라져 있었다). 둘러보기 버튼은 기능 자체가 삭제되어 함께 제거했다(Task 4-A).
import { useClub } from '@/contexts/ClubContext'
import { InstagramIcon } from '@/components/league/InstagramLink'
const InstaLucide = ({ size = 20 }: { size?: number }) => <InstagramIcon className="" size={size} />
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BookOpen, ClipboardList, LayoutGrid, Wallet } from 'lucide-react'
import { useCurrentUser } from '@/contexts/LeagueAuthContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { useActiveDraft } from '@/lib/hooks/useActiveDraft'
import { deriveLeagueBase } from '../_components/LeagueLayoutClient'
import PersonalDashboard, { LoginTeaser, AccountCard } from '@/components/league/auth/PersonalDashboard'
import MePageSkeleton from '@/components/league/auth/MePageSkeleton'

interface Props {
  orgSlug: string
  leagueId: string
}

export default function MePageClient({ orgSlug, leagueId }: Props) {
  const pathname = usePathname()
  // 미들웨어 slug→UUID rewrite 때문에 leagueId prop 은 UUID → 링크는 브라우저 경로(slug) 기준으로
  // 만든다(settings/page.tsx 의 socialHref 와 동일 패턴). base 유도는 정규식 치환이 아니라
  // LeagueLayoutClient 와 공유하는 세그먼트 분해 함수로 — orgSlug/리그 slug 가 'me' 로 시작하면
  // /\/me.*$/ 가 앞쪽에서 먼저 매치돼 base 가 '/league' 로 잘리는 함정이 있었다 (Minor 3).
  const base = deriveLeagueBase(pathname, orgSlug, leagueId)
  const { user, loading: authLoading } = useCurrentUser()

  // 드래프트 바로가기 — 드래프트는 주장·어드민 전용이 됐다(2026-10-12) → 편집 모드(어드민 ∥ CEO)에게만,
  //   그리고 현재 분기에 진행 중인 세션이 있을 때만. 레이아웃 드래프트 탭과 같은 훅(useActiveDraft)으로 판정한다.
  const showDraft = useActiveDraft(leagueId)
  const club = useClub()
  const clubFeatures = club.features
  const instagram = club.settings.instagram_url ?? null
  const { isEditMode } = useLeagueEditMode()

  // 미라클 월렛(2026-11-09) — 월렛을 켠 팀에서 로그인한 회원에게 잔액과 함께 바로가기를 보인다.
  const [wallet, setWallet] = useState<{ name: string; balance: number | null } | null>(null)
  useEffect(() => {
    if (!user) return
    let alive = true
    fetch(`/api/leagues/${leagueId}/wallet`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((j: { enabled: boolean; name?: string; me?: { balance: number } | null } | null) => {
        if (alive) setWallet(j?.enabled ? { name: j.name ?? '월렛', balance: j.me?.balance ?? null } : null)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [leagueId, user])

  // 바로가기(월렛·드래프트·인스타그램·가이드) — 세로 줄 대신 아이콘 하나 → 누르면 작은 메뉴(2026-12-03 운영진).
  //   프로필 카드가 맨 위에 오도록 프로필 머리 오른쪽에 둔다.
  const items: MenuItem[] = [
    ...(user && wallet ? [{ href: `${base}/wallet`, Icon: Wallet, label: wallet.name, right: wallet.balance != null ? `${wallet.balance.toLocaleString()}P` : undefined }] : []),
    ...(showDraft && clubFeatures.draft ? [{ href: `${base}/draft`, Icon: ClipboardList, label: '드래프트' }] : []),
    ...(instagram ? [{ href: instagram, Icon: InstaLucide, label: '인스타그램', external: true }] : []),
    { href: `${base}/guide`, Icon: BookOpen, label: '이용 가이드' },
    ...(isEditMode ? [{ href: `${base}/guide/admin`, Icon: BookOpen, label: '어드민 가이드' }] : []),
  ]
  const shortcuts = <ShortcutMenu items={items} />
  // PC 왼쪽 칸 아래에는 계정만 — 월렛·드래프트는 PC·폰 모두 제목 바로 아래(2026-11-09 운영진 — PC 에서도 안 보였다)
  const side = <AccountCard leagueId={leagueId} />

  return (
    <div className="space-y-3 lg:space-y-4">
      <h2 className="font-black text-[28px] lg:text-[32px] leading-none text-[color:var(--mm-ink)] tracking-tight">내 기록</h2>

      {authLoading ? (
        <MePageSkeleton />
      ) : user ? (
        <>
          {/* 월렛·드래프트 바로가기는 왼쪽 칸 맨 위(폰은 맨 위) — 칸 폭에 맞춰 아래 프로필·계정 박스와 끝선이 같다.
              종전엔 720px 따로 된 줄이라 아래 두 칸과 끝선이 어긋났다(2026-11-10 운영진 「박스 간 통일감」). */}
          <PersonalDashboard leagueId={leagueId} orgSlug={orgSlug} base={base} side={side} headerAction={shortcuts} />
          <div className="lg:hidden"><AccountCard leagueId={leagueId} /></div>
        </>
      ) : (
        <>
          <LoginTeaser />
          <div className="flex justify-end">{shortcuts}</div>
          {/* 비로그인: 앱 설치만 남는 계정 카드 */}
          <div className="lg:max-w-[360px]"><AccountCard leagueId={leagueId} /></div>
        </>
      )}
    </div>
  )
}

type MenuItem = { href: string; Icon: LucideIcon | ((p: { size?: number }) => React.ReactElement); label: string; external?: boolean; right?: string }

function ShortcutMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="바로가기"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="mm-press inline-flex items-center justify-center w-11 h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
        style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}
      >
        <LayoutGrid size={20} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 z-30 w-[220px] py-1"
          style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', boxShadow: 'var(--mm-shadow-md)' }}
        >
          {items.map(it => (
            <Link
              key={it.href + it.label}
              href={it.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              {...(it.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="flex items-center gap-3 px-3 min-h-[44px] hover:bg-[color:var(--mm-panel-alt)] break-keep"
              style={{ color: 'var(--mm-ink)' }}
            >
              <it.Icon size={18} aria-hidden />
              <span className="flex-1 font-bold text-sm whitespace-nowrap">{it.label}</span>
              {it.right && <span className="font-black text-sm tabular-nums whitespace-nowrap">{it.right}</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
