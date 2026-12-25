'use client'
// 파란날개 시즌 스탯 = 미라클 리그 리더보드와 같은 구성(2026-12-19 사용자 지시).
//   제목 카드 + 접힌 「필터」(대회 · 경기당 평균/누적 · 순위 범위) → 「전체 스탯」 표.
//   폰 = 이름 고정 + 옆으로 밀기 표 · PC = 한 화면 표(mm-fit) + 팀 평균 줄 · 순위 = 금·은·동 동그라미.
//   리그에만 있는 것(팀 필터·소속 열·유니폼 색 테두리·속공 득점)은 넣지 않았다.
//   리그와 달리 평균 단위는 「경기」다(리그는 하루). 아래 합작 듀오 TOP 5 는 파란날개에만 있던 칸이라 그대로 둔다.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { ChevronDown, ChevronUp, ChevronsRight, SlidersHorizontal, TrendingUp, ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react'
import { useTeam } from '@/contexts/TeamContext'
import type { Tournament } from '@/types/database'
import SectionCard from '@/components/league/ui/SectionCard'
import SectionHeader from '@/components/league/ui/SectionHeader'
import EmptyState from '@/components/league/ui/EmptyState'
import Avatar from '@/components/league/ui/Avatar'
import Fold from '@/components/league/ui/Fold'
import SlideMark from '@/components/league/ui/SlideMark'
import { NamePicker } from '@/components/league/ui/SegBoard'
import { ShotBreakdown, type TotalLine } from '@/components/league/boxscore/statTable'
import { COURT_GROUPS, courtGroupOf, positionLabelOf, type CourtGroupCode } from '@/lib/league/positionGroup'
import {
  STATS_MIN_ROUND_RATIO, splitEligible, leagueMinRounds, isPctStatKey, meetsAttemptMin,
  MIN_ATTEMPTS_PER_DAY, PCT_ATTEMPT_RULE, type PctStatKey,
} from '@/lib/stats/eligibility'
import { tournamentShortName } from '@/lib/tournament/shortName'
import { Pager } from '@/components/league/wallet/walletParts'

const PlayerDetailModal = dynamic(() => import('@/components/roster/PlayerDetailModal'), { ssr: false })

// 합작 듀오 카드용 프로필 사진 — 3:4 비율 · 검정 테두리 · 음수 마진 겹침(깊이감)
// (모듈 최상단 정의: 페이지 함수 안에 두면 리렌더마다 unmount 된다)
function DuoPhoto({ url, name, number, overlap = false }: {
  url?: string | null; name: string; number: string; overlap?: boolean
}) {
  return (
    <div
      className="overflow-hidden relative shrink-0"
      style={{
        width: 'clamp(58px, 15vw, 96px)',
        aspectRatio: '3 / 4',
        border: '2px solid #000',
        background: '#0f172a',
        // 컨테이너(rounded-xl)보다 타이트한 radius — 안쪽 요소일수록 좁게
        borderRadius: '6px',
        // 순수 검정 대신 배경 색조(slate-950)로 틴트한 그림자
        boxShadow: '3px 3px 0 rgba(2, 6, 23, 0.65)',
        marginLeft: overlap ? 'clamp(-20px, -5vw, -13px)' : undefined,
        zIndex: overlap ? 1 : 0,
      }}
    >
      {url ? (
        <Image src={url} alt={name} fill sizes="(max-width: 640px) 15vw, 96px" className="object-cover object-top" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-sm font-black text-gray-500" aria-label={name}>
          {number}
        </div>
      )}
    </div>
  )
}

// 순위 뱃지 색 — 이모지 메달 대신 숫자 칩 (UI 아이콘에 이모지 사용 금지 규칙)
const RANK_STYLE: Record<number, React.CSSProperties> = {
  0: { background: '#f59e0b', color: '#000' },   // 금
  1: { background: '#cbd5e1', color: '#000' },   // 은
  2: { background: '#b45309', color: '#fff' },   // 동
}
const RANK_DEFAULT: React.CSSProperties = { background: '#1f2937', color: '#9ca3af' }

interface AssistPlayer { id: string; name: string; number: string; photo_url?: string | null }
interface ScorerStat {
  playerId: string; playerName: string; playerNumber: string
  totalFgm: number; assistedFgm: number; assistedPts: number; unassistedPts: number
  assistedRatio: number; byType: Record<string, number>; unassistedByType: Record<string, number>
}
interface AssistData {
  players: AssistPlayer[]
  matrix: Record<string, Record<string, number>>
  topPairs: { assister: AssistPlayer; scorer: AssistPlayer; count: number }[]
  scorerStats: ScorerStat[]
  shotTypeBreakdown: Record<string, number>
  shotLabels: Record<string, string>
}

// 표 한 줄 — API(/api/stats/season) 선수 줄을 리더보드 칸 이름으로 옮긴 것
interface Row {
  player_id: string; name: string; number: string; position: string | null; photo_url: string | null
  gp: number
  pts: number; reb: number; oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number
  fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number
  fg_pct: number; fg3_pct: number; ft_pct: number
  ppg: number; rpg: number; apg: number; spg: number; bpg: number; topg: number
  dd2: number; td3: number
  lu_m: number; lu_a: number; ds_m: number; ds_a: number; md_m: number; md_a: number
}

type ViewMode = 'avg' | 'total'
type SortKey = 'gp' | 'ppg' | 'rpg' | 'apg' | 'spg' | 'bpg' | 'topg' | 'fg_pct' | 'fg3_pct' | 'ft_pct'
  | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov' | 'fgm' | 'fg3m' | 'ftm' | 'dd2' | 'td3'
type Col = { key: SortKey; label: string }

const AVG_COLS: Col[] = [
  { key: 'gp', label: '경기' }, { key: 'ppg', label: '득점' }, { key: 'rpg', label: '리바' }, { key: 'apg', label: '어시' },
  { key: 'spg', label: '스틸' }, { key: 'bpg', label: '블록' },
  { key: 'fg_pct', label: '야투율' }, { key: 'fg3_pct', label: '3점률' }, { key: 'ft_pct', label: '자유투율' },
  { key: 'topg', label: '턴오버' }, { key: 'dd2', label: '더블 더블' }, { key: 'td3', label: '트리플 더블' },
]
const TOTAL_COLS: Col[] = [
  { key: 'gp', label: '경기' }, { key: 'pts', label: '득점' }, { key: 'reb', label: '리바' }, { key: 'ast', label: '어시' },
  { key: 'stl', label: '스틸' }, { key: 'blk', label: '블록' },
  { key: 'fgm', label: '야투' }, { key: 'fg3m', label: '3점' }, { key: 'ftm', label: '자유투' },
  { key: 'tov', label: '턴오버' }, { key: 'dd2', label: '더블 더블' }, { key: 'td3', label: '트리플 더블' },
]
const AVG_TO_TOTAL: Partial<Record<SortKey, SortKey>> = {
  ppg: 'pts', rpg: 'reb', apg: 'ast', spg: 'stl', bpg: 'blk', topg: 'tov', fg_pct: 'fgm', fg3_pct: 'fg3m', ft_pct: 'ftm',
}
const TOTAL_TO_AVG: Partial<Record<SortKey, SortKey>> = Object.fromEntries(Object.entries(AVG_TO_TOTAL).map(([a, t]) => [t, a]))
const LOW_BETTER = new Set<SortKey>(['topg', 'tov'])
const INITIAL_VISIBLE = 12
const REVEAL_STEP = 12

const r1 = (v: number) => Math.round(v * 10) / 10
const fmt1 = (v: number) => (Number.isFinite(v) ? v : 0).toFixed(1)

function toRow(p: Record<string, unknown>): Row {
  const n = (k: string) => Number(p[k]) || 0
  const gp = n('games_played')
  const per = (k: string) => (gp > 0 ? r1(n(k) / gp) : 0)
  return {
    player_id: String(p.player_id), name: String(p.player_name ?? ''), number: String(p.player_number ?? ''),
    position: (p.position as string | null) ?? null, photo_url: (p.photo_url as string | null) ?? null,
    gp,
    pts: n('pts'), reb: n('reb'), oreb: n('oreb'), dreb: n('dreb'), ast: n('ast'), stl: n('stl'), blk: n('blk'), tov: n('tov'),
    fgm: n('fgm'), fga: n('fga'), fg3m: n('fg3m'), fg3a: n('fg3a'), ftm: n('ftm'), fta: n('fta'),
    fg_pct: n('fg_pct'), fg3_pct: n('fg3_pct'), ft_pct: n('ft_pct'),
    ppg: per('pts'), rpg: per('reb'), apg: per('ast'), spg: per('stl'), bpg: per('blk'), topg: per('tov'),
    dd2: n('dd2'), td3: n('td3'),
    lu_m: n('lu_m'), lu_a: n('lu_a'), ds_m: n('ds_m'), ds_a: n('ds_a'), md_m: n('md_m'), md_a: n('md_a'),
  }
}

// 순위 동그라미 — 1·2·3위 = 금·은·동(리그 리더보드와 같은 색), 4위부터 숫자만
function rankTier(rank: number | null): { color: string; bg: string; border: string } {
  if (rank === 1) return { color: 'var(--mm-ink)', bg: 'var(--mm-yellow)', border: '1px solid color-mix(in srgb, var(--mm-yellow) 70%, var(--mm-ink))' }
  if (rank === 2) return { color: 'var(--mm-ink)', bg: '#D5DAE1', border: '1px solid #AEB5BF' }
  if (rank === 3) return { color: 'var(--mm-ink)', bg: '#E4B48C', border: '1px solid #C48E63' }
  if (rank == null) return { color: 'var(--mm-muted)', bg: 'transparent', border: 'none' }
  return { color: 'var(--mm-ink-soft)', bg: 'transparent', border: 'none' }
}

function ariaSort(active: boolean, dir: 'asc' | 'desc'): 'ascending' | 'descending' | 'none' {
  return active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'
}

// 성공률 정렬 때 표 위 안내 — 리그는 「하루 평균」, 파란날개는 「경기당 평균」
function attemptCaption(k: PctStatKey): string {
  const rule = PCT_ATTEMPT_RULE[k]
  const per = MIN_ATTEMPTS_PER_DAY[rule.bucket]
  return `${rule.name}은 경기당 ${rule.attemptName} ${per}개 이상 시도한 선수만 순위`
}

export default function StatsPage() {
  const team = useTeam()
  const [tournaments, setTournaments] = useState<Tournament[]>([])
  const [selectedTId, setSelectedTId] = useState('all')
  const [rows, setRows] = useState<Row[]>([])
  const [totalGames, setTotalGames] = useState(0)
  const [loading, setLoading] = useState(true)
  const [playerModal, setPlayerModal] = useState<string | null>(null)
  const [assistData, setAssistData] = useState<AssistData | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('avg')
  const [sortKey, setSortKey] = useState<SortKey>('ppg')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [rankScope, setRankScope] = useState<'all' | CourtGroupCode>('all')
  const [filterOpen, setFilterOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE)
  const [showAll, setShowAll] = useState(false)
  const [rebOpen, setRebOpen] = useState(false)
  const [shotOpen, setShotOpen] = useState(false)
  const [phoneW, setPhoneW] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const goodDir = (k: SortKey): 'asc' | 'desc' => (LOW_BETTER.has(k) ? 'asc' : 'desc')

  useEffect(() => { fetch(`/api/tournaments?team=${team}`).then(r => r.json()).then(d => setTournaments(Array.isArray(d) ? d : [])).catch(() => {}) }, [team])
  useEffect(() => {
    const tParam = selectedTId !== 'all' ? `&tournamentId=${selectedTId}` : ''
    fetch(`/api/stats/assists?team=${team}${tParam}`).then(r => r.json()).then(setAssistData).catch(() => {})
  }, [selectedTId, team])
  useEffect(() => {
    const tParam = selectedTId !== 'all' ? `&tournamentId=${selectedTId}` : ''
    let off = false
    setLoading(true)
    fetch(`/api/stats/season?team=${team}${tParam}`).then(r => r.json()).then(d => {
      if (off) return
      setRows(((d.players ?? []) as Record<string, unknown>[]).map(toRow))
      setTotalGames(Number(d.total_games) || 0)
      setLoading(false)
    }).catch(() => { if (!off) { setRows([]); setLoading(false) } })
    return () => { off = true }
  }, [selectedTId, team])
  // 조건을 바꾸면 펼쳐 둔 인원을 처음으로
  useEffect(() => { setVisibleCount(INITIAL_VISIBLE) }, [sortKey, sortDir, viewMode, selectedTId, showAll, rankScope])

  function handleSort(key: SortKey) {
    if (key === sortKey) { setSortDir(d => (d === 'desc' ? 'asc' : 'desc')); return }
    setSortKey(key)
    setSortDir(goodDir(key))
  }

  // 순위 자격 — 리그와 같은 규칙(경기 30% 이상 출전 · 리그는 경기일 단위)
  const minGP = leagueMinRounds(totalGames, rows)
  const minPct = Math.round(STATS_MIN_ROUND_RATIO * 100)
  const hasPositions = rows.some(r => courtGroupOf(r.position) != null)
  const rankPlayers = useMemo(
    () => rows.filter(r => rankScope === 'all' || courtGroupOf(r.position) === rankScope),
    [rows, rankScope],
  )
  const { eligible, ineligible } = splitEligible(rankPlayers, minGP)
  const pctKey: PctStatKey | null = isPctStatKey(sortKey) ? sortKey : null
  const lowAttempts = (p: Row, k: PctStatKey | null) => k != null && !meetsAttemptMin(p, k)
  const pctKeyOf = (k: string): PctStatKey | null => (isPctStatKey(k) ? k : null)
  const filtered = (showAll ? [...eligible, ...ineligible] : eligible).sort((a, b) => {
    const la = lowAttempts(a, pctKey), lb = lowAttempts(b, pctKey)
    if (la !== lb) return la ? 1 : -1
    const diff = (a[sortKey] ?? 0) - (b[sortKey] ?? 0)
    return sortDir === 'desc' ? -diff : diff
  })
  // 순위 = 늘 좋은 순 기준(방향을 뒤집어 봐도 1위는 1위) · 시도 부족은 순위 없음
  const rankOf = new Map<string, number>()
  {
    const good = filtered.filter(p => !lowAttempts(p, pctKey))
    const ordered = sortDir === goodDir(sortKey) ? good : [...good].reverse()
    ordered.forEach((p, i) => rankOf.set(p.player_id, i + 1))
  }
  const visible = filtered.slice(0, visibleCount)
  const hiddenCount = Math.max(0, filtered.length - visibleCount)
  const COLS = viewMode === 'avg' ? AVG_COLS : TOTAL_COLS

  function cellVal(p: Row, key: SortKey): string {
    if (key === 'gp' || key === 'dd2' || key === 'td3') return String(p[key])
    if (key === 'fg_pct') return p.fga > 0 ? `${fmt1(p.fg_pct)}%` : '—'
    if (key === 'fg3_pct') return p.fg3a > 0 ? `${fmt1(p.fg3_pct)}%` : '—'
    if (key === 'ft_pct') return p.fta > 0 ? `${fmt1(p.ft_pct)}%` : '—'
    if (key === 'fgm') return `${p.fgm}/${p.fga}`
    if (key === 'fg3m') return `${p.fg3m}/${p.fg3a}`
    if (key === 'ftm') return `${p.ftm}/${p.fta}`
    if (viewMode === 'avg') return fmt1(p[key])
    return String(p[key])
  }
  function shotMadeAtt(p: Row, key: string): string {
    if (key === 'fg_pct' || key === 'fgm') return `${p.fgm}/${p.fga}`
    if (key === 'fg3_pct' || key === 'fg3m') return `${p.fg3m}/${p.fg3a}`
    return `${p.ftm}/${p.fta}`
  }
  function shotPct(p: Row, key: string): string {
    const [m, a] = key === 'fgm' ? [p.fgm, p.fga] : key === 'fg3m' ? [p.fg3m, p.fg3a] : [p.ftm, p.fta]
    return a > 0 ? `${fmt1((m / a) * 100)}%` : '—'
  }
  function rebSplit(p: Row): string[] {
    if (viewMode === 'total') return [`공 ${p.oreb}`, `수 ${p.dreb}`]
    const gp = p.gp > 0 ? p.gp : 1
    const o = r1(p.oreb / gp)
    return [`공 ${fmt1(o)}`, `수 ${fmt1(Math.max(0, r1(p.rpg - o)))}`]
  }
  function shotBox(p: Row) {
    const line = { lay_m: p.lu_m, lay_a: p.lu_a, post_m: p.ds_m, post_a: p.ds_a, mid_m: p.md_m, mid_a: p.md_a, fg3m: p.fg3m, fg3a: p.fg3a } as unknown as TotalLine
    return <ShotBreakdown r={line} />
  }
  const posLine = (p: Row) => [positionLabelOf(p.position), p.number ? `#${p.number}` : ''].filter(Boolean).join(' ')

  // ── 폰 = 이름 고정 + 옆으로 밀기 표(리그 리더보드와 같은 모양) ──
  function phoneTable(list: Row[]) {
    const shotKey = viewMode === 'avg' ? 'fg_pct' : 'fgm'
    const pair = (k: string) => k === 'fgm' || k === 'fg3m' || k === 'ftm'
    const pct = (k: string) => k === 'fg_pct' || k === 'fg3_pct' || k === 'ft_pct'
    const stick = 'sticky left-0 z-[1]'
    const cellMin = (label: string, k: string) => (pair(k) || pct(k) ? 'min-w-[3.8rem]' : label.length > 3 ? 'min-w-[3.6rem]' : 'min-w-[2.8rem]')
    return (
      <div className="px-8px pt-8px pb-8px space-y-8px">
        <p className="flex items-center gap-4px text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
          <ChevronsRight size={14} aria-hidden className="shrink-0" />
          <span>옆으로 밀기 · 지표명 누르면 정렬</span>
        </p>
        <div className="overflow-hidden" style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <div className="overflow-x-auto overscroll-x-contain" ref={el => { if (el && el.clientWidth !== phoneW) setPhoneW(el.clientWidth) }}>
            <table className="border-separate border-spacing-0 w-max min-w-full text-center" style={{ color: 'var(--mm-ink)' }}>
              <thead>
                <tr>
                  <th scope="col" className={`${stick} text-left pl-2 pr-1 py-1.5 text-[12px] font-bold`}
                    style={{ background: 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>순위 · 선수</th>
                  {COLS.map(c => {
                    const on = c.key === sortKey
                    return (
                      <th key={c.key} scope="col" aria-sort={on ? ariaSort(true, sortDir) : undefined}
                        className={`${cellMin(c.label, c.key)} px-0.5 text-[12px] font-bold`}
                        style={{ background: on ? 'var(--mm-yellow-soft)' : 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>
                        <button type="button" onClick={() => handleSort(c.key)}
                          className="w-full min-h-11 px-1 leading-tight break-keep cursor-pointer inline-flex items-center justify-center gap-0.5"
                          style={{ color: on ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>
                          {c.label}
                          {on && (sortDir === 'desc' ? <ChevronDown size={12} aria-hidden className="shrink-0" /> : <ChevronUp size={12} aria-hidden className="shrink-0" />)}
                        </button>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {list.map(p => {
                  const rank = lowAttempts(p, pctKey) ? null : (rankOf.get(p.player_id) ?? null)
                  const rt = rankTier(rank)
                  return (
                    <Fragment key={p.player_id}>
                      <tr>
                        <th scope="row" className={`${stick} text-left pl-1.5 pr-2 py-1`} style={{ background: 'var(--mm-panel)', borderBottom: '1px solid var(--mm-rule)' }}>
                          <span className="flex items-center gap-1.5 min-h-11">
                            <span className="t-num text-[12px] font-black size-6 shrink-0 inline-flex items-center justify-center rounded-full"
                              style={{ color: rt.color, background: rt.bg, border: rt.border }}>{rank ?? '–'}</span>
                            <button type="button" onClick={() => setPlayerModal(p.player_id)}
                              className="flex items-center gap-1.5 text-left cursor-pointer" aria-label={`${p.name} 선수 상세 보기`}>
                              <Avatar src={p.photo_url} name={p.name} size={24} decorative />
                              <span className="flex flex-col leading-tight">
                                <span className="pnd-name whitespace-nowrap text-sm font-bold">{p.name}</span>
                                {posLine(p) && <span className="whitespace-nowrap text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{posLine(p)}</span>}
                              </span>
                            </button>
                          </span>
                        </th>
                        {COLS.map(c => {
                          const on = c.key === sortKey
                          const lowC = lowAttempts(p, pctKeyOf(c.key))
                          const sub = pct(c.key) ? shotMadeAtt(p, c.key) : pair(c.key) ? shotPct(p, c.key) : undefined
                          const isShot = c.key === shotKey
                          const body = (
                            <span className="inline-flex flex-col items-center leading-tight">
                              <span className={`t-num whitespace-nowrap ${on ? 'text-base font-black' : 'text-sm font-semibold'} ${isShot ? 'underline decoration-dotted underline-offset-4' : ''}`}
                                style={{ color: lowC ? 'var(--mm-muted)' : 'var(--mm-ink)' }}>{cellVal(p, c.key)}</span>
                              {sub && <span className="t-num whitespace-nowrap text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{sub}</span>}
                            </span>
                          )
                          return (
                            <td key={c.key} className="px-1 py-1 align-middle"
                              style={{ borderBottom: '1px solid var(--mm-rule)', background: on ? 'var(--mm-yellow-soft)' : undefined }}>
                              {isShot ? (
                                <button type="button" onClick={() => setShotOpen(o => !o)} aria-expanded={shotOpen} data-no-press
                                  aria-label={`${p.name} 슛 종류 ${shotOpen ? '접기' : '보기'}`} className="min-h-11 w-full cursor-pointer">{body}</button>
                              ) : body}
                            </td>
                          )
                        })}
                      </tr>
                      {shotOpen && (
                        <tr>
                          <td colSpan={COLS.length + 1} className="p-0" style={{ borderBottom: '1px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
                            <div className="sticky left-0 px-8px py-8px" style={{ width: phoneW || undefined }}>{shotBox(p)}</div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )
  }

  // ── PC = 한 화면 표 ──
  const MID: React.CSSProperties = { verticalAlign: 'middle' }
  const ROW_PY = viewMode === 'avg' && !rebOpen ? 'py-[18px]' : 'py-[28px]'
  function pcRow(p: Row) {
    const rank = lowAttempts(p, pctKey) ? null : (rankOf.get(p.player_id) ?? null)
    const rt = rankTier(rank)
    return (
      <Fragment key={p.player_id}>
        <tr className="group transition-colors hover:bg-[color:var(--mm-panel-alt)]" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
          <td className="py-2 pl-2 pr-1 text-right" style={MID}>
            <span className="t-num text-base font-black inline-flex items-center justify-center rounded-full size-8"
              style={{ color: rt.color, background: rt.bg, border: rt.border }}>{rank ?? '–'}</span>
          </td>
          <th scope="row" className="px-2 py-2 text-left font-normal" style={MID}>
            <div className="flex items-center gap-8px min-w-0">
              <button type="button" onClick={() => setPlayerModal(p.player_id)} aria-label={`${p.name} 선수 상세 보기`} className="shrink-0 rounded-full cursor-pointer">
                <Avatar src={p.photo_url} name={p.name} size={48} decorative />
              </button>
              <div className="min-w-0">
                <button type="button" onClick={() => setPlayerModal(p.player_id)}
                  className="pnd-name font-bold cursor-pointer text-left block whitespace-nowrap"
                  style={{ color: 'var(--mm-ink)', fontSize: '16px', lineHeight: 1.2 }}>
                  {p.name}
                </button>
                {posLine(p) && <div className="text-[13px] font-medium mt-4px whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{posLine(p)}</div>}
              </div>
            </div>
          </th>
          {COLS.map(({ key }) => {
            const low = lowAttempts(p, pctKeyOf(key))
            const on = sortKey === key
            const num = `inline-block whitespace-nowrap tabular-nums leading-7 ${on ? 'text-base xl:text-lg font-black' : 'font-bold'}`
            const numStyle: React.CSSProperties = { color: low ? 'var(--mm-muted)' : on ? 'var(--mm-ink)' : 'var(--mm-ink-soft)', whiteSpace: 'nowrap' }
            const shotTotal = viewMode === 'total' && (key === 'fgm' || key === 'fg3m' || key === 'ftm')
            const subs: string[] = []
            if ((key === 'rpg' || key === 'reb') && rebOpen) subs.push(...rebSplit(p))
            if (viewMode === 'avg' && (key === 'fg_pct' || key === 'fg3_pct' || key === 'ft_pct')) subs.push(shotMadeAtt(p, key))
            if (shotTotal) subs.push(`시도 ${key === 'fgm' ? p.fga : key === 'fg3m' ? p.fg3a : p.fta}`, shotPct(p, key))
            const text = shotTotal ? String(p[key]) : cellVal(p, key)
            return (
              <td key={key} className={`${ROW_PY} text-center`} style={MID}>
                <span className="relative inline-block align-top">
                  {(key === 'fg_pct' || key === 'fgm') ? (
                    <button type="button" onClick={() => setShotOpen(o => !o)} aria-expanded={shotOpen}
                      className={`${num} cursor-pointer underline decoration-dotted underline-offset-4`} style={numStyle}>{text}</button>
                  ) : (key === 'rpg' || key === 'reb') ? (
                    <button type="button" onClick={() => setRebOpen(o => !o)} aria-expanded={rebOpen}
                      className={`${num} cursor-pointer underline decoration-dotted underline-offset-4`} style={numStyle}>{text}</button>
                  ) : <span className={num} style={numStyle}>{text}</span>}
                  {subs.length > 0 && (
                    <span className="absolute left-1/2 -translate-x-1/2 top-full -mt-0.5 flex flex-col items-center">
                      {subs.map((t, i) => (
                        <span key={i} className="block text-[12px] leading-[14px] font-semibold tabular-nums" style={{ color: 'var(--mm-muted)', whiteSpace: 'nowrap' }}>{t}</span>
                      ))}
                    </span>
                  )}
                </span>
              </td>
            )
          })}
        </tr>
        {shotOpen && (
          <tr style={{ borderBottom: '1px solid var(--mm-rule)' }}>
            <td colSpan={COLS.length + 2} className="px-3 pb-3 pt-1">
              <div className="max-w-md mx-auto">{shotBox(p)}</div>
            </td>
          </tr>
        )}
      </Fragment>
    )
  }
  // 표 맨 아래 = 순위 자격자 기준 팀 평균(누적이면 합계)
  function footCell(key: SortKey): string {
    const sum = (k: keyof Row) => eligible.reduce((s, p) => s + (Number(p[k]) || 0), 0)
    const n = eligible.length || 1
    const pctOf = (m: number, a: number) => (a > 0 ? `${fmt1((m / a) * 100)}%` : '—')
    if (key === 'fg_pct' || (viewMode === 'avg' && key === 'fgm')) return pctOf(sum('fgm'), sum('fga'))
    if (key === 'fg3_pct') return pctOf(sum('fg3m'), sum('fg3a'))
    if (key === 'ft_pct') return pctOf(sum('ftm'), sum('fta'))
    if (viewMode === 'avg') return fmt1(sum(key) / n)
    return String(sum(key))
  }

  // ── 필터 ──
  const panelWrap: React.CSSProperties = { background: 'var(--mm-rule)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }
  const panelBtn = (on: boolean): React.CSSProperties => on
    ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }
    : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)' }
  const switchBtnCls = 'min-h-11 px-1 text-sm font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)]'
  const scopeOpts: { v: 'all' | CourtGroupCode; label: string }[] = [{ v: 'all', label: '전체' }, ...COURT_GROUPS.map(g => ({ v: g.code, label: g.label }))]
  const tourSorted = tournaments  // 목록 API = 경기 날짜 최신순(위 최신 · 아래 가장 오래전)
  const tourLabel = (t: Tournament) => tournamentShortName(t.name, t.year)
  const tSel = tournaments.find(t => t.id === selectedTId)
  const filterSummary = [
    tSel ? tourLabel(tSel) : '전체 경기',
    `${COLS.find(c => c.key === sortKey)?.label ?? ''}순`,
    viewMode === 'avg' ? '경기당 평균' : '누적',
    ...(rankScope !== 'all' ? [scopeOpts.find(o => o.v === rankScope)?.label ?? ''] : []),
  ]

  return (
    <div className="space-y-24px break-keep">
      <SectionCard variant="standalone" className="space-y-16px">
        <h1 className="mm-page-title">시즌 스탯</h1>
        {/* 필터 = 평소 접힘(리그 리더보드와 같다) — 접힌 줄에 지금 고른 것을 보인다. 기본 = 득점순 */}
        <button type="button" onClick={() => setFilterOpen(o => !o)} aria-expanded={filterOpen}
          className="mm-press w-full min-h-11 px-3 flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <SlidersHorizontal size={16} aria-hidden className="shrink-0" style={{ color: 'var(--mm-ink)' }} />
          <span className="text-sm font-bold shrink-0" style={{ color: 'var(--mm-ink)' }}>필터</span>
          <span className="flex-1 min-w-0 text-xs font-semibold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
            {filterSummary.map((t, i) => <Fragment key={i}>{i > 0 ? ' · ' : ''}<span className="whitespace-nowrap">{t}</span></Fragment>)}
          </span>
          <ChevronDown size={18} aria-hidden className={`shrink-0 transition-transform duration-200 motion-reduce:transition-none ${filterOpen ? 'rotate-180' : ''}`} />
        </button>
        <Fold open={filterOpen} className="space-y-16px">
          <div className="space-y-8px">
            <p className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>대회</p>
            <NamePicker ariaLabel="대회" value={selectedTId}
              items={[{ key: 'all', label: '전체 경기' }, ...tourSorted.map(t => ({ key: t.id, label: tourLabel(t) }))]}
              onChange={k => setSelectedTId(k || 'all')} />
          </div>
          <div className={`grid gap-8px ${hasPositions ? 'sm:grid-cols-[2fr_3fr]' : ''} lg:max-w-2xl`}>
            <div role="group" aria-label="경기당 평균 또는 누적" className="mm-seg-full gap-px overflow-hidden mm-slide" style={panelWrap}>
              <SlideMark />
              {(['avg', 'total'] as ViewMode[]).map(m => (
                <button key={m} type="button" aria-pressed={viewMode === m}
                  onClick={() => {
                    if (m !== viewMode) {
                      const mapped = (m === 'total' ? AVG_TO_TOTAL : TOTAL_TO_AVG)[sortKey]
                      if (mapped) { setSortKey(mapped); setSortDir(goodDir(mapped)) }
                    }
                    setViewMode(m)
                  }}
                  className={switchBtnCls} style={panelBtn(viewMode === m)}>
                  {m === 'avg' ? '경기당 평균' : '누적'}
                </button>
              ))}
            </div>
            {hasPositions && (
              <div role="group" aria-label="순위 범위" className="mm-seg-full gap-px overflow-hidden mm-slide" style={panelWrap}>
                <SlideMark />
                {scopeOpts.map(o => (
                  <button key={o.v} type="button" aria-pressed={rankScope === o.v} onClick={() => setRankScope(o.v)}
                    className={switchBtnCls} style={panelBtn(rankScope === o.v)}>
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </Fold>
      </SectionCard>

      {loading ? (
        <SectionCard variant="standalone"><p className="py-10 text-center text-sm" style={{ color: 'var(--mm-muted)' }}>불러오는 중…</p></SectionCard>
      ) : rows.length === 0 ? (
        <EmptyState
          title="아직 경기 기록이 없어요"
          description={selectedTId !== 'all' ? '이 대회 기록 없음 · 전체 경기는 볼 수 있어요' : '경기 기록 탭에서 입력하면 저절로 쌓여요'}
          action={selectedTId !== 'all' ? (
            <button type="button" onClick={() => setSelectedTId('all')}
              className="mm-press inline-flex items-center justify-center px-4 min-h-11 text-sm font-bold cursor-pointer rounded-[var(--mm-radius-ctl)]"
              style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)' }}>
              전체 경기 보기
            </button>
          ) : undefined}
        />
      ) : (
        <div ref={listRef}>
          <SectionCard variant="standalone" pad="none">
            <div className="relative">
              {/* 폰 정렬 방향 — PC 는 표 머리를 다시 누른다 */}
              <button type="button" onClick={() => setSortDir(d => (d === 'desc' ? 'asc' : 'desc'))}
                aria-label={sortDir === 'desc' ? '정렬: 큰 값부터 · 눌러서 작은 값부터' : '정렬: 작은 값부터 · 눌러서 큰 값부터'}
                className="lg:hidden absolute top-0.5 right-2 z-[1] inline-flex items-center justify-center w-11 h-11 cursor-pointer rounded-[var(--mm-radius-ctl)]"
                style={{ color: 'var(--mm-ink)' }}>
                {sortDir === 'desc' ? <ArrowDownWideNarrow size={20} aria-hidden /> : <ArrowUpNarrowWide size={20} aria-hidden />}
              </button>
              <SectionHeader
                title="전체 스탯"
                icon={<TrendingUp size={18} />}
                className="[&>div:last-child]:w-full sm:[&>div:last-child]:w-auto"
                actions={
                  <span className="shrink-0 basis-full order-first sm:basis-auto sm:order-none text-xs font-medium tabular-nums" style={{ color: 'var(--mm-muted)' }}>
                    {`경기 ${minPct}% 이상 출전 시 순위 등재`}
                  </span>
                }
              />
            </div>
            {pctKey && (
              <div className="px-16px py-8px lg:px-24px" style={{ borderBottom: '1px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
                <p className="text-xs font-medium break-keep" style={{ color: 'var(--mm-muted)' }}>{attemptCaption(pctKey)}</p>
              </div>
            )}

            <div className="lg:hidden">{phoneTable(visible)}</div>

            <div className="hidden lg:block">
              <table className="mm-fit">
                <thead>
                  <tr style={{ background: 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>
                    <th scope="col" className="t-th text-right pl-2 pr-1 w-10" style={{ color: 'var(--mm-ink)' }}>#</th>
                    <th scope="col" className="t-th text-left px-2 w-[10.5rem]" style={{ color: 'var(--mm-ink)' }}>선수</th>
                    {COLS.map(({ key, label }) => {
                      const on = sortKey === key
                      return (
                        <th key={key} scope="col" aria-sort={ariaSort(on, sortDir)}
                          className={`t-th select-none ${key === 'gp' || key === 'dd2' || key === 'td3' ? 'w-12' : ''}`}
                          style={{ color: on ? 'var(--mm-panel)' : 'var(--mm-ink)', background: on ? 'var(--mm-ink)' : 'transparent' }}>
                          <button type="button" onClick={() => handleSort(key)}
                            className="inline-flex flex-wrap items-center justify-center w-full min-h-6 text-center break-keep cursor-pointer select-none bg-transparent border-0 p-0 [font:inherit] text-inherit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]">
                            <span className="break-keep">{label}</span>
                            {on && (sortDir === 'desc' ? <ChevronDown size={14} className="ml-4px shrink-0" aria-hidden /> : <ChevronUp size={14} className="ml-4px shrink-0" aria-hidden />)}
                          </button>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>{visible.map(pcRow)}</tbody>
                {eligible.length > 0 && (
                  <tfoot>
                    <tr style={{ borderTop: '2px solid var(--mm-ink)', background: 'var(--mm-panel-alt)' }}>
                      <td className="py-3 pl-2 pr-1"></td>
                      <td className="px-2 py-3" style={{ whiteSpace: 'nowrap' }}>
                        <span className="font-semibold text-base" style={{ color: 'var(--mm-ink)' }}>{viewMode === 'avg' ? '팀 평균' : '팀 총합'}</span>
                        <div className="text-sm font-medium mt-4px" style={{ color: 'var(--mm-muted)' }}>자격자 {eligible.length}명</div>
                      </td>
                      {COLS.map(({ key }) => (
                        <td key={key} className="t-td-key tabular-nums" style={{ whiteSpace: 'nowrap' }}>{footCell(key)}</td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {hiddenCount > 0 && (
              <div className="flex justify-center px-16px py-16px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
                <button type="button" onClick={() => setVisibleCount(c => c + REVEAL_STEP)}
                  className="mm-press inline-flex items-center justify-center gap-1.5 text-xs font-bold px-5 min-h-11 cursor-pointer rounded-[var(--mm-radius-ctl)]"
                  style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }}>
                  <ChevronDown size={14} aria-hidden />
                  더 보기 ({hiddenCount}명 남음)
                </button>
              </div>
            )}
            {(showAll || ineligible.length > 0) && (
              <div className="flex justify-center px-16px py-8px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
                <button type="button" onClick={() => setShowAll(v => !v)} aria-pressed={showAll}
                  className="inline-flex items-center min-h-11 px-2 text-xs font-bold underline underline-offset-4 cursor-pointer break-keep"
                  style={{ color: 'var(--mm-ink-soft)' }}>
                  {showAll ? '출전 적은 선수 숨기기' : `출전 적은 선수 ${ineligible.length}명 보기`}
                </button>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* 합작 듀오 TOP 5 — 어시스트 최다 연결 (두 선수 프로필 크게 겹쳐 표시) */}
      {assistData && assistData.topPairs.length > 0 && (
        <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px sm:p-24px">
          <div className="flex items-baseline justify-between mb-16px">
            <h2 className="text-lg font-semibold text-[var(--mm-ink)]">합작 듀오 TOP 5</h2>
            <span className="text-xs text-[var(--mm-muted)]">어시스트 → 득점 최다 연결</span>
          </div>

          {/* 모바일 2열 → 태블릿 3열 → 데스크톱 5열 (가로 스크롤 없음) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-8px sm:gap-16px">
            {assistData.topPairs.slice(0, 5).map((pair, i) => (
              <div
                key={`${pair.assister.id}-${pair.scorer.id}`}
                className="relative bg-[var(--mm-panel-alt)]/40 border border-[var(--mm-rule)] rounded-xl p-8px pt-16px flex flex-col items-center text-center"
              >
                {/* 순위 칩 */}
                <div
                  className="absolute top-2 left-2 z-10 w-6 h-6 rounded-md flex items-center justify-center text-xs font-black tabular-nums"
                  style={RANK_STYLE[i] ?? RANK_DEFAULT}
                  aria-label={`${i + 1}위`}
                >
                  {i + 1}
                </div>

                {/* 듀오 사진 — 겹쳐 배치 */}
                <div className="flex items-end justify-center mt-4px mb-16px">
                  <DuoPhoto url={pair.assister.photo_url} name={pair.assister.name} number={pair.assister.number} />
                  <DuoPhoto url={pair.scorer.photo_url} name={pair.scorer.name} number={pair.scorer.number} overlap />
                </div>

                {/* 어시스트 → 득점 */}
                <div className="w-full min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-[var(--mm-ink)] truncate">
                    <span className="text-[var(--mm-ink)]">#{pair.assister.number}</span> {pair.assister.name}
                  </div>
                  <div className="text-[var(--mm-muted)] text-[11px] leading-tight my-4px" aria-hidden>↓</div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--mm-ink)] truncate">
                    <span className="text-green-400">#{pair.scorer.number}</span> {pair.scorer.name}
                  </div>
                </div>

                {/* 합작 횟수 */}
                <div className="mt-16px pt-8px border-t border-[var(--mm-rule)]/50 w-full">
                  <span className="text-2xl font-black font-mono text-amber-400 tabular-nums">{pair.count}</span>
                  <span className="text-xs text-[var(--mm-muted)] ml-4px">회</span>
                </div>
              </div>
            ))}
          </div>

          {/* 전체 목록 — 평소 접힘(2026-12-22 사용자) · 6위부터 10쌍씩 쪽 번호 */}
          {assistData.topPairs.length > 5 && (
            <DuoFullList pairs={assistData.topPairs} onPlayer={setPlayerModal} />
          )}
        </div>
      )}

      {playerModal && (
        <PlayerDetailModal playerId={playerModal} onClose={() => setPlayerModal(null)} />
      )}
    </div>
  )
}

// 합작 듀오 전체 목록 — 접어 두고 펼치면 6위부터 한 줄씩(2026-12-22 사용자)
function DuoFullList({ pairs, onPlayer }: { pairs: AssistData['topPairs']; onPlayer: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const rest = pairs.slice(5)
  const SIZE = 10
  // 공동 순위 — 같은 횟수면 같은 순위(1·2·2·4)
  const rankOf = (i: number) => pairs.findIndex(p => p.count === pairs[i].count) + 1
  return (
    <div className="mt-16px pt-16px border-t border-[var(--mm-rule)]">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="mm-press flex w-full items-center justify-center gap-1 min-h-11 text-sm font-bold cursor-pointer"
        style={{ color: 'var(--mm-ink)' }}>
        <span className="whitespace-nowrap">{open ? '전체 목록 접기' : `전체 목록 보기 · ${pairs.length}쌍`}</span>
        <ChevronDown size={16} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <ol className="mt-8px divide-y" style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', borderColor: 'var(--mm-rule)' }}>
            {rest.slice(page * SIZE, page * SIZE + SIZE).map((p, j) => {
              const i = 5 + page * SIZE + j
              return (
                <li key={`${p.assister.id}-${p.scorer.id}`} className="flex items-center gap-2 px-3 min-h-11 py-1.5 text-sm" style={{ borderColor: 'var(--mm-rule)' }}>
                  <span className="w-7 shrink-0 text-center text-xs font-black tabular-nums" style={{ color: 'var(--mm-muted)' }}>{rankOf(i)}</span>
                  <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-4px break-keep">
                    <button type="button" onClick={() => onPlayer(p.assister.id)} className="pnd-name font-bold whitespace-nowrap cursor-pointer" style={{ color: 'var(--mm-ink)' }}>{p.assister.name}</button>
                    <span aria-label="에서" className="text-xs" style={{ color: 'var(--mm-muted)' }}>→</span>
                    <button type="button" onClick={() => onPlayer(p.scorer.id)} className="pnd-name font-bold whitespace-nowrap cursor-pointer" style={{ color: 'var(--mm-ink)' }}>{p.scorer.name}</button>
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-black tabular-nums" style={{ color: 'var(--mm-ink)' }}>
                    {p.count}<span className="ml-4px text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>회</span>
                  </span>
                </li>
              )
            })}
          </ol>
          <Pager page={page} total={rest.length} size={SIZE} onChange={setPage} />
          <p className="mt-4px text-[12px] text-center break-keep" style={{ color: 'var(--mm-muted)' }}>패스한 선수 → 득점한 선수</p>
        </>
      )}
    </div>
  )
}
