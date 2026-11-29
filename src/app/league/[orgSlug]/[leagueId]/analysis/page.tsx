import { isLeaguePrivateGated } from '@/lib/auth/guard'
import AnalysisChat from '@/components/league/analysis/AnalysisChat'

// 분석 탭 (2026-11-29 운영진) — AI 분석 채팅. 회원 전용, 최근 10개 기록.
export default async function AnalysisPage({ params }: { params: Promise<{ orgSlug: string; leagueId: string }> }) {
  const { leagueId } = await params
  if (await isLeaguePrivateGated(leagueId)) return null
  return <AnalysisChat leagueId={leagueId} />
}
