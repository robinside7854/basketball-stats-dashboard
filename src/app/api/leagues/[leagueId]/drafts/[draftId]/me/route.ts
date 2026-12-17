// GET /api/leagues/[leagueId]/drafts/[draftId]/me — 로그인한 회원이 이 드래프트에서 누구인지 (2026-12-03 운영진)
//
// 코드를 따로 나눠 주지 않는다. 로그인만 돼 있으면:
//   · 리그 어드민(role='admin') → 총무(supervisor) — 진행(준비·추첨·시작)을 맡는다
//     (이 세션 팀장인 어드민은 총무가 아니라 단장 — 2026-12-11 운영진)
//   · 이 세션의 팀장 → 그 팀 단장(manager) — 우리 팀 픽
//   · 그 밖의 회원 → 관전(matched=null)
// 기존 라우트(pick·ready·chat·auto-pick…)는 전부 X-Draft-Code 로 인가하므로, 여기서 그 사람 몫의
// 코드 행을 조용히 만들거나(없으면) 그 사람 것으로 맞춰 두고 평문을 본인에게만 돌려준다.
// 코드 행은 선수(league_player_id)에 묶여 있어, 팀장이 바뀌면 같은 행을 새 주인·새 값으로 고친다
// (픽 기록이 code id 를 가리키므로 지우지 않는다).
import { NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { createClient } from '@/lib/supabase/admin'
import { getApprovedSession } from '@/lib/auth/guard'
import { getLeagueAdminSession } from '@/lib/auth/leagueAdmin'
import { hashDraftCode } from '@/lib/leagueDraftAuth'

export const dynamic = 'force-dynamic'

function newPlain(): string {
  // 헷갈리는 글자(0·O·1·I) 없이 10자 — 사람이 칠 일은 없다
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const b = randomBytes(10)
  return Array.from(b, x => abc[x % abc.length]).join('')
}

export async function GET(_req: Request, { params }: { params: Promise<{ leagueId: string; draftId: string }> }) {
  const { leagueId, draftId } = await params
  const session = await getApprovedSession(leagueId)
  if (!session) return NextResponse.json({ matched: null, reason: 'login' })

  const sb = createClient()
  const { data: draft } = await sb
    .from('league_drafts')
    .select('id, quarter_id, is_test, test_leaders')
    .eq('id', draftId).eq('league_id', leagueId).maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const d = draft as { id: string; quarter_id: string; is_test: boolean | null; test_leaders: Record<string, string> | null }

  const { data: me } = await sb.from('league_players').select('name').eq('id', session.pid).maybeSingle()
  const name = (me as { name?: string } | null)?.name ?? '회원'

  // 이 세션의 팀장인가 — 테스트는 세션 행의 test_leaders, 실전은 그 분기 팀장
  let teamId: string | null = null
  if (d.is_test) {
    for (const [tid, pid] of Object.entries(d.test_leaders ?? {})) if (pid === session.pid) teamId = tid
  } else {
    const { data: l } = await sb.from('league_team_quarter_leaders')
      .select('team_id').eq('quarter_id', d.quarter_id).eq('leader_player_id', session.pid).limit(1)
    teamId = ((l ?? [])[0] as { team_id?: string } | undefined)?.team_id ?? null
  }

  // ① 어드민 → 총무 — 단, 이 세션 팀장이면 총무에서 빠지고 단장으로 들어온다(2026-12-11 운영진 —
  //    김로빈이 팀장이면 진행은 다른 어드민(김민수)이 맡는다). 전에 받은 총무 코드는 그 자리에서 끈다.
  const admin = await getLeagueAdminSession(leagueId)
  // 테스트 세션은 예외(2026-12-12 운영진 「혼자 테스트」) — 팀장인 어드민도 총무를 겸한다(자기 팀 준비 + 진행 · 혼자 시험).
  //   실전은 위 규칙 그대로(팀장이면 단장만).
  const supervisorToo = !!admin && (!teamId || !!d.is_test)
  if (admin && teamId && !d.is_test) {
    await sb.from('league_draft_codes').update({ is_active: false })
      .eq('league_id', leagueId).eq('quarter_id', d.quarter_id)
      .eq('role', 'supervisor').eq('league_player_id', session.pid)
  }
  if (supervisorToo) {
    // 어드민이 여럿이라 이름 앞에 「총무」를 붙인다(2026-12-04 운영진 — 예: 총무 김로빈 · 총무 김민수)
    const supLabel = `총무 ${name}`
    const { data: rows } = await sb
      .from('league_draft_codes')
      .select('id, plain_code')
      .eq('league_id', leagueId).eq('quarter_id', d.quarter_id)
      .eq('role', 'supervisor').eq('league_player_id', session.pid)
      .order('is_active', { ascending: false })
      .limit(1)
    let row = (rows ?? [])[0] as { id: string; plain_code: string | null } | undefined
    let plain = row?.plain_code ?? null
    if (row && !plain) {
      plain = newPlain()
      await sb.from('league_draft_codes').update({ plain_code: plain, code_hash: await hashDraftCode(plain) }).eq('id', row.id)
    }
    // 팀장이라 꺼 둔 코드도 다시 켠다(그 사람이 팀장이 아닌 세션)
    if (row) await sb.from('league_draft_codes').update({ label: supLabel, is_active: true }).eq('id', row.id)
    if (!row) {
      plain = newPlain()
      const { data: ins, error } = await sb.from('league_draft_codes').insert({
        league_id: leagueId, quarter_id: d.quarter_id, team_id: null, role: 'supervisor',
        code_hash: await hashDraftCode(plain), plain_code: plain, label: supLabel,
        league_player_id: session.pid, is_active: true,
      }).select('id').single()
      if (error || !ins) return NextResponse.json({ error: error?.message ?? '총무 입장 실패' }, { status: 500 })
      row = { id: (ins as { id: string }).id, plain_code: plain }
    }
    return NextResponse.json({ matched: { code_id: row.id, role: 'supervisor', team_id: teamId, label: supLabel, plain }, me: { pid: session.pid, name } })
  }

  // ② 팀장 → 단장
  // me = 접속자 표시(라이브 인원·「OO 님 접속」, 2026-12-17 운영진) — 본인 이름만
  if (!teamId) return NextResponse.json({ matched: null, reason: 'viewer', me: { pid: session.pid, name } })

  const { data: rows } = await sb
    .from('league_draft_codes')
    .select('id, plain_code, league_player_id')
    .eq('quarter_id', d.quarter_id).eq('team_id', teamId)
    .limit(1)
  const row = (rows ?? [])[0] as { id: string; plain_code: string | null; league_player_id: string | null } | undefined
  let plain = row?.plain_code ?? null
  let codeId = row?.id ?? null
  if (row) {
    if (row.league_player_id !== session.pid || !plain) {
      // 다른 사람(옛 팀장) 몫이거나 평문이 없으면 이 팀장 것으로 새로 맞춘다 — 옛 값은 그 순간 무효
      plain = newPlain()
      await sb.from('league_draft_codes').update({
        plain_code: plain, code_hash: await hashDraftCode(plain),
        league_player_id: session.pid, label: name, is_active: true, role: 'manager',
      }).eq('id', row.id)
    } else {
      await sb.from('league_draft_codes').update({ is_active: true }).eq('id', row.id)
    }
  } else {
    plain = newPlain()
    const { data: ins, error } = await sb.from('league_draft_codes').insert({
      league_id: leagueId, quarter_id: d.quarter_id, team_id: teamId, role: 'manager',
      code_hash: await hashDraftCode(plain), plain_code: plain, label: name,
      league_player_id: session.pid, is_active: true,
    }).select('id').single()
    if (error || !ins) return NextResponse.json({ error: error?.message ?? '단장 입장 실패' }, { status: 500 })
    codeId = (ins as { id: string }).id
  }
  return NextResponse.json({ matched: { code_id: codeId, role: 'manager', team_id: teamId, label: name, plain }, me: { pid: session.pid, name } })
}
