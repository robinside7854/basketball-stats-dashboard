// CEO 콘솔의 드래프트 — 2026-12-03 운영진: 설정과 진행을 리그 「드래프트」 탭 한 화면으로 합쳤다.
// CEO 는 그 탭에서 운영진과 같은 설정 칸을 본다(isCeo → isEditMode).
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export default async function AdminDraftRedirect({ params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params
  const { data: league } = await createClient().from('leagues').select('org_slug').eq('id', leagueId).maybeSingle()
  if (!league) notFound()
  redirect(`/league/${league.org_slug}/${leagueId}/draft`)
}
