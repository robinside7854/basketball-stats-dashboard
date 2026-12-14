// 드래프트 실시간 채팅
//
// 두 갈래(2026-12-14 운영진 — 참관인 추가):
//   · 참가자 채팅 — 코드 보유자(단장/총무). X-Draft-Code 로 발신자 식별. 참관인 글은 섞지 않는다.
//   · 응원 채팅(?observer=1) — 세션 설정에서 「참관인 입장」을 켠 세션만. 로그인한 승인 회원 누구나 보내고(이름 = 실명),
//     참관인·팀장·총무 모두 무대 관중석의 날아가는 말풍선으로 본다.
//
// GET  ?after=<ISO>[&observer=1]  — after 이후 메시지 (없으면 최근 100개 · 응원은 최근 30개)
// POST { message }                 — 코드가 있으면 참가자 채팅, 없으면 응원(참관인)
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { lookupDraftCode } from '@/lib/leagueDraftAuth'
import { getApprovedSession } from '@/lib/auth/guard'
import { CHEER_MAX_LEN } from '@/lib/draft/cheer'

const MAX_LEN = 500
/** 응원 도배 막기 — 한 사람 3초에 한 번 */
const CHEER_GAP_MS = 3000
const COLS = 'id, sender_role, team_id, sender_label, message, created_at'

async function loadDraft(leagueId: string, draftId: string) {
  const supabase = createClient()
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, observer_on')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  return { supabase, draft: draft as { id: string; quarter_id: string; observer_on: boolean | null } | null }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const { supabase, draft } = await loadDraft(leagueId, draftId)
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const { searchParams } = new URL(req.url)
  const cheer = searchParams.get('observer') === '1'
  const after = searchParams.get('after')

  const plain = req.headers.get('X-Draft-Code')?.trim()
  const code = plain ? await lookupDraftCode(leagueId, draft.quarter_id, plain) : null
  if (cheer) {
    // 응원은 켜 둔 세션만 · 코드(팀장·총무) 또는 로그인한 승인 회원
    if (!draft.observer_on) return NextResponse.json([])
    if (!code && !(await getApprovedSession(leagueId))) return NextResponse.json({ error: '로그인 필요' }, { status: 401 })
  } else if (!code) {
    return NextResponse.json({ error: plain ? '코드 인증 실패' : '코드 인증 필요' }, { status: 401 })
  }

  const base = supabase.from('league_draft_chat').select(COLS).eq('draft_id', draftId)
  const scoped = cheer ? base.eq('sender_role', 'observer') : base.neq('sender_role', 'observer')
  // 처음 열 때는 **최근** 것(2026-11-10 리뷰 — 종전엔 가장 오래된 100개라 100개가 넘으면 새 글이 안 보였다)
  const { data, error } = after
    ? await scoped.gt('created_at', after).order('created_at', { ascending: true }).limit(100)
    : await scoped.order('created_at', { ascending: false }).limit(cheer ? 30 : 100)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(after ? (data ?? []) : [...(data ?? [])].reverse())
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const body = await req.json().catch(() => null) as { message?: string } | null
  const message = body?.message?.trim().replace(/\s+/g, ' ')
  if (!message) return NextResponse.json({ error: '메시지를 입력하세요' }, { status: 400 })

  const { supabase, draft } = await loadDraft(leagueId, draftId)
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })

  const plain = req.headers.get('X-Draft-Code')?.trim()
  if (plain) {
    // 참가자 채팅
    if (message.length > MAX_LEN) return NextResponse.json({ error: `메시지는 ${MAX_LEN}자 이하` }, { status: 400 })
    const match = await lookupDraftCode(leagueId, draft.quarter_id, plain)
    if (!match) return NextResponse.json({ error: '코드 인증 실패' }, { status: 401 })
    const { data, error } = await supabase
      .from('league_draft_chat')
      .insert({ draft_id: draftId, sender_role: match.role, team_id: match.teamId, sender_label: match.label, message })
      .select(COLS).single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data, { status: 201 })
  }

  // 응원(참관인) — 켜 둔 세션 · 로그인한 승인 회원
  if (!draft.observer_on) return NextResponse.json({ error: '참관 채팅이 꺼져 있어요' }, { status: 403 })
  const session = await getApprovedSession(leagueId)
  if (!session) return NextResponse.json({ error: '로그인 필요' }, { status: 401 })
  if (message.length > CHEER_MAX_LEN) return NextResponse.json({ error: `${CHEER_MAX_LEN}자 이하로` }, { status: 400 })
  const { data: last } = await supabase.from('league_draft_chat').select('created_at')
    .eq('draft_id', draftId).eq('sender_player_id', session.pid)
    .order('created_at', { ascending: false }).limit(1)
  const lastAt = ((last ?? [])[0] as { created_at?: string } | undefined)?.created_at
  if (lastAt && Date.now() - new Date(lastAt).getTime() < CHEER_GAP_MS) {
    return NextResponse.json({ error: '잠시 뒤에 보내 주세요' }, { status: 429 })
  }
  const { data: me } = await supabase.from('league_players').select('name').eq('id', session.pid).maybeSingle()
  const label = (me as { name?: string } | null)?.name ?? '회원'
  const { data, error } = await supabase
    .from('league_draft_chat')
    .insert({ draft_id: draftId, sender_role: 'observer', team_id: null, sender_label: label, sender_player_id: session.pid, message })
    .select(COLS).single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data, { status: 201 })
}
