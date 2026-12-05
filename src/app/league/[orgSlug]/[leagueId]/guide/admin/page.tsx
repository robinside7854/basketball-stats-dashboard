import { redirect } from 'next/navigation'

// 어드민 가이드는 2026-12-05 운영진 결정으로 지웠다(한 달 1명 · 3번).
//   옛 주소(…/guide/admin)로 오면 리그 설정으로 보낸다.
export default async function AdminGuidePage({ params }: { params: Promise<{ orgSlug: string; leagueId: string }> }) {
  const { orgSlug, leagueId } = await params
  redirect(`/league/${orgSlug}/${leagueId}/settings`)
}
