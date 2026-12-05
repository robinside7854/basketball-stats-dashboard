// 드래프트 풀 선수의 "시즌 한 줄 소개" — 1라운드 드라마틱 공개 연출용.
//
// GET → { prev_quarter, season_label, rank_min_gp, season_rounds, briefs: { [league_player_id]: Brief } }
//
// 왜 별도 라우트인가: 포털(단장)은 X-Draft-Code 만 들고 있어 회원 전용인
// /api/leagues/[id]/stats 를 부르면 401 로 조용히 빈다. 연출이 스탯을 못 받으면
// "기록 없음"으로 보이므로, 드래프트 세션 범위로 한정한 읽기 전용 라우트를 둔다.
//
// 가드는 draftViewAccess — 운영진·그 세션 팀장만(2026-12-05 운영진, 관전 없음).
//
// 2026-09-17: 집계 범위를 "직전 분기"에서 **리그 시즌 전체**로 넓혔다(리허설 피드백).
//   숫자는 computeLeagueStats(quarterId 없음) 를 그대로 쓴다 — 스탯 탭·홈 SSR 과 같은
//   함수라 같은 화면 안에서 다른 숫자가 나올 여지가 없다(세 번째 집계 구현을 만들지 않는다).

import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/admin'
import { draftViewAccess, draftViewDenied } from '@/lib/draft/viewGuard'
import { resolveTeamId } from '@/lib/league/teamScope'
import { getPreviousQuarterId } from '@/lib/leagueStats'
import { computeLeagueStats } from '@/lib/stats/leagueStats'
import type { PlayerStat } from '@/types/league'
import { meetsAttemptMin } from '@/lib/stats/eligibility'

/** 순위를 매길 지표 키. 전부 **값이 클수록 1위**다(야투율 포함). */
export type BriefRankKey = 'ppg' | 'rpg' | 'apg' | 'spg' | 'bpg' | 'fg_pct' | 'fg3_pct'

export interface DraftPlayerBrief {
  name: string
  position: string | null
  photo_url: string | null
  /** 지난 분기에 뛰던 팀 이름(그 분기 override 적용). 소속 기록이 없으면 null */
  prev_team_name: string | null
  /**
   * 출전 라운드 수. computeLeagueStats 의 gp 는 경기(game id)가 아니라 **경기일(date) 유니크**로 센다
   * (leagueStats.ts 주석 "gp 는 항상 하루(YYYY-MM-DD) = 1라운드 단위"). 그래서 참석율 분자로 그대로 쓴다.
   */
  gp: number
  /** 시즌 전체 라운드 수 = 같은 필터(is_started·친선전 제외)로 연 경기일 유니크 수. 참석율 분모 */
  season_rounds: number
  /** 참석율(%) = gp / season_rounds × 100. 소수 1자리 */
  attendance_pct: number
  ppg: number
  rpg: number
  apg: number
  spg: number
  bpg: number
  /** 야투 성공률(%) · 3점 성공률(%) — computeLeagueStats 가 이미 소수 1자리로 낸다 */
  fg_pct: number
  fg3_pct: number
  /** 드래프트 참가 인원 중 순위(1-based, 동점 1·1·3). 올해 출전 없음·성공률 시도 기준 미달이면 null */
  rank: Record<BriefRankKey, number | null>
  /** 순위 모집단 = 드래프트 참가 인원 수(지명 대상 + 팀장) */
  rank_total: number
  /** 직전 분기 드래프트에서 몇 번째로 뽑혔나(2026-12-03 운영진). 없으면 null = 「NEW」 */
  prev_pick?: { round: number; pick: number } | null
  /** 운영진이 적은 별명(명단 편집 → 선수 별명) — 없으면 카드가 기록으로 자동 별명 */
  nickname?: string | null
}


const r1 = (n: number) => Math.round(n * 10) / 10

/** 값이 큰 쪽이 1위. 동점은 경쟁 순위(1,1,3). 반환: player_id → rank */
function competitionRank(rows: { id: string; v: number }[]): Record<string, number> {
  const sorted = [...rows].sort((a, b) => b.v - a.v)
  const out: Record<string, number> = {}
  let prevVal: number | null = null
  let prevRank = 0
  sorted.forEach((row, i) => {
    const rank = prevVal !== null && row.v === prevVal ? prevRank : i + 1
    out[row.id] = rank
    prevVal = row.v
    prevRank = rank
  })
  return out
}

const RANK_KEYS: BriefRankKey[] = ['ppg', 'rpg', 'apg', 'spg', 'bpg', 'fg_pct', 'fg3_pct']
const EMPTY_RANK: Record<BriefRankKey, number | null> = {
  ppg: null, rpg: null, apg: null, spg: null, bpg: null, fg_pct: null, fg3_pct: null,
}

function toBrief(
  base: { name: string; position: string | null; photo_url: string | null },
  prevTeamName: string | null,
  stat: PlayerStat | undefined,
  rank: Record<BriefRankKey, number | null>,
  rankTotal: number,
  seasonRounds: number,
): DraftPlayerBrief {
  const gp = stat?.gp ?? 0
  // 분모 = 그 선수가 처음 뛴 날부터 열린 날 수(명단 탭과 같은 규칙). 없으면 시즌 전체.
  const total = (stat as { rounds_since_join?: number } | undefined)?.rounds_since_join || seasonRounds
  // gp 는 라운드(경기일) 단위이고 분모도 같은 필터의 경기일 유니크라 100% 를 넘을 수 없다.
  const attendance = total > 0 ? r1(Math.min(100, (gp / total) * 100)) : 0
  if (!stat || gp <= 0) {
    return {
      ...base, prev_team_name: prevTeamName,
      gp: 0, season_rounds: seasonRounds, attendance_pct: 0,
      ppg: 0, rpg: 0, apg: 0, spg: 0, bpg: 0, fg_pct: 0, fg3_pct: 0,
      rank: EMPTY_RANK, rank_total: rankTotal,
    }
  }
  return {
    ...base,
    prev_team_name: prevTeamName,
    gp,
    season_rounds: total,
    attendance_pct: attendance,
    ppg: r1(stat.ppg),
    rpg: r1(stat.rpg),
    apg: r1(stat.apg),
    spg: r1(stat.spg),
    bpg: r1(stat.bpg),
    fg_pct: r1(stat.fg_pct),
    fg3_pct: r1(stat.fg3_pct),
    rank,
    rank_total: rankTotal,
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ leagueId: string; draftId: string }> },
) {
  const { leagueId, draftId } = await params
  const supabase = createClient()
  const { data: draft } = await supabase
    .from('league_drafts')
    .select('id, quarter_id, is_test, test_leaders')
    .eq('id', draftId)
    .eq('league_id', leagueId)
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: '세션을 찾을 수 없습니다' }, { status: 404 })
  const quarterId = (draft as { quarter_id: string }).quarter_id
  const dRow = draft as { is_test: boolean | null; test_leaders: Record<string, string> | null }
  // 운영진·그 세션 팀장만(2026-12-05 — 관전 없음)
  const denied = draftViewDenied(await draftViewAccess(req, leagueId, quarterId))
  if (denied) return denied

  const teamId = await resolveTeamId(leagueId)
  const [{ data: poolRaw }, { data: playersRaw }, season, { data: quartersRaw }, { data: leadersRaw }] = await Promise.all([
    supabase.from('league_draft_pool').select('league_player_id').eq('draft_id', draftId),
    supabase.from('league_players').select('id, name, position, photo_url, nickname, uniform_photos').eq('team_id', teamId),
    // quarterId 를 주지 않으면 = 리그 전체 시즌(모든 분기). 친선전 제외·is_started 필터는 함수 안에 있다.
    computeLeagueStats(supabase, leagueId, {}),
    supabase.from('league_quarters').select('year').eq('league_id', leagueId),
    supabase.from('league_team_quarter_leaders').select('leader_player_id').eq('quarter_id', quarterId),
  ])
  const poolIds = new Set((poolRaw ?? []).map(p => p.league_player_id as string))
  // 드래프트 참가 인원 = 지명 대상 + 팀장(리허설은 세션의 test_leaders) — 순위는 이 안에서만(2026-12-04 운영진)
  const leaderIds = dRow.is_test
    ? Object.values(dRow.test_leaders ?? {})
    : ((leadersRaw ?? []) as { leader_player_id: string | null }[]).map(l => l.leader_player_id).filter((x): x is string => !!x)
  const participantIds = new Set([...poolIds, ...leaderIds])
  const players = ((playersRaw ?? []) as { id: string; name: string; position: string | null; photo_url: string | null; nickname: string | null }[])
    .filter(p => poolIds.has(p.id))

  // ── 시즌 라벨 ──────────────────────────────────────────────────────────────
  const years = ((quartersRaw ?? []) as { year: number }[]).map(q => q.year).filter(Number.isFinite)
  const minYear = years.length ? Math.min(...years) : null
  const maxYear = years.length ? Math.max(...years) : null
  // 시즌 = 1년 단위(2026-12-04 운영진) — 드래프트 분기의 해. 다음 해 분기가 미리 만들어져 「2026~2027」로 보였다.
  //   1분기 드래프트는 지난해 기록으로 뽑으니 지난해(2027 1분기 → 「2026 시즌」).
  const { data: dq } = await supabase.from('league_quarters').select('year, quarter').eq('id', quarterId).maybeSingle()
  const dqr = dq as { year: number; quarter: number } | null
  const draftYear = dqr ? (dqr.quarter === 1 ? dqr.year - 1 : dqr.year) : maxYear
  void minYear
  const seasonLabel = draftYear == null ? '시즌' : `${draftYear} 시즌`

  // ── 순위 ──────────────────────────────────────────────────────────────────
  // 모집단 = 드래프트 참가 인원(지명 대상 + 팀장) 중 올해 뛴 선수(2026-12-04 운영진 「드래프트에 보이는 순위는 참가 인원 중 순위로 통일」).
  //   종전엔 리그 전체 + 출전 50% 기준이라 「리그 n위」였다. 성공률은 시도 기준을 채운 사람만(리더보드와 같은 규칙).
  const rankMinGp = 1
  const qualified = season.players.filter(p => participantIds.has(p.player_id) && p.gp >= rankMinGp)
  const rankTotal = participantIds.size
  const rankByKey = Object.fromEntries(
    // 성공률은 시도 기준을 채운 선수만(리더보드와 같은 규칙) — 3점 몇 개 던진 센터가 「3점 강점」으로 뜨던 것(2026-12-03 운영진)
    RANK_KEYS.map(k => [k, competitionRank(qualified
      .filter(p => k === 'fg_pct' ? meetsAttemptMin(p, 'fg_pct') : k === 'fg3_pct' ? meetsAttemptMin(p, 'fg3_pct') : true)
      .map(p => ({ id: p.player_id, v: p[k] })))]),
  ) as Record<BriefRankKey, Record<string, number>>
  const rankOf = (pid: string): Record<BriefRankKey, number | null> =>
    Object.fromEntries(RANK_KEYS.map(k => [k, rankByKey[k][pid] ?? null])) as Record<BriefRankKey, number | null>

  const statByPlayer = Object.fromEntries(season.players.map(p => [p.player_id, p])) as Record<string, PlayerStat>

  // ── 직전 분기 소속 팀명(라벨용) ────────────────────────────────────────────
  const prevQid = await getPreviousQuarterId(supabase, leagueId, quarterId)
  let prevTeamOf: Record<string, string | null> = {}
  let prevQuarter: { id: string; label: string } | null = null
  if (prevQid) {
    const [{ data: qRow }, { data: memberships }, { data: teamsRaw }, { data: overrides }] = await Promise.all([
      supabase.from('league_quarters').select('year, quarter').eq('id', prevQid).maybeSingle(),
      supabase.from('league_player_quarters').select('league_player_id, team_id').eq('quarter_id', prevQid),
      supabase.from('league_teams').select('id, name').eq('league_id', leagueId),
      supabase.from('league_team_quarter_overrides').select('team_id, name').eq('league_id', leagueId).eq('quarter_id', prevQid),
    ])
    // 팀명은 (team_id, quarter_id) 로만 정해진다 — league_teams 이름을 그대로 쓰면 지난 분기 명패가 어긋난다.
    const overrideName = Object.fromEntries(
      ((overrides ?? []) as { team_id: string; name: string | null }[]).map(o => [o.team_id, o.name]),
    ) as Record<string, string | null>
    const teamName = Object.fromEntries(
      ((teamsRaw ?? []) as { id: string; name: string }[]).map(t => [t.id, overrideName[t.id] ?? t.name]),
    ) as Record<string, string>
    prevTeamOf = Object.fromEntries(
      ((memberships ?? []) as { league_player_id: string; team_id: string | null }[])
        .map(m => [m.league_player_id, m.team_id ? (teamName[m.team_id] ?? null) : null]),
    ) as Record<string, string | null>
    const q = qRow as { year: number; quarter: number } | null
    prevQuarter = { id: prevQid, label: q ? `${String(q.year).slice(2)}.${q.quarter}Q` : '지난 분기' }
  }

  // 참석율 분모. computeLeagueStats 가 같은 필터(league_id·is_started·is_exhibition=false)로 이미
  // 센 경기일 유니크 수를 그대로 쓴다 — 여기서 league_games 를 다시 세면 필터가 갈라지는 순간
  // 분자(gp)와 분모가 다른 모집단이 되어 100% 를 넘는 참석율이 조용히 나온다.
  const seasonRounds = season.total_rounds ?? 0

  // 직전 분기 실전 드래프트의 지명 순서
  const prevPickOf: Record<string, { round: number; pick: number }> = {}
  if (prevQid) {
    const { data: pd } = await supabase.from('league_drafts').select('id').eq('quarter_id', prevQid).eq('is_test', false).maybeSingle()
    if (pd) {
      const { data: pp } = await supabase.from('league_draft_picks').select('league_player_id, round_number, pick_number').eq('draft_id', (pd as { id: string }).id)
      for (const r of (pp ?? []) as { league_player_id: string; round_number: number; pick_number: number }[]) {
        prevPickOf[r.league_player_id] = { round: r.round_number, pick: r.pick_number }
      }
    }
  }

  const briefs: Record<string, DraftPlayerBrief> = {}
  for (const p of players) {
    briefs[p.id] = toBrief(
      { name: p.name, position: p.position, photo_url: (p as { uniform_photos?: { yellow?: string | null } | null }).uniform_photos?.yellow ?? p.photo_url },
      prevTeamOf[p.id] ?? null,
      statByPlayer[p.id],
      rankOf(p.id),
      rankTotal,
      seasonRounds,
    )
    briefs[p.id].prev_pick = prevPickOf[p.id] ?? null
    briefs[p.id].nickname = p.nickname ?? null
  }

  return NextResponse.json({
    prev_quarter: prevQuarter,
    season_label: seasonLabel,
    rank_min_gp: rankMinGp,
    season_rounds: seasonRounds,
    briefs,
  }, { headers: { 'Cache-Control': 'private, max-age=60' } })
}
