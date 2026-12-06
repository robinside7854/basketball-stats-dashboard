'use client'
// LeagueGroupTabs — 상위 메뉴 통합(스탯 우산 / 아카이브 우산) 하위 페이지 상단에 표시하는 서브탭
// 부모가 usePathname / useSearchParams 등으로 active 판정을 수행해 각 탭의 active 를 전달한다.
// 스타일: mm-* 팔레트 · font-jersey · 밑줄 액센트 · 44px 터치 타겟
import Link from 'next/link'

export type LeagueGroupTab = { href: string; label: string; active: boolean }

// (2026-12-06 운영진 「어느 탭인지 잘 안 보인다」) 밑줄 탭은 나무 바탕에서 고른 칸이 묻혔다 →
//   리더보드 고르기와 같은 「붙은 판」 — 크림 칸이 맞붙고, 고른 칸은 남색 바탕 + 크림 글자.
export default function LeagueGroupTabs({ tabs }: { tabs: LeagueGroupTab[] }) {
  return (
    <nav className="mb-4 lg:mb-5" aria-label="섹션 서브 메뉴">
      <div className="inline-grid grid-flow-col auto-cols-fr gap-px overflow-hidden w-full sm:w-auto"
        style={{ background: 'var(--mm-rule)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', boxShadow: 'var(--mm-shadow-sm)' }}>
        {tabs.map(t => (
          <Link key={t.href} href={t.href}
            aria-current={t.active ? 'page' : undefined}
            className="min-h-11 px-6 font-bold text-sm lg:text-base flex items-center justify-center whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow)]"
            style={t.active
              ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }
              : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)' }}>
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  )
}
