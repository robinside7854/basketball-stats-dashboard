// 드래프트 세션 리셋 — 어드민 전용
//   1) 이 세션의 모든 픽 삭제 (league_draft_picks)
//   2) 이 분기의 league_player_quarters 중 이 픽으로 만들어진 멤버십 되돌리기
//      — 픽 기록을 기반으로 (team_id, league_player_id, quarter_id) 매칭해서 삭제
//   3) league_drafts.status='setup', current_pick_index=0, current_round=1, total_picks=0
//
// ⚠ 픽이 멤버십에 자동 반영된 경우, 그 멤버십이 리셋과 함께 사라진다.
//    리그에서 이 분기에 정규 멤버십이 추가로 있던 경우(드래프트 외 수동 추가)는
//    영향받지 않도록 league_draft_picks 의 행만 보고 그 정확한 매칭만 삭제.
//
// body (optional): { delete_picks?: boolean }  default true
//   false 이면 status·인덱스만 setup 으로 되돌리고 픽은 보존 (잘 사용 안 됨)
//
// body (optional): { mode?: 'full' | 'lottery' }  default 'full'
//   'lottery' = 「추첨부터 다시」 — 리허설에서 같은 세팅으로 추첨만 다시 돌리려는 용도.
//   픽·멤버십·채팅은 full 과 똑같이 지우되, 되돌아가는 지점이 setup 이 아니라 lottery_waiting 이고
//   풀·팀장·코드·share_token·ready_state 를 그대로 둔다. 리허설마다 참여 설정과 준비 체크를
//   처음부터 다시 하지 않아도 되는 것이 이 모드의 전부다.

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { isDraftSessionControllerByDraftId } from '@/lib/draftManagerAuth'
import { logAudit } from '@/lib/audit'

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  if (!await isDraftSessionControllerByDraftId(req, leagueId, draftId)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({})) as { delete_picks?: boolean; mode?: string }
  const deletePicks = body.delete_picks !== false  // 기본 true
  const lotteryMode = body.mode === 'lottery'
  // 지명만 처음부터(2026-12-04 운영진) — 추첨 순서는 그대로 두고 픽만 지운 뒤 1라운드 1픽으로
  const picksMode = body.mode === 'picks'

  const supabase = createClient()

  // 드래프트 + 분기 조회
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, is_test, applied_at, status, draft_order')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as { id: string; quarter_id: string; is_test: boolean; applied_at: string | null; status: string; draft_order: string[] | null }
  // 리그에 반영한 드래프트는 되돌리지 않는다 — 이미 분기 소속이 됐다(고치려면 팀 탭 명단 편집으로)
  if (picksMode && (!['in_progress', 'completed'].includes(d.status) || !(d.draft_order ?? []).length)) {
    return NextResponse.json({ error: '지명이 시작된 뒤에만 지명부터 다시 할 수 있어요' }, { status: 409 })
  }
  // 이미 시작했거나 끝난 분기의 실전 드래프트는 다시 하지 않는다(2026-12-04 운영진 — 4분기 세션을 실수로 재설정).
  //   팀이 정해진 분기라 다시 돌리면 혼란만 생긴다. 시험 세션은 그대로 허용.
  if (!d.is_test) {
    const { data: q } = await supabase.from('league_quarters').select('start_date').eq('id', d.quarter_id).maybeSingle()
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
    const start = (q as { start_date: string | null } | null)?.start_date
    if (start && start <= today) {
      return NextResponse.json({ error: '이미 시작한 분기의 드래프트는 다시 할 수 없어요 — 시험 세션으로 연습해 주세요' }, { status: 409 })
    }
  }
  if (d.applied_at) return NextResponse.json({ error: '이미 리그에 반영한 드래프트예요 — 소속은 팀 탭 「명단 편집」에서 고쳐 주세요' }, { status: 409 })

  // 감사 로그에 "몇 명의 분기 멤버십이 되돌아갔는지" 를 남기기 위해 블록 밖에서 센다.
  const revertedMemberships = 0

  if (deletePicks) {
    // 픽 기록 조회 (멤버십 정리용)
    const { data: picks } = await supabase
      .from('league_draft_picks')
      .select('team_id, league_player_id')
      .eq('draft_id', draftId)
    // 분기 소속은 반영 전에는 쓴 적이 없다(2026-11-10 — 픽은 드래프트 안에만 남는다). 그래서 되돌릴 것도 없다.
    //   종전엔 여기서 픽과 같은 (선수, 팀) 소속을 지웠는데, 원래 있던 소속까지 지울 수 있었다.
    void picks

    // 픽 삭제
    await supabase
      .from('league_draft_picks')
      .delete()
      .eq('draft_id', draftId)
  }

  // 채팅 메시지 삭제 — 리셋과 함께 이전 세션의 대화는 모두 클리어
  // (TEST 메시지나 잘못된 발언이 새 세션에 보이지 않도록)
  // 채팅 테이블이 아직 없는 환경에서는 에러를 흘려보냄 (idempotent)
  await supabase
    .from('league_draft_chat')
    .delete()
    .eq('draft_id', draftId)
    .then(() => null, () => null)

  // 세션 상태 리셋
  // 두 모드의 차이는 딱 두 줄이다: 되돌아가는 status, 그리고 ready_state 를 비우는지.
  // share_token·test_leaders·pick_seconds 는 어느 모드에서도 건드리지 않는다(update payload 밖).
  //
  // ⚠ lottery 모드에서 draft_order 를 반드시 비운다 — 포털의 LotteryWaitScreen 이
  //    draftOrder.length > 0 이면 감독관의 「추첨 시작」 버튼을 disabled 로 둔다.
  //    지난 추첨 결과가 남아 있으면 대기 화면까지는 가 놓고 아무도 추첨을 못 돌린다.
  const resetPayload = picksMode ? {
    status: 'in_progress',
    current_pick_index: 0,
    current_round: 1,
    total_picks: 0,
    completed_at: null,
    pick_deadline: null,   // 화면이 start-clock 으로 첫 픽 시계를 다시 건다
    extensions_used: {},
  } : {
    status: lotteryMode ? 'lottery_waiting' : 'setup',
    current_pick_index: 0,
    current_round: 1,
    total_picks: 0,
    started_at: null,
    completed_at: null,
    draft_order: [],
    // lottery_odds 는 세션 설정(가중 확률)이라 남긴다
    lottery_done: false,
    // 레이스 출발 시각도 비운다 — 안 비우면 다시 추첨했을 때 팁오프 대기 없이 곧바로 달린다
    race_started_at: null,
    draw_started_at: null,
    draw_next_at: [],
    pick_deadline: null,
    extensions_used: {},
    // 준비 체크를 다시 받을 이유가 없다 — lottery 모드는 ready_state 를 그대로 둔다.
    ...(lotteryMode ? {} : { ready_state: {} }),
  }

  const { data: updated, error } = await supabase
    .from('league_drafts')
    .update(resetPayload)
    .eq('id', draftId)
    .select()
    .single()
  if (error) {
    await logAudit({
      req, action: 'draft.reset', targetTable: 'league_drafts', targetId: draftId,
      leagueId, quarterId: d.quarter_id, result: 'failure',
      detail: { mode: picksMode ? 'picks' : lotteryMode ? 'lottery' : 'full' },
    })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // 상태를 되돌린 뒤 픽을 한 번 더 지운다(2026-12-12 점검) — 위 삭제와 상태 되돌리기 사이(약 0.3초)에
  //   손 지명·자동 지명이 끼어들면 「주인 없는 픽」이 남아 그 번호에서 드래프트가 멈췄다.
  if (deletePicks) {
    await supabase.from('league_draft_picks').delete().eq('draft_id', draftId)
  }

  // 리셋은 픽·채팅·분기 멤버십을 함께 되돌린다 — 삭제만큼 되돌리기 어려운 행위다.
  await logAudit({
    req, action: 'draft.reset', targetTable: 'league_drafts', targetId: draftId,
    leagueId, quarterId: d.quarter_id,
    detail: { mode: picksMode ? 'picks' : lotteryMode ? 'lottery' : 'full', deletePicks, revertedMemberships, isTest: d.is_test },
  })

  return NextResponse.json({ draft: updated, deleted_picks: deletePicks, mode: picksMode ? 'picks' : lotteryMode ? 'lottery' : 'full' })
}
