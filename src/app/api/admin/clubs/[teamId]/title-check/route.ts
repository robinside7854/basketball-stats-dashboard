// GET /api/admin/clubs/[teamId]/title-check?channel=@xxx — 채널 제목 규칙 자동 분석 (2026-12-15, 오농 도입)
//   채널 최근 업로드 50개(playlistItems 1유닛)의 제목을 연동 코드와 **같은 파서**로 읽어 본다.
//   연동은 날짜마다 제목을 보고 규칙을 저절로 고르므로 저장할 규칙은 없다 — 이 화면은 「이 채널이 붙을지」를 미리 보여 주는 것.
//   CEO 전용.
import { NextResponse } from 'next/server'
import { requireCeoSession } from '@/lib/auth/ceo'
import { getChannelId } from '@/lib/youtube/syncYoutubeForLeague'
import { titleShape, type TitleShape } from '@/lib/youtube/videoTitle'
import { extractTitleDate } from '@/lib/league/videoSchedule'

const YT_API = 'https://www.googleapis.com/youtube/v3'

export async function GET(req: Request) {
  if (!await requireCeoSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const channel = new URL(req.url).searchParams.get('channel')?.trim()
  if (!channel) return NextResponse.json({ error: '채널 주소나 @이름을 넣어 주세요' }, { status: 400 })
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'YouTube API 키가 없어요(YOUTUBE_API_KEY)' }, { status: 500 })

  const { id: channelId } = await getChannelId(channel, apiKey)
  if (!channelId) return NextResponse.json({ error: `채널을 찾지 못했어요: ${channel}` }, { status: 404 })

  const chRes = await fetch(`${YT_API}/channels?part=contentDetails,snippet&id=${channelId}&key=${apiKey}`)
  const chJson = await chRes.json().catch(() => ({}))
  const ch = chJson.items?.[0]
  const uploads: string | undefined = ch?.contentDetails?.relatedPlaylists?.uploads
  if (!uploads) return NextResponse.json({ error: '채널 업로드 목록을 읽지 못했어요' }, { status: 502 })

  const res = await fetch(`${YT_API}/playlistItems?part=snippet&maxResults=50&playlistId=${uploads}&key=${apiKey}`)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) return NextResponse.json({ error: json.error?.message ?? '영상 목록을 읽지 못했어요' }, { status: 502 })

  const titles = ((json.items ?? []) as Array<{ snippet?: { title?: string } }>).map(i => (i.snippet?.title ?? '').normalize('NFC')).filter(Boolean)
  const rows = titles.map(t => ({ title: t, date: extractTitleDate(t), ...titleShape(t) }))
  const counts: Record<TitleShape, number> = { vs_quarter: 0, slot_quarter: 0, slot: 0, unknown: 0 }
  for (const r of rows) counts[r.date ? r.shape : 'unknown']++
  const noDate = rows.filter(r => !r.date).length

  return NextResponse.json({
    channel_id: channelId,
    channel_title: ch?.snippet?.title ?? null,
    total: rows.length,
    counts,
    no_date: noDate,
    rows: rows.slice(0, 30).map(r => ({ title: r.title, date: r.date, shape: r.date ? r.shape : 'unknown', game: r.gameNum ?? null, quarter: r.quarter ?? null, teams: r.teams ?? null })),
  })
}
