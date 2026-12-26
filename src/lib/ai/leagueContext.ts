// AI 분석 채팅에 넘기는 리그 숫자 (2026-11-29 운영진)
//
// 원칙: AI 가 계산하지 않게 — 리더보드·팀 탭과 같은 정본(loadPeriodStats = computeLeagueStats)의 숫자만 표로 넘긴다.
//   개인 정보(월렛·계좌·생년월일·연락처)는 넣지 않는다. 게스트는 순위 모집단과 같게 뺀다.
import { createClient } from '@/lib/supabase/admin'
import { pickStatsQuarter, gameDateRange, type CurrentQuarter } from '@/lib/league/currentQuarter'
import { loadLeagueQuarters } from '@/lib/league/loadQuarters'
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
  // 분기별 질문(2026-11-29 운영진 「분기별 랭킹인데 4분기만」) — 이미 시작한 리그 분기를 전부 넘긴다
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  const ql = await loadLeagueQuarters(sb, leagueId)
  const q = pickStatsQuarter(ql.quarters ?? []) as unknown as CurrentQuarter | null   // 새 분기 첫 경기 전이면 앞 분기
  const past = ((ql.quarters ?? []) as unknown as (CurrentQuarter & { kind?: string | null })[])
    .filter(x => x.kind !== 'tournament' && (!x.start_date || x.start_date <= today))
  // 최근 다섯 분기까지만(해가 쌓일수록 글이 끝없이 길어진다) · 시즌 합계는 해마다 따로(2026-12-26 — 2027 부터 「시즌 전체」에 두 해가 섞이지 않게)
  const qs = past.length ? past.slice(-5) : q ? [q] : []
  const years = [...new Set(past.map(x => x.year))].sort((a, b) => b - a)
  const multi = years.length > 1
  const seasons = multi ? years.slice(0, 2) : []
  const periods: StatsPeriod[] = ['all', ...seasons.map(y => ({ from: `${y}-01-01`, to: `${y}-12-31` })), ...qs.map(x => gameDateRange(x) ?? { quarterId: x.id })]
  const [all, ...rest] = await loadPeriodStatsMany(leagueId, periods)
  const perS = rest.slice(0, seasons.length), perQ = rest.slice(seasons.length)
  const curIdx = q ? qs.findIndex(x => x.id === q.id) : -1
  const cur = curIdx >= 0 ? perQ[curIdx] : undefined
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
  qs.forEach((x, i) => {
    const st = perQ[i]
    if (!st || !st.players.some(p => p.gp > 0)) return
    const range = gameDateRange(x)
    parts.push(`## ${x.year}년 ${x.quarter}분기${x.id === q?.id ? '(지금 분기)' : ''}${range ? ` · ${range.from}~${range.to}` : ''} · 열린 날 ${st.total_rounds ?? 0}일 · 하루 평균 기준`)
    parts.push('### 선수\n' + playerTable(st.players))
    parts.push('### 팀 합계(이 분기 정규 소속 기준)\n' + teamTable(st.players))
  })
  if (multi) {
    seasons.forEach((y, i) => {
      if (!perS[i]?.players.some(p => p.gp > 0)) return
      parts.push(`## ${y} 시즌 전체${y === Number(today.slice(0, 4)) ? '(올해 · 이번 시즌)' : '(지난 시즌)'} · ${y}-01-01~${y}-12-31 · 열린 날 ${perS[i].total_rounds ?? 0}일 · 하루 평균 기준`)
      parts.push('### 선수\n' + playerTable(perS[i].players))
    })
    return parts.join('\n\n')
  }
  parts.push(`## 시즌 전체 · 열린 날 ${all.total_rounds ?? 0}일 · 하루 평균 기준`)
  parts.push('### 선수\n' + playerTable(all.players))
  return parts.join('\n\n')
}

// ── 선수 비교 블록(2026-11-29 운영진 「막는 법은 공격 유형·약점을 리그 평균과 대조해야」) ──
//   AI 가 그림을 안 그려도 서버가 정본 숫자로 직접 만든다. 질문에 든 선수 이름(없으면 「나·내」면 본인).
type Blk = Record<string, unknown>
const pctOf = (m: number, a: number) => (a > 0 ? Math.round((m / a) * 1000) / 10 : null)

export async function buildPlayerBlocks(leagueId: string, question: string, meId?: string | null): Promise<{ blocks: Blk[]; note: string }> {
  const sb = createClient()
  const ql = await loadLeagueQuarters(sb, leagueId)
  const q = pickStatsQuarter(ql.quarters ?? []) as unknown as CurrentQuarter | null
  const allLabel = new Set((ql.quarters ?? []).filter(x => x.kind !== 'tournament').map(x => x.year)).size > 1 ? '통산' : '시즌 전체'
  const period: StatsPeriod = q ? (gameDateRange(q) ?? { quarterId: q.id }) : 'all'
  let [st] = await loadPeriodStatsMany(leagueId, [period])
  let label = q ? `${q.year}년 ${q.quarter}분기` : allLabel
  const rows = (s: typeof st) => [...s.players, ...(s.guests ?? [])].filter(p => p.gp > 0)
  const norm = (x: string) => x.normalize('NFC').replace(/\s/g, '')
  const qq = norm(question)
  const find = (s: typeof st) => {
    const named = rows(s).filter(p => p.name && p.name.length >= 2 && qq.includes(norm(p.name)))
    if (named.length) return named.slice(0, 2)
    if (meId && /(나|내|저|제)\b|나의|내가|내 |제가/.test(question)) return rows(s).filter(p => p.player_id === meId)
    return []
  }
  let targets = find(st)
  if (!targets.length && q) { // 이번 분기에 안 뛰었으면 시즌 전체
    ;[st] = await loadPeriodStatsMany(leagueId, ['all']); label = allLabel; targets = find(st)
  }
  if (!targets.length) return { blocks: [], note: '' }
  const pool = st.players.filter(p => p.gp >= 2)
  const avg = (f: (p: PlayerStat) => number) => pool.length ? Math.round((pool.reduce((s, p) => s + f(p), 0) / pool.length) * 10) / 10 : 0
  const sumRate = (m: (p: PlayerStat) => number, a: (p: PlayerStat) => number) => pctOf(pool.reduce((s, p) => s + m(p), 0), pool.reduce((s, p) => s + a(p), 0))
  const fmt = (v: number | null, u = '') => (v == null ? '-' : `${v}${u}`)
  const blocks: Blk[] = []
  const notes: string[] = []
  for (const p of targets) {
    const rowsT: [string, number | null, number | null, boolean][] = [
      ['득점', p.ppg, avg(x => x.ppg), false], ['리바운드', p.rpg, avg(x => x.rpg), false], ['어시스트', p.apg, avg(x => x.apg), false],
      ['스틸', p.spg, avg(x => x.spg), false], ['블록', p.bpg, avg(x => x.bpg), false], ['턴오버', p.topg, avg(x => x.topg), true],
      ['야투율', pctOf(p.fgm, p.fga), sumRate(x => x.fgm, x => x.fga), false], ['3점률', pctOf(p.fg3m, p.fg3a), sumRate(x => x.fg3m, x => x.fg3a), false],
      ['자유투율', pctOf(p.ftm, p.fta), sumRate(x => x.ftm, x => x.fta), false],
    ]
    const r1x = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10)
    blocks.push({
      type: 'table', title: `${p.name} vs 리그 평균 · ${label}`,
      columns: ['항목', p.name, '리그 평균', '판정'],
      rows: rowsT.map(([k, me, lg, low]) => {
        const isPct = k.endsWith('율') || k.endsWith('률')
        const d = me == null || lg == null ? null : r1x(me - lg)
        const good = d == null ? '-' : Math.abs(d) < (isPct ? 3 : 0.5) ? '비슷' : (d > 0) !== low ? '강점 ▲' : '약점 ▼'
        return [k, fmt(r1x(me), isPct ? '%' : ''), fmt(lg, isPct ? '%' : ''), good]
      }),
    })
    const types: [string, number, number, (x: PlayerStat) => number, (x: PlayerStat) => number][] = [
      ['레이업', p.lu_m, p.lu_a, x => x.lu_m, x => x.lu_a], ['골밑', p.ds_m, p.ds_a, x => x.ds_m, x => x.ds_a],
      ['미들', p.md_m, p.md_a, x => x.md_m, x => x.md_a], ['3점', p.fg3m, p.fg3a, x => x.fg3m, x => x.fg3a],
    ]
    const tot = types.reduce((s, t) => s + t[2], 0)
    const lgTot = types.reduce((s, t) => s + pool.reduce((a, x) => a + t[4](x), 0), 0)
    if (tot > 0) blocks.push({
      type: 'table', title: `${p.name} 공격 유형 · ${label}`,
      columns: ['유형', '시도 비중', '리그 비중', '성공률', '리그 성공률'],
      rows: types.map(([k, m, a, fm, fa]) => {
        const la = pool.reduce((s, x) => s + fa(x), 0)
        return [k, `${Math.round((a / tot) * 100)}%`, lgTot ? `${Math.round((la / lgTot) * 100)}%` : '-', a ? `${pctOf(m, a)}%(${m}/${a})` : '-', fmt(sumRate(fm, fa), '%')]
      }),
    })
    notes.push(`${p.name}(${label}) 리그 평균 대비: ` + rowsT.map(([k, me, lg]) => `${k} ${fmt(r1x(me))} vs ${fmt(lg)}`).join(', ') +
      (tot > 0 ? ` · 공격 유형 시도 비중 ` + types.map(t => `${t[0]} ${Math.round((t[2] / tot) * 100)}%(성공 ${pctOf(t[1], t[2]) ?? '-'}%)`).join(', ') : ''))
  }
  return { blocks, note: notes.join('\n') }
}
