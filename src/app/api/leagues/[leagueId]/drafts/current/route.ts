// 드래프트 현재 상태 — 운영진·그 분기 팀장만 (2026-12-05 — 관전 없음, lib/draft/viewGuard.ts)
//
// GET ?quarterId=X
// 반환:
//   {
//     draft: { id, status, draft_order, current_pick_index, current_round, total_picks, method, started_at, completed_at } | null
//     current_team_id: string | null   (현재 차례 팀; setup/completed 면 null)
//     picks: [{ pick_number, round_number, team_id, player_id, player_name, player_number, player_photo_url, picked_at }]
//     available_players: [{ id, name, number, position, plus_one, photo_url }]
//     teams: [{ id, name, color }]  ← 분기 override(league_team_quarter_overrides) 적용본
//   }
//
// 클라이언트가 폴링하거나 Realtime 구독 (Phase 3 옵션) 으로 갱신.

import { loadTeamColors } from '@/lib/league/teamColor'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { draftViewAccess, draftViewDenied } from '@/lib/draft/viewGuard'
import { resolveTeamId } from '@/lib/league/teamScope'
import { newPickDeadline } from '@/lib/draftTimer'
import { graceOver, runAutoPick, isSweepPick, sweepIfDecided } from '@/lib/draft/autoPick'
import type { SupabaseClient } from '@supabase/supabase-js'

/** 마감이 비어 있는 채로 이만큼 지나면 서버가 대신 시계를 건다(공개 연출 최장 13.5초 + 여유) */
const STALL_GUARD_MS = 30_000

interface DraftRow {
  id: string
  quarter_id: string
  status: string
  draft_order: string[]
  current_pick_index: number
  current_round: number
  total_picks: number
  method: 'snake' | 'linear'
  started_at: string | null
  completed_at: string | null
  pick_seconds: number
  ready_state: Record<string, boolean>
  lottery_odds: Record<string, number> | null
  lottery_done: boolean
  /** 추첨 레이스 출발 시각 — NULL 이면 아직 팁오프 대기 (migration 118) */
  race_started_at: string | null
  draw_started_at: string | null
  /** 2픽부터 총무가 누른 시각들 (migration 150) */
  draw_next_at: string[] | null
  pick_deadline: string | null
  extensions_used: Record<string, number>
  /** 리허설 세션 — 분기 소속·팀장을 리그에 반영하지 않는다 (migration 115) */
  is_test: boolean
  /** 테스트 세션 전용 팀장 { team_id: league_player_id } — 실전 세션은 NULL (migration 116) */
  test_leaders: Record<string, string> | null
}

const DRAFT_COLS = 'id, quarter_id, status, draft_order, current_pick_index, current_round, total_picks, method, started_at, completed_at, pick_seconds, ready_state, lottery_odds, lottery_done, race_started_at, draw_started_at, draw_next_at, pick_deadline, extensions_used, is_test, test_leaders, applied_at, voice_on, chat_on, observer_on'
/** 서버 자동 지명은 화면들의 자동 지명(유예 끝 +0~2초)보다 조금 늦게 — 화면이 먼저 하면 그걸로 끝난다 */
const SERVER_AUTOPICK_EXTRA_MS = 3_000

/** 화면 새로고침 때마다 서버가 대신 해 두는 일(2026-12-04 점검 3단계) — 바뀐 게 있으면 true
 *  ① 마감이 빈 채로 30초 → 시계를 건다(종전부터 있던 안전망)
 *  ② 마감 + 유예가 끝났는데 아무도 안 뽑았다 → 무작위 자동 지명(단장·총무 화면이 모두 닫혀 있어도 멈추지 않게) */
async function maintain(sb: SupabaseClient, leagueId: string, d: DraftRow): Promise<boolean> {
  if (d.status !== 'in_progress') return false
  if (!d.pick_deadline) {
    const { data: last } = await sb.from('league_draft_picks').select('picked_at')
      .eq('draft_id', d.id).order('pick_number', { ascending: false }).limit(1)
    const lastAt = ((last ?? [])[0] as { picked_at?: string } | undefined)?.picked_at ?? d.started_at
    const baseMs = lastAt ? new Date(lastAt).getTime() : NaN
    if (!Number.isFinite(baseMs) || Date.now() - baseMs <= STALL_GUARD_MS) return false
    // 남은 선수 자동 붙임 안전망 — 화면이 start-clock 을 못 불렀을 때(2026-12-13)
    if (await sweepIfDecided(sb, d)) return true
    const { data: bumped } = await sb.from('league_drafts')
      .update({ pick_deadline: newPickDeadline(Date.now(), d.pick_seconds) })
      .eq('id', d.id).eq('status', 'in_progress').is('pick_deadline', null)
      .select('pick_deadline')
    return !!bumped && bumped.length > 0
  }
  if (!graceOver(d.pick_deadline, Date.now(), SERVER_AUTOPICK_EXTRA_MS)) return false
  const r = await runAutoPick(sb, leagueId, d, 'random')
  return r.ok
}

/** 화면이 다시 받아야 하는지 가르는 값 — 진행에 쓰이는 칸이 하나라도 바뀌면 달라진다 */
function versionOf(d: DraftRow | null): string {
  if (!d) return 'none'
  const x = d as DraftRow & { applied_at?: string | null; voice_on?: boolean | null; chat_on?: boolean | null; observer_on?: boolean | null }
  return [
    d.id, d.status, d.total_picks, d.current_pick_index, d.current_round, d.pick_deadline ?? '',
    JSON.stringify(d.ready_state ?? {}), d.lottery_done ? 1 : 0, d.race_started_at ?? '', d.draw_started_at ?? '', (d.draw_next_at ?? []).join(','),
    d.completed_at ?? '', x.applied_at ?? '', x.voice_on ? 1 : 0, x.chat_on ? 1 : 0, x.observer_on ? 1 : 0, d.pick_seconds,
    JSON.stringify(d.extensions_used ?? {}), JSON.stringify(d.lottery_odds ?? {}), JSON.stringify(d.test_leaders ?? {}),
    (d.draft_order ?? []).join(','),
  ].join('|')
}

function computeCurrentTeam(d: DraftRow): string | null {
  if (d.status !== 'in_progress') return null
  const order = d.draft_order ?? []
  if (order.length === 0) return null
  const idx = d.current_pick_index
  if (idx < 0 || idx >= order.length) return null
  if (d.method === 'snake' && d.current_round % 2 === 0) {
    return order[order.length - 1 - idx]
  }
  return order[idx]
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ leagueId: string }> },
) {
  const { leagueId } = await params
  const { searchParams } = new URL(req.url)
  const quarterId = searchParams.get('quarterId')
  if (!quarterId) return NextResponse.json({ error: 'quarterId 필요' }, { status: 400 })
  // 운영진·그 분기 팀장만(2026-12-05 운영진 — 관전 없음). 화면만 막으면 API 로 뚫린다
  const denied = draftViewDenied(await draftViewAccess(req, leagueId, quarterId))
  if (denied) return denied

  const supabase = createClient()

  // 가벼운 확인(2026-12-04 점검 3단계) — 화면은 1.5초마다 이것만 묻고, 바뀌었을 때만 전체를 받는다.
  //   전체 응답은 DB 를 8번 읽는다. 관전자 30명이면 시간당 7만 번이라 「바뀐 게 있나」만 먼저 본다.
  if (searchParams.get('light') === '1') {
    const sel = () => supabase.from('league_drafts').select(DRAFT_COLS).eq('league_id', leagueId).eq('quarter_id', quarterId).maybeSingle()
    let { data: row } = await sel()
    if (row && await maintain(supabase, leagueId, row as DraftRow)) ({ data: row } = await sel())
    const v = versionOf(row as DraftRow | null)
    if (v === searchParams.get('v')) return NextResponse.json({ same: true, v, server_time_ms: Date.now() })
    // 바뀌었으면 아래로 내려가 전체를 준다
  }
  // 드래프트 풀 후보는 팀 명단 전체다 — 대회 화면에서만 추가된 선수도 리그 드래프트에서
  // 뽑을 수 있어야 "명단 공유"가 실제로 성립한다.
  const teamId = await resolveTeamId(leagueId)

  // 병렬: draft, teams, 분기 override, all players, 팀장, 감독관 코드 존재여부
  const [{ data: draft }, { data: teamsRaw }, { data: overrides }, { data: players }, { data: leaders }, { data: supCodes }] = await Promise.all([
    supabase
      .from('league_drafts')
      .select(DRAFT_COLS)
      .eq('league_id', leagueId)
      .eq('quarter_id', quarterId)
      .maybeSingle(),
    supabase
      .from('league_teams')
      .select('id, name, color')
      .eq('league_id', leagueId)
      // 임시팀(친선전 전용)은 드래프트에 등장하지 않는다
      .is('exhibition_date', null),
    // 분기별 팀명·색상 override — teams/route.ts 와 같은 규칙.
    //   이게 없으면 새 분기 팀 이름을 지어도 드래프트 화면엔 지난 분기 명패가 뜬다.
    supabase
      .from('league_team_quarter_overrides')
      .select('team_id, name, color')
      .eq('league_id', leagueId)
      .eq('quarter_id', quarterId),
    supabase
      .from('league_players')
      .select('id, name, number, position, plus_one, photo_url, uniform_photos')
      .eq('team_id', teamId)
      .order('name'),
    supabase
      .from('league_team_quarter_leaders')
      .select('team_id, leader_player_id')
      .eq('quarter_id', quarterId),
    supabase
      .from('league_draft_codes')
      .select('id')
      .eq('league_id', leagueId)
      .eq('quarter_id', quarterId)
      .eq('role', 'supervisor')
      .eq('is_active', true)
      // maybeSingle() 이면 감독관 코드가 2개 이상일 때 에러가 나서 "감독관 없음" 으로 응답했다.
      // 존재 여부만 알면 되므로 1건만 가져와 길이로 판정한다.
      .limit(1),
  ])

  const overrideMap = Object.fromEntries(
    ((overrides ?? []) as { team_id: string; name: string | null; color: string | null }[])
      .map(o => [o.team_id, { name: o.name, color: o.color }]),
  ) as Record<string, { name: string | null; color: string | null }>
  const teamColors = await loadTeamColors(supabase, leagueId)   // 팀 색 = 그 분기 유니폼 색(2026-12-04)
  const teams = ((teamsRaw ?? []) as { id: string; name: string; color: string | null }[]).map(t => {
    const ov = overrideMap[t.id]
    return { ...t, name: ov?.name ?? t.name, color: teamColors.forQuarter(t.id, quarterId) }
  })

  // 드래프트 사진은 모두 노란 유니폼(2026-12-04 운영진 — 분기마다 색이 달라 섞여 보였다). 없으면 지금 사진.
  for (const p of (players ?? []) as { photo_url: string | null; uniform_photos?: { yellow?: string | null } | null }[]) {
    if (p.uniform_photos?.yellow) p.photo_url = p.uniform_photos.yellow
  }
  const playerMapFull = Object.fromEntries((players ?? []).map(p => [p.id, p]))
  // 팀장 응답에 이름/번호 enrichment — 최종 결과 화면에서 별도 조회 없이 표시 가능.
  const leaderList = ((leaders ?? []) as { team_id: string; leader_player_id: string | null }[]).map(l => ({
    team_id: l.team_id,
    leader_player_id: l.leader_player_id,
    leader_player_name: l.leader_player_id ? (playerMapFull[l.leader_player_id]?.name ?? null) : null,
    leader_player_number: l.leader_player_id ? (playerMapFull[l.leader_player_id]?.number ?? null) : null,
    leader_photo_url: l.leader_player_id ? (playerMapFull[l.leader_player_id]?.photo_url ?? null) : null,
  }))
  // 추첨 연출의 총무(2026-12-03 운영진 — 「김민수 얼굴」). 동호회 설정 칸이 생기기 전까지 이름으로 찾는다.
  const hostRow = (players ?? []).find(p => (p.name ?? '').replace(/\s/g, '') === '김민수')
  const host = hostRow ? { name: hostRow.name, photo_url: hostRow.photo_url ?? null } : null
  const supervisorExists = (supCodes ?? []).length > 0

  if (!draft) {
    return NextResponse.json({
      draft: null,
      current_team_id: null,
      picks: [],
      available_players: [],
      teams,
      leaders: leaderList,
      supervisor_exists: supervisorExists,
      v: versionOf(null),
      server_time_ms: Date.now(),
    })
  }
  let d = draft as DraftRow
  // 대신 해 둘 일(시계 안전망·자동 지명) — 바뀌었으면 행을 다시 읽어 그 상태로 준다
  if (await maintain(supabase, leagueId, d)) {
    const { data: again } = await supabase.from('league_drafts').select(DRAFT_COLS).eq('id', d.id).maybeSingle()
    if (again) d = again as DraftRow
  }

  // 테스트 세션의 팀장은 리그 표가 아니라 세션 행(test_leaders)에 있다 (migration 116).
  // 실전 세션과 같은 모양(이름·등번호 enrichment 포함)으로 맞춰 내려보내야 화면이 갈라지지 않는다.
  const testLeaderList = Object.entries(d.test_leaders ?? {})
    .filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length > 0)
    .map(([teamId, pid]) => ({
      team_id: teamId,
      leader_player_id: pid,
      leader_player_name: playerMapFull[pid]?.name ?? null,
      leader_player_number: playerMapFull[pid]?.number ?? null,
      leader_photo_url: playerMapFull[pid]?.photo_url ?? null,
    }))

  // 픽 + 풀 병렬 조회
  const [{ data: picksRaw }, { data: poolRaw }] = await Promise.all([
    supabase
      .from('league_draft_picks')
      .select('pick_number, round_number, team_id, league_player_id, picked_at, picked_by_code_id')
      .eq('draft_id', d.id)
      .order('pick_number', { ascending: true }),
    supabase
      .from('league_draft_pool')
      .select('league_player_id')
      .eq('draft_id', d.id),
  ])
  const picks = (picksRaw ?? []).map((p, i, arr) => ({
    pick_number: p.pick_number,
    round_number: p.round_number,
    team_id: p.team_id,
    player_id: p.league_player_id,
    player_name: playerMapFull[p.league_player_id]?.name ?? '?',
    player_number: playerMapFull[p.league_player_id]?.number ?? null,
    player_position: playerMapFull[p.league_player_id]?.position ?? null,
    // 픽 공개 카드에서 선수 사진을 뒤집어 보여주기 위해 함께 내려준다
    player_photo_url: playerMapFull[p.league_player_id]?.photo_url ?? null,
    picked_at: p.picked_at,
    // 타이머 만료 자동픽은 코드 없이 들어온다(auto-pick 라우트가 picked_by_code_id=null 로 저장) —
    // 최속 픽 시상·"자동" 표시에 쓴다
    // 남은 선수 자동 붙임(attachLeftovers — 앞 픽과 같은 시각)은 시간 초과가 아니다(2026-12-13 — 「시간이 지나」 안내가 잘못 나왔다)
    is_sweep: isSweepPick(p, i > 0 ? arr[i - 1] : null),
    is_auto: p.picked_by_code_id == null && !isSweepPick(p, i > 0 ? arr[i - 1] : null),
  }))

  // 시계 안전망(30초)은 위 maintain() 이 맡는다.

  const pickedPlayerIds = new Set(picks.map(p => p.player_id))
  const poolIds = new Set((poolRaw ?? []).map(p => p.league_player_id))
  // 풀에 속하면서 아직 안 픽된 선수만
  const available = (players ?? []).filter(p => poolIds.has(p.id) && !pickedPlayerIds.has(p.id))

  return NextResponse.json({
    draft: d,
    current_team_id: computeCurrentTeam(d),
    picks,
    available_players: available,
    pool_size: poolIds.size,
    pool_player_ids: Array.from(poolIds),
    teams,
    // 테스트 세션은 league_team_quarter_leaders 를 쓰지 않는다 — 이 분기에 남아 있는 다른
    // 팀장 행을 "이 리허설이 정한 팀장"처럼 보여주지 않도록 섞지 않고 test_leaders 만 쓴다.
    leaders: d.is_test ? testLeaderList : leaderList,
    host,
    supervisor_exists: supervisorExists,
    v: versionOf(d),
    // 클라이언트가 서버 시간과 자기 시간 간 오프셋을 계산해 타이머 캘리브레이션에 사용
    server_time_ms: Date.now(),
  })
}
