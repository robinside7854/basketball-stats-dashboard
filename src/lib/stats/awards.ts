// 분기 시상식 — 끝난 분기의 상 고르기 한 벌 (2026-12-11 운영진).
//   · 숫자는 정본 computeLeagueStats(그 분기 날짜 범위) 그대로 — 친선 제외 · 게스트 제외(players 만).
//   · 기록상·유형별 득점왕은 **누적**(분기 합계). 평균이 아니라 누적인 이유: 동호회는 출석이 들쭉날쭉해
//     평균이면 두세 번 나온 사람이 1위가 된다. 누적은 「많이 나와 많이 한 사람」이 받는다(운영진 합의).
//   · 분기 MVP 없음(운영진). 출석왕 = 출전일 순위, 개근상 = 그 분기 열린 날 전부 나온 사람 전원.
//   · 같은 값은 공동 순위(1·2·2·4). 한 상에 3위까지(공동이면 더 많을 수 있다).
//   ⚠ 화면에서 상을 다시 고르지 말 것 — 여기 한 곳.
import type { PlayerStat } from '@/types/league'

export type AwardEntry = {
  player_id: string
  name: string
  photo_url: string | null
  team_name: string | null
  value: number
  /** 값 아래 작은 글(예: 「성공 12개」) */
  sub: string | null
  rank: number
}
export type Award = { key: string; title: string; unit: string; desc: string; entries: AwardEntry[] }
export type AwardGroup = { key: string; title: string; awards: Award[] }

type Def = { key: string; title: string; unit: string; desc: string; value: (p: PlayerStat) => number; sub?: (p: PlayerStat) => string | null }

const RECORD: Def[] = [
  { key: 'pts', title: '득점왕', unit: '점', desc: '분기 누적 득점', value: p => p.pts },
  { key: 'reb', title: '리바운드왕', unit: '개', desc: '분기 누적 리바운드', value: p => p.reb },
  { key: 'ast', title: '어시스트왕', unit: '개', desc: '분기 누적 어시스트', value: p => p.ast },
  { key: 'stl', title: '스틸왕', unit: '개', desc: '분기 누적 스틸', value: p => p.stl },
  { key: 'blk', title: '블록왕', unit: '개', desc: '분기 누적 블록', value: p => p.blk },
]

const SHOT: Def[] = [
  { key: 'lu', title: '레이업 득점왕', unit: '점', desc: '레이업으로 낸 점수', value: p => p.lu_pts ?? 0, sub: p => `성공 ${p.lu_m}개` },
  { key: 'ds', title: '골밑슛 득점왕', unit: '점', desc: '골밑슛으로 낸 점수', value: p => p.ds_pts ?? 0, sub: p => `성공 ${p.ds_m}개` },
  { key: 'md', title: '미드레인지 득점왕', unit: '점', desc: '미드레인지로 낸 점수', value: p => p.md_pts ?? 0, sub: p => `성공 ${p.md_m}개` },
  { key: 'fg3', title: '3점슛 득점왕', unit: '점', desc: '3점슛으로 낸 점수', value: p => p.fg3_pts ?? 0, sub: p => `성공 ${p.fg3m}개` },
]

/** 값 내림차순 · 공동 순위 · 3위 안(값 0 제외) — 순수 */
export function topEntries(players: readonly PlayerStat[], value: (p: PlayerStat) => number, sub?: (p: PlayerStat) => string | null, limit = 3): AwardEntry[] {
  const sorted = players.map(p => ({ p, v: value(p) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v)
  const out: AwardEntry[] = []
  for (let i = 0; i < sorted.length; i++) {
    const rank = i > 0 && sorted[i].v === sorted[i - 1].v ? out[i - 1].rank : i + 1
    if (rank > limit) break
    const { p, v } = sorted[i]
    out.push({ player_id: p.player_id, name: p.name, photo_url: p.photo_url ?? null, team_name: p.team_name ?? null, value: v, sub: sub ? sub(p) : null, rank })
  }
  return out
}

const make = (players: readonly PlayerStat[], d: Def): Award =>
  ({ key: d.key, title: d.title, unit: d.unit, desc: d.desc, entries: topEntries(players, d.value, d.sub) })

export function buildQuarterAwards(players: readonly PlayerStat[], totalRounds: number): {
  groups: AwardGroup[]
  attendance: Award
  perfect: AwardEntry[]
} {
  const attendance: Award = {
    key: 'att', title: '출석왕', unit: '일', desc: `열린 날 ${totalRounds}일 중 나온 날`,
    entries: topEntries(players, p => p.gp, p => totalRounds > 0 ? `출석 ${Math.round(p.gp / totalRounds * 100)}%` : null),
  }
  const perfect = totalRounds > 0
    ? players.filter(p => p.gp >= totalRounds)
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
      .map(p => ({ player_id: p.player_id, name: p.name, photo_url: p.photo_url ?? null, team_name: p.team_name ?? null, value: p.gp, sub: null, rank: 1 }))
    : []
  return {
    groups: [
      { key: 'record', title: '기록상', awards: RECORD.map(d => make(players, d)) },
      { key: 'shot', title: '공격 유형별 득점왕', awards: SHOT.map(d => make(players, d)) },
    ],
    attendance,
    perfect,
  }
}
