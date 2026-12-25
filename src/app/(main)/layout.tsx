import TabNav from '@/components/layout/TabNav'
import Providers from '@/components/layout/Providers'
import ScrollAssist from '@/components/league/ScrollAssist'
import PndClickTracker from '@/components/layout/PndClickTracker'

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      {/* .pnd-shell = 파란날개 「하늘 코트」 색(globals.css 끝 — 2026-12-20 리뉴얼 1단계). 리그(.mm-shell)와 따로 */}
      <div className="pnd-shell min-h-screen">
      <TabNav />
      {/* 폰·태블릿 하단 탭바(64px + 가운데 홈 단추 + 아이폰 아래 여백) 만큼 아래 여백 — TabNav 참고 */}
      <main className="container mx-auto px-16px py-16px max-w-[1600px] pb-[calc(96px+env(safe-area-inset-bottom,0px))] lg:pb-16px">
        {children}
      </main>
      {/* 누를 때 진동(안드로이드) · 빈 곳 더블클릭 맨 위/아래 · 「맨 위로」 — 미라클과 같은 도우미(2026-12-20 사용자) */}
      <ScrollAssist />
      {/* 누른 곳 측정 — Vercel Analytics 이벤트 pnd_click(2026-12-22 사용자) */}
      <PndClickTracker />
      </div>
      {/* 알림(Toaster)은 루트 layout 의 ThemedToaster 하나 — 여기 또 달면 두 개씩 뜬다(2026-11-09) */}
    </Providers>
  )
}
