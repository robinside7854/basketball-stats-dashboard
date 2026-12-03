// 옛 드래프트 공유 링크(/draft/<token>) — 2026-12-03 부터 리그 「드래프트」 탭 한 화면으로 합쳤다.
// 단톡방에 남은 옛 링크로 들어오면 그 리그의 드래프트 탭으로 보낸다(입장은 로그인으로).
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export default async function DraftPortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!token || token.length < 8) notFound()
  const supabase = createClient()
  const { data: draft } = await supabase
    .from('league_drafts').select('league_id').eq('share_token', token).maybeSingle()
  if (!draft) notFound()
  const { data: league } = await supabase.from('leagues').select('org_slug').eq('id', draft.league_id).maybeSingle()
  redirect(`/league/${league?.org_slug ?? 'miracle'}/${draft.league_id}/draft`)
}
