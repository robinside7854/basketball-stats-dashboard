import { redirect } from 'next/navigation'

// AI 분석은 2026-12-26 운영진 결정으로 지웠다(최근 2주 4명 · 12번). 옛 주소로 오면 리그 홈으로 보낸다.
export default async function AnalysisPage({ params }: { params: Promise<{ orgSlug: string; leagueId: string }> }) {
  const { orgSlug, leagueId } = await params
  redirect(`/league/${orgSlug}/${leagueId}`)
}
