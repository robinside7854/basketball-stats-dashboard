import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/admin'
// 옛 리그 관리 화면 — 2026-12-15 CEO 콘솔 정리로 없앴다. 그 동호회 상세로 보낸다.
export default async function Page({ params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params
  const { data } = await createClient().from('leagues').select('team_id').eq('id', leagueId).maybeSingle()
  redirect(data?.team_id ? `/admin/clubs/${data.team_id}` : '/admin')
}
