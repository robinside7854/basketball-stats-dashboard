// POST /api/admin/clubs/[teamId]/video-schedule — 최근 영상으로 일정 만들고 영상 붙이기 (2026-12-15, 오농 도입)
//   밤 cron(23:30)을 기다리지 않고 지금 한 번 돌린다. 동호회의 리그 시즌(대회 제외) 중 채널이 있는 것마다
//   reconcileScheduleWithVideos(최근 60일). CEO 전용.
import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { requireCeoSession } from '@/lib/auth/ceo'
import { createClient } from '@/lib/supabase/admin'
import { reconcileScheduleWithVideos } from '@/lib/league/videoSchedule'

export async function POST(_req: Request, { params }: { params: Promise<{ teamId: string }> }) {
  if (!await requireCeoSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { teamId } = await params
  const sb = createClient()
  const { data: leagues } = await sb.from('leagues').select('id, mode, youtube_channel').eq('team_id', teamId)
  const targets = (leagues ?? []).filter(l => l.mode !== 'tournament' && l.youtube_channel)
  if (targets.length === 0) return NextResponse.json({ error: '채널이 연결된 리그 시즌이 없어요' }, { status: 400 })
  let added = 0, synced = 0
  for (const l of targets) {
    const r = await reconcileScheduleWithVideos(sb, l.id, process.env.YOUTUBE_API_KEY, { lookbackDays: 60 })
    added += r.added.length; synced += r.synced.length
    revalidateTag(`league-${l.id}`, 'max'); revalidateTag(`league-${l.id}-games`, 'max')
  }
  return NextResponse.json({ ok: true, added, synced })
}
