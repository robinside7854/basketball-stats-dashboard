'use client'
import ScrollAssist from '@/components/league/ScrollAssist'
import FloatingChatButton from '@/components/league/analysis/FloatingChatButton'
import { ClubProvider, useClub } from '@/contexts/ClubContext'
import type { ClubFeatures, ClubSettings } from '@/lib/club/features'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useTheme } from 'next-themes'
import { LeagueEditModeProvider, useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { LeagueQuarterProvider } from '@/contexts/LeagueQuarterContext'
import { LeagueAuthProvider, useCurrentUser } from '@/contexts/LeagueAuthContext'
import { PlayerCardProvider } from '@/contexts/PlayerCardContext'
import NoticeBell from '@/components/league/notify/NoticeBell'
import { Unlock, Home, Calendar, PlayCircle, LogIn, User as UserIcon, UserPlus, Settings, Sun, Moon, ChartColumn, Sparkles, Shuffle } from 'lucide-react'
import { Toaster } from '@/components/ui/sonner'
import { Basketball } from '@/components/league/BasketballIcons'
import type { Quarter } from '@/types/league'

const LoginModal = dynamic(() => import('@/components/league/auth/LoginModal'), { ssr: false })
import CompetitionSwitcher from '@/components/league/CompetitionSwitcher'
import PlayerSearch from '@/components/league/PlayerSearch'
import { rememberLeague } from '@/lib/lastLeague'
import { usePendingSignups } from '@/lib/hooks/usePendingSignups'
import { usePendingCharges } from '@/lib/hooks/usePendingCharges'
import { useActiveDraft } from '@/lib/hooks/useActiveDraft'

// 미들웨어가 slug URL(/league/miracle/2026)을 UUID 경로로 internal rewrite 하므로
// useParams()/props 의 leagueId 는 UUID 지만, usePathname() 은 브라우저의 slug URL 을 반환한다.
// 둘을 그대로 비교하면(base=UUID vs pathname=slug) 활성 탭 판정이 '항상 false' → 인디케이터가 전혀 안 뜬다.
// → base 를 브라우저 경로에서 직접 추출해 href·활성판정을 같은 기준(slug)으로 맞춘다.
export function deriveLeagueBase(pathname: string, orgSlug: string, leagueId: string): string {
  const seg = pathname.split('/')  // ['', 'league', orgSlug, idOrSlug, ...]
  if (seg[1] === 'league' && seg[2] && seg[3]) return `/${seg[1]}/${seg[2]}/${seg[3]}`
  return `/league/${orgSlug}/${leagueId}`
}

// 테마 토글 — 아이콘만. 전에는 '내 기록' 탭 안에 있어서 테마를 바꾸려면 개인 화면까지 들어가야 했다.
// 헤더 우측에 두면 데스크톱·모바일 어느 화면에서든 한 번에 닿는다 (2026-08-15).
//
// ⚠ 현재 테마를 JS 상태로 읽어 아이콘을 고르면 안 된다. next-themes 의 theme 은 첫 렌더에
//   undefined 라서 서버/클라이언트 마크업이 어긋나고(hydration), mounted 가드를 두면 이번엔
//   첫 프레임에 아이콘이 없는 빈 버튼이 보인다. 헤더는 모든 화면에 뜨므로 그 깜빡임이 매번 보인다.
//   → 아이콘·설명 문구 전환을 전부 CSS 로 한다. `globals.css` 의 `@custom-variant dark (&:is(.dark *))`
//     덕에 `dark:` 가 <html>.dark 를 따라가므로, 두 벌을 다 그려두고 CSS 가 하나만 보여주면
//     JS 상태가 아예 필요 없다. 클릭 시점에는 이미 마운트 후라 resolvedTheme 을 안전하게 읽는다.
function ThemeToggleButton() {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
      className="flex items-center justify-center w-11 h-11 rounded-[var(--mm-radius-ctl)] text-[color:var(--mm-muted)] hover:text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel-alt)] transition-colors cursor-pointer btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
    >
      <Moon size={20} aria-hidden className="block dark:hidden" />
      <Sun size={20} aria-hidden className="hidden dark:block" />
      {/* 접근성 이름도 같은 방식으로 갈라 둔다 — 아이콘만으로는 무엇으로 바뀌는지 안 읽힌다 */}
      <span className="sr-only block dark:hidden">다크 모드로 전환</span>
      <span className="sr-only hidden dark:block">라이트 모드로 전환</span>
    </button>
  )
}

function TabNav({ orgSlug, leagueId, leagueName, onOpenLogin, showDraft }: { orgSlug: string; leagueId: string; leagueName: string | null; onOpenLogin: () => void; showDraft: boolean }) {
  const pathname = usePathname()
  const { isEditMode, isAdminSession } = useLeagueEditMode()
  // 대기 중인 가입 신청 건수 — 톱니바퀴 배지용. 홈 카드와 같은 훅을 보므로 요청은 한 번만 나가고
  // 승인 직후 둘이 함께 사라진다. 어드민이 아니면 훅이 아예 요청하지 않는다.
  const signupCount = usePendingSignups(leagueId).length
  // 확인을 기다리는 월렛 충전 요청(2026-11-09 운영진) — 가입 신청과 같은 빨간 배지에 더한다.
  const chargeCount = usePendingCharges(leagueId)
  const pendingCount = signupCount + chargeCount
  const pendingLabel = [signupCount > 0 ? `가입 신청 ${signupCount}건` : '', chargeCount > 0 ? `충전 요청 ${chargeCount}건` : '']
    .filter(Boolean).join(' · ')
  const { user, loading: authLoading } = useCurrentUser()

  // #5 가입 승인 대기 배지 — 가입 접수 시 저장한 플래그(로그인되면 해제)
  const [signupPending, setSignupPending] = useState(false)
  useEffect(() => {
    try {
      // mm_member: 이 기기에서 로그인한 적 있음 — 로그인이 풀렸을 때 잠금 화면이 「다시 로그인」으로 바로 열린다(PrivateLeagueGate)
      if (user) { localStorage.removeItem(`mm_signup_pending:${leagueId}`); localStorage.setItem(`mm_member:${leagueId}`, '1'); setSignupPending(false) }
      else setSignupPending(!!localStorage.getItem(`mm_signup_pending:${leagueId}`))
    } catch { /* 무시 */ }
  }, [user, leagueId])

  const base = deriveLeagueBase(pathname, orgSlug, leagueId)

  // "내 기록" 탭 라벨 — 로그인 시 유저 이름(인스타 프로필 탭 패턴), 비로그인 시 가입 유도 문구.
  // aria-label 은 라벨이 사람 이름/문구로 바뀌어도 스크린리더가 "여기가 내 기록·계정 영역"임을
  // 읽을 수 있도록 목적지 의미를 고정으로 유지한다(Task 1-A).
  const meLabel = user ? (user.name?.trim() || user.login_id) : '가입하기'
  const meAriaLabel = user ? `내 기록 — ${meLabel}` : '내 기록 — 가입하기'

  // 상위 메뉴 — 선수 명단·팀 순위는 스탯 우산으로 이동, 경기 탭은 원래대로 경기 3개만 남는다
  // (2026-08-08, stats-umbrella-move — 직전 커밋의 '팀/경기' 통합을 되돌림).
  // URL 은 그대로 유지(SEO/기존 링크 보존).
  // Stathead 는 2026-07-19 삭제 (사용 미미).
  //
  // 2026-08-15 — 탭에서 두 항목을 뺐다. 둘 다 '탭 줄'에 있으면 안 되는 것들이었다.
  //   · '설정' : 우측 톱니바퀴와 같은 곳으로 가는 중복 입구였다. 톱니가 더 직관적이라 탭을 지운다.
  //   · '내 기록(사용자 이름)' : 다른 탭과 생김새가 같아 누르는 자리인지 구분이 안 됐다.
  //     우측 상단 프로필 칩(사진+이름)으로 옮겼다 — 모바일 하단 탭이 이미 쓰던 패턴과 같다.
  //   두 경로 모두 우측 액션 영역에서 닿으므로 진입 자체가 사라진 건 아니다.
  const clubFeatures = useClub().features
  // PC 탭 아이콘(2026-12-03 운영진 — 글자만 있어 심심했다, 폰 하단 메뉴와 같은 아이콘)
  const tabs: { href: string; label: string; match: string[]; ariaLabel?: string; Icon?: typeof Home }[] = [
    // 2026-11-24 운영진: PC 는 홈 · 경기 · 스탯 · 하이라이트(홈이 맨 왼쪽 — 폰만 홈이 가운데)
    { href: base, label: '홈', match: [], Icon: Home },
    { href: `${base}/schedule`, label: '경기', match: [`${base}/schedule`, `${base}/boxscore`, `${base}/record`], Icon: Calendar },
    // 선수 명단 탭 부활(2026-10-16 사용자 요청) — 경기와 스탯 사이
    // 리뉴얼 R2 (2026-10-31): 「스탯」 탭을 「선수」에 합쳤다 — 선수 탭이 명단 + 순위. 옛 스탯·팀·기록실 화면은
    //   주소로는 그대로 열리고(선수 탭 「표로 보기」·홈 링크) 선수 탭이 켜진다. 「하이라이트」 → 「영상」.
    //   되돌리기: docs/renewal-rollback.md (R2).
    // 2026-11 운영진: 「선수」 → 「기록」(서브탭 리더보드 · 선수 · 팀). 기록실(/records)은 운영진 전용 「영상」 서브탭.
    // 2026-11-04: 기록실(/records, 운영진)은 다시 「기록」 탭 안 — 서브탭 명단 · 리더보드 · 팀 · 기록실
    { href: `${base}/stats`, label: '스탯', match: [`${base}/players`, `${base}/stats`, `${base}/teams`, `${base}/records`], Icon: ChartColumn },
    // 영상·드래프트는 동호회 기능 스위치로(2026-11-10 플랫폼화 3단계)
    ...(clubFeatures.youtube ? [{ href: `${base}/highlights`, label: '하이라이트', match: [`${base}/highlights`], Icon: PlayCircle }] : []),
    // AI 분석(2026-11-29 운영진) — PC 는 하이라이트 오른쪽 탭, 폰은 떠 있는 단추(FloatingChatButton)
    ...(clubFeatures.ai ? [{ href: `${base}/analysis`, label: '분석', match: [`${base}/analysis`], Icon: Sparkles }] : []),
    // 드래프트는 주장·운영진 전용 절차다(2026-10-12) — 일반 회원 탭 줄에는 띄우지 않는다.
    ...(showDraft && isEditMode && clubFeatures.draft ? [{ href: `${base}/draft`, label: '드래프트', match: [`${base}/draft`], Icon: Shuffle }] : []),
  ]

  // 프로필 칩 활성 판정 — /me 를 흡수한다.
  // 탭에서 빠졌으므로 이 경로들에서는 상단 밑줄 인디케이터가 꺼지고, 대신 칩이 켜진다.
  const meActive = pathname.startsWith(`${base}/me`)
  // 홈 탭은 완전일치. (공지 아카이브 /archive 우산은 공지 기능 폐지로 2026-08-13 제거)
  // 팀(/teams)은 스탯 탭의 match 배열에 있다(위 tabs 참조, 2026-08-08; /awards·/roster 는 2026-09-28 흡수·리다이렉트) —
  // 경기 탭 match 에서는 반드시 빠져야 두 탭이 동시에 켜지는 걸 막는다.
  const tabActive = (tab: { href: string; match: string[] }) =>
    tab.href === base
      ? pathname === base
      : (tab.match.length ? tab.match.some(m => pathname.startsWith(m)) : pathname.startsWith(tab.href))

  // 데스크톱 활성 인디케이터 — 탭마다 그리지 않고 하나를 옮긴다(모바일 하단 탭과 같은 원칙).
  //   ⚠ 모바일과 달리 인덱스 × 100% 로 계산할 수 없다. 여기 탭은 라벨 길이에 따라 폭이 제각각이고,
  //     '내 기록' 탭은 로그인하면 사용자 이름으로 바뀌어 폭이 런타임에 변한다. 그래서 실측한다.
  //   재측정 시점: 경로 변경 · 탭 목록 변경(드래프트 노출) · 컨테이너 크기 변화(창 리사이즈·폰트 로드).
  //     폰트가 늦게 로드되면 처음 잰 폭이 틀어지므로 ResizeObserver 를 반드시 건다.
  const tabsWrapRef = useRef<HTMLDivElement | null>(null)
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    const wrap = tabsWrapRef.current
    if (!wrap) return
    const measure = () => {
      const el = wrap.querySelector<HTMLElement>('[data-tab-active="true"]')
      // 활성 탭이 없으면(우산에 안 걸리는 경로) 인디케이터를 숨긴다 — 엉뚱한 탭에 밑줄이 남는 것보다 낫다.
      setIndicator(el ? { left: el.offsetLeft, width: el.offsetWidth } : null)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [pathname, showDraft, isEditMode, leagueName])

  return (
    <div className="mm-rec-hide sticky top-0 z-10 mm-glass border-b border-[color:var(--mm-rule)]">
      <div className="max-w-[1280px] mx-auto px-4 lg:px-6">
        <div className="flex items-center">
          {/* 좌측: 리그/팀 이름 — 홈 링크. 모바일에서 예전 '현재 페이지 제목' 자리를 대체하고,
              데스크톱에서도 탭 바 왼쪽 고정 위치에 둔다(Task 4-B, CompetitionSwitcher 병합은 별도 이월). */}
          <Link
            href={base}
            aria-label={`${leagueName ?? '온볼'} 홈으로`}
            className="min-w-0 flex items-center min-h-11 pr-2 sm:pr-3 lg:pr-4"
          >
            {/* 폭 상한을 고정값(110px)으로 두니 390px 에서 「미라클모닝농구단」(122px)이 늘 잘렸다.
                모바일·태블릿은 상한을 없애고, 우측 액션(shrink-0)이 자리를 잡은 뒤 남는 폭을
                이 링크가 쓰게 한다(min-w-0 → 정말 모자랄 때만 말줄임). lg 는 탭 자리를 지켜야
                하므로 220px 상한을 유지. 헤더 높이·탭 동작은 그대로. */}
            {/* 2026-10-12 사용자 요청: 좌측 상단은 리그 이름 대신 온볼 로고 + 브랜드명.
                리그 이름은 홈 상단 카드(「목동 미라클모닝농구단」)가 맡는다. */}
            <span className="flex items-center gap-1.5 shrink-0">
              <Basketball size={22} />
              <span className="font-bold text-base sm:text-lg" style={{ color: 'var(--mm-ink)' }}>
                OnBall
              </span>
            </span>
          </Link>

          {/* 탭 영역 — 모바일에서는 숨김 (하단 탭바 사용), PC에서만 표시.
              self-stretch + items-stretch 로 탭을 행 전체 높이로 늘려, 활성 밑줄(하단 3px 바)이
              우측 액션 버튼 높이에 밀려 붕 뜨지 않고 네비 하단 구분선에 정확히 붙게 한다. */}
          <div className="relative flex-1 min-w-0 hidden lg:flex lg:items-stretch self-stretch">
            <div ref={tabsWrapRef} className="relative flex items-stretch gap-1 overflow-x-auto scrollbar-hide w-full">
              {/* 하나짜리 인디케이터 — 탭 사이를 미끄러진다. 절대배치라 옮겨도 다른 탭이 밀리지 않는다.
                  left 대신 transform 으로 옮긴다(합성 단계에서 처리돼 레이아웃 계산이 안 일어난다).
                  width 는 탭마다 달라 어쩔 수 없이 함께 전환하지만, 이 요소 하나에만 국한된다. */}
              {indicator && (
                <span
                  aria-hidden
                  className="absolute bottom-0 left-0 h-[3px] pointer-events-none"
                  style={{
                    width: indicator.width,
                    transform: `translateX(${indicator.left}px)`,
                    background: 'var(--mm-yellow-strong)',
                    transition: 'transform var(--mm-motion-base) var(--mm-ease-out), width var(--mm-motion-base) var(--mm-ease-out)',
                  }}
                />
              )}
              {tabs.map(tab => {
                const isActive = tabActive(tab)
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    aria-label={tab.ariaLabel}
                    aria-current={isActive ? 'page' : undefined}
                    data-tab-active={isActive ? 'true' : 'false'}
                    className={`relative shrink-0 flex items-center min-w-0 px-3 lg:px-4 py-3.5 lg:py-4 text-sm lg:text-base rounded-t-md transition-colors duration-200 ${
                      isActive
                        ? 'text-[color:var(--mm-ink)] font-bold bg-[color:var(--mm-panel-alt)]'
                        : 'text-[color:var(--mm-muted)] font-bold hover:text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel-alt)]'
                    }`}
                  >
                    {tab.Icon && <tab.Icon size={18} strokeWidth={isActive ? 2.5 : 2} className="mr-1.5 shrink-0" aria-hidden />}
                    <span className="whitespace-nowrap">{tab.label}</span>
                    {/* 밑줄은 위 컨테이너의 인디케이터 하나가 옮겨 다니며 그린다(탭별 렌더 제거) */}
                  </Link>
                )
              })}
            </div>
          </div>

          {/* 모바일: 탭 영역 대신 빈 flex 공간 — 좌측 브랜드 링크가 이미 위에서 렌더됨 */}
          <div className="flex-1 min-w-0 lg:hidden" />

          {/* 우측 액션 — 로그인 / 편집·어드민 / 설정(톱니) / 화면 모드 / 프로필 칩.
              2026-08-08 에 6개→2개로 줄이면서 전부 /me 로 내렸는데, 그 결과 테마를 바꾸려면
              개인 화면까지 들어가야 했고 상단 탭의 사람 이름은 눌러야 할 자리로 안 보였다.
              2026-08-15 에 '어디서든 필요한 것'만 다시 올렸다 — 화면 모드와 프로필.
              로그아웃·접속현황은 그대로 /me 에 둔다(자주 쓰지 않는다). */}
          <div className="flex items-center gap-1.5 pl-2 sm:pl-3 py-2 shrink-0">
            {/* 선수 검색 — 헤더는 모든 화면에 뜨므로 어디서든 닿는다 (2026-10-10). 게스트 제외. */}
            <PlayerSearch leagueId={leagueId} />
            {/* 알림함 · 폰 알림(2026-12-08 운영진) — 로그인한 회원에게만 */}
            {!authLoading && user && <NoticeBell leagueId={leagueId} />}
            {!authLoading && !user && (
              <button
                onClick={onOpenLogin}
                aria-label={signupPending ? '가입 승인 대기중 — 로그인' : '가입 또는 로그인'}
                className="relative flex items-center gap-1.5 px-2.5 py-2 rounded-[var(--mm-radius-ctl)] bg-[color:var(--mm-panel-alt)] hover:bg-[color:var(--mm-yellow-soft)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] text-xs font-bold cursor-pointer transition-colors min-h-11 min-w-[44px] justify-center"
              >
                <LogIn size={16} />
                {/* 프로필 칩이 우측 상단으로 오면서 데스크톱의 '가입하기' 탭이 사라졌다 (2026-08-15).
                    이 버튼이 여는 모달은 로그인과 가입 요청을 모두 담고 있으므로, 라벨에도 둘 다
                    적어야 신규 회원이 들어올 입구가 있다는 걸 알 수 있다. */}
                <span className="hidden sm:inline">{signupPending ? '승인 대기중' : '가입/로그인'}</span>
                {signupPending && <span aria-hidden className="sm:hidden absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[color:var(--mm-yellow-strong)]" />}
              </button>
            )}
            {/* 편집 권한 표시 — 2026-10-11 편집 PIN 폐지로 「편집」 잠금 버튼이 사라졌다.
                편집은 어드민 회원 로그인 또는 CEO 로그인으로만 켜지고, 계정 권한이라 화면에서 끌 수 없다.
                권한이 없는 사람에게는 아무것도 보이지 않는다(누를 수 있는 게 없으므로). */}
            {isEditMode && (
              <span
                title={isAdminSession ? '어드민 권한으로 편집할 수 있습니다' : 'CEO(온볼 운영자) 권한으로 편집할 수 있습니다'}
                className="flex items-center gap-1.5 text-xs px-2.5 py-2 rounded-md min-h-[44px] bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] border border-[color:var(--mm-yellow)] font-semibold">
                <Unlock size={16} /><span className="hidden sm:inline">{isAdminSession ? '어드민' : 'CEO'}</span>
              </span>
            )}
            {/* 어드민 설정 진입점 — 편집/어드민 칩 옆 아이콘 버튼. 2026-08-15 부터 설정으로 가는
                입구는 **여기 하나뿐**이다(데스크톱 상단 '설정' 탭 삭제 — 같은 곳으로 가는 중복이었고
                톱니 쪽이 더 직관적이라는 판단). 데스크톱·모바일 모두 이 버튼으로 닿는다. */}
            {isEditMode && (
              <Link
                href={`${base}/settings`}
                aria-label={pendingCount > 0 ? `리그 설정 · ${pendingLabel} 대기` : '리그 설정'}
                title={pendingCount > 0 ? `${pendingLabel} 대기` : undefined}
                className="relative flex items-center justify-center w-11 h-11 rounded-[var(--mm-radius-ctl)] text-[color:var(--mm-muted)] hover:text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel-alt)] transition-colors cursor-pointer btn-press"
              >
                <Settings size={20} />
                {/* 대기 중인 가입 신청 배지 — 홈이 아닌 탭에 있어도 알 수 있게 한다.
                    홈 카드(PendingSignupsAlert)와 같은 훅을 보므로 승인 직후 둘이 함께 사라진다.
                    ⚠ 숫자를 적는다. 점만 찍으면 "뭔가 있다"까지만 알고 열어봐야 몇 건인지 안다.
                    색만으로 알리지 않도록 aria-label 에도 건수를 넣었다. */}
                {pendingCount > 0 && (
                  <span
                    className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center text-xs font-black tabular-nums"
                    style={{
                      background: 'var(--mm-live-bg)',
                      color: '#FFFFFF',
                      borderRadius: 'var(--mm-radius-chip)',
                      // 헤더 배경과 배지가 붙어 보이지 않게 한 겹 띄운다.
                      boxShadow: '0 0 0 2px var(--mm-panel)',
                    }}
                    aria-hidden
                  >
                    {pendingCount > 9 ? '9+' : pendingCount}
                  </span>
                )}
              </Link>
            )}

            {/* 화면 모드 — 아이콘 하나. 전에는 '내 기록' 안에 있어서 개인 화면까지 들어가야 바꿀 수
                있었다. 헤더는 모든 화면에 뜨므로 여기 두면 어디서든 한 번에 바뀐다 (2026-08-15). */}
            {/* 다크 모드 토글은 2026-11-27 운영진 결정으로 뺐다(밝은 화면 하나) — ThemeToggleButton 함수는 남김 */}

            {/* 프로필 칩 — 데스크톱 전용(lg+). 모바일은 하단 탭의 '내 기록'이 이미 같은 일을 한다.
                상단 탭 줄에 사람 이름이 텍스트로만 있으니 다른 메뉴와 구분이 안 돼서, 모바일 하단
                탭이 쓰던 방식(사진 + 이름)을 그대로 가져와 우측 상단으로 옮겼다 (2026-08-15).
                비로그인일 때는 렌더하지 않는다 — 왼쪽 '로그인' 버튼이 같은 자리를 이미 맡는다. */}
            {!authLoading && user && (
              <Link
                href={`${base}/me`}
                aria-label={meAriaLabel}
                aria-current={meActive ? 'page' : undefined}
                className={`hidden lg:flex items-center gap-2 pl-1.5 pr-3 min-h-11 rounded-full border transition-colors cursor-pointer btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] ${
                  meActive
                    ? 'bg-[color:var(--mm-panel-alt)] border-[color:var(--mm-ink-soft)] text-[color:var(--mm-ink)]'
                    : 'border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel-alt)] hover:border-[color:var(--mm-ink-soft)]'
                }`}
              >
                <span
                  className="w-8 h-8 rounded-full overflow-hidden shrink-0 flex items-center justify-center"
                  style={{
                    background: 'var(--mm-panel-alt)',
                    // 활성일 때만 테두리를 준다 — 항상 그리면 비활성 상태와 구분이 안 된다.
                    boxShadow: meActive ? '0 0 0 2px var(--mm-yellow-strong)' : 'none',
                  }}
                >
                  {user.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={user.photo_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <UserIcon size={16} aria-hidden />
                  )}
                </span>
                <span className="truncate max-w-[120px] text-sm font-bold" title={meLabel}>{user ? "프로필" : meLabel}</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// 경기묶음(리그 ↔ 대회) 전환은 CEO 전용 — 편집 모드 컨텍스트를 읽어야 해서 Provider 안쪽 컴포넌트로 뺐다.
function CeoCompetitionSwitcher({ orgSlug, leagueId }: { orgSlug: string; leagueId: string }) {
  const { isCeo } = useLeagueEditMode()
  const { features } = useClub()
  if (!isCeo || !features.tournament) return null
  return <CompetitionSwitcher orgSlug={orgSlug} leagueId={leagueId} />
}

function BottomNav({ orgSlug, leagueId }: { orgSlug: string; leagueId: string }) {
  const pathname = usePathname()
  const { isEditMode } = useLeagueEditMode()
  const { user } = useCurrentUser()
  const base = deriveLeagueBase(pathname, orgSlug, leagueId)

  // "내 기록" 탭 라벨 — 로그인 시 유저 이름(인스타 프로필 탭 패턴), 비로그인 시 가입 유도 문구.
  // aria-label 은 라벨이 사람 이름/문구로 바뀌어도 스크린리더가 목적지(내 기록·계정 영역)를
  // 읽을 수 있도록 고정 의미를 유지한다(Task 1-A, TabNav 와 동일 문구).
  const meLabel = user ? (user.name?.trim() || user.login_id) : '가입하기'
  const meAriaLabel = user ? `내 기록 — ${meLabel}` : '내 기록 — 가입하기'

  // 5탭(리뉴얼 R2, 2026-10-31 — 스탯은 선수에 합침). 종전: 6탭 — 더보기 삭제(Task 4-C), 「선수」 추가(2026-10-16). 인스타그램처럼 계정/개인 화면은 맨 오른쪽.
  // 선수 명단·팀 순위는 스탯 탭으로 이동(2026-08-08, 아래 isActive 참조) — 경기 탭은 원래대로 경기만.
  // 드래프트·설정은 하단 탭에 없다. 드래프트는 /me 「바로가기」(어드민)와 데스크톱 상단 탭으로,
  //   설정은 헤더의 톱니 버튼(어드민·CEO, 위 「어드민 설정 진입점」) 하나로만 닿는다 — /me 에는 설정 바로가기가 없다.
  const clubFeatures = useClub().features
  const mainTabs: { href: string; label: string; Icon: typeof Home; ariaLabel?: string }[] = [
    // 2026-11-24 운영진: 경기 · 스탯 · 홈(가운데, 둥근 큰 단추) · 하이라이트 · 프로필
    { href: `${base}/schedule`,    label: '경기',     Icon: Calendar },
    { href: `${base}/stats`,       label: '스탯',     Icon: ChartColumn },  // 막대그래프(2026-12-02 운영진 — 사람 모양은 명단처럼 보였다)
    { href: base,                  label: '홈',      Icon: Home },
    ...(clubFeatures.youtube ? [{ href: `${base}/highlights`, label: '하이라이트', Icon: PlayCircle }] : []),
    { href: `${base}/me`,          label: user ? '프로필' : '가입하기', Icon: user ? UserIcon : UserPlus, ariaLabel: meAriaLabel },
  ]

  // 스탯 우산 매칭 — /stats 뿐 아니라 /teams(팀)도 스탯 탭 활성(2026-08-08; 옛 /awards·/roster 는
  //   2026-09-28 리다이렉트로 바뀌어 빠졌다. 데스크톱 tabs match 배열과 동일 반영). 안 넣으면 /teams 에서
  //   홈과 스탯 두 탭이 동시에 켜지거나, 반대로 어느 탭도 안 켜지는 문제가 생긴다.
  // 홈 매칭 — 완전일치. (공지 아카이브 /archive 우산은 공지 기능 폐지로 2026-08-13 제거)
  // 경기 우산 매칭 — /schedule 이면서 /boxscore·/record 도 경기 탭 활성.
  // 내 기록 우산 매칭 — /me 자체뿐 아니라 /draft·/settings 도 여기로 흡수한다. 둘 다 하단 탭이
  //   따로 없어서(드래프트 = /me 바로가기, 설정 = 헤더 톱니) 안 그러면 그 페이지에서 하단 탭이 전부
  //   꺼진다. 설정은 /me 에서 가는 길이 없지만 계정·운영 쪽이라 같은 우산에 둔다.
  //   (인스타 카드 생성기 /social 은 2026-10-12 폐지)
  const isActive = (href: string) => {
    if (href === base) return pathname === base
    if (href === `${base}/stats`) return pathname.startsWith(`${base}/players`) || pathname.startsWith(`${base}/stats`) || pathname.startsWith(`${base}/teams`) || pathname.startsWith(`${base}/records`)
    if (href === `${base}/highlights`) return pathname.startsWith(`${base}/highlights`)
    if (href === `${base}/schedule`) return pathname.startsWith(`${base}/schedule`) || pathname.startsWith(`${base}/boxscore`) || pathname.startsWith(`${base}/record`)
    if (href === `${base}/me`) return pathname.startsWith(`${base}/me`) || pathname.startsWith(`${base}/draft`) || pathname.startsWith(`${base}/settings`)
    return pathname.startsWith(href)
  }

  // 인디케이터를 하나만 그려 옮기려면 '몇 번째 탭인가'가 필요하다. -1 이면 인디케이터를 숨긴다
  // (우산 매칭에 걸리지 않는 경로 — 예: 하단 탭이 없는 화면).
  const activeTabIdx = mainTabs.findIndex(({ href }) => isActive(href))

  return (
    <>
      {/* 하단 탭바 — 편집 모드 시 상단 얇은 노랑 라인으로 상태 힌트 */}
      <nav
        aria-label="주요 메뉴"
        className={`mm-rec-hide lg:hidden fixed bottom-0 inset-x-0 z-40 mm-glass border-t ${isEditMode ? 'border-[color:var(--mm-yellow-strong)]' : 'border-[color:var(--mm-rule)]'}`}
      >
        <div className="relative flex items-stretch justify-around h-14">
          {/* 활성 인디케이터 — 탭마다 따로 그리지 않고 하나를 옮긴다.
              따로 그리면 탭을 바꿀 때 한쪽이 사라지고 다른 쪽이 나타나 '점프'로 보인다.
              하나를 미끄러뜨리면 "어디에서 어디로 왔는지"가 남는다(연속성).
              6개 탭(2026-10-16 「선수」 추가)이 flex-1 로 동일 폭이라 인덱스 × 100% 만으로 정확히 맞는다 —
              탭 개수가 바뀌면 이 계산도 같이 봐야 한다. */}
          {activeTabIdx >= 0 && mainTabs[activeTabIdx].href !== base && (
            <span
              aria-hidden
              className="pointer-events-none absolute top-0 left-0 flex justify-center"
              style={{
                width: `${100 / mainTabs.length}%`,
                transform: `translateX(${activeTabIdx * 100}%)`,
                transition: 'transform var(--mm-motion-base) var(--mm-ease-out)',
              }}
            >
              {/* 아이콘 + 글자를 함께 감싸는 칸 — 아이콘만 감싸면 글자가 밖으로 삐져나와 보였다(운영진 2026-10-19) */}
              <span className="block mt-1 h-12 rounded-2xl" style={{ width: 'min(60px, calc(100% - 6px))', background: 'var(--mm-yellow-soft)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--mm-yellow-strong) 22%, transparent)' }} />
            </span>
          )}
          {mainTabs.map(({ href, label, Icon, ariaLabel }) => {
            const active = isActive(href)
            const isMeTab = href === `${base}/me`
            if (href === base) return (
              // 홈 = 가운데 둥근 단추(2026-11-24 운영진) — 탭 줄 위로 살짝 떠 있다. 켜지면 노랑, 아니면 검정.
              <Link key={href} href={href} aria-label="홈" aria-current={active ? 'page' : undefined}
                className="mm-press relative flex-1 min-w-0 flex flex-col items-center justify-center min-h-[56px]">
                <span className="-mt-6 flex items-center justify-center w-12 h-12 rounded-full"
                  style={{ background: active ? 'var(--mm-yellow)' : 'var(--mm-black)', color: active ? 'var(--mm-black)' : '#fff', boxShadow: 'var(--mm-shadow-md), 0 0 0 4px var(--mm-panel)' }}>
                  <Icon size={22} strokeWidth={2.5} />
                </span>
                {/* 글자 「홈」은 뺐다 — 아이콘만(2026-11-29 운영진) */}
              </Link>
            )
            return (
              <Link
                key={href}
                href={href}
                aria-label={ariaLabel}
                aria-current={active ? 'page' : undefined}
                className={`mm-press relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 min-h-[56px] ${
                  active ? 'text-[color:var(--mm-ink)]' : 'text-[color:var(--mm-muted)] active:text-[color:var(--mm-ink)]'
                }`}
              >
                {/* 인디케이터는 위 컨테이너에서 하나만 그려 옮긴다(탭별 렌더 제거) */}
                {/* 내 기록 탭 — 로그인 상태면 유저 사진(있으면 사진, 없으면 lucide User),
                    비로그인이면 lucide UserPlus(가입 유도, mainTabs 에서 이미 Icon 을 분기함).
                    인스타 프로필 탭과 동일 패턴. */}
                {isMeTab && user?.photo_url ? (
                  <span className="w-[22px] h-[22px] rounded-full overflow-hidden shrink-0" style={{ border: active ? '1.5px solid var(--mm-ink)' : '1.5px solid transparent' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={user.photo_url} alt="" className="w-full h-full object-cover" />
                  </span>
                ) : (
                  <Icon size={20} strokeWidth={active ? 2.5 : 2} />
                )}
                {/* 긴 이름이 5분할 탭(375px÷5=75px)을 깨뜨리지 않도록 내 기록 탭 라벨만 truncate.
                    나머지 탭은 고정 짧은 한글 라벨이라 그대로 둔다. */}
                <span className={`text-[12px] sm:text-xs leading-tight max-w-full whitespace-nowrap ${isMeTab ? 'truncate px-0.5' : ''} ${active ? 'font-bold' : 'font-medium'}`}>{label}</span>
              </Link>
            )
          })}
        </div>
        <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
      </nav>
    </>
  )
}

function RecordAwareContainer({
  orgSlug, leagueId, children,
}: { orgSlug: string; leagueId: string; children: React.ReactNode }) {
  const pathname = usePathname()
  const isRecord = pathname.startsWith(`${deriveLeagueBase(pathname, orgSlug, leagueId)}/record`)

  // 화면 진입 모션 — 하단 5탭은 탭 색만 바뀌고 본문은 즉시 교체돼서, 빠르게 오갈 때
  //   무엇이 바뀌었는지 인지가 안 됐다. key 를 경로로 두면 라우트가 바뀔 때마다 다시 마운트되고,
  //   .mm-view-enter 가 8px 올라오며 페이드인한다.
  //   ⚠ key 는 pathname 만 본다. 쿼리스트링은 경로에 안 들어가므로 같은 화면 안의 필터 변경으로는
  //     리마운트되지 않는다 — 기록 입력 중 상태가 날아가지 않는다.
  //   ⚠ 애니메이션 중 200ms 동안은 transform 이 걸려 있어, 그 사이 열리는 fixed 요소는
  //     화면이 아니라 이 컨테이너를 기준으로 잡힌다. fill-mode 를 주지 않아 종료 즉시 해제된다.
  const enter = 'mm-view-enter'

  // 경기기록은 더 촘촘하게, 나머지는 전체 너비
  if (isRecord) {
    return <main id="mm-main" tabIndex={-1} key={pathname} className={`mm-rec-main px-3 py-3 outline-none ${enter}`}>{children}</main>
  }
  // PC 아래 여백 = 오른쪽 아래 떠 있는 「맨 위로」 단추가 맨 끝 줄을 덮지 않을 만큼(2026-12-08 — 박스스코어 「팀 비교」가 안 눌렸다)
  return <main id="mm-main" tabIndex={-1} key={pathname} className={`max-w-[1280px] mx-auto px-4 lg:px-6 pt-6 pb-20 lg:pb-24 outline-none ${enter}`}>{children}</main>
}

/** 진행 중 드래프트 여부를 레이아웃 state 로 올려 준다 — 어드민(편집 모드)일 때만 조회(useActiveDraft) */
function DraftProbe({ leagueId, onChange }: { leagueId: string; onChange: (v: boolean) => void }) {
  const active = useActiveDraft(leagueId)
  useEffect(() => { onChange(active) }, [active, onChange])
  return null
}

function LeagueLayout({
  orgSlug,
  leagueId,
  leagueName,
  initialQuarters,
  club,
  children,
}: {
  orgSlug: string
  leagueId: string
  leagueName: string | null
  initialQuarters: Quarter[] | null
  club: { features: ClubFeatures; settings: ClubSettings } | null
  children: React.ReactNode
}) {
  const { theme } = useTheme()
  const pathname = usePathname()
  const [loginOpen, setLoginOpen] = useState(false)
  // 드래프트 메뉴 조건부 표시 — 현재 분기에 진행 중(미완료) 세션이 있을 때만.
  //   판정은 프로바이더 안쪽의 <DraftProbe> 가 한다(이 컴포넌트는 프로바이더 바깥이라 컨텍스트를 못 읽는다).
  //   분기 목록은 LeagueQuarterContext 하나에서 받는다 — 여기서 /quarters 를 다시 부르지 않는다(2026-10-12).
  const [showDraft, setShowDraft] = useState(false)

  // #1 비로그인 티저 등에서 로그인 모달 열기 요청 (mm-open-login 이벤트)
  useEffect(() => {
    const open = () => setLoginOpen(true)
    window.addEventListener('mm-open-login', open)
    return () => window.removeEventListener('mm-open-login', open)
  }, [])

  // 이 기기에서 마지막으로 본 동호회를 기억한다 — 설치형 앱이 대문(막다른 길)에서 멈추지 않도록.
  //   매니페스트 start_url 은 오리진당 하나(`/`)라, 미라클 페이지에서 설치해도 앱은 대문으로 열린다.
  //   pathname 기준으로 base 를 뽑는다(UUID 아님) — 미들웨어 slug→UUID rewrite 때문에
  //   leagueId prop 은 UUID 이고, 그걸 저장하면 주소가 사람에게 읽히지 않는다.
  useEffect(() => {
    rememberLeague(deriveLeagueBase(pathname, orgSlug, leagueId), leagueName)
  }, [pathname, orgSlug, leagueId, leagueName])

  // LeagueAuthProvider 가 최외곽 — LeagueEditModeProvider 가 로그인 유저의 role 로
  // 편집 모드를 켜므로 auth 컨텍스트가 상위에 있어야 한다 (2026-08-04 순서 교체).
  return (
    <ClubProvider value={club}>
    <LeagueAuthProvider leagueId={leagueId}>
    <LeagueEditModeProvider leagueId={leagueId}>
    <LeagueQuarterProvider leagueId={leagueId} initialQuarters={initialQuarters}>
    {/* 선수 이름 → 선수 카드 (2026-10-14) — 카드 하나를 여기서만 띄운다(contexts/PlayerCardContext).
        카드 안 「로그인」 버튼은 카드를 닫은 뒤 로그인 모달을 열므로 둘이 겹치지 않는다. */}
    <PlayerCardProvider leagueId={leagueId}>
      <DraftProbe leagueId={leagueId} onChange={setShowDraft} />
      <ScrollAssist />
      <div className="mm-shell min-h-dvh text-[color:var(--mm-ink-soft)]">
        {/* 키보드 사용자용 — Tab 첫 번째에 나타나 위 메뉴를 건너뛴다 */}
        <a
          href="#mm-main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2.5 focus:text-sm focus:font-black"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          본문 바로가기
        </a>
        {/* 경기묶음 전환 — 탭 위 계층이라 탭 바(TabNav/BottomNav)보다 먼저 배치.
            데스크톱·모바일 어느 쪽에서 보든 이 지점이 공통이라 양쪽에서 닿는다.
            묶음이 1개뿐이면(현재 미라클 일반 회원) 컴포넌트가 null 을 반환해 화면이 지금과 동일하다.
            ⚠ 대회 기능은 사실상 안 쓰여(2026-10-12 운영진) CEO 에게만 보인다 — 대회 코드는 지우지 않는다. */}
        <CeoCompetitionSwitcher orgSlug={orgSlug} leagueId={leagueId} />
        <TabNav
          orgSlug={orgSlug}
          leagueId={leagueId}
          leagueName={leagueName}
          onOpenLogin={() => setLoginOpen(true)}
          showDraft={showDraft}
        />
        {/* 모바일 하단 탭바(56px) + iOS safe-area 만큼 여백 확보 */}
        <div className="mm-rec-nopad pb-[calc(56px+env(safe-area-inset-bottom,0px))] lg:pb-0">
          <RecordAwareContainer orgSlug={orgSlug} leagueId={leagueId}>
            {children}
          </RecordAwareContainer>
        </div>
        <BottomNav orgSlug={orgSlug} leagueId={leagueId} />
        <FloatingChatButton base={deriveLeagueBase(pathname, orgSlug, leagueId)} />
      </div>
      {loginOpen && (
        <LoginModal leagueId={leagueId} onClose={() => setLoginOpen(false)} />
      )}
      <Toaster richColors closeButton theme={theme === 'light' ? 'light' : 'dark'} position="top-center" swipeDirections={['top', 'left', 'right', 'bottom']} />
    </PlayerCardProvider>
    </LeagueQuarterProvider>
    </LeagueEditModeProvider>
    </LeagueAuthProvider>
    </ClubProvider>
  )
}

export default function LeagueLayoutClient({
  orgSlug,
  leagueId,
  leagueName,
  initialQuarters = null,
  club = null,
  children,
}: {
  orgSlug: string
  leagueId: string
  leagueName: string | null
  /** 레이아웃(서버)이 미리 받은 분기 목록 — null 이면 프로바이더가 브라우저에서 받는다 */
  initialQuarters?: Quarter[] | null
  /** 동호회 운영 설정·기능 스위치(서버 loadClub) — null 이면 종전처럼 전부 켬 */
  club?: { features: ClubFeatures; settings: ClubSettings } | null
  children: React.ReactNode
}) {
  return <LeagueLayout orgSlug={orgSlug} leagueId={leagueId} leagueName={leagueName} initialQuarters={initialQuarters} club={club}>{children}</LeagueLayout>
}
