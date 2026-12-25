'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Home, ClipboardList, BarChart3, Users, Trophy, Film, Lock, Unlock, ArrowLeftRight } from 'lucide-react'
import { Basketball } from '@/components/league/BasketballIcons'
import { useEditMode } from '@/contexts/EditModeContext'
import { TEAM_LABELS, type TeamType } from '@/contexts/TeamContext'

// 공개 5탭 — 경기/영상은 서브탭에 편입된 페이지(record/pins/review)까지 also 로 활성 표시한다.
const TAB_DEFS = [
  { path: '',             label: '홈',   icon: Home,          exact: true,  also: [] as string[] },
  { path: '/boxscore',    label: '경기', icon: ClipboardList, exact: false, also: ['/gamelog', '/record'] },
  { path: '/stats',       label: '스탯', icon: BarChart3,     exact: false, also: [] as string[] },
  { path: '/highlights',  label: '하이라이트', icon: Film,    exact: false, also: [] as string[] },
  { path: '/roster',      label: '라커룸', icon: Users,       exact: false, also: [] as string[] },
]

// 편집 모드 전용 6번째 탭
const TOURNAMENTS_TAB = { path: '/tournaments', label: '대회', icon: Trophy, exact: false, also: [] as string[] }

export default function TabNav() {
  const pathname = usePathname()
  const { isEditMode, openPinModal, exitEditMode } = useEditMode()

  const segments = pathname.split('/').filter(Boolean)
  // URL: /[org]/[team]/... — segments[0]=org, segments[1]=team
  const isOrgTeamPath = segments.length >= 2 && (segments[1] === 'youth' || segments[1] === 'senior')
  const org = isOrgTeamPath ? segments[0] : null
  const team = isOrgTeamPath ? segments[1] as TeamType : null
  const prefix = (org && team) ? `/${org}/${team}` : ''

  // 누른 아래 메뉴 아이콘이 살짝 튀어 오른다 — 미라클과 같은 움직임(globals.css mm-tab-pop, 2026-12-20 사용자)
  const [tabPop, setTabPop] = useState<{ href: string; n: number } | null>(null)
  const popTab = (href: string) => setTabPop(p => ({ href, n: (p?.n ?? 0) + 1 }))
  const popKey = (href: string) => (tabPop?.href === href ? `pop${tabPop.n}` : 'still')
  const popCls = (href: string) => (tabPop?.href === href ? 'mm-tab-pop' : '')

  // 홈(/) 랜딩 페이지에서는 NavBar 숨김
  if (pathname === '/') return null

  const tabs = TAB_DEFS.map(t => ({
    href: prefix + t.path || prefix || '/',
    label: t.label,
    icon: t.icon,
    exact: t.exact,
    also: t.also.map(a => `${prefix}${a}`),
  }))

  const tournamentsTab = {
    href: `${prefix}${TOURNAMENTS_TAB.path}`,
    label: TOURNAMENTS_TAB.label,
    icon: TOURNAMENTS_TAB.icon,
    exact: TOURNAMENTS_TAB.exact,
    also: [] as string[],
  }

  const allTabs = isEditMode ? [...tabs, tournamentsTab] : tabs

  const isActiveTab = (t: { href: string; exact: boolean; also: string[] }) =>
    t.exact ? pathname === t.href : pathname.startsWith(t.href) || t.also.some(a => pathname.startsWith(a))

  // 기록 화면(경기 기록 중)은 폰에서 하단 탭을 숨긴다 — 입력 패드 자리가 모자라다.
  const hideBottom = !!prefix && pathname.startsWith(`${prefix}/record`)

  return (
    <>
    <nav className="bg-[var(--mm-panel)] border-b border-[var(--mm-rule)] sticky top-0 z-50">
      <div className="container mx-auto px-16px max-w-[1600px]">
        <div className="flex items-center">

          {/* 로고 + 팀 배지 (항상 좌측 고정) */}
          <div className="flex items-center gap-4px shrink-0">
            <Link href={prefix || '/'} aria-label="파란날개 홈으로" className="flex items-center gap-2 mr-8px sm:mr-16px py-3 min-h-11">
              <Basketball size={22} className="text-[var(--pnd-ball,var(--mm-yellow-strong))]" />
              <span className="text-[var(--mm-ink)] font-black text-[17px] tracking-tight whitespace-nowrap">
                파란날개
              </span>
            </Link>

            {team && org && (
              <Link
                href="/"
                // 청년부·장년부 = 날개 파랑 알약 하나(2026-12-20 리뉴얼 — 종전 청년 파랑·장년 주황 옅은 칩)
                className="flex items-center gap-1.5 px-3 min-h-9 rounded-full bg-[var(--pnd-wing,#1D5FD6)] text-[#fff] text-[13px] font-bold whitespace-nowrap mr-4px"
                title="팀 전환"
              >
                {TEAM_LABELS[team]}
                <ArrowLeftRight size={14} className="opacity-80" />
              </Link>
            )}

            <div className="w-2 hidden lg:block" />
          </div>

          {/* 가운데 탭 — PC(lg↑)만. 폰·태블릿은 아래 하단 탭바(미라클과 같은 구조, 2026-12-01) */}
          <div className="hidden lg:flex flex-1 min-w-0 items-center gap-4px">
            {allTabs.map(t => {
              const { href, label } = t
              const isActive = isActiveTab(t)
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? 'page' : undefined}
                  // 고른 탭 = 연한 파랑 바탕 + 진한 파랑 굵은 글자(밑줄 없음 — 미라클 PC 탭과 같은 방식, 2026-12-20 리뉴얼)
                  className={cn(
                    'flex items-center px-4 min-h-11 text-[15px] whitespace-nowrap rounded-[var(--mm-radius-ctl)] transition-colors',
                    isActive
                      ? 'bg-[var(--pnd-wing-soft,var(--mm-yellow-soft))] text-[var(--mm-yellow-strong)] font-black'
                      : 'text-[var(--mm-muted)] font-bold hover:text-[var(--mm-ink)] hover:bg-[var(--mm-panel-alt)]'
                  )}
                >
                  {label}
                </Link>
              )
            })}
          </div>
          <div className="flex-1 min-w-0 lg:hidden" />

          {/* 우측: (폰 편집 모드) 대회 바로가기 + 편집 모드 버튼 */}
          <div className="pl-8px sm:pl-16px py-8px shrink-0 flex items-center gap-8px">
            {isEditMode && prefix && (
              // 폰 하단 탭은 5칸 고정 — 6칸이면 360폭에서 「하이라이트」가 칸을 넘친다. 편집 모드의 대회는 여기로.
              <Link
                href={tournamentsTab.href}
                aria-current={isActiveTab(tournamentsTab) ? 'page' : undefined}
                className={cn(
                  'lg:hidden flex items-center gap-1 px-2.5 min-h-11 text-xs font-bold border whitespace-nowrap',
                  isActiveTab(tournamentsTab)
                    ? 'bg-[var(--mm-ink)] border-[var(--mm-ink)] text-[var(--mm-panel)]'
                    : 'bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]'
                )}
                style={{ borderRadius: 'var(--mm-radius-ctl)' }}
              >
                <Trophy size={16} />
                대회
              </Link>
            )}
            {isEditMode ? (
              <button
                onClick={exitEditMode}
                aria-label="편집 모드 끄기"
                className="flex items-center justify-center gap-1.5 px-3 min-h-11 min-w-11 text-sm font-bold bg-[var(--mm-yellow-soft)] border border-[var(--mm-yellow)] text-[var(--mm-yellow-strong)] transition-colors cursor-pointer"
                style={{ borderRadius: 'var(--mm-radius-ctl)' }}
              >
                <Unlock size={16} />
                <span className="hidden sm:inline">편집 모드</span>
              </button>
            ) : (
              <button
                onClick={openPinModal}
                aria-label="편집 모드 켜기"
                className="flex items-center justify-center gap-1.5 px-3 min-h-11 min-w-11 text-sm font-bold bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] text-[var(--mm-muted)] hover:text-[var(--mm-ink)] transition-colors cursor-pointer"
                style={{ borderRadius: 'var(--mm-radius-ctl)' }}
              >
                <Lock size={16} />
                <span className="hidden sm:inline">편집 모드</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>

    {/* 폰·태블릿 하단 탭바 — 미라클 BottomNav 와 같은 자리·높이(56px + 아이폰 아래 여백).
        편집 모드의 「대회」는 위 머리 줄 단추로(5칸 고정). 본문 여백은 (main)/layout 의 pb 가 맡는다. */}
    {prefix && !hideBottom && (
      <nav
        aria-label="주요 메뉴"
        className={cn(
          'lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--mm-panel)] border-t',
          isEditMode ? 'border-[var(--mm-yellow-strong)]' : 'border-[var(--mm-rule)]'
        )}
      >
        {/* 경기 · 스탯 · [홈 = 가운데 떠 있는 둥근 단추] · 하이라이트 · 라커룸 — 미라클 아래 메뉴와 같은 구조(2026-12-20 리뉴얼 2단계) */}
        <div className="grid grid-cols-5 items-stretch h-16">
          {[tabs[1], tabs[2], tabs[0], tabs[3], tabs[4]].map(t => {
            const { href, label, icon: Icon } = t
            const active = isActiveTab(t)
            const isHome = t === tabs[0]
            if (isHome) {
              // 홈 = 둥근 단추만(글자 없음) · 다른 탭과 같은 높이 가운데(2026-12-20 사용자 「홈 글자 때문에 정렬이 안 맞는다」)
              return (
                <Link
                  key={href}
                  href={href}
                  aria-label="홈"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => popTab(href)}
                  className="relative flex items-center justify-center min-w-0"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'w-12 h-12 rounded-full flex items-center justify-center',
                      active ? 'bg-[var(--pnd-wing,#1D5FD6)] text-[#fff]' : 'bg-[var(--mm-panel)] text-[var(--mm-muted)] ring-1 ring-[var(--mm-rule)]'
                    )}
                  >
                    <span key={popKey(href)} className={`inline-flex ${popCls(href)}`}><Icon size={24} strokeWidth={2.4} /></span>
                  </span>
                </Link>
              )
            }
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                onClick={() => popTab(href)}
                className={cn(
                  'relative min-w-0 flex flex-col items-center justify-center gap-4px px-4px',
                  active ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-muted)]'
                )}
              >
                <span key={popKey(href)} className={`inline-flex ${popCls(href)}`}><Icon size={20} strokeWidth={active ? 2.5 : 2} /></span>
                <span className={cn('text-[12px] leading-tight whitespace-nowrap', active ? 'font-black' : 'font-medium')}>{label}</span>
              </Link>
            )
          })}
        </div>
        <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
      </nav>
    )}
    </>
  )
}
