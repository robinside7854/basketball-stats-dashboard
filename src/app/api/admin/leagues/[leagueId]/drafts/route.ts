import { cleanOdds } from '@/lib/draft/odds'
// 어드민 드래프트 세션 — 분기당 1개 세션 생성 (Phase 3)
//
// POST: body = {
//   quarter_id,
//   method?: 'snake'|'linear',           // 기본 snake
//   leaders?: { [team_id]: league_player_id },  // 팀장(단장) 지정 — 풀에서 자동 제외
//   pool_player_ids: string[],           // 드래프트 대상(정규선수) 풀
//   is_test?: boolean,                   // 리허설 세션 — 리그 데이터에 흔적을 남기지 않는다
// }
//   - draft_order 는 빈 배열로 생성 (이후 승률 가중 추첨으로 확정)
//   - status='setup' 으로 생성
//   - 팀장은 league_team_quarter_leaders 에 기록 + 본인 팀 정규 멤버십 자동 반영
//   - 풀은 league_draft_pool 에 저장 (팀장 id 는 방어적으로 제외)
//
// GET: ?quarterId=X — 해당 분기 세션 + 픽 + 풀 + 팀장 조회 (어드민 화면용)
//
// ── 테스트 세션(is_test) 규칙 ────────────────────────────────────────────────
// 리허설은 리그 데이터에 한 줄도 남기면 안 된다. 그래서 테스트 세션은
//   league_team_quarter_leaders / league_player_quarters 에 **아무것도 쓰지 않는다.**
// 대신 팀장은 세션 행 안의 `test_leaders` jsonb 에 보관한다(migration 116).
//   { "<team_id>": "<league_player_id>" } 형태이고, 실전 세션은 항상 NULL 이다.
//   이 값은 리그 표가 아니라 세션에 매달려 있으므로 세션을 지우면 함께 사라진다 —
//   "흔적 0" 을 지키면서도 리허설 중 화면을 다시 열었을 때 팀장이 비지 않는다.
// GET 은 테스트 세션에 대해 test_leaders 를 풀어 leaders 배열로 돌려준다.

import { isGuestPlayer } from '@/lib/draft/guests'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { requireCeoSession } from '@/lib/auth/ceo'
import { isDraftManager, isDraftSessionController } from '@/lib/draftManagerAuth'
import { logAudit } from '@/lib/audit'
import { featureOnForLeague } from '@/lib/club/settings'
import { scopeProblem } from '@/lib/league/scopeCheck'
import { draftQuarterStarted, STARTED_QUARTER_MSG, deactivateManagerCodes } from '@/lib/draft/quarterGuard'

export async function POST(
  req: Request,
  { params }: { params: Promise<{ leagueId: string }> },
) {
  const { leagueId } = await params
  const session = await requireCeoSession()
  const body = await req.json().catch(() => null) as
    | { quarter_id?: string; method?: 'snake'|'linear'; leaders?: Record<string, string | null>; pool_player_ids?: string[]; is_test?: boolean; voice_on?: boolean; lottery_odds?: Record<string, number> | null }
    | null

  if (!body?.quarter_id) {
    return NextResponse.json({ error: 'quarter_id 필요' }, { status: 400 })
  }
  // 권한: 어드민 ∥ PIN ∥ 이 분기 감독관 코드 — 방 모델에서 감독관도 세션 생성 가능
  if (!await isDraftSessionController(req, leagueId, body.quarter_id)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  // 드래프트 기능이 꺼진 동호회는 새 세션을 만들지 않는다(2026-11-10 플랫폼화 3단계)
  if (!(await featureOnForLeague(leagueId, 'draft'))) return NextResponse.json({ error: '이 동호회는 드래프트 기능이 꺼져 있어요' }, { status: 409 })
  const poolIds = Array.isArray(body.pool_player_ids) ? body.pool_player_ids.filter(id => typeof id === 'string' && id) : []
  if (poolIds.length === 0) {
    return NextResponse.json({ error: '드래프트 대상 선수(풀)를 1명 이상 선택하세요' }, { status: 400 })
  }
  const method = body.method === 'linear' ? 'linear' : 'snake'
  const leaders = body.leaders ?? {}
  const isTest = body.is_test === true

  const supabase = createClient()

  // 이 리그의 분기·팀·선수인지(2026-12-04 점검 — 남의 동호회 id 로 팀장·소속을 쓸 수 있었다)
  const scopeErr = await scopeProblem(supabase, leagueId, {
    quarterId: body.quarter_id,
    teamIds: Object.keys(leaders),
    playerIds: [...Object.values(leaders), ...poolIds],
  })
  if (scopeErr) return NextResponse.json({ error: scopeErr }, { status: 400 })
  // 이미 시작한 분기의 실전 세션은 만들지 않는다 — 만드는 순간 지금 팀장·소속을 덮는다
  if (!isTest && await draftQuarterStarted(supabase, body.quarter_id)) {
    return NextResponse.json({ error: STARTED_QUARTER_MSG }, { status: 409 })
  }

  // 기존 세션 검사
  const { data: existing } = await supabase
    .from('league_drafts')
    .select('id, status')
    .eq('quarter_id', body.quarter_id)
    .maybeSingle()
  if (existing) {
    return NextResponse.json(
      { error: `이 분기에는 이미 드래프트 세션이 있습니다 (status=${existing.status}). 리셋 후 재생성하세요.` },
      { status: 409 },
    )
  }

  // 팀장 id 집합 (풀에서 제외)
  const leaderPlayerIds = new Set(
    Object.values(leaders).filter((v): v is string => typeof v === 'string' && v.length > 0),
  )
  // test_leaders 는 "지정된 팀장" 만 담는다 — 미지정(null/'')을 그대로 넣으면
  // 조회 쪽에서 '' 를 선수 id 로 오해해 이름 조회가 헛돈다.
  const testLeaders: Record<string, string> = {}
  for (const [teamId, pid] of Object.entries(leaders)) {
    if (typeof pid === 'string' && pid) testLeaders[teamId] = pid
  }
  const rawPool = poolIds.filter(id => !leaderPlayerIds.has(id))
  // 게스트는 드래프트 대상이 아니다 — 화면을 거치지 않은 요청도 서버가 거른다(2026-12-03)
  const { data: guestRows } = rawPool.length
    ? await createClient().from('league_players').select('id, name, is_guest').in('id', rawPool)
    : { data: [] }
  const guestIds = new Set(((guestRows ?? []) as { id: string; name: string; is_guest: boolean | null }[]).filter(g => isGuestPlayer(g)).map(g => g.id))
  const finalPool = rawPool.filter(id => !guestIds.has(id))
  if (finalPool.length === 0) {
    return NextResponse.json({ error: '팀장을 제외하면 풀이 비어 있습니다' }, { status: 400 })
  }

  // 세션 생성 (draft_order 는 추첨 전까지 빈 배열)
  const { data: draft, error } = await supabase
    .from('league_drafts')
    .insert({
      league_id: leagueId,
      quarter_id: body.quarter_id,
      status: 'setup',
      draft_order: [],
      method,
      is_test: isTest,
      voice_on: body.voice_on === true,
      // 가중 추첨 확률(팀 id → 0~1, 합 1) · 없으면 균등. 추첨 라우트가 읽는다
      lottery_odds: cleanOdds(body.lottery_odds),
      // 실전 세션은 항상 NULL — 팀장은 league_team_quarter_leaders 가 정본이다
      test_leaders: isTest ? testLeaders : null,
      created_by: session?.user?.email ?? null,
    })
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const draftId = (draft as { id: string }).id

  // 팀장 기록 + 본인 팀 정규 멤버십 반영
  // 테스트 세션은 이 두 쓰기를 통째로 건너뛴다 — 리그 데이터에 남는 유일한 경로가 여기다.
  // (팀장은 위에서 세션 행의 test_leaders 에 이미 들어갔다)
  if (!isTest) {
    for (const [teamId, playerId] of Object.entries(leaders)) {
      await supabase
        .from('league_team_quarter_leaders')
        .upsert({ quarter_id: body.quarter_id, team_id: teamId, leader_player_id: playerId ?? null })
      if (playerId) {
        await supabase
          .from('league_player_quarters')
          .upsert(
            { league_id: leagueId, quarter_id: body.quarter_id, league_player_id: playerId, team_id: teamId, is_regular: true },
            { onConflict: 'quarter_id,league_player_id' },
          )
      }
    }
  }

  // 풀 저장
  const poolRows = finalPool.map(pid => ({ draft_id: draftId, league_player_id: pid }))
  const { error: poolErr } = await supabase.from('league_draft_pool').insert(poolRows)
  if (poolErr) {
    await supabase.from('league_drafts').delete().eq('id', draftId)
    await logAudit({
      req, action: 'draft.create', targetTable: 'league_drafts', targetId: draftId,
      leagueId, quarterId: body.quarter_id, result: 'failure',
    })
    return NextResponse.json({ error: `풀 저장 실패: ${poolErr.message}` }, { status: 500 })
  }

  // 지난 세션(시험 포함)의 단장 코드는 끈다 — 이 세션 팀장이 로그인하면 /me 가 다시 켠다
  await deactivateManagerCodes(supabase, leagueId, body.quarter_id)

  // ⚠ 여기가 감사 05 가 "반쪽" 이라고 지적한 자리다. 위 created_by 는 CEO 세션일 때만
  //   이메일이 찍히고 PIN·감독관 코드로 만들면 NULL 이라, 기록이 있는 것처럼 보이지만
  //   비어 있었다. 감사 로그는 인증 경로 종류까지 남기므로 PIN 도 NULL 이 되지 않는다.
  await logAudit({
    req, action: 'draft.create', targetTable: 'league_drafts', targetId: draftId,
    leagueId, quarterId: body.quarter_id,
    detail: { method, poolCount: finalPool.length, isTest, createdBy: session?.user?.email ?? null },
  })

  return NextResponse.json({
    ...draft,
    pool_count: finalPool.length,
    leaders: Object.entries(leaders).map(([team_id, leader_player_id]) => ({ team_id, leader_player_id })),
  }, { status: 201 })
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ leagueId: string }> },
) {
  const { leagueId } = await params
  const { searchParams } = new URL(req.url)
  const quarterId = searchParams.get('quarterId')
  if (!quarterId) return NextResponse.json({ error: 'quarterId 필요' }, { status: 400 })
  if (!await isDraftSessionController(req, leagueId, quarterId)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const supabase = createClient()
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('*')
    .eq('league_id', leagueId)
    .eq('quarter_id', quarterId)
    .maybeSingle()

  // 팀장은 세션 유무와 무관하게 반환 (세션 생성 전 화면에서도 사용)
  const { data: leaders } = await supabase
    .from('league_team_quarter_leaders')
    .select('team_id, leader_player_id')
    .eq('quarter_id', quarterId)

  if (!draft) return NextResponse.json({ draft: null, picks: [], pool: [], leaders: leaders ?? [] })

  const d = draft as { id: string; is_test?: boolean; test_leaders?: Record<string, string> | null }
  const draftId = d.id
  // 테스트 세션의 팀장은 league_team_quarter_leaders 가 아니라 세션 행 안에 있다.
  // 이 분기에 (다른 경로로 만들어진) 팀장 행이 있어도 그건 이 세션이 지정한 것이 아니므로
  // 섞지 않고, test_leaders 만 풀어서 돌려준다.
  const testLeaderList = Object.entries(d.test_leaders ?? {})
    .filter(([, pid]) => typeof pid === 'string' && pid)
    .map(([team_id, leader_player_id]) => ({ team_id, leader_player_id }))
  const [{ data: picks }, { data: pool }] = await Promise.all([
    supabase
      .from('league_draft_picks')
      .select('id, pick_number, round_number, team_id, league_player_id, picked_at')
      .eq('draft_id', draftId)
      .order('pick_number', { ascending: true }),
    supabase
      .from('league_draft_pool')
      .select('league_player_id')
      .eq('draft_id', draftId),
  ])

  return NextResponse.json({
    draft,
    picks: picks ?? [],
    pool: (pool ?? []).map(p => p.league_player_id),
    leaders: d.is_test === true ? testLeaderList : (leaders ?? []),
  })
}

/** 가중 추첨 확률 정리 — 양수만, 합으로 나눠 1 로 맞춘다. 쓸 게 없으면 null(균등) */
