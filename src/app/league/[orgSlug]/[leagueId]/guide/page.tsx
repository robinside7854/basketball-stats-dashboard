import { redirect } from 'next/navigation'

// 회원 이용 가이드는 2026-12-04 운영진 결정으로 지웠다(「아무도 안 본다」).
//   단톡방에 돌던 옛 주소(…/guide)로 오면 리그 홈으로 보낸다. 어드민 가이드(/guide/admin)는 그대로 있다.
export default async function GuidePage({ params }: { params: Promise<{ orgSlug: string; leagueId: string }> }) {
  const { orgSlug, leagueId } = await params
  redirect(`/league/${orgSlug}/${leagueId}`)
}
