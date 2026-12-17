// 픽 타이머 시작 — 공개 연출(추첨·픽 공개)이 끝난 뒤 호출
// 서버는 추첨 직후에도, 매 픽 직후에도 pick_deadline 을 비워 둔다.
// 연출이 닫힌 시점에 이 라우트가 불려야 다음 단장의 시계가 돈다.
// 멱등: in_progress + pick_deadline 없음일 때만 설정한다. 첫 픽 전후를 가리지 않는다
// (예전엔 total_picks=0 조건이 있어 2픽부터는 시계를 걸 수 없었다).
// 조건부 UPDATE(.is('pick_deadline', null))라 두 번째 호출은 0행 → 마감을 바꾸지 않고 200 으로 돌아간다.

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { lookupDraftCode } from '@/lib/leagueDraftAuth'
import { canEditLeague } from '@/lib/auth/leagueAdmin'
import { newPickDeadline } from '@/lib/draftTimer'
import { sweepIfDecided } from '@/lib/draft/autoPick'
import { revealFloorMs } from '@/lib/draft/revealFloor'

// 공개 연출 길이는 lib/draft/revealFloor.ts 하나(지명 라우트도 같은 시각 전에는 지명을 받지 않는다, 2026-12-17)

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const supabase = createClient()

  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, status, pick_deadline, total_picks, pick_seconds, current_round, started_at, current_pick_index, draft_order, method')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as { id: string; quarter_id: string; status: string; pick_deadline: string | null; total_picks: number; pick_seconds: number; current_round: number; started_at: string | null; current_pick_index: number; draft_order: string[]; method: 'snake' | 'linear' }

  // 권한: 이 분기 코드 또는 리그 편집 권한(어드민 회원 · 전환기 PIN)
  const plain = req.headers.get('X-Draft-Code')?.trim()
  const codeOk = plain ? !!(await lookupDraftCode(leagueId, d.quarter_id, plain)) : false
  if (!codeOk && !(await canEditLeague(req, leagueId))) {
    return NextResponse.json({ error: '권한 없음' }, { status: 401 })
  }

  if (d.status !== 'in_progress' || d.pick_deadline) {
    // 이미 시작되었거나 시작 불필요 — 멱등 응답
    return NextResponse.json({ ok: true, already: true, pick_deadline: d.pick_deadline })
  }

  // 시계는 직전 픽의 공개 연출(+ 라운드가 바뀌면 라운드 장면)이 끝난 뒤부터 흐른다(2026-12-03 운영진).
  // 연출을 일찍 닫은 기기·연출을 못 본 기기가 먼저 불러도 다음 단장의 시간을 빼앗지 않게 서버가 바닥을 정한다.
  let startMs = Date.now()
  const { data: last } = await supabase
    .from('league_draft_picks')
    .select('picked_at, round_number')
    .eq('draft_id', draftId)
    .order('pick_number', { ascending: false })
    .limit(1)
    .maybeSingle()
  startMs = Math.max(startMs, revealFloorMs(last as { picked_at: string; round_number: number } | null, d.current_round, d.started_at))
  // 남은 선수가 모두 한 팀으로 가게 됐으면(또는 팀 수보다 적게 남았으면) 시계 대신 바로 붙여 끝낸다.
  // 직전 카드 공개가 끝난 뒤에만(2026-12-13 운영진 — 14번 카드가 닫힌 게 확정된 다음 15·16번).
  // 카드를 일찍 닫은 기기가 먼저 불렀으면 공개 시간이 다 찰 때까지 기다린다.
  if (last) {
    const wait = Math.min(8_000, startMs - Date.now())
    if (wait > 0) await new Promise(r => setTimeout(r, wait))
    if (await sweepIfDecided(supabase, d)) return NextResponse.json({ ok: true, swept: true })
  }
  const deadline = newPickDeadline(startMs, d.pick_seconds)
  const { data: rows, error } = await supabase
    .from('league_drafts')
    .update({ pick_deadline: deadline })
    .eq('id', draftId)
    .eq('status', 'in_progress')
    .is('pick_deadline', null)
    .select()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!rows || rows.length === 0) {
    // 경합 — 다른 클라이언트가 먼저 걸었다. 그 마감을 그대로 알려준다(덮어쓰지 않는다).
    const { data: fresh } = await supabase
      .from('league_drafts')
      .select('pick_deadline')
      .eq('id', draftId)
      .maybeSingle()
    return NextResponse.json({ ok: true, already: true, pick_deadline: (fresh as { pick_deadline: string | null } | null)?.pick_deadline ?? null })
  }
  return NextResponse.json({ ok: true, pick_deadline: deadline, draft: rows[0] })
}
