// 자동 픽 — 픽 타이머 만료 시 자동 픽 처리.
//
// 모드 (`mode` body):
//   - 'best'   : (기존) 이전 분기 종합 스탯이 가장 우수한 선수를 선택. 데이터 없으면 랜덤.
//                (2026-12-04) random 과 같이 유예가 끝난 뒤에만.
//   - 'random' : 풀에 남아 있는 선수 중 완전 무작위로 1명을 픽한다.
//                반드시 pick_deadline + AUTOPICK_GRACE_SECONDS 가 지난 뒤(=유예 종료 후)에만 허용한다.
//                유예가 끝나기 전 호출하면 409 로 거절.
//
// 시스템 폴백이므로 팀 단장 코드가 아니어도(감독관/다른 단장/리그 PIN) 트리거 가능.
// 동시 호출 시 UNIQUE/턴 검증으로 한 번만 반영된다.

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { lookupDraftCode } from '@/lib/leagueDraftAuth'
import { canEditLeague } from '@/lib/auth/leagueAdmin'
import { runAutoPick } from '@/lib/draft/autoPick'

interface DraftRow {
  id: string; quarter_id: string; status: string
  draft_order: string[]; current_pick_index: number; current_round: number
  total_picks: number; method: 'snake' | 'linear'; pick_deadline: string | null
  pick_seconds: number
  /** 리허설 세션 — true 면 분기 멤버십(league_player_quarters)을 쓰지 않는다 */
  is_test: boolean
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const supabase = createClient()

  // 요청 모드 파싱 (body 가 없거나 깨져도 'best' 로 fallback — 하위 호환)
  let mode: 'best' | 'random' = 'best'
  let expectedPickNumber: number | null = null
  let expectedDeadline: string | null = null
  try {
    const body = await req.json().catch(() => ({}))
    if (body && body.mode === 'random') mode = 'random'
    else if (body && body.mode === 'best') mode = 'best'
    if (body && typeof body.expected_pick_number === 'number') {
      expectedPickNumber = body.expected_pick_number
    }
    if (body && typeof body.expected_deadline === 'string') {
      expectedDeadline = body.expected_deadline
    }
  } catch { /* ignore */ }

  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, status, draft_order, current_pick_index, current_round, total_picks, method, pick_deadline, pick_seconds, is_test')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as DraftRow
  if (d.status !== 'in_progress') return NextResponse.json({ error: '진행 중이 아닙니다' }, { status: 409 })

  // ── Compare-and-swap: 클라이언트가 본 슬롯/마감과 서버 상태가 일치하는지 검증 ──
  // 다른 클라이언트가 이미 픽했거나 마감이 갱신된 상태라면 stale 로 거절.
  // DB UNIQUE(draft_id, pick_number) 제약이 무결성을 막아주지만, 그 전에 거절해 잘못된 slot 에 쓰지 않도록.
  if (expectedPickNumber != null && expectedPickNumber !== (d.total_picks ?? 0) + 1) {
    return NextResponse.json({ error: 'stale_pick_number', current: (d.total_picks ?? 0) + 1 }, { status: 409 })
  }
  if (expectedDeadline && d.pick_deadline && expectedDeadline !== d.pick_deadline) {
    return NextResponse.json({ error: 'stale_deadline', current: d.pick_deadline }, { status: 409 })
  }

  // 권한: 이 분기의 유효 코드(단장/감독관) 또는 리그 편집 권한(어드민 회원 · 전환기 PIN)
  const plain = req.headers.get('X-Draft-Code')?.trim()
  const codeOk = plain ? !!(await lookupDraftCode(leagueId, d.quarter_id, plain)) : false
  if (!codeOk && !(await canEditLeague(req, leagueId))) {
    return NextResponse.json({ error: '권한 없음' }, { status: 401 })
  }

  // 유예까지 끝난 뒤에만 — best·random 모두(2026-12-04 점검: best 는 마감 직후 바로 뽑혀 유예 10초를 건너뛰었다)
  const r = await runAutoPick(supabase, leagueId, d, mode)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ ok: true, auto: true, mode, picked_player_id: r.pickedPlayerId, team_id: r.teamId, draft: r.draft })
}
