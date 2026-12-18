// 픽 시간 추가 — 현재 차례 단장이 15초 연장 (드래프트당 팀별 최대 3회)
//
// POST body: { team_id }
//   - X-Draft-Code 로 해당 팀 단장 인증
//   - 본인 팀 차례 + in_progress + 잔여 추가 횟수 확인
//   - pick_deadline += 15초(단, 남은 시간 ≤ 세션 픽 시간), extensions_used[team_id] += 1

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { verifyDraftCode } from '@/lib/leagueDraftAuth'
import { EXTENSION_SECONDS, MAX_EXTENSIONS, AUTOPICK_GRACE_SECONDS } from '@/lib/draftTimer'

interface DraftRow {
  id: string
  quarter_id: string
  status: string
  draft_order: string[]
  current_pick_index: number
  current_round: number
  method: 'snake' | 'linear'
  pick_deadline: string | null
  extensions_used: Record<string, number>
  pick_seconds: number | null
}

function teamOnTurn(d: DraftRow): string | null {
  const o = d.draft_order
  if (!o || o.length === 0) return null
  const i = d.current_pick_index
  if (i < 0 || i >= o.length) return null
  if (d.method === 'snake' && d.current_round % 2 === 0) return o[o.length - 1 - i]
  return o[i]
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const body = await req.json().catch(() => null) as { team_id?: string } | null
  if (!body?.team_id) return NextResponse.json({ error: 'team_id 필요' }, { status: 400 })

  const supabase = createClient()
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, status, draft_order, current_pick_index, current_round, method, pick_deadline, extensions_used, pick_seconds')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as DraftRow
  if (d.status !== 'in_progress') return NextResponse.json({ error: '진행 중이 아닙니다' }, { status: 409 })

  // 시계가 아직 시작되지 않은 구간(공개 연출 중)은 마감이 NULL 이다.
  // 이때 연장을 허용하면 "지금부터 15초"가 걸려 오히려 80초를 15초로 깎는다.
  if (!d.pick_deadline) {
    return NextResponse.json({ error: '아직 시계가 시작되지 않았습니다' }, { status: 409 })
  }

  const auth = await verifyDraftCode(req, leagueId, d.quarter_id, body.team_id)
  if (!auth.valid) return NextResponse.json({ error: '단장 코드 인증 실패' }, { status: 401 })

  if (teamOnTurn(d) !== body.team_id) {
    return NextResponse.json({ error: '본인 차례에만 추가 시간을 쓸 수 있습니다' }, { status: 403 })
  }

  const used = (d.extensions_used ?? {})[body.team_id] ?? 0
  if (used >= MAX_EXTENSIONS) {
    return NextResponse.json({ error: `추가 시간을 모두 사용했습니다 (최대 ${MAX_EXTENSIONS}회)` }, { status: 409 })
  }

  const now = Date.now()
  // 시간 초과 뒤 유예(자동 픽 전)에도 연장할 수 있다 — 유예가 끝나 자동 픽이 도는 중이면 막는다
  if (now > new Date(d.pick_deadline).getTime() + AUTOPICK_GRACE_SECONDS * 1000) {
    return NextResponse.json({ error: '시간이 지나 자동 픽 중입니다' }, { status: 409 })
  }
  const base = d.pick_deadline ? Math.max(new Date(d.pick_deadline).getTime(), now) : now
  // 연장해도 남은 시간이 처음 정한 픽 시간을 넘지 않게(2026-12-13 운영진) — 모자란 만큼만 채운다
  const capMs = now + Math.max(EXTENSION_SECONDS, d.pick_seconds ?? EXTENSION_SECONDS) * 1000
  const nextMs = Math.min(base + EXTENSION_SECONDS * 1000, capMs)
  // 3초도 못 채우면 횟수를 쓰지 않게 막는다(2026-12-18 점검 — 화면은 5초 미만이면 단추를 잠근다 · 2초는 시계 여유)
  if (nextMs - base < 3000) {
    return NextResponse.json({ error: '이미 최대 픽 시간이에요' }, { status: 409 })
  }
  const nextDeadline = new Date(nextMs).toISOString()
  const nextExt = { ...(d.extensions_used ?? {}), [body.team_id]: used + 1 }

  // extensions_used 는 read-modify-write 라, 같은 코드로 폰+PC 가 동시에 누르면
  // 60초가 붙고 1회만 차감된다. 우리가 읽은 pick_deadline 이 아직 그대로일 때만
  // 쓰도록 CAS 를 건다 — 연장이 성공할 때마다 마감이 바뀌므로 두 번째 쓰기는 0행이 되고,
  // 그때 409 로 돌려보낸다.
  let updQuery = supabase
    .from('league_drafts')
    .update({ pick_deadline: nextDeadline, extensions_used: nextExt })
    .eq('id', draftId)
    .eq('status', 'in_progress')
  updQuery = d.pick_deadline
    ? updQuery.eq('pick_deadline', d.pick_deadline)
    : updQuery.is('pick_deadline', null)

  const { data: updatedRows, error } = await updQuery.select()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!updatedRows || updatedRows.length === 0) {
    return NextResponse.json({ error: '이미 처리됨' }, { status: 409 })
  }
  const updated = updatedRows[0]

  return NextResponse.json({ ok: true, pick_deadline: nextDeadline, extensions_used: nextExt, remaining: MAX_EXTENSIONS - (used + 1), draft: updated })
}
