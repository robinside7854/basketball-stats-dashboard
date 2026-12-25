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
import { track } from '@vercel/analytics'
import { usePathname } from 'next/navigation'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ChevronRight, ClipboardList, Sparkles, Wallet } from 'lucide-react'
import ChargeGuideSheet, { type ChargeGuide } from '@/components/league/wallet/ChargeGuideSheet'
import { useCurrentUser } from '@/contexts/LeagueAuthContext'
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

  // 미라클 월렛(2026-11-09) — 월렛을 켠 팀에서 로그인한 회원에게 잔액과 함께 보인다.
  //   (2026-12-19 운영진) 바로가기 줄 전체를 지갑 카드 한 장으로 — 잔액 크게 · 「충전」 바로 · AI·드래프트·인스타는 카드 안 아랫줄.
  type WalletInfo = {
    name: string; balance: number | null; bank: string | null; auto_charge: boolean
    bonus_min: number | null; bonus_pct: number; nonRegular: number; passMonth: string | null
  }
  const [wallet, setWallet] = useState<WalletInfo | null>(null)
  const [chargeOpen, setChargeOpen] = useState(false)
  useEffect(() => {
    if (!user) return
    let alive = true
    fetch(`/api/leagues/${leagueId}/wallet`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((j: {
        enabled: boolean; name?: string; bank?: string | null; auto_charge?: boolean; months?: string[]
        rules?: { bonus_min?: number | null; bonus_pct?: number } | null
        me?: { balance: number; tickets?: { kind: string; month: string | null; status: string }[] } | null
      } | null) => {
        if (!alive) return
        if (!j?.enabled) { setWallet(null); return }
        const tickets = j.me?.tickets ?? []
        const thisMonth = j.months?.[0] ?? null
        const hasPass = !!thisMonth && tickets.some(t => t.kind === 'regular_pass' && t.month === thisMonth && (t.status === 'active' || t.status === 'used'))
        setWallet({
          name: j.name ?? '월렛', balance: j.me?.balance ?? null, bank: j.bank ?? null, auto_charge: !!j.auto_charge,
          bonus_min: j.rules?.bonus_min ?? null, bonus_pct: j.rules?.bonus_pct ?? 0,
          nonRegular: tickets.filter(t => t.kind === 'non_regular' && t.status === 'active').length,
          passMonth: hasPass ? thisMonth : null,
        })
      })
      .catch(() => {})
    return () => { alive = false }
  }, [leagueId, user])

  // 지갑 카드 아랫줄 바로가기(AI 분석·드래프트·인스타그램 — 어드민 가이드는 2026-12-05 삭제)
  const items: MenuItem[] = [
    // AI 분석(2026-12-05 운영진) — 「내 얘기」를 보러 오는 곳. 이 화면에선 폰 떠 있는 AI 단추를 숨긴다(겹침)
    ...(user && clubFeatures.ai ? [{ track: 'ai', href: `${base}/analysis`, Icon: Sparkles, label: 'AI 분석', short: 'AI 분석' }] : []),
    ...(showDraft && clubFeatures.draft ? [{ track: 'draft', href: `${base}/draft`, Icon: ClipboardList, label: '드래프트', short: '드래프트' }] : []),
    ...(instagram ? [{ track: 'instagram', href: instagram, Icon: InstaLucide, label: '인스타그램', short: '인스타', external: true }] : []),
  ]
  const guide: ChargeGuide | null = wallet && chargeOpen ? {
    purpose: '충전', price: 0, balance: wallet.balance ?? 0, bank: wallet.bank, auto_charge: wallet.auto_charge,
    bonus_min: wallet.bonus_min, bonus_pct: wallet.bonus_pct,
  } : null
  const shortcuts = (
    <>
      <WalletCard wallet={user ? wallet : null} walletHref={`${base}/wallet`} items={items}
        onCharge={() => { track('profile_click', { what: 'charge' }); setChargeOpen(true) }} />
      <ChargeGuideSheet mode="charge" guide={guide} onClose={() => setChargeOpen(false)} walletHref={`${base}/wallet`} />
    </>
  )
  // PC 왼쪽 칸 아래에는 계정만 — 월렛·드래프트는 PC·폰 모두 제목 바로 아래(2026-11-09 운영진 — PC 에서도 안 보였다)
  const side = <AccountCard leagueId={leagueId} />

  return (
    <div className="space-y-24px">
      <h2 className="mm-page-title">프로필</h2>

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
          {items.length > 0 && <div className="lg:max-w-[360px]" style={{ background: "var(--mm-panel)", border: "1px solid var(--mm-rule)", borderRadius: "var(--mm-radius-ctl)" }}>{shortcuts}</div>}
          {/* 비로그인: 앱 설치만 남는 계정 카드 */}
          <div className="lg:max-w-[360px]"><AccountCard leagueId={leagueId} /></div>
        </>
      )}
    </div>
  )
}

type MenuItem = { track: string; href: string; Icon: LucideIcon | ((p: { size?: number }) => React.ReactElement); label: string; external?: boolean; right?: string; short?: string }

const monthLabel = (m: string) => `${Number(m.slice(5, 7))}월`

function WalletCard({ wallet, walletHref, items, onCharge }: {
  wallet: { name: string; balance: number | null; nonRegular: number; passMonth: string | null } | null
  walletHref: string
  items: MenuItem[]
  onCharge: () => void
}) {
  if (!wallet && items.length === 0) return null
  const bal = wallet?.balance ?? null
  return (
    <section aria-label={wallet ? wallet.name : '바로가기'} className="px-16px sm:px-16px py-16px space-y-8px" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
      {wallet && (
        <div className="px-16px py-16px" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
          <div className="flex items-end justify-between gap-16px">
            <Link href={walletHref} onClick={() => track('profile_click', { what: 'wallet' })} className="min-w-0 block">
              <span className="flex items-center gap-4px text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
                <Wallet size={16} aria-hidden />{wallet.name}<ChevronRight size={16} aria-hidden />
              </span>
              <span className="block font-black text-[30px] leading-tight tabular-nums whitespace-nowrap" style={{ color: bal != null && bal < 0 ? 'var(--mm-live-bg)' : 'var(--mm-ink)' }}>
                {bal != null ? `${bal.toLocaleString()}P` : '—'}
              </span>
            </Link>
            {bal != null && (
              <button type="button" onClick={onCharge} className="mm-press shrink-0 min-h-11 px-5 text-sm font-black"
                style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>
                충전
              </button>
            )}
          </div>
          {(wallet.passMonth || wallet.nonRegular > 0) && (
            <div className="mt-4px flex flex-wrap gap-x-16px gap-y-4px text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
              {wallet.passMonth && <span className="whitespace-nowrap">{monthLabel(wallet.passMonth)} 정규권</span>}
              {wallet.nonRegular > 0 && <span className="whitespace-nowrap">비정규 티켓 {wallet.nonRegular}장</span>}
            </div>
          )}
        </div>
      )}
      {items.length > 0 && (
        <nav aria-label="바로가기" className="grid grid-flow-col auto-cols-fr gap-4px">
          {items.map(it => (
            <Link
              key={it.href + it.label}
              href={it.href}
              title={it.label}
              onClick={() => track('profile_click', { what: it.track })}
              {...(it.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="flex items-center justify-center gap-1.5 min-h-11 px-1 hover:bg-[color:var(--mm-panel-alt)]"
              style={{ color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
            >
              <it.Icon size={18} aria-hidden />
              <span className="text-sm font-bold whitespace-nowrap">{it.short ?? it.label}</span>
            </Link>
          ))}
        </nav>
      )}
    </section>
  )
}
