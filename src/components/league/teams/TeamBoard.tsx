'use client'
// 팀 탭(2026-11-12 운영진 3차) — 두 칸.
//   ① 팀 성적: 순위 줄(승률 · 최다 연승/연패 한 줄 — 「순 레이팅」은 회원이 알기 어려워 뺐다, 2026-11-14) + 상대 우위(대진마다 한 줄 막대)
//   ② 팀 지표 대시보드: 공격 · 슛 유형 · 수비 · 턴오버(볼 보호) — 지표마다 세 팀 막대 + 그 지표 순위
// 순위 번호는 팀 색과 섞이지 않게 무채색(1위만 진한 칸). 팀 색(= 유니폼 색, 2026-12-04)은 차트 막대·선·범례에만.
// 숫자는 teams/_lib/teamBoard.ts 한 벌, 연승·연패는 lib/stats/teamStreaks.ts.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { track } from '@vercel/analytics'
import { swatchEdge } from '@/lib/util/contrastColor'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell } from 'recharts'
import { teamMarks, summarizeStreaks } from '@/lib/stats/teamStreaks'
import {
  METRIC, teamMetrics, rankTeams, type BoardTeam, type MetricKey, type MetricDef,
} from '@/app/league/[orgSlug]/[leagueId]/teams/_lib/teamBoard'

const card = { background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' } as const

function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return <span aria-hidden className="inline-block rounded-full shrink-0" style={{ width: size, height: size, background: color, boxShadow: swatchEdge(color) }} />
}
/** 순위 번호 — 팀 색과 겹치지 않게 무채색. 1위만 진한 칸 */
function RankNum({ rank }: { rank: number | null }) {
  const first = rank === 1
  return (
    <span className="w-5 h-5 shrink-0 grid place-items-center text-[12px] font-black tabular-nums rounded"
      style={first ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' } : { border: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }}>
      {rank ?? '—'}
    </span>
  )
}

export type BoardGame = { date: string; slot: number; home: string | null; away: string | null; hs: number; as: number }
export type ShotMix = Record<string, { type: string; fga: number; fgm: number }[]>

const SHOTS = [
  { type: 'shot_layup', label: '레이업', color: 'var(--mm-or)' },
  { type: 'shot_post', label: '골밑', color: 'var(--mm-positive)' },
  { type: 'shot_2p_mid', label: '미들', color: 'var(--mm-yellow)' },
  { type: 'shot_3p', label: '3점', color: 'var(--mm-dr)' },
]

// 팀 탭 「핵심만」 1단계(2026-12-05 운영진) — 옛 선수 표(StatsTable)·팀 상세(TeamDetailPanel)·명단 편집 자리는 지웠다
//   (선수 기록은 리더보드 팀 필터, 명단 편집은 명단 탭). 아래 칸이 화면에 처음 들어오면 한 번만 측정한다.
export function SeenMark({ what, children }: { what: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) { track('teams_click', { what: `seen_${what}` }); io.disconnect() }
    }, { threshold: 0.3 })
    io.observe(el)
    return () => io.disconnect()
  }, [what])
  return <div ref={ref}>{children}</div>
}

export default function TeamBoard({ teams, games, shots }: { teams: BoardTeam[]; games: BoardGame[]; shots: ShotMix | null }) {
  const metrics = useMemo(() => new Map(teams.map(t => [t.key, teamMetrics(t)])), [teams])
  if (teams.length === 0) return <p className="text-sm text-center py-10" style={{ color: 'var(--mm-muted)' }}>이 기간 팀 기록 없음.</p>

  return (
    <div className="space-y-24px">
      <Block title="팀 성적">
        <Standings teams={teams} metrics={metrics} games={games} />
        <WinTrend teams={teams} games={games} />
        <SeenMark what="matchups"><Matchups teams={teams} games={games} /></SeenMark>
      </Block>

      <SeenMark what="metrics"><Block title="팀 지표" sub="지표마다 팀 순위 · 이 분기 팀끼리">
        <div className="grid gap-16px lg:grid-cols-2">
          {/* 세 칸(2026-12-04 운영진) — 「턴오버 · 볼 보호」는 공격 칸 「더 보기」로 합쳤다 */}
          <Group what="attack" title="공격" keys={['ortg', 'ppg', 'efg', 'astRatio', 'fbpg', 'topg', 'orpg']} teams={teams} metrics={metrics} />
          <Group what="defense" title="수비" keys={['drtg', 'oppg', 'spg', 'bpg', 'drpg']} teams={teams} metrics={metrics} />
          <div className="lg:col-span-2"><ShotGroup teams={teams} shots={shots} /></div>
        </div>
      </Block></SeenMark>
    </div>
  )
}

function Block({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="space-y-16px" aria-label={title}>
      <div className="flex flex-wrap items-baseline gap-x-8px break-keep">
        <h3 className="font-black text-xl" style={{ color: 'var(--mm-ink)' }}>{title}</h3>
        {sub && <span className="text-xs font-semibold" style={{ color: 'var(--mm-muted)' }}>{sub}</span>}
      </div>
      {children}
    </section>
  )
}

function Standings({ teams, metrics, games }: { teams: BoardTeam[]; metrics: Map<string, Partial<Record<MetricKey, number>>>; games: BoardGame[] }) {
  const streaks = useMemo(() => {
    const list = games.map(g => ({ date: g.date, slot: g.slot, home: g.home, away: g.away, home_score: g.hs, away_score: g.as }))
    return new Map(teams.map(t => [t.key, summarizeStreaks(teamMarks(list, t.key))]))
  }, [teams, games])
  return (
    <ol className="grid gap-8px" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
      {teams.map((t, i) => {
        const played = t.w + t.d + t.l
        const s = streaks.get(t.key)
        return (
          <li key={t.key} className="px-16px py-8px break-keep" style={card}>
            {/* 좁으면(전체 시즌 5팀) 승·패·무가 다음 줄로 내려간다 — 이름 위에 숫자가 겹쳤다(2026-11-14) */}
            <div className="flex flex-wrap items-center gap-x-8px gap-y-4px">
              <span className="font-jersey font-black text-2xl w-6 tabular-nums" style={{ color: i === 0 ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>{i + 1}</span>
              <span className="flex-1 shrink-0">
                <span className="block font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{t.name}</span>
                <span className="block text-xs font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
                  승률 {played ? `${(t.w / played * 100).toFixed(0)}%` : '—'}
                </span>
              </span>
              {/* 승·패·무가 주인공(2026-11-14 운영진) — 승률은 이름 아래 작게 */}
              <span className="ml-auto flex items-baseline gap-8px tabular-nums whitespace-nowrap">
                <span className="font-jersey font-black text-2xl" style={{ color: 'var(--mm-positive)' }}>{t.w}<span className="text-xs font-bold ml-4px">승</span></span>
                <span className="font-jersey font-black text-2xl" style={{ color: 'var(--mm-negative)' }}>{t.l}<span className="text-xs font-bold ml-4px">패</span></span>
                {t.d > 0 && <span className="font-jersey font-black text-2xl" style={{ color: 'var(--mm-muted)' }}>{t.d}<span className="text-xs font-bold ml-4px">무</span></span>}
              </span>
            </div>
            {s && s.marks.length > 0 && (
              <p className="mt-8px text-[12px] font-semibold tabular-nums" style={{ color: 'var(--mm-muted)' }}>
                최다 {s.longestWin}연승 · 최다 {s.longestLoss}연패
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** 상대 우위 — 대진마다 한 줄: 양 끝 팀 이름, 가운데 막대(승 비율만큼 그 팀 색), 우위 팀 굵게 */
function Matchups({ teams, games }: { teams: BoardTeam[]; games: BoardGame[] }) {
  const rows = useMemo(() => {
    const out: { a: BoardTeam; b: BoardTeam; aw: number; bw: number; d: number }[] = []
    for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) {
      const a = teams[i], b = teams[j]
      let aw = 0, bw = 0, d = 0
      for (const g of games) {
        const ah = g.home === a.key && g.away === b.key, bh = g.home === b.key && g.away === a.key
        if (!ah && !bh) continue
        const af = ah ? g.hs : g.as, bf = ah ? g.as : g.hs
        if (af > bf) aw++; else if (bf > af) bw++; else d++
      }
      if (aw + bw + d > 0) out.push({ a, b, aw, bw, d })
    }
    return out
  }, [teams, games])
  if (rows.length === 0) return null
  return (
    <div className="p-16px space-y-16px" style={card}>
      <p className="text-sm font-black" style={{ color: 'var(--mm-ink)' }}>상대 전적</p>
      {rows.map(({ a, b, aw, bw, d }) => {
        const n = aw + bw + d
        const lead = aw > bw ? a : bw > aw ? b : null
        return (
          <div key={`${a.key}|${b.key}`} className="break-keep">
            {/* 양 끝 = 팀 이름 + 승수 한 덩어리, 「OO 우위 · N무」는 막대 아래 가운데(2026-12-15 — 폰 360 에서 세 덩어리가 제각각 두 줄로 꺾였다) */}
            <div className="flex items-center justify-between gap-8px text-sm">
              <span className="inline-flex items-center gap-8px font-black whitespace-nowrap" style={{ color: lead === a ? 'var(--mm-ink)' : 'var(--mm-muted)' }}><Dot color={a.color} />{a.name} {aw}승</span>
              <span className="inline-flex items-center gap-8px font-black whitespace-nowrap" style={{ color: lead === b ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>{bw}승 {b.name}<Dot color={b.color} /></span>
            </div>
            <div className="mt-8px flex h-3 rounded-full overflow-hidden" style={{ background: 'var(--mm-panel-alt)' }}>
              <span style={{ width: `${aw / n * 100}%`, background: a.color, boxShadow: swatchEdge(a.color), opacity: lead === b ? 0.45 : 1 }} />
              {/* 무승부 = 옅은 회색 빗금(2026-11-14 — 비어 있어 다크 모드에서 안 보였다 · 흰 팀과 겹치지 않게 빗금) */}
              <span title={`${d}무`} style={{ width: `${d / n * 100}%`, background: 'repeating-linear-gradient(135deg, var(--mm-rule) 0 3px, var(--mm-muted) 3px 6px)' }} />
              <span style={{ width: `${bw / n * 100}%`, background: b.color, boxShadow: swatchEdge(b.color), opacity: lead === a ? 0.45 : 1 }} />
            </div>
            <p className="mt-4px text-center text-xs font-bold" style={{ color: 'var(--mm-muted)' }}><span className="whitespace-nowrap">{lead ? `${lead.name} 우위` : '팽팽'}</span>{d ? <>{' '}<span className="whitespace-nowrap">· {d}무</span></> : null}</p>
          </div>
        )
      })}
    </div>
  )
}

/** 첫 지표만 먼저, 나머지는 「더 보기」(2026-11-14 운영진) */
function Group({ what, title, keys, teams, metrics }: { what: string; title: string; keys: MetricKey[]; teams: BoardTeam[]; metrics: Map<string, Partial<Record<MetricKey, number>>> }) {
  const [open, setOpen] = useState(false)
  const shown = open ? keys : keys.slice(0, 1)
  return (
    <div className="p-16px space-y-16px self-start" style={card}>
      <p className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>{title}</p>
      {shown.map(k => <MetricBars key={k} m={METRIC[k]} teams={teams} metrics={metrics} />)}
      {keys.length > 1 && (
        <button type="button" onClick={() => { if (!open) track('teams_click', { what: `more_${what}` }); setOpen(o => !o) }} aria-expanded={open}
          className="mm-press w-full min-h-11 text-xs font-bold cursor-pointer break-keep"
          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', color: 'var(--mm-ink-soft)' }}>
          {open ? '접기' : `더 보기 · 지표 ${keys.length - 1}개`}
        </button>
      )}
    </div>
  )
}

function MetricBars({ m, teams, metrics }: { m: MetricDef; teams: BoardTeam[]; metrics: Map<string, Partial<Record<MetricKey, number>>> }) {
  const ranked = rankTeams(teams, metrics, m)
  const max = Math.max(...ranked.map(r => r.v ?? 0), 0) || 1
  return (
    <div className="break-keep">
      <p className="text-xs font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
        {m.label} <span className="font-semibold" style={{ color: 'var(--mm-muted)' }}>· {m.hint}</span>
      </p>
      <ol className="mt-4px space-y-4px">
        {ranked.map(r => (
          <li key={r.team.key} className="flex items-center gap-8px">
            <RankNum rank={r.rank} />
            <span className="w-16 sm:w-20 shrink-0 text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>{r.team.name}</span>
            <span className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--mm-panel-alt)' }}>
              <span className="block h-full rounded-full" style={{ width: `${(r.v ?? 0) / max * 100}%`, background: r.team.color, boxShadow: swatchEdge(r.team.color) }} />
            </span>
            <span className="w-14 text-right text-sm font-black tabular-nums whitespace-nowrap" style={{ color: r.rank === 1 ? 'var(--mm-ink)' : 'var(--mm-ink-soft)' }}>{r.v == null ? '—' : m.fmt(r.v)}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** 슛 유형 — 팀마다 시도 비중 쌓은 막대 + 유형별 성공률 순위 */
function ShotGroup({ teams, shots }: { teams: BoardTeam[]; shots: ShotMix | null }) {
  const rows = teams.map(t => {
    const list = shots?.[t.key] ?? []
    const by = new Map(SHOTS.map(s => [s.type, { fga: 0, fgm: 0 }]))
    for (const r of list) { const c = by.get(r.type); if (c) { c.fga += r.fga; c.fgm += r.fgm } }
    const total = [...by.values()].reduce((s, c) => s + c.fga, 0)
    return { team: t, by, total }
  })
  return (
    <div className="p-16px space-y-16px" style={card}>
      <p className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>슛 유형</p>
      {shots === null ? <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>불러오는 중</p> : (<>
        {/* 팀마다 원형 차트 하나(2026-11-14 운영진 — 쌓은 막대 대신) */}
        <div>
          <p className="text-xs font-bold mb-4px" style={{ color: 'var(--mm-ink-soft)' }}>시도 비중</p>
          <div className="grid gap-8px" style={{ gridTemplateColumns: `repeat(${Math.min(rows.length, 3)}, minmax(0, 1fr))` }}>
            {rows.map(({ team, by, total }) => {
              const data = SHOTS.map(sh => ({ name: sh.label, value: by.get(sh.type)!.fga, color: sh.color })).filter(d => d.value > 0)
              return (
                <div key={team.key} className="text-center">
                  <div className="flex justify-center h-28">
                    {total > 0 && (
                        <PieChart width={112} height={112}>
                          <Pie data={data} dataKey="value" innerRadius="52%" outerRadius="92%" stroke="var(--mm-panel)" strokeWidth={1.5} isAnimationActive={false}
                            label={({ percent, cx, cy, midAngle, innerRadius, outerRadius }) => {
                              const p = (percent ?? 0) * 100; if (p < 12) return null
                              const r = ((innerRadius as number) + (outerRadius as number)) / 2, rad = -(midAngle ?? 0) * Math.PI / 180
                              return <text x={(cx as number) + r * Math.cos(rad)} y={(cy as number) + r * Math.sin(rad)} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={900} fill="#111">{p.toFixed(0)}</text>
                            }} labelLine={false}>
                            {data.map(d => <Cell key={d.name} fill={d.color} />)}
                          </Pie>
                          <Tooltip formatter={(v, n) => [`${(Number(v) / total * 100).toFixed(0)}% · ${v}개`, n]} contentStyle={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 8, fontSize: 12 }} />
                        </PieChart>
                    )}
                  </div>
                  <p className="mt-4px text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>{team.name}</p>
                </div>
              )
            })}
          </div>
          <ul className="mt-8px flex flex-wrap gap-x-16px gap-y-4px text-[12px] font-bold" style={{ color: 'var(--mm-muted)' }}>
            {SHOTS.map(sh => <li key={sh.type} className="inline-flex items-center gap-4px"><span aria-hidden className="w-2.5 h-2.5 rounded-sm" style={{ background: sh.color }} />{sh.label}</li>)}
            <li>· 숫자 = 시도 중 %</li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-bold mb-4px" style={{ color: 'var(--mm-ink-soft)' }}>유형별 성공률 1위</p>
          <ul className="grid grid-cols-2 gap-8px">
            {SHOTS.map(s => {
              const best = rows
                .map(r => { const c = r.by.get(s.type)!; return { team: r.team, pct: c.fga >= 5 ? c.fgm / c.fga * 100 : null } })
                .filter(x => x.pct != null).sort((a, b) => b.pct! - a.pct!)[0]
              return (
                <li key={s.type} className="flex items-center gap-8px px-8px py-8px text-xs font-bold" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <span style={{ color: 'var(--mm-muted)' }}>{s.label}</span>
                  {best ? <><span style={{ color: 'var(--mm-ink)' }}>{best.team.name}</span><span className="ml-auto tabular-nums" style={{ color: 'var(--mm-ink)' }}>{best.pct!.toFixed(0)}%</span></> : <span className="ml-auto">—</span>}
                </li>
              )
            })}
          </ul>
        </div>
      </>)}
    </div>
  )
}

/** 승리 흐름(2026-11-14 운영진) — 경기일마다 **그날 하루의 승수**만(누적·승률 없음) */
function WinTrend({ teams, games }: { teams: BoardTeam[]; games: BoardGame[] }) {
  // 범례 팀을 누르면 그 팀만 진하게(다시 누르면 전체)
  const [focus, setFocus] = useState<string | null>(null)
  const data = useMemo(() => {
    const dates = [...new Set(games.map(g => g.date))].sort()
    const acc = new Map(teams.map(t => [t.key, { w: 0, n: 0 }]))
    return dates.map(d => {
      for (const a of acc.values()) { a.w = 0; a.n = 0 }
      for (const g of games) {
        if (g.date !== d) continue
        for (const [k, mine, opp] of [[g.home, g.hs, g.as], [g.away, g.as, g.hs]] as const) {
          const a = k ? acc.get(k) : undefined
          if (!a) continue
          a.n++; if (mine > opp) a.w++
        }
      }
      const row: Record<string, string | number | null> = { date: `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` }
      for (const t of teams) {
        const a = acc.get(t.key)!
        row[t.key] = a.n ? a.w : null
        row[`${t.key}__perfect`] = a.n > 0 && a.w === a.n ? 1 : 0   // 그날 전승 = 별
      }
      return row
    })
  }, [teams, games])
  if (data.length < 2) return null
  return (
    <div className="p-16px" style={card}>
      <p className="text-sm font-black mb-8px break-keep" style={{ color: 'var(--mm-ink)' }}>승리 흐름 <span className="text-xs font-semibold" style={{ color: 'var(--mm-muted)' }}>· 그날 승수 · ★ 전승</span></p>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="var(--mm-rule)" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--mm-muted)' }} tickLine={false} axisLine={{ stroke: 'var(--mm-rule)' }} />
            <YAxis allowDecimals={false} domain={[0, 'dataMax']} tick={{ fontSize: 11, fill: 'var(--mm-muted)' }} tickLine={false} axisLine={false} unit="승" width={44} />
            {/* 말풍선은 글자를 진한 색으로 · 팀 색은 점으로만(2026-12-03 — 흰색·노랑 팀 이름이 바탕에 묻혔다).
                테두리 선과 팀 선이 같은 칸을 써 같은 팀이 두 번 나오던 것도 한 번만 */}
            <Tooltip content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              const seen = new Set<string>()
              const rows = payload.filter(p => { const k = String(p.dataKey); if (seen.has(k) || p.value == null) return false; seen.add(k); return true })
              return (
                <div className="px-16px py-8px text-[12px]" style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 8, boxShadow: 'var(--mm-shadow-sm)' }}>
                  <p className="font-bold mb-4px" style={{ color: 'var(--mm-muted)' }}>{label}</p>
                  {rows.map(p => {
                    const t = teams.find(x => x.key === p.dataKey)
                    return (
                      <p key={String(p.dataKey)} className="flex items-center gap-8px font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                        <span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: t?.color ?? 'var(--mm-muted)', boxShadow: swatchEdge(t?.color ?? '#888') }} />
                        {t?.name ?? String(p.dataKey)} <span className="tabular-nums">{String(p.value)}승</span>
                      </p>
                    )
                  })}
                </div>
              )
            }} />
            {/* 밑에 얇은 진한 테두리 선을 깔아 흰색 팀 선도 보이게(팀 색 면 규칙과 같은 생각) */}
            {teams.map(t => (
              <Line key={`edge-${t.key}`} type="linear" dataKey={t.key} stroke="var(--mm-ink)" strokeOpacity={focus && focus !== t.key ? 0.05 : 0.35} strokeWidth={4.5}
                dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} legendType="none" tooltipType="none" />
            ))}
            {teams.map(t => (
              <Line key={t.key} type="linear" dataKey={t.key} name={t.name} stroke={t.color} strokeWidth={focus === t.key ? 3.5 : 2.5}
                strokeOpacity={focus && focus !== t.key ? 0.15 : 1}
                dot={(p: { cx?: number; cy?: number; payload?: Record<string, unknown>; index?: number }) => {
                  const dim = focus && focus !== t.key ? 0.15 : 1
                  if (p.cx == null || p.cy == null || p.payload?.[t.key] == null) return <g key={`${t.key}-${p.index}`} />
                  if (p.payload[`${t.key}__perfect`]) {
                    const r = 7, pts = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; return `${p.cx! + rr * Math.cos(a)},${p.cy! + rr * Math.sin(a)}` }).join(' ')
                    return <polygon key={`${t.key}-${p.index}`} points={pts} fill={t.color} stroke="var(--mm-ink)" strokeWidth={1} opacity={dim} />
                  }
                  return <circle key={`${t.key}-${p.index}`} cx={p.cx} cy={p.cy} r={3.5} fill={t.color} stroke="var(--mm-ink)" strokeOpacity={0.5} opacity={dim} />
                }}
                connectNulls={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-4px flex flex-wrap gap-x-16px gap-y-4px text-xs font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
        {teams.map(t => (
          <li key={t.key}>
            <button type="button" onClick={() => { if (focus !== t.key) track('teams_click', { what: 'trend_team' }); setFocus(f => f === t.key ? null : t.key) }} aria-pressed={focus === t.key}
              className="mm-press inline-flex items-center gap-1.5 min-h-11 px-2 cursor-pointer"
              style={{ borderRadius: 'var(--mm-radius-chip)', border: `1px solid ${focus === t.key ? 'var(--mm-ink)' : 'transparent'}`, opacity: focus && focus !== t.key ? 0.45 : 1 }}>
              <Dot color={t.color} size={8} />{t.name}
            </button>
          </li>
        ))}
        <li className="self-center font-semibold" style={{ color: 'var(--mm-muted)' }}>팀 클릭 시 그 팀만</li>
      </ul>
    </div>
  )
}
