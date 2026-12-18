// 분기 시상식 — 끝난 분기의 상 고르기 한 벌 (2026-12-11 운영진).
//   · 숫자는 정본 computeLeagueStats(그 분기 날짜 범위) 그대로 — 친선 제외 · 게스트 제외(players 만).
//   · 기록상·유형별 득점왕은 **누적**(분기 합계). 평균이 아니라 누적인 이유: 동호회는 출석이 들쭉날쭉해
//     평균이면 두세 번 나온 사람이 1위가 된다. 누적은 「많이 나와 많이 한 사람」이 받는다(운영진 합의).
//   · 분기 MVP 없음(운영진). 출석왕 = 출전일 순위, 개근상 = 그 분기 열린 날 전부 나온 사람 전원.
//   · 누적이 같으면 하루 평균(누적 ÷ 출전일)이 높은 사람이 앞(2026-12-11 운영진 「공동은 최대한 없도록」).
//     누적·평균이 모두 같을 때만 공동 순위. 한 상에 3위까지.
//   · 출석왕은 기록상 안에 · 개근상은 우승 팀 아래(화면).
//   ⚠ 화면에서 상을 다시 고르지 말 것 — 여기 한 곳.
import type { PlayerStat } from '@/types/league'

export type AwardEntry = {
  player_id: string
  name: string
  photo_url: string | null
  team_name: string | null
  value: number
  /** 하루 평균(누적 ÷ 출전일) — 출석왕은 null */
  avg: number | null
  /** 값 아래 작은 글(예: 「성공 12개」) */
  sub: string | null
  rank: number
}
export type Award = { key: string; title: string; unit: string; desc: string; entries: AwardEntry[] }
export type AwardGroup = { key: string; title: string; awards: Award[] }

type Def = { key: string; title: string; unit: string; desc: string; value: (p: PlayerStat) => number; sub?: (p: PlayerStat) => string | null }

const RECORD = (scope: string): Def[] => [
  { key: 'pts', title: '득점왕', unit: '점', desc: `${scope} 누적 득점`, value: p => p.pts },
  { key: 'reb', title: '리바운드왕', unit: '개', desc: `${scope} 누적 리바운드`, value: p => p.reb },
  { key: 'ast', title: '어시스트왕', unit: '개', desc: `${scope} 누적 어시스트`, value: p => p.ast },
  { key: 'stl', title: '스틸왕', unit: '개', desc: `${scope} 누적 스틸`, value: p => p.stl },
  { key: 'blk', title: '블록왕', unit: '개', desc: `${scope} 누적 블록`, value: p => p.blk },
]

const SHOT: Def[] = [
  { key: 'lu', title: '레이업 득점왕', unit: '점', desc: '레이업으로 낸 점수', value: p => p.lu_pts ?? 0, sub: p => `성공 ${p.lu_m}개` },
  { key: 'ds', title: '골밑슛 득점왕', unit: '점', desc: '골밑슛으로 낸 점수', value: p => p.ds_pts ?? 0, sub: p => `성공 ${p.ds_m}개` },
  { key: 'md', title: '미드레인지 득점왕', unit: '점', desc: '미드레인지로 낸 점수', value: p => p.md_pts ?? 0, sub: p => `성공 ${p.md_m}개` },
  { key: 'fg3', title: '3점슛 득점왕', unit: '점', desc: '3점슛으로 낸 점수', value: p => p.fg3_pts ?? 0, sub: p => `성공 ${p.fg3m}개` },
]

/** 누적 내림차순 → 같으면 하루 평균 내림차순 · 둘 다 같을 때만 공동 순위 · 3위 안(값 0 제외) — 순수 */
export function topEntries(
  players: readonly PlayerStat[], value: (p: PlayerStat) => number,
  sub?: (p: PlayerStat) => string | null, limit = 3, withAvg = true,
): AwardEntry[] {
  const sorted = players
    .map(p => ({ p, v: value(p), a: p.gp > 0 ? value(p) / p.gp : 0 }))
    .filter(x => x.v > 0)
    .sort((x, y) => y.v - x.v || y.a - x.a)
  const out: AwardEntry[] = []
  for (let i = 0; i < sorted.length; i++) {
    const tie = i > 0 && sorted[i].v === sorted[i - 1].v && (!withAvg || sorted[i].a === sorted[i - 1].a)
    const rank = tie ? out[i - 1].rank : i + 1
    if (rank > limit) break
    const { p, v, a } = sorted[i]
    out.push({
      player_id: p.player_id, name: p.name, photo_url: p.photo_url ?? null, team_name: p.team_name ?? null,
      value: v, avg: withAvg ? Math.round(a * 10) / 10 : null, sub: sub ? sub(p) : null, rank,
    })
  }
  return out
}

const make = (players: readonly PlayerStat[], d: Def): Award =>
  ({ key: d.key, title: d.title, unit: d.unit, desc: d.desc, entries: topEntries(players, d.value, d.sub) })

/** scope = 설명 글의 기간 이름(「분기」·「시즌」, 2026-12-12 시즌 탭) */
export function buildQuarterAwards(players: readonly PlayerStat[], totalRounds: number, scope = '분기'): {
  groups: AwardGroup[]
  perfect: AwardEntry[]
} {
  // 출석왕 — 나온 날이 같으면 공동(평균이 없다)
  const attendance: Award = {
    key: 'att', title: '출석왕', unit: '일', desc: `열린 날 ${totalRounds}일 중 나온 날`,
    entries: topEntries(players, p => p.gp, p => totalRounds > 0 ? `출석 ${Math.round(p.gp / totalRounds * 100)}%` : null, 3, false),
  }
  const perfect = totalRounds > 0
    ? players.filter(p => p.gp >= totalRounds)
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
      .map(p => ({ player_id: p.player_id, name: p.name, photo_url: p.photo_url ?? null, team_name: p.team_name ?? null, value: p.gp, avg: null, sub: null, rank: 1 }))
    : []
  return {
    groups: [
      { key: 'record', title: `${scope} 누적 기록`, awards: [...RECORD(scope).map(d => make(players, d)), attendance] },
      { key: 'shot', title: '구역별 최다 득점', awards: SHOT.map(d => make(players, d)) },
    ],
    perfect,
  }
}

/**
 * 우승 팀 소속 선수 — 분기 석 달 중 두 달 이상 그 팀 정규였던 사람(2026-12-11 운영진).
 *   달마다 정규 판정 = 그 달 행(league_player_months)이 있으면 그 행, 없으면 분기 소속(monthlyRoster.ts 와 같은 규칙). 순수.
 */
export function championMembers(
  teamId: string,
  months: readonly string[],
  quarterRows: ReadonlyArray<{ league_player_id: string; team_id: string | null; is_regular: boolean | null }>,
  monthRows: ReadonlyArray<{ league_player_id: string; month: string; team_id: string | null; is_regular: boolean | null }>,
): string[] {
  const need = Math.min(2, months.length)
  if (need === 0) return []
  const q = new Map(quarterRows.map(r => [r.league_player_id, r]))
  const m = new Map(monthRows.map(r => [`${r.league_player_id}|${r.month.slice(0, 10)}`, r]))
  const ids = new Set([...q.keys(), ...monthRows.map(r => r.league_player_id)])
  const out: string[] = []
  for (const id of ids) {
    let n = 0
    for (const mo of months) {
      const r = m.get(`${id}|${mo}`) ?? q.get(id)
      if (r && r.is_regular !== false && r.team_id === teamId) n++
    }
    if (n >= need) out.push(id)
  }
  return out
}
