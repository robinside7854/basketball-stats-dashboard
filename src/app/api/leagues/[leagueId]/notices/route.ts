// 회원 알림함 · 폰 알림 설정 (2026-12-08 운영진, 마이그레이션 151)
//   GET  → { items(최근 20) , unread, push_on, vapid_key }
//   POST { action:'read' }                          → 모두 읽음
//        { action:'push_pref', on }                  → 폰 알림 켬/끔(기본 켬)
//        { action:'subscribe', subscription }        → 이 기기 구독 저장
//        { action:'unsubscribe', endpoint }          → 이 기기 구독 지움
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { getApprovedSession } from '@/lib/auth/guard'
import { pushPublicKey } from '@/lib/notify/notices'

type Ctx = { params: Promise<{ leagueId: string }> }
const NO_STORE = { headers: { 'Cache-Control': 'no-store' } }

export async function GET(_req: Request, { params }: Ctx) {
  const { leagueId } = await params
  const session = await getApprovedSession(leagueId)
  if (!session) return NextResponse.json({ error: '로그인이 필요해요' }, { status: 401 })
  const sb = createClient()
  const [list, unread, acc] = await Promise.all([
    sb.from('league_notices').select('id, kind, title, body, link, sent_by_label, created_at, read_at')
      .eq('league_id', leagueId).eq('league_player_id', session.pid).order('created_at', { ascending: false }).limit(20),
    sb.from('league_notices').select('id', { count: 'exact', head: true })
      .eq('league_id', leagueId).eq('league_player_id', session.pid).is('read_at', null),
    sb.from('league_user_accounts').select('push_off').eq('id', session.uid).maybeSingle(),
  ])
  if (list.error) return NextResponse.json({ items: [], unread: 0, push_on: true, vapid_key: pushPublicKey(), unavailable: true }, NO_STORE)
  return NextResponse.json({
    items: list.data ?? [], unread: unread.count ?? 0,
    push_on: !(acc.data as { push_off?: boolean } | null)?.push_off,
    vapid_key: pushPublicKey(),
  }, NO_STORE)
}

export async function POST(req: Request, { params }: Ctx) {
  const { leagueId } = await params
  const session = await getApprovedSession(leagueId)
  if (!session) return NextResponse.json({ error: '로그인이 필요해요' }, { status: 401 })
  const sb = createClient()
  const body = await req.json().catch(() => ({})) as Record<string, unknown>

  if (body.action === 'read') {
    await sb.from('league_notices').update({ read_at: new Date().toISOString() })
      .eq('league_id', leagueId).eq('league_player_id', session.pid).is('read_at', null)
    return NextResponse.json({ ok: true })
  }
  if (body.action === 'push_pref') {
    const { error } = await sb.from('league_user_accounts').update({ push_off: body.on === false }).eq('id', session.uid)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  if (body.action === 'subscribe') {
    const s = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined
    const endpoint = typeof s?.endpoint === 'string' ? s.endpoint : ''
    const p256dh = typeof s?.keys?.p256dh === 'string' ? s.keys.p256dh : ''
    const auth = typeof s?.keys?.auth === 'string' ? s.keys.auth : ''
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) return NextResponse.json({ error: '구독 정보가 올바르지 않아요' }, { status: 400 })
    const { error } = await sb.from('league_push_subscriptions').upsert({
      league_id: leagueId, league_player_id: session.pid, endpoint, p256dh, auth,
      user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300),
    }, { onConflict: 'endpoint' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  if (body.action === 'unsubscribe') {
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : ''
    if (endpoint) await sb.from('league_push_subscriptions').delete().eq('endpoint', endpoint).eq('league_player_id', session.pid)
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: '알 수 없는 요청' }, { status: 400 })
}
