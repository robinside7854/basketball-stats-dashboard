'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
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

const TEAM_STYLES: Record<TeamType, { badge: string; dot: string }> = {
  youth:  { badge: 'bg-blue-500/20 border-blue-500/50 text-blue-300',   dot: 'bg-blue-400' },
  senior: { badge: 'bg-orange-500/20 border-orange-500/50 text-orange-300', dot: 'bg-orange-400' },
}

export default function TabNav() {
  const pathname = usePathname()
  const { isEditMode, openPinModal, exitEditMode } = useEditMode()

  const segments = pathname.split('/').filter(Boolean)
  // URL: /[org]/[team]/... — segments[0]=org, segments[1]=team
  const isOrgTeamPath = segments.length >= 2 && (segments[1] === 'youth' || segments[1] === 'senior')
  const org = isOrgTeamPath ? segments[0] : null
  const team = isOrgTeamPath ? segments[1] as TeamType : null
  const prefix = (org && team) ? `/${org}/${team}` : ''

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
    <nav className="bg-[var(--mm-ground)] border-b border-[var(--mm-rule)] sticky top-0 z-50 shadow-sm">
      <div className="container mx-auto px-4 max-w-[1600px]">
        <div className="flex items-center">

          {/* 로고 + 팀 배지 (항상 좌측 고정) */}
          <div className="flex items-center gap-1 shrink-0">
            <Link href={prefix || '/'} aria-label="파란날개 홈으로" className="flex items-center gap-2 mr-2 sm:mr-4 py-3 min-h-11">
              <Basketball size={20} className="text-[var(--mm-yellow-strong)]" />
              <span className="text-[var(--mm-ink)] font-bold text-base tracking-tight whitespace-nowrap">
                파란날개
              </span>
            </Link>

            {team && org && (
              <Link
                href="/"
                className={cn(
                  'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap transition-all mr-1',
                  TEAM_STYLES[team].badge,
                  'hover:opacity-70'
                )}
                title="팀 전환"
              >
                <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', TEAM_STYLES[team].dot)} />
                {TEAM_LABELS[team]}
                <ArrowLeftRight size={14} className="opacity-60 ml-0.5" />
              </Link>
            )}

            <div className="w-px h-5 bg-[var(--mm-rule)] mx-1 hidden lg:block" />
          </div>

          {/* 가운데 탭 — PC(lg↑)만. 폰·태블릿은 아래 하단 탭바(미라클과 같은 구조, 2026-12-01) */}
          <div className="hidden lg:flex flex-1 min-w-0 items-center gap-1">
            {allTabs.map(t => {
              const { href, label, icon: Icon } = t
              const isActive = isActiveTab(t)
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors',
                    isActive
                      ? 'border-[var(--mm-yellow-strong)] text-[var(--mm-yellow-strong)]'
                      : 'border-transparent text-[var(--mm-muted)] hover:text-[var(--mm-ink)] hover:border-[var(--mm-rule)]'
                  )}
                >
                  <Icon size={14} />
                  {label}
                </Link>
              )
            })}
          </div>
          <div className="flex-1 min-w-0 lg:hidden" />

          {/* 우측: (폰 편집 모드) 대회 바로가기 + 편집 모드 버튼 */}
          <div className="pl-2 sm:pl-3 py-2 shrink-0 flex items-center gap-1.5">
            {isEditMode && prefix && (
              // 폰 하단 탭은 5칸 고정 — 6칸이면 360폭에서 「하이라이트」가 칸을 넘친다. 편집 모드의 대회는 여기로.
              <Link
                href={tournamentsTab.href}
                aria-current={isActiveTab(tournamentsTab) ? 'page' : undefined}
                className={cn(
                  'lg:hidden flex items-center gap-1 px-2.5 min-h-10 text-xs font-bold border whitespace-nowrap',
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
                className="flex items-center gap-1.5 px-3 min-h-10 text-xs font-medium bg-[var(--mm-yellow)]/20 border border-[var(--mm-yellow)]/50 text-[var(--mm-yellow-strong)] hover:bg-red-900/30 hover:border-red-500/50 hover:text-red-400 transition-colors cursor-pointer"
                style={{ borderRadius: 'var(--mm-radius-ctl)' }}
              >
                <Unlock size={16} />
                <span className="hidden sm:inline">편집 모드</span>
              </button>
            ) : (
              <button
                onClick={openPinModal}
                aria-label="편집 모드 켜기"
                className="flex items-center gap-1.5 px-3 min-h-10 text-xs font-medium bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] text-[var(--mm-muted)] hover:text-[var(--mm-ink)] hover:border-[var(--mm-muted)] transition-colors cursor-pointer"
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
          'lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--mm-panel)]/95 backdrop-blur border-t',
          isEditMode ? 'border-[var(--mm-yellow-strong)]' : 'border-[var(--mm-rule)]'
        )}
      >
        <div className="flex items-stretch justify-around h-14">
          {tabs.map(t => {
            const { href, label, icon: Icon } = t
            const active = isActiveTab(t)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5',
                  active ? 'text-[var(--mm-ink)]' : 'text-[var(--mm-muted)]'
                )}
              >
                {active && <span aria-hidden className="absolute top-0 inset-x-3 h-[3px] rounded-b bg-[var(--mm-yellow-strong)]" />}
                <Icon size={20} strokeWidth={active ? 2.5 : 2} />
                <span className={cn('text-[12px] leading-tight whitespace-nowrap', active ? 'font-bold' : 'font-medium')}>{label}</span>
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
