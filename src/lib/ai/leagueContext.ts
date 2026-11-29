// AI 분석 채팅에 넘기는 리그 숫자 (2026-11-29 운영진)
//
// 원칙: AI 가 계산하지 않게 — 리더보드·팀 탭과 같은 정본(loadPeriodStats = computeLeagueStats)의 숫자만 표로 넘긴다.
//   개인 정보(월렛·계좌·생년월일·연락처)는 넣지 않는다. 게스트는 순위 모집단과 같게 뺀다.
import { createClient } from '@/lib/supabase/admin'
import { loadCurrentQuarter, gameDateRange } from '@/lib/league/currentQuarter'
import { loadPeriodStatsMany, type StatsPeriod } from '@/lib/stats/playerTotals'
import type { PlayerStat } from '@/types/league'

const r1 = (n: number | null | undefined) => (n == null || !isFinite(n) ? '' : String(Math.round(n * 10) / 10))
const pct = (m: number, a: number) => (a > 0 ? `${Math.round((m / a) * 100)}%(${m}/${a})` : '-')

function playerTable(rows: PlayerStat[]): string {
  const head = '이름|팀|출전일|득점|리바(공/수)|어시|스틸|블록|턴오버|턴오버율|야투|3점|자유투|유효야투|레이업|골밑|미들|속공득점(하루)'
  const lines = rows.filter(p => p.gp > 0).sort((a, b) => b.ppg - a.ppg).map(p => [
    p.name, p.team_name ?? '비정규', p.gp, r1(p.ppg), `${r1(p.rpg)}(${r1(p.orp)}/${r1(p.drp)})`, r1(p.apg), r1(p.spg), r1(p.bpg), r1(p.topg),
    p.tov_pct == null ? '-' : `${r1(p.tov_pct)}%`,
    pct(p.fgm, p.fga), pct(p.fg3m, p.fg3a), pct(p.ftm, p.fta), `${r1(p.efg_pct)}%`,
    pct(p.lu_m, p.lu_a), pct(p.ds_m, p.ds_a), pct(p.md_m, p.md_a), r1(p.fbpg),
  ].join('|'))
  return [head, ...lines].join('\n')
}

function teamTable(rows: PlayerStat[]): string {
  const by = new Map<string, PlayerStat[]>()
  for (const p of rows) if (p.gp > 0 && p.team_name) by.set(p.team_name, [...(by.get(p.team_name) ?? []), p])
  const sum = (ps: PlayerStat[], k: keyof PlayerStat) => ps.reduce((s, p) => s + ((p[k] as number) || 0), 0)
  const head = '팀|선수수|득점합|리바(공/수)|어시|스틸|블록|턴오버|야투|3점|자유투|레이업|골밑|미들|속공득점'
  const lines = [...by.entries()].map(([t, ps]) => [
    t, ps.length, sum(ps, 'pts'), `${sum(ps, 'reb')}(${sum(ps, 'oreb')}/${sum(ps, 'dreb')})`, sum(ps, 'ast'), sum(ps, 'stl'), sum(ps, 'blk'), sum(ps, 'tov'),
    pct(sum(ps, 'fgm'), sum(ps, 'fga')), pct(sum(ps, 'fg3m'), sum(ps, 'fg3a')), pct(sum(ps, 'ftm'), sum(ps, 'fta')),
    pct(sum(ps, 'lu_m'), sum(ps, 'lu_a')), pct(sum(ps, 'ds_m'), sum(ps, 'ds_a')), pct(sum(ps, 'md_m'), sum(ps, 'md_a')), sum(ps, 'fb_pts'),
  ].join('|'))
  return [head, ...lines].join('\n')
}

/** AI 에게 줄 리그 자료 한 덩어리(글). 지금 분기 + 시즌 전체. */
export async function buildLeagueContext(leagueId: string, meId?: string | null): Promise<string> {
  const sb = createClient()
  const q = await loadCurrentQuarter(sb, leagueId)
  const range = q ? gameDateRange(q) : null
  const periods: StatsPeriod[] = ['all']
  if (q) periods.push(range ?? { quarterId: q.id })
  const [all, cur] = await loadPeriodStatsMany(leagueId, periods)
  const parts: string[] = []
  // 질문한 회원(2026-11-29 운영진 — 「내 약점」「우리 팀 약점」이 되게). 팀 = 지금 분기 마지막 출전 팀 → 없으면 시즌 전체
  if (meId) {
    const pick = (rs: PlayerStat[] | undefined) => rs?.find(p => p.player_id === meId)
    const meRow = pick(cur?.players) ?? pick(cur?.guests) ?? pick(all.players) ?? pick(all.guests)
    let name = meRow?.name ?? null
    if (!name) {
      const { data } = await sb.from('league_players').select('name').eq('id', meId).maybeSingle()
      name = (data as { name?: string } | null)?.name ?? null
    }
    const team = (pick(cur?.players) ?? pick(cur?.guests))?.team_name ?? meRow?.team_name ?? null
    if (name) parts.push(`## 질문한 회원\n이름: ${name} · 지금 소속 팀: ${team ?? '기록 없음'}\n질문의 「나·내」는 ${name} 선수, 「우리 팀」은 ${team ?? '이 회원이 뛴 팀'}이다. 아래 표에서 이 이름·팀 줄을 찾아 답한다.`)
  }
  if (cur && q) {
    parts.push(`## ${q.year}년 ${q.quarter}분기(지금 분기) · 열린 날 ${cur.total_rounds ?? 0}일 · 하루 평균 기준`)
    parts.push('### 선수\n' + playerTable(cur.players))
    parts.push('### 팀 합계(이 분기 정규 소속 기준)\n' + teamTable(cur.players))
  }
  parts.push(`## 시즌 전체 · 열린 날 ${all.total_rounds ?? 0}일 · 하루 평균 기준`)
  parts.push('### 선수\n' + playerTable(all.players))
  return parts.join('\n\n')
}
