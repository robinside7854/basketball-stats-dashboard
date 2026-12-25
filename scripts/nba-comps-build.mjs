// 닮은 NBA 선수 2단계 — 실제 NBA 시즌 기록으로 src/lib/stats/nbaCompsData.ts 를 다시 만든다.
//
// 쓰는 법: node scripts/nba-comps-build.mjs <자료 폴더>
//   pb/Player<시작 연도>.json · pb/Team<시작 연도>.json = api.pbpstats.com/get-totals/nba?Season=2025-26&SeasonType=Regular%20Season&Type=Player|Team
//   shots.json = scripts/nba-comps-shots.py 결과 · ros/<팀>.json = ESPN 팀별 지금 명단
//   old/c/nbaNew.csv = github.com/peasant98/TheNBACSV (1996-97 전에 은퇴한 선수만 · 슛 위치 없음)
//
// 계산: 우리 선수와 같은 buildHexRadar 하나. 비교 인원 = 그 시즌 25경기·경기당 12분·합계 500분 이상 뛴 선수.
// 하루 평균 자리에는 「36분당」을 넣는다 — 우리 회원은 뛰는 시간이 서로 비슷한데 NBA 는 스타일수록 오래 뛰어,
// 경기당으로 재면 스타의 모든 능력치가 90 위로 몰려 모양이 사라진다(2026-12-25 회원 24명으로 비교).
// 선수 값 = 시즌마다 구한 백분위를 뛴 시간으로 가중한 통산 평균 · 슛 비중 = 같은 시즌들의 슛 합계. 끝나지 않은 시즌은 쓰지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const root = path.resolve(import.meta.dirname, '..')
const jiti = createJiti(import.meta.url, { alias: { '@': path.join(root, 'src') } })
const { buildHexRadar } = await jiti.import(path.join(root, 'src/lib/stats/hexRadar.ts'))
// 번호표는 글로 읽는다 — nbaComps.ts 는 이 스크립트가 만드는 자료 파일을 불러온다
const src = fs.readFileSync(path.join(root, 'src/lib/stats/nbaComps.ts'), 'utf8')
const NBA_PERSON_IDS = Object.fromEntries([...src.slice(src.indexOf('export const NBA_PERSON_IDS')).matchAll(/^  '([^']+)': (\d+),/gm)].map(m => [m[1], Number(m[2])]))
const dir = process.argv[2]
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
const MIN_G = 25, MIN_MPG = 12, MIN_MIN = 500, FIRST = 1996, LAST = 2025
const nextYY = y => String((y + 1) % 100).padStart(2, '0')
const label = y => `${String(y % 100).padStart(2, '0')}-${nextYY(y)}`

const ids = Object.fromEntries(Object.entries(NBA_PERSON_IDS).map(([k, v]) => [String(v), k]))
const seasons = {}, english = {}, lastTeam = {}
const consider = (name, axes, season, shots, min) => { if (axes.every(v => v !== null)) (seasons[name] ??= []).push({ axes, season, shots, min }) }

const shotsAll = read('shots.json')
for (let y = FIRST; y <= LAST; y++) {
  const n = (r, k) => Number(r[k] ?? 0)
  const team = Object.fromEntries(read(`pb/Team${y}.json`).multi_row_table_data.map(t => [t.TeamAbbreviation, t]))
  const sh = shotsAll[y]
  const rows = read(`pb/Player${y}.json`).multi_row_table_data
  const pool = rows.filter(r => r.GamesPlayed >= MIN_G && r.Minutes / r.GamesPlayed >= MIN_MPG && r.Minutes >= MIN_MIN).map(r => {
    const t = team[r.TeamAbbreviation], g = r.Minutes / 36, s = sh[r.EntityId] ?? null
    if (!t) throw new Error(`${y} 팀 없음 ${r.TeamAbbreviation}`)
    const per = v => (v / t.GamesPlayed) * (r.Minutes / 48)
    return {
      pid: String(r.EntityId), gp: g, pts: n(r, 'Points'), fgm: n(r, 'FG2M') + n(r, 'FG3M'), fga: n(r, 'FG2A') + n(r, 'FG3A'),
      fg3m: n(r, 'FG3M'), fg3a: n(r, 'FG3A'), ftm: n(r, 'FtPoints'), fta: n(r, 'FTA'), md_m: s?.[6] ?? 0, md_a: s?.[2] ?? 0,
      oreb: n(r, 'OffRebounds'), dreb: n(r, 'DefRebounds'), reb: n(r, 'Rebounds'), ast: n(r, 'Assists'), stl: n(r, 'Steals'), blk: n(r, 'Blocks'), tov: n(r, 'Turnovers'),
      team_poss: per(n(t, 'FG2A') + n(t, 'FG3A') + 0.44 * n(t, 'FTA') + n(t, 'Turnovers')), team_reb: per(n(t, 'Rebounds')), team_fgm: per(n(t, 'FG2M') + n(t, 'FG3M')),
    }
  })
  for (const r of rows) if (ids[r.EntityId]) { english[ids[r.EntityId]] = r.Name; lastTeam[ids[r.EntityId]] = r.TeamAbbreviation }
  for (const p of pool) {
    const name = ids[p.pid]
    if (!name) continue
    const s = sh[p.pid]
    consider(name, buildHexRadar(pool, p).axes.map(a => a.value), label(y), s.slice(0, 4), p.gp * 36)
  }
}

// 진행 중 시즌은 소속(명단에서 빠진 선수의 마지막 팀)에만 쓴다
for (const r of read(`pb/Player${LAST + 1}.json`).multi_row_table_data) if (ids[r.EntityId]) lastTeam[ids[r.EntityId]] = r.TeamAbbreviation

// 1996-97 전에 은퇴 — 슛 위치 기록이 없어 슛 비중은 비운다
const OLD = { '매직 존슨': 'Magic Johnson', '래리 버드': 'Larry Bird', '카림 압둘자바': 'Kareem Abdul-Jabbar', '아이재아 토마스': 'Isiah Thomas' }
const lines = fs.readFileSync(path.join(dir, 'old/c/nbaNew.csv'), 'utf8').split(/\r?\n/)
const H = lines[0].split(','), old = lines.slice(1).filter(Boolean).map(l => Object.fromEntries(l.split(',').map((v, i) => [H[i], v])))
for (let y = 1980; y <= 1996; y++) {
  const n = (r, k) => Number(r[k] || 0)
  const of = old.filter(r => Number(r.SeasonStart) === y)
  const team = {}
  for (const r of of) if (r.Tm !== 'TOT') { const t = team[r.Tm] ??= { poss: 0, reb: 0, fg: 0, min: 0 }; t.poss += n(r, 'FGA') + 0.44 * n(r, 'FTA') + n(r, 'TOV'); t.reb += n(r, 'TRB'); t.fg += n(r, 'FG'); t.min += n(r, 'MP') }
  const avg = k => { const v = Object.values(team); return v.reduce((s, t) => s + t[k] / (t.min / 241.5), 0) / v.length }
  const seen = new Set()   // 이적 선수는 합계(TOT) 줄이 먼저 나온다
  const pool = of.filter(r => { const k = r.PlayerName + r.Age; if (seen.has(k)) return false; seen.add(k); return n(r, 'G') >= MIN_G && n(r, 'MP') / n(r, 'G') >= MIN_MPG && n(r, 'MP') >= MIN_MIN }).map(r => {
    const t = team[r.Tm], g = n(r, 'MP') / 36, pg = k => (t ? t[k] / (t.min / 241.5) : avg(k)) * (n(r, 'MP') / 48)
    return { pid: r.PlayerName.replace('*', ''), gp: g, pts: n(r, 'PTS'), fgm: n(r, 'FG'), fga: n(r, 'FGA'), fg3m: n(r, '3P'), fg3a: n(r, '3PA'), ftm: n(r, 'FT'), fta: n(r, 'FTA'), md_m: 0, md_a: 0,
      oreb: n(r, 'ORB'), dreb: n(r, 'DRB'), reb: n(r, 'TRB'), ast: n(r, 'AST'), stl: n(r, 'STL'), blk: n(r, 'BLK'), tov: n(r, 'TOV'), team_poss: pg('poss'), team_reb: pg('reb'), team_fgm: pg('fg') }
  })
  for (const [name, en] of Object.entries(OLD)) {
    const p = pool.find(x => x.pid === en)
    if (p) { english[name] = en; consider(name, buildHexRadar(pool, p).axes.map(a => a.value), label(y - 1), null, p.gp * 36) }
  }
}

// 지금 소속팀 — ESPN 팀별 명단
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f.']/g, '').toLowerCase().replace(/ (jr|sr|ii|iii|iv)$/, '').trim()
const now = {}
for (const f of fs.readdirSync(path.join(dir, 'ros'))) for (const a of read(`ros/${f}`).athletes ?? []) now[norm(a.displayName) + (/ II$/.test(a.displayName) ? '2' : '')] = f.replace('.json', '')
const key = e => norm(e) + (/ II$/.test(e) ? '2' : '')
// 팀 약자(ESPN · pbpstats) → 한글 이름 · 색
const TEAMS = {
  ATL: ['애틀랜타', '#E03A3E'], BOS: ['보스턴', '#007A33'], BKN: ['브루클린', '#000000'], CHA: ['샬럿', '#1D1160'], CHI: ['시카고', '#CE1141'],
  CLE: ['클리블랜드', '#860038'], DAL: ['댈러스', '#00538C'], DEN: ['덴버', '#0E2240'], DET: ['디트로이트', '#C8102E'], GSW: ['골든스테이트', '#1D428A'],
  HOU: ['휴스턴', '#CE1141'], IND: ['인디애나', '#002D62'], LAC: ['LA 클리퍼스', '#C8102E'], LAL: ['LA 레이커스', '#552583'], MEM: ['멤피스', '#5D76A9'],
  MIA: ['마이애미', '#98002E'], MIL: ['밀워키', '#00471B'], MIN: ['미네소타', '#0C2340'], NOP: ['뉴올리언스', '#0C2340'], NYK: ['뉴욕', '#F58426'],
  OKC: ['오클라호마시티', '#007AC1'], ORL: ['올랜도', '#0077C0'], PHI: ['필라델피아', '#006BB6'], PHX: ['피닉스', '#1D1160'], POR: ['포틀랜드', '#E03A3E'],
  SAC: ['새크라멘토', '#5A2D81'], SAS: ['샌안토니오', '#8A8D8F'], TOR: ['토론토', '#CE1141'], UTA: ['유타', '#002B5C'], WAS: ['워싱턴', '#002B5C'],
}
const ESPN = { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' }
const rows = Object.keys(NBA_PERSON_IDS).map(k => {
  const ss = seasons[k]
  if (!ss) throw new Error(`${k} 기록 없음 — 선수 번호를 확인하세요`)
  const min = ss.reduce((a, x) => a + x.min, 0)
  const axes = [0, 1, 2, 3, 4, 5].map(i => Math.round(ss.reduce((a, x) => a + x.axes[i] * x.min, 0) / min))
  let shots = null
  if (ss[0].shots) {   // 합 100 — 반올림 나머지는 소수점이 큰 칸부터
    const raw = [0, 1, 2, 3].map(i => ss.reduce((a, x) => a + x.shots[i], 0)), t = raw.reduce((a, b) => a + b, 0)
    const ex = raw.map(v => (v / t) * 100); shots = ex.map(Math.floor)
    const order = [0, 1, 2, 3].sort((a, b) => (ex[b] % 1) - (ex[a] % 1))
    for (let i = 0, left = 100 - shots.reduce((a, b) => a + b, 0); i < left; i++) shots[order[i]]++
  }
  const espn = now[key(english[k])], team = espn ? ESPN[espn] ?? espn : lastTeam[k] ?? null
  return { k, en: english[k], team: TEAMS[team] ? team : null, active: !!espn, axes, shots, n: ss.length }
})
fs.writeFileSync(path.join(root, 'src/lib/stats/nbaCompsData.ts'), `// ⚠ 자동 생성 — 손으로 고치지 말 것. scripts/nba-comps-build.mjs (자료·계산법은 그 파일 머리말)
// 기록: 1996-97 ~ ${FIRST === 1996 ? `${LAST}-${nextYY(LAST)}` : ''} 정규시즌 실제 NBA 기록 · 소속팀: ${new Date().toISOString().slice(0, 10)} 팀별 명단
import type { NbaAxes, NbaShots } from './nbaComps'

/** team = 지금(명단에 없으면 마지막) 팀 · axes = 공격·수비·리바운드·슈팅·리딩·효율 · shots = 레이업·골밑·미드·3점 비중 · 줄 끝 = 영어 이름, 쓴 시즌 수 */
export const NBA_DATA: Readonly<Record<string, { team: string; active: boolean; axes: NbaAxes; shots: NbaShots | null }>> = {
${rows.map(r => `  '${r.k}': { team: '${r.team ?? ''}', active: ${r.active}, axes: [${r.axes.join(', ')}], shots: ${r.shots ? `[${r.shots.join(', ')}]` : 'null'} }, // ${r.en} · ${r.n}`).join('\n')}
}

export const NBA_TEAMS: Readonly<Record<string, readonly [name: string, color: string]>> = {
${Object.entries(TEAMS).map(([k, [n, c]]) => `  ${k}: ['${n}', '${c}'],`).join('\n')}
}
`)
console.log(rows.length, '명')
