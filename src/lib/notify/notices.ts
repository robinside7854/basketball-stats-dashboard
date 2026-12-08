// 회원 알림 — 앱 안 알림함(league_notices) + 폰 푸시(league_push_subscriptions) (2026-12-08 운영진, 마이그레이션 151)
//   보내는 곳은 이 파일 하나(sendNotices). 알림함 한 줄을 먼저 쓰고, 그 회원 기기로 같은 글을 푸시한다.
//   회원 기본값은 알림 켬(league_user_accounts.push_off = false). 끈 회원은 알림함에만 남는다.
//   VAPID 열쇠(Vercel 환경변수 VAPID_PUBLIC_KEY·VAPID_PRIVATE_KEY·VAPID_SUBJECT)가 없으면 푸시만 건너뛴다.
import webpush from 'web-push'
import type { createClient } from '@/lib/supabase/admin'

type Sb = ReturnType<typeof createClient>

let vapidReady: boolean | null = null
function setupVapid(): boolean {
  if (vapidReady !== null) return vapidReady
  const pub = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) { vapidReady = false; return false }
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:noreply@onball.kr', pub, priv)
    vapidReady = true
  } catch { vapidReady = false }
  return vapidReady
}

export function pushPublicKey(): string | null {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || null
}

/** 리그 화면 주소 앞부분 — 주소창과 같은 slug 경로(/league/org/slug) */
export async function leagueBase(sb: Sb, leagueId: string): Promise<string> {
  const { data } = await sb.from('leagues').select('slug, org_slug').eq('id', leagueId).maybeSingle()
  const r = data as { slug: string | null; org_slug: string | null } | null
  return r?.slug && r.org_slug ? `/league/${r.org_slug}/${r.slug}` : `/league/x/${leagueId}`
}

export type NoticeInput = {
  kind?: 'notice' | 'charge'
  title: string
  body?: string | null
  /** 리그 안 주소(예: '/wallet') — 리그 주소 앞부분은 여기서 붙인다 */
  path?: string | null
  senderLabel?: string | null
}

/** 회원 여러 명에게 같은 글 — 알림함에 쓰고 폰으로 보낸다. 돌려주는 값 = 받은 사람 수 · 폰으로 간 기기 수 */
export async function sendNotices(sb: Sb, leagueId: string, playerIds: string[], n: NoticeInput): Promise<{ sent: number; pushed: number }> {
  const ids = [...new Set(playerIds)].filter(Boolean)
  if (ids.length === 0) return { sent: 0, pushed: 0 }
  const base = await leagueBase(sb, leagueId)
  const link = n.path ? `${base}${n.path.startsWith('/') ? n.path : `/${n.path}`}` : base
  const { data: rows, error } = await sb.from('league_notices').insert(ids.map(pid => ({
    league_id: leagueId, league_player_id: pid, kind: n.kind ?? 'notice',
    title: n.title.slice(0, 80), body: n.body?.slice(0, 600) ?? null, link, sent_by_label: n.senderLabel ?? null,
  }))).select('id, league_player_id')
  if (error) throw new Error(error.message)

  if (!setupVapid()) return { sent: ids.length, pushed: 0 }
  const [subsRes, offRes] = await Promise.all([
    sb.from('league_push_subscriptions').select('id, league_player_id, endpoint, p256dh, auth').eq('league_id', leagueId).in('league_player_id', ids),
    sb.from('league_user_accounts').select('league_player_id').eq('league_id', leagueId).in('league_player_id', ids).eq('push_off', true),
  ])
  const off = new Set(((offRes.data ?? []) as { league_player_id: string }[]).map(r => r.league_player_id))
  const subs = ((subsRes.data ?? []) as { id: string; league_player_id: string; endpoint: string; p256dh: string; auth: string }[])
    .filter(s => !off.has(s.league_player_id))
  const noticeOf = new Map(((rows ?? []) as { id: string; league_player_id: string }[]).map(r => [r.league_player_id, r.id]))
  const perPlayer = new Map<string, number>()
  const dead: string[] = []
  const ok: string[] = []
  await Promise.all(subs.map(async s => {
    const payload = JSON.stringify({ title: n.title, body: n.body ?? '', url: link, tag: noticeOf.get(s.league_player_id) ?? undefined })
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 })
      perPlayer.set(s.league_player_id, (perPlayer.get(s.league_player_id) ?? 0) + 1)
      ok.push(s.id)
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) dead.push(s.id)   // 기기에서 알림을 끊었다 — 구독 정리
    }
  }))
  await Promise.all([
    dead.length ? sb.from('league_push_subscriptions').delete().in('id', dead) : null,
    ok.length ? sb.from('league_push_subscriptions').update({ last_ok_at: new Date().toISOString() }).in('id', ok) : null,
    ...[...perPlayer].map(([pid, c]) => {
      const nid = noticeOf.get(pid)
      return nid ? sb.from('league_notices').update({ pushed: c }).eq('id', nid) : null
    }),
  ])
  return { sent: ids.length, pushed: [...perPlayer.values()].reduce((a, b) => a + b, 0) }
}
