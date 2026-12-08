// 운영진 → 회원 알림 보내기 (2026-12-08 운영진, 마이그레이션 151)
//   POST { to: 'all' | playerId[], title, body?, path? }  → 알림함 + 폰 푸시
//   POST { template: 'charge', playerId }                 → 포인트 충전 안내(최소 입금액·계좌)
//   운영진(팀 어드민) ∥ CEO 만. 받는 사람은 이 리그의 승인 회원만(주소 리그 밖 id 는 버린다).
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { canEditLeague } from '@/lib/auth/leagueAdmin'
import { logAudit, resolveAuditActor } from '@/lib/audit'
import { sendNotices } from '@/lib/notify/notices'
import { chargeNoticeFor } from '@/lib/notify/chargeNotice'

type Ctx = { params: Promise<{ leagueId: string }> }
const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile/i

/** GET — 폰 알림을 켠 회원 id 목록. 운영진 설정 「회원」 칸용(2026-12-08 운영진)
 *   폰 기기 구독만 센다(운영진 — 「실질적인 목적은 폰 알림」). PC 브라우저에서만 켠 회원은 「안 켬」.
 *   폰 판정 = 구독할 때 남긴 user-agent(안드로이드·아이폰·Mobile). */
export async function GET(req: Request, { params }: Ctx) {
  const { leagueId } = await params
  if (!(await canEditLeague(req, leagueId))) return NextResponse.json({ error: '운영진만 볼 수 있어요' }, { status: 403 })
  const sb = createClient()
  const [subs, accs] = await Promise.all([
    sb.from('league_push_subscriptions').select('league_player_id, user_agent').eq('league_id', leagueId),
    sb.from('league_user_accounts').select('league_player_id, push_off').eq('league_id', leagueId).eq('status', 'approved'),
  ])
  const has = new Set(((subs.data ?? []) as { league_player_id: string; user_agent: string | null }[])
    .filter(r => MOBILE_UA.test(r.user_agent ?? '')).map(r => r.league_player_id))
  const on = ((accs.data ?? []) as { league_player_id: string; push_off: boolean }[])
    .filter(a => has.has(a.league_player_id) && !a.push_off).map(a => a.league_player_id)
  return NextResponse.json({ on }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: Request, { params }: Ctx) {
  const { leagueId } = await params
  if (!(await canEditLeague(req, leagueId))) return NextResponse.json({ error: '운영진만 보낼 수 있어요' }, { status: 403 })
  const sb = createClient()
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const actor = await resolveAuditActor(req, { leagueId })
  const sender = actor.kind === 'league_admin' ? '운영진' : actor.kind === 'unknown' ? null : '온볼'

  const { data: accs } = await sb.from('league_user_accounts').select('league_player_id').eq('league_id', leagueId).eq('status', 'approved')
  const members = new Set(((accs ?? []) as { league_player_id: string }[]).map(a => a.league_player_id))

  try {
    if (body.template === 'charge') {
      const pid = typeof body.playerId === 'string' ? body.playerId : ''
      if (!members.has(pid)) return NextResponse.json({ error: '가입한 회원에게만 보낼 수 있어요' }, { status: 409 })
      const n = await chargeNoticeFor(leagueId, pid)
      if (!n) return NextResponse.json({ error: '포인트가 이미 넉넉해요' }, { status: 409 })
      const r = await sendNotices(sb, leagueId, [pid], { ...n, senderLabel: sender })
      await logAudit({ req, action: 'notice.charge', targetTable: 'league_notices', targetId: pid, leagueId })
      return NextResponse.json({ ok: true, ...r })
    }
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (!title) return NextResponse.json({ error: '제목을 적어 주세요' }, { status: 400 })
    const text = typeof body.body === 'string' ? body.body.trim() : ''
    const path = typeof body.path === 'string' && /^\/[\w\-/?=&.]*$/.test(body.path) ? body.path : null
    const to = body.to === 'all' ? [...members] : Array.isArray(body.to) ? (body.to as unknown[]).filter((x): x is string => typeof x === 'string' && members.has(x)) : []
    if (to.length === 0) return NextResponse.json({ error: '받을 회원을 골라 주세요' }, { status: 400 })
    const r = await sendNotices(sb, leagueId, to, { kind: 'notice', title, body: text || null, path, senderLabel: sender })
    await logAudit({ req, action: 'notice.send', targetTable: 'league_notices', leagueId, detail: { to: body.to === 'all' ? 'all' : to.length, title } })
    return NextResponse.json({ ok: true, ...r })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
