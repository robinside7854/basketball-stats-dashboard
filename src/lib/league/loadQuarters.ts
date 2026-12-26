// 리그 분기 목록 — `GET /quarters` 와 리그 레이아웃(서버)이 같은 함수를 쓴다 (2026-10-12, 리뉴얼 5단계).
//
// 레이아웃이 이 값을 서버에서 받아 LeagueQuarterProvider 에 초기값으로 넘기면, 리그 화면 진입마다
// 나가던 `/quarters` 요청 하나가 사라진다. 두 경로가 갈라지면 같은 분기 목록이 화면마다 달라지므로
// 조회·「현재 분기」 깃발 보정은 여기 한 곳에만 둔다.
//
// ⚠ 권한 판정은 호출부의 몫이다 — 라우트는 canViewLeague, 레이아웃은 isLeaguePrivateGated 를 먼저 통과한 뒤 부른다.
// ⚠ 개인 데이터가 아니다(리그 공용 분기 표) — 레이아웃 초기값으로 실어도 된다.

import { cache } from 'react'
import { createClient } from '@/lib/supabase/admin'
import { lastWeekdayIn, pickCurrentQuarter } from '@/lib/league/currentQuarter'
import { loadRsvpRules } from '@/lib/rsvp/weekly'
import { recapGateOf, type GateGame } from '@/lib/recap/gateRule'
import type { Quarter } from '@/types/league'

type Row = Omit<Quarter, 'is_current' | 'start_date' | 'end_date'> & { is_current: boolean | null; start_date: string | null; end_date: string | null }

/**
 * 분기 목록(대회 행 포함, year·quarter 순)을 읽고 「현재 분기」 깃발을 **날짜로 바로잡아** 돌려준다.
 * 깃발이 틀려 있으면 DB 도 함께 맞춘다(2026-10-11 — 깃발을 직접 읽는 서버 코드까지 같은 답을 보게).
 * 조회 실패 시 `{ error }`.
 */
export async function loadLeagueQuarters(
  supabase: ReturnType<typeof createClient>,
  leagueId: string,
): Promise<{ quarters: Quarter[]; error: null } | { quarters: null; error: string }> {
  const { data: quarters, error } = await supabase
    .from('league_quarters')
    .select('*')
    .eq('league_id', leagueId)
    .order('year').order('quarter')

  if (error) return { quarters: null, error: error.message }

  // 올해 분기 자동 생성 (2026-11-09 운영진 「분기는 1년 내내 같다 — 손으로 추가할 필요 없다」).
  //   리그형 분기를 이미 쓰는 묶음(대회 묶음·분기 없는 연간 리그는 건드리지 않는다)에서
  //   올해(KST) 1~4분기 중 빠진 것을 달력 날짜(1~3월 · 4~6월 · 7~9월 · 10~12월)로 만든다.
  //   이름·순번은 DB 트리거(trg_league_quarters_fill_name_ord)가 채운다. 있는 분기는 손대지 않는다.
  let list = (quarters ?? []) as Row[]
  const added = await ensureCalendarQuarters(supabase, leagueId, list)
  if (added) {
    const again = await supabase.from('league_quarters').select('*').eq('league_id', leagueId).order('year').order('quarter')
    if (!again.error) list = (again.data ?? []) as Row[]
  }

  // 「현재 분기」 깃발을 **날짜로 바로잡는다** (2026-10-11).
  //   10월인데 설정·드래프트·팀 명단이 3분기를 「현재」로 보여줬다 — 홈·스탯은 날짜로 판정해
  //   4분기였는데, 깃발을 직접 읽는 화면들은 운영자가 깃발을 옮기기 전까지 옛 분기에 머물렀다.
  //   판정은 정본 `pickCurrentQuarter()`(① 오늘이 기간 안 ② 깃발 ③ 최근) 하나로 하고,
  //   DB 깃발도 그 결과로 맞춰 둔다 — 깃발을 직접 읽는 서버 코드까지 같은 답을 보게.
  const rows = list
  const pick = pickCurrentQuarter(rows)
  if (pick && !pick.is_current) {
    const { error: fixErr } = await supabase.from('league_quarters').update({ is_current: false }).eq('league_id', leagueId).neq('id', pick.id)
    const { error: setErr } = fixErr ? { error: fixErr } : await supabase.from('league_quarters').update({ is_current: true }).eq('id', pick.id)
    // 깃발 쓰기가 실패해도 이번 응답은 날짜 기준으로 바로잡아 내보낸다.
    if (setErr) console.error('[quarters] is_current 동기화 실패', setErr.message)
  }
  const state = pick ? await quarterState(supabase, leagueId, pick).catch(() => ({})) : {}
  return {
    quarters: rows.map(q => ({ ...q, is_current: pick ? q.id === pick.id : !!q.is_current, ...(q.id === pick?.id ? state : {}) })) as Quarter[],
    error: null,
  }
}

/**
 * 지금 분기의 상태 두 가지 — 대부분의 날에는 DB 를 읽지 않는다(시작 뒤 3주 · 끝나기 전 열흘에만).
 *   empty  = 아직 마감된 경기가 없다(새 분기 첫 경기 전)
 *   closed = 남은 경기일이 없고 마지막 경기일 기록도 끝났다(2026-12-26 운영진 「4분기 종료 — 우승·마감해도 좋다」).
 *            경기일 = 참가신청 요일. 그 뒤로 일정에 넣어 둔 날이 있으면 아직 안 끝난 것. 참가신청을 안 쓰는 동호회는 날짜로만.
 */
async function quarterState(
  supabase: ReturnType<typeof createClient>, leagueId: string, q: Row,
): Promise<{ empty?: boolean; closed?: boolean }> {
  if (!q.start_date || !q.end_date) return {}
  const now = Date.now()
  const today = new Date(now + 9 * 3600_000).toISOString().slice(0, 10)
  const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000
  if (days(q.start_date, today) >= 0 && days(q.start_date, today) <= 21) {
    const { data, error } = await supabase.from('league_games').select('id').eq('league_id', leagueId)
      .eq('is_complete', true).gte('date', q.start_date).lte('date', q.end_date).limit(1)
    return !error && (data ?? []).length === 0 ? { empty: true } : {}
  }
  if (days(today, q.end_date) > 10 || today > q.end_date) return {}
  const rules = await loadRsvpRules(supabase, leagueId)
  const last = rules ? lastWeekdayIn(q.start_date, q.end_date, rules.game_weekday) : null
  if (!last || today < last) return {}
  const [later, gs] = await Promise.all([
    supabase.from('league_schedule_dates').select('date').eq('league_id', leagueId).eq('is_skipped', false)
      .gt('date', last).lte('date', q.end_date).limit(1),
    supabase.from('league_games').select('id, is_started, is_complete, youtube_url').eq('league_id', leagueId)
      .gte('date', last).lte('date', q.end_date).limit(100),
  ])
  if (later.error || gs.error || (later.data ?? []).length > 0) return {}
  const games = (gs.data ?? []) as GateGame[]
  // 경기일 다음 날부터는 시작한 채 남은 경기만 없으면 끝. 당일은 리캡 공개와 같은 판정(8경기 마감 · 3시간 조용)
  if (today > last) return games.some(g => g.is_started && !g.is_complete) ? {} : { closed: true }
  if (recapGateOf(games, null, now).open) return { closed: true }
  if (!games.some(g => g.is_complete)) return {}
  const { data: ev } = await supabase.from('league_game_events').select('created_at')
    .in('league_game_id', games.map(g => g.id)).order('created_at', { ascending: false }).limit(1)
  const at = (ev?.[0] as { created_at: string } | undefined)?.created_at
  return recapGateOf(games, at ? Date.parse(at) : null, now).open ? { closed: true } : {}
}

/**
 * 한 번의 서버 렌더 안에서 분기 목록을 나눠 쓴다(2026-10-27) — 레이아웃과 스탯 페이지가 같은 렌더에서
 * 각자 부르면 조회(와 깃발 보정 쓰기)가 두 번 났다. 요청이 바뀌면 다시 읽는다(React cache).
 */
export const getLeagueQuarters = cache((leagueId: string) => loadLeagueQuarters(createClient(), leagueId))

const QUARTER_RANGE: Record<number, [string, string]> = {
  1: ['01-01', '03-31'], 2: ['04-01', '06-30'], 3: ['07-01', '09-30'], 4: ['10-01', '12-31'],
}

/** 올해 빠진 분기를 만든다. 만들었으면 true. 실패해도 조용히 false — 목록 조회를 막지 않는다. */
async function ensureCalendarQuarters(
  supabase: ReturnType<typeof createClient>,
  leagueId: string,
  rows: Row[],
): Promise<boolean> {
  const leagueRows = rows.filter(r => (r as { kind?: string | null }).kind !== 'tournament')
  if (leagueRows.length === 0) return false
  const year = Number(new Date().toLocaleString('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric' }))
  const have = new Set(leagueRows.filter(r => r.year === year).map(r => r.quarter))
  const missing = [1, 2, 3, 4].filter(q => !have.has(q))
  if (missing.length === 0) return false
  const { error } = await supabase.from('league_quarters').upsert(
    missing.map(q => ({
      league_id: leagueId, year, quarter: q, is_current: false,
      start_date: `${year}-${QUARTER_RANGE[q][0]}`, end_date: `${year}-${QUARTER_RANGE[q][1]}`,
    })),
    { onConflict: 'league_id,year,quarter', ignoreDuplicates: true },
  )
  if (error) { console.error('[quarters] 올해 분기 자동 생성 실패', error.message); return false }
  return true
}
