// 기록실은 2026-12-04 운영진 결정으로 없앴다(한 달 방문 8명) — 리더보드 「통산 + 누적」이 같은 숫자다.
// 옛 주소는 리더보드로 보낸다.
import { redirect } from 'next/navigation'

export default async function LeagueRecordsPage({ params }: { params: Promise<{ orgSlug: string; leagueId: string }> }) {
  const { orgSlug, leagueId } = await params
  redirect(`/league/${orgSlug}/${leagueId}/stats`)
}
