// 시간 초과 자동 지명 — 한 벌(2026-12-04 점검 3단계)
//   종전엔 단장·총무 화면이 마감을 보고 auto-pick 라우트를 불렀다. 그 화면이 모두 닫혀 있거나
//   폰이 잠기면 드래프트가 마감 뒤에 그대로 멈췄다. 이제 auto-pick 라우트와 /current(누구나 보는 화면의
//   새로고침)가 같은 함수를 부른다 — 관전자 한 명만 화면을 열어 둬도 서버가 대신 뽑는다.
//   동시에 여러 번 불려도 UNIQUE(draft_id, pick_number) + 진행 칸 조건부 갱신으로 한 번만 반영된다.
import type { SupabaseClient } from '@supabase/supabase-js'
import { aggregateQuarterStats, aggToScore, getPreviousQuarterId } from '@/lib/leagueStats'
import { AUTOPICK_GRACE_SECONDS } from '@/lib/draftTimer'

export interface AutoPickDraft {
  id: string; quarter_id: string; status: string
  draft_order: string[]; current_pick_index: number; current_round: number
  total_picks: number; method: 'snake' | 'linear'; pick_deadline: string | null
}

export function teamOnTurn(d: Pick<AutoPickDraft, 'draft_order' | 'current_pick_index' | 'current_round' | 'method'>): string | null {
  const o = d.draft_order
  if (!o || o.length === 0) return null
  const i = d.current_pick_index
  if (i < 0 || i >= o.length) return null
  if (d.method === 'snake' && d.current_round % 2 === 0) return o[o.length - 1 - i]
  return o[i]
}

/** 유예까지 끝났는가 — 자동 지명은 「best」·「random」 모두 이 뒤에만(2026-12-04 — best 는 유예를 건너뛰었다) */
export function graceOver(deadline: string | null, nowMs = Date.now(), extraMs = 0): boolean {
  if (!deadline) return false
  const ms = new Date(deadline).getTime()
  return Number.isFinite(ms) && nowMs >= ms + AUTOPICK_GRACE_SECONDS * 1000 + extraMs
}

export type AutoPickResult =
  | { ok: true; pickedPlayerId: string; teamId: string; draft: Record<string, unknown> }
  | { ok: false; status: number; error: string }

export async function runAutoPick(
  sb: SupabaseClient, leagueId: string, d: AutoPickDraft, mode: 'best' | 'random',
): Promise<AutoPickResult> {
  if (d.status !== 'in_progress') return { ok: false, status: 409, error: '진행 중이 아닙니다' }
  if (!graceOver(d.pick_deadline)) return { ok: false, status: 409, error: '아직 유예 시간이 남아 있습니다' }
  const teamId = teamOnTurn(d)
  if (!teamId) return { ok: false, status: 409, error: '현재 차례 팀을 찾을 수 없습니다' }

  const [{ data: poolRows }, { data: pickRows }] = await Promise.all([
    sb.from('league_draft_pool').select('league_player_id').eq('draft_id', d.id),
    sb.from('league_draft_picks').select('league_player_id').eq('draft_id', d.id),
  ])
  const picked = new Set(((pickRows ?? []) as { league_player_id: string }[]).map(p => p.league_player_id))
  const pool = ((poolRows ?? []) as { league_player_id: string }[]).map(p => p.league_player_id)
  const available = pool.filter(id => !picked.has(id))
  if (available.length === 0) return { ok: false, status: 409, error: '남은 선수가 없습니다' }

  let chosen = available[Math.floor(Math.random() * available.length)]
  if (mode === 'best') {
    const prevQid = await getPreviousQuarterId(sb, leagueId, d.quarter_id)
    if (prevQid) {
      const agg = await aggregateQuarterStats(sb, leagueId, prevQid)
      let best = -1
      for (const pid of available) {
        const score = agg[pid] ? aggToScore(agg[pid]) : 0
        if (score > best) { best = score; chosen = pid }
      }
    }
  }

  const pickNumber = d.total_picks + 1
  const { error: pickErr } = await sb.from('league_draft_picks').insert({
    draft_id: d.id, pick_number: pickNumber, round_number: d.current_round,
    team_id: teamId, league_player_id: chosen, picked_by_code_id: null,
  })
  if (pickErr) {
    if (pickErr.code === '23505') return { ok: false, status: 409, error: '이미 처리됨' }
    return { ok: false, status: 500, error: pickErr.message }
  }

  let nextIndex = d.current_pick_index + 1
  let nextRound = d.current_round
  if (nextIndex >= d.draft_order.length) { nextRound++; nextIndex = 0 }
  // 남은 선수 자동 붙임은 여기서 하지 않는다 — 이 카드 공개가 끝난 뒤 start-clock 이(sweepIfDecided, 2026-12-13)
  const lastPick = pickNumber
  const isComplete = lastPick >= pool.length
  const { data: updated, error: updErr } = await sb.from('league_drafts')
    .update({
      current_pick_index: nextIndex, current_round: isComplete ? d.current_round : nextRound, total_picks: lastPick,
      ...(isComplete
        ? { status: 'completed', completed_at: new Date().toISOString(), pick_deadline: null }
        : { pick_deadline: null }),
    })
    .eq('id', d.id).eq('total_picks', d.total_picks).eq('status', 'in_progress')
    .select().maybeSingle()
  if (updErr || !updated) {
    await sb.from('league_draft_picks').delete().eq('draft_id', d.id).gte('pick_number', pickNumber)
    return { ok: false, status: updErr ? 500 : 409, error: updErr ? updErr.message : '동시 픽 충돌 — 다시 시도하세요' }
  }
  return { ok: true, pickedPlayerId: chosen, teamId, draft: updated as Record<string, unknown> }
}

/**
 * 남은 선수가 어차피 정해진 팀으로 갈 때는 기다리지 않고 바로 붙인다.
 *  ① 마지막 라운드가 팀 수보다 적게 남으면(예: 16명 · 3팀 → 6라운드에 1명) 그 라운드를 따로 열지 않고
 *     차례 팀에 붙인다(2026-12-13 운영진 — 「6라운드까지 안 뽑힌 선수」로 보이지 않게). 라운드 번호는 마지막 온전한 라운드.
 *  ② 남은 선수 전원이 한 팀으로 가게 되면(16명 · 3팀 스네이크: 14번째 픽 뒤 남은 둘 = 둘 다 같은 팀)
 *     고를 의미가 없으니 전원을 한 번에 붙인다(2026-12-13 운영진 — 15번째 지명 직후 「시간이 지나」 안내가 꼬였다).
 * 붙인 픽은 picked_by_code_id 없이, picked_at 을 방금 픽과 **같은 시각**으로 적는다 — 이것이 「자동 붙임」 표시다
 * (시간 초과 자동 지명은 앞 픽과 시각이 같을 수 없다, `isSweepPick`).
 * 반환 = 붙인 마지막 픽 번호(없으면 null). 붙이다 실패하면 붙인 것을 지우고 오류.
 */
export async function attachLeftovers(
  sb: SupabaseClient,
  d: Pick<AutoPickDraft, 'id' | 'draft_order' | 'method'>,
  after: { pickNumber: number; roundNumber: number; nextIndex: number; nextRound: number },
  poolIds: string[], pickedIds: Set<string>,
): Promise<{ ok: true; last: number | null } | { ok: false; error: string; status: number }> {
  const left = poolIds.filter(id => !pickedIds.has(id))
  const plan = sweepPlan(d, after, left.length)
  if (!plan) return { ok: true, last: null }
  const { data: trig } = await sb.from('league_draft_picks').select('picked_at')
    .eq('draft_id', d.id).eq('pick_number', after.pickNumber).maybeSingle()
  const pickedAt = (trig as { picked_at?: string } | null)?.picked_at ?? new Date().toISOString()
  const rows = left.map((pid, k) => ({
    draft_id: d.id, pick_number: after.pickNumber + 1 + k, round_number: plan[k].round,
    team_id: plan[k].team, league_player_id: pid, picked_by_code_id: null, picked_at: pickedAt,
  }))
  const { error } = await sb.from('league_draft_picks').insert(rows)
  if (error) {
    await sb.from('league_draft_picks').delete().eq('draft_id', d.id).gt('pick_number', after.pickNumber)
    return { ok: false, status: error.code === '23505' ? 409 : 500, error: error.code === '23505' ? '동시 픽 충돌 — 다시 시도하세요' : error.message }
  }
  return { ok: true, last: rows[rows.length - 1].pick_number }
}

/** 남은 m명이 갈 팀·라운드(바로 붙일 때만) — 붙일 일이 없으면 null */
export function sweepPlan(
  d: Pick<AutoPickDraft, 'draft_order' | 'method'>,
  after: { roundNumber: number; nextIndex: number; nextRound: number },
  m: number,
): { team: string; round: number }[] | null {
  const n = d.draft_order.length
  if (m <= 0 || n === 0) return null
  const on = (round: number, i: number) => teamOnTurn({ draft_order: d.draft_order, method: d.method, current_round: round, current_pick_index: i })!
  const out: { team: string; round: number }[] = []
  let idx = after.nextIndex, round = after.nextRound, rest = m, lastFull = after.roundNumber
  while (rest > 0) {
    if (idx === 0 && rest < n) {
      // 팀 수보다 적게 남은 마지막 라운드 — 따로 열지 않고 바로 붙인다(①)
      for (let k = 0; k < rest; k++) out.push({ team: on(round, k), round: lastFull })
      break
    }
    out.push({ team: on(round, idx), round })
    lastFull = round
    idx++; rest--
    if (idx >= n) { idx = 0; round++ }
  }
  const leftoverOnly = after.nextIndex === 0 && m < n
  // 한 명만 남은 것은 붙이지 않는다 — 마지막 한 명도 팀장이 직접 뽑는다(2026-12-06 운영진)
  const oneTeam = m >= 2 && out.every(x => x.team === out[0].team)
  return leftoverOnly || oneTeam ? out : null
}

/** 자동 붙임 픽인가 — 코드 없이 들어왔고 바로 앞 픽과 시각이 같다(attachLeftovers) */
export function isSweepPick(
  p: { picked_by_code_id?: string | null; picked_at: string },
  prev: { picked_at: string } | null | undefined,
): boolean {
  return p.picked_by_code_id == null && !!prev && new Date(prev.picked_at).getTime() === new Date(p.picked_at).getTime()
}

/**
 * 남은 선수 자동 붙임은 **직전 카드 공개가 끝난 뒤**에 한다(2026-12-13 운영진 — 14번 카드가 닫힌 게
 * 확정된 다음에 15·16번). 지명 라우트는 붙이지 않고, 화면이 카드를 닫고 부르는 start-clock(또는 멈춤
 * 안전망)이 이 함수를 먼저 부른다. 붙였으면 드래프트를 끝내고 true — 그때는 시계를 걸지 않는다.
 * 여러 기기가 함께 불러도 total_picks 조건부 갱신 + UNIQUE 로 한 번만 반영된다.
 */
export async function sweepIfDecided(
  sb: SupabaseClient,
  d: Pick<AutoPickDraft, 'id' | 'draft_order' | 'method' | 'status' | 'current_pick_index' | 'current_round' | 'total_picks'>,
): Promise<boolean> {
  if (d.status !== 'in_progress' || d.total_picks < 1 || !d.draft_order?.length) return false
  const [{ data: poolRows }, { data: pickRows }] = await Promise.all([
    sb.from('league_draft_pool').select('league_player_id').eq('draft_id', d.id),
    sb.from('league_draft_picks').select('league_player_id').eq('draft_id', d.id),
  ])
  const pool = ((poolRows ?? []) as { league_player_id: string }[]).map(p => p.league_player_id)
  const picked = new Set(((pickRows ?? []) as { league_player_id: string }[]).map(p => p.league_player_id))
  const after = {
    pickNumber: d.total_picks,
    roundNumber: d.current_pick_index === 0 ? d.current_round - 1 : d.current_round,
    nextIndex: d.current_pick_index, nextRound: d.current_round,
  }
  const left = pool.filter(id => !picked.has(id)).length
  if (!sweepPlan(d, after, left)) return false
  const lo = await attachLeftovers(sb, d, after, pool, picked)
  if (!lo.ok || lo.last == null) return false
  const { data: upd } = await sb.from('league_drafts').update({
    total_picks: lo.last, current_round: after.roundNumber,
    status: 'completed', completed_at: new Date().toISOString(), pick_deadline: null,
  }).eq('id', d.id).eq('total_picks', d.total_picks).eq('status', 'in_progress').select('id')
  if (!upd || upd.length === 0) {
    await sb.from('league_draft_picks').delete().eq('draft_id', d.id).gt('pick_number', d.total_picks)
    return false
  }
  return true
}
