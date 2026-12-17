'use client'
import { teamChipName } from '@/lib/league/teamShortName'
import { useOpenPlayerCard } from '@/contexts/PlayerCardContext'
import { Fragment, useState, useEffect, useMemo, useRef, Suspense } from 'react'
import { ShotBreakdown, type TotalLine } from '@/components/league/boxscore/statTable'
import { useParams, useSearchParams } from 'next/navigation'
import { Trophy, TrendingUp, ChevronUp, ChevronDown, ChevronsRight, RotateCw, SlidersHorizontal, ArrowDownWideNarrow, ArrowUpNarrowWide, Check } from 'lucide-react'
import SlideMark from '@/components/league/ui/SlideMark'
import Fold from '@/components/league/ui/Fold'
import StatsSkeleton from '@/components/league/stats/StatsSkeleton'

// 선수 비교(PlayerCompareModal)·용어 시트(StatsGlossarySheet)·「슈팅」 모드는 2026-11-02 운영진 결정으로 뺐다
//   — 파일은 남아 있다(되돌리기: docs/renewal-rollback.md R6). 성공률 열은 기본 표에, TS%·2점률은 「고급」에.
import StatsGroupTabs from '@/components/league/StatsGroupTabs'
import SectionCard from '@/components/league/ui/SectionCard'
import SectionHeader from '@/components/league/ui/SectionHeader'
import Chip from '@/components/league/ui/Chip'
import EmptyState from '@/components/league/ui/EmptyState'
import Avatar from '@/components/league/ui/Avatar'
import { useLeagueQuarter } from '@/contexts/LeagueQuarterContext'
import { QuarterChips } from '@/components/league/QuarterChips'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { COURT_GROUPS as POSITION_GROUPS, courtGroupOf as positionGroupOf, positionLabelOf, type CourtGroupCode as PositionGroupCode } from '@/lib/league/positionGroup'
import type { PlayerStat } from '@/types/league'
import StatGate from '@/components/league/auth/StatGate'
import { tovPct } from '@/lib/stats/advanced'
import { UNIFORM_HEX } from '@/lib/league/teamColor'
import { splitEligible, leagueMinRounds, isPctStatKey, meetsAttemptMin, attemptRuleLabel, type PctStatKey } from '@/lib/stats/eligibility'

type ViewMode = 'avg' | 'total'

/** 서버가 미리 계산해 실어 보낸 「지금 분기」 스탯 (2026-10-27 — 서버 렌더 전환). 회원이 아니면 null → 종전처럼 브라우저가 받는다 */
export type StatsInitial = { quarterId: string; players: PlayerStat[]; totalRounds: number }

// 최소 출전 자격 — 해당 기간 내 열린 라운드의 30% 이상 참여 (2026-08-03 완화)
// 이전엔 "리그 최다 출전자의 2/3" 였는데, 개근자 1명 때문에 커트라인이 과하게 올라가
// 정상 참여자까지 리더보드에서 빠지는 문제가 있었다. 값은 eligibility.ts(용어 시트와 공유).

// 한 번에 보여줄 선수 행 수 — 나머지는 "더 보기" 로 점진 노출한다(schedule/page.tsx 와 같은 방식).
// 자격을 통과한 선수 전원(미라클 기준 25~35명)을 세로로 잇던 것을 자른다.
// 12 인 이유: rankTier() 가 1·2·3 위와 4~10 위(top 티어)까지만 색을 주고 11 위부터는 중립이다.
// 12 면 색이 붙은 구간(1~10)이 전부 들어오고 중립 행 2개가 뒤따라 "여기서 끝이 아니다" 가
// 눈으로 드러난다. 10 으로 자르면 티어 경계와 목록 끝이 겹쳐 전체가 10명인 것처럼 읽힌다.
const INITIAL_VISIBLE = 12
const REVEAL_STEP = 12
// 하루 평균 ↔ 누적 같은 뜻의 정렬 열(2026-11-08) — 보기를 바꿔도 정렬이 「득점 → 득점」으로 이어지게.
//   종전엔 누적으로 바꾸면 정렬이 하루 평균 열(ppg)에 남아, 고르기 칸은 「출전 순」, TOP 5 머리에는 「(ppg)」가 보였다.
const AVG_TO_TOTAL: Partial<Record<SortKey, SortKey>> = {
  ppg: 'pts', rpg: 'reb', apg: 'ast', spg: 'stl', bpg: 'blk', fg_pct: 'fgm', fg3_pct: 'fg3m', ft_pct: 'ftm',
  orp: 'oreb', drp: 'dreb', topg: 'tov', fbpg: 'fb_pts', fgapg: 'fga', fg3apg: 'fg3a',
}
const TOTAL_TO_AVG: Partial<Record<SortKey, SortKey>> = Object.fromEntries(Object.entries(AVG_TO_TOTAL).map(([a, t]) => [t, a]))
type SortKey = 'ppg'|'rpg'|'orp'|'drp'|'apg'|'spg'|'bpg'|'topg'|'fg_pct'|'fg3_pct'|'ft_pct'|'efg_pct'|'gp'|'pts'|'reb'|'oreb'|'dreb'|'ast'|'stl'|'blk'|'tov'|'fgm'|'fg3m'|'ftm'|'minutes_est'|'fbpg'|'fb_pts'|'tov_pct'|'dd2'|'td3'|'fgapg'|'fga'|'fg3apg'|'fg3a'

// 슛 분포 — 막대 없이 글자로만(2026-10-25 운영진: 막대가 화면을 복잡하게 만든다).
function IneligibleTag() {
  return <span className="ml-1 text-xs font-medium whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>· 자격 미달</span>
}
// 성공률 정렬에서 하루 평균 최소 시도(eligibility.ts MIN_ATTEMPTS_PER_DAY)를 못 채운 선수 — 표에는 두되 순위 없음
function LowAttemptTag() {
  return <span className="ml-1 text-xs font-medium whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>· 시도 부족</span>
}
// 「야투율은 하루 평균 야투 5개 이상 시도한 선수만 순위」 — 성공률로 정렬했을 때만 보인다
function AttemptRuleCaption({ k, className = '' }: { k: PctStatKey | null; className?: string }) {
  if (!k) return null
  return <p className={`text-xs font-medium ${className}`} style={{ color: 'var(--mm-muted)' }}>{attemptRuleLabel(k)}</p>
}

// 정렬 머리 — 표 머리칸(th) 안의 진짜 버튼. 용어 툴팁(ⓘ)은 2026-12-06 운영진 결정으로 뺐다 — 머리글은 이름만.
function ariaSort(active: boolean, dir: 'asc' | 'desc'): 'ascending' | 'descending' | 'none' {
  return active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'
}
function SortHeader({ label, active, dir, onSort }: { label: string; active: boolean; dir: 'asc' | 'desc'; onSort: () => void }) {
  return (
    <button
      type="button"
      onClick={onSort}
      className="inline-flex flex-wrap items-center justify-center w-full min-h-6 text-center break-keep cursor-pointer select-none bg-transparent border-0 p-0 [font:inherit] text-inherit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
      style={{ borderRadius: 4 }}
    >
      {/* 좁은 칸(1024 「3점 시도」)은 띄어쓰기에서만 두 줄로 — 칸 밖으로 넘치지 않게(2026-12-09) */}
      <span className="break-keep">{label}</span>
      {active
        ? (dir === 'desc' ? <ChevronDown size={14} className="ml-0.5 shrink-0" aria-hidden /> : <ChevronUp size={14} className="ml-0.5 shrink-0" aria-hidden />)
        : null /* 고르지 않은 열은 표시 없음(2026-12-03 — 머리글이 두 줄로 밀렸다) */}
    </button>
  )
}

// 순위 동그라미 — 1·2·3위 = 금·은·동 메달(채운 동그라미), 4위부터는 숫자만(2026-12-06 운영진 A안).
function rankTier(rank: number | null): { color: string; bg: string; border: string } {
  if (rank === 1) return { color: 'var(--mm-ink)', bg: 'var(--mm-yellow)', border: '1px solid color-mix(in srgb, var(--mm-yellow) 70%, var(--mm-ink))' }
  if (rank === 2) return { color: 'var(--mm-ink)', bg: '#D5DAE1', border: '1px solid #AEB5BF' }
  if (rank === 3) return { color: 'var(--mm-ink)', bg: '#E4B48C', border: '1px solid #C48E63' }
  if (rank == null) return { color: 'var(--mm-muted)', bg: 'transparent', border: 'none' }
  return { color: 'var(--mm-ink-soft)', bg: 'transparent', border: 'none' }
}

// 얼굴 — 그달 유니폼 색 테두리(2026-12-06 운영진 A안). 유니폼 색이 정해진 팀만(비정규·미지정은 테두리 없음).
//   흰 유니폼은 바탕에 묻혀 바깥에 가는 선을 하나 더 두른다.
const UNIFORM_SET = new Set(Object.values(UNIFORM_HEX).map(c => c.toLowerCase()))
function uniformOf(p: PlayerStat): string | null {
  const c = p.team_color?.toLowerCase()
  return c && UNIFORM_SET.has(c) ? c : null
}
function Face({ p, size }: { p: PlayerStat; size: 24 | 32 | 40 | 48 }) {
  const c = uniformOf(p)
  return (
    <span className="inline-flex shrink-0 rounded-full"
      style={c ? { padding: 2.5, background: c, boxShadow: c === UNIFORM_HEX.white ? '0 0 0 1px var(--mm-ink-soft)' : undefined } : { padding: 2.5 }}>
      <Avatar src={p.photo_url} name={p.name} size={size} decorative />
    </span>
  )
}

// ─── 모바일 선수 카드 (리뉴얼 3단계, 2026-10-12) ─────────────────────────
// 폰(<md)에서는 넓은 표 대신 카드 한 장에 한 사람. 정렬 지표를 크게, 보조 숫자 3~4개는 아래 한 줄에.
// (1위 대비 막대는 2026-10-25 운영진 결정으로 걷어냈다 — 막대 계산·범례도 2026-10-26 정리)
// 카드 전체가 선수 상세(퀵뷰) 열기. 안에 용어 툴팁 버튼이 있어 <button> 대신 role="button" div.
// 적을수록 좋은 지표 — 적은 순으로 줄 세운다
const LOW_BETTER = new Set<string>(['tov_pct', 'topg', 'tov'])
type CardItem = { key: string; label: string; value: string; active?: boolean; sub?: string; onTap?: () => void }

function MobileStatCard({
  rank, p, ineligible, lowAttempts = false, bigLabel, bigValue, bigSub, items, footer, onOpen, note, onBigTap, bigOpen,
}: {
  /** 큰 숫자를 누르면(야투율 — 슛 종류 펼치기) */
  onBigTap?: () => void
  bigOpen?: boolean
  /** 큰 숫자 아래 작은 줄(성공/시도 또는 성공률) */
  bigSub?: string
  /** null = 순위 없음(성공률 정렬에서 시도 부족 · 순위 기준 미달) */
  rank: number | null
  p: PlayerStat
  ineligible: boolean
  lowAttempts?: boolean
  bigLabel: string
  bigValue: string
  items: CardItem[]
  footer?: React.ReactNode
  onOpen: () => void
  /** 「· 자격 미달」 대신 보일 문구(예: 순위 기준까지 2일) */
  note?: string
}) {
  const rt = rankTier(rank)
  return (
    <div role="button" tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }}
      aria-label={`${rank != null ? `${rank}위` : '순위 없음'} ${p.name} — 선수 상세 보기`}
      className="w-full text-left px-3.5 py-3.5 cursor-pointer transition-colors hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
      style={{
        background: 'var(--mm-panel)',
        border: '1px solid var(--mm-rule)',
        borderRadius: 'var(--mm-radius-card)',
      }}>
      <div className="flex items-center gap-2.5">
        <span className="t-num text-sm font-black w-7 h-7 shrink-0 inline-flex items-center justify-center rounded-full"
          style={{ color: rt.color, background: rt.bg, border: rt.border }}>{rank ?? '–'}</span>
        <Face p={p} size={40} />
        <div className="flex-1 min-w-0">
          <div className="font-bold break-keep" style={{ color: 'var(--mm-ink)', fontSize: '16px', letterSpacing: '-0.005em', lineHeight: 1.2 }}>{p.name}</div>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1">
            {p.team_name && (
              <Chip size="sm"><span className="whitespace-nowrap">{p.team_name === '비정규' ? p.team_name : teamChipName(p.team_name)}</span></Chip>
            )}
            <span className="text-xs font-medium whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{p.gp}일 출전</span>
            {note ? <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>· {note}</span> : ineligible && <IneligibleTag />}
            {lowAttempts && <LowAttemptTag />}
          </div>
        </div>
        {/* 고른 종목 = 크게(노란 물감은 숫자 뒤 둥근 칸) */}
        <div className="text-right shrink-0 pl-1">
          {onBigTap ? (
            <button type="button" onClick={e => { e.stopPropagation(); onBigTap() }} aria-expanded={!!bigOpen} data-no-press
              aria-label={`${bigValue} — 슛 종류별 ${bigOpen ? '접기' : '펼치기'}`}
              className="inline-flex items-center rounded-lg px-2 py-1 font-jersey font-black tabular-nums leading-none whitespace-nowrap cursor-pointer underline decoration-dotted underline-offset-4 min-h-11"
              style={{ color: lowAttempts ? 'var(--mm-muted)' : 'var(--mm-ink)', fontSize: '26px', letterSpacing: '-0.015em'}}>{bigValue}</button>
          ) : (
          <div className="inline-block rounded-lg px-2 py-1 font-jersey font-black tabular-nums leading-none whitespace-nowrap"
            style={{ color: lowAttempts ? 'var(--mm-muted)' : 'var(--mm-ink)', fontSize: '26px', letterSpacing: '-0.015em'}}>{bigValue}</div>
          )}
          {bigSub && <div className="text-xs font-semibold tabular-nums whitespace-nowrap mt-1" style={{ color: 'var(--mm-muted)' }}>{bigSub}</div>}
          <div className="text-xs font-black mt-1 whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>{bigLabel}</div>
        </div>
      </div>
      {items.length > 0 && (
        // 한 줄에 4칸까지 — 숫자 칸 사이를 넉넉하게(2026-12-06 운영진)
        <div className="grid gap-x-2 gap-y-3 mt-3.5 pt-3" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 4)}, minmax(0, 1fr))`, borderTop: '1px solid var(--mm-rule)' }}>
          {items.map(it => {
            const numCls = 't-num text-[15px] font-black mt-1 inline-block self-start rounded-md px-1.5 py-0.5 whitespace-nowrap'
            const numStyle: React.CSSProperties = { color: 'var(--mm-ink)' }
            return (
              <div key={it.key} className="min-w-0 flex flex-col justify-start">
                <div className="text-xs font-medium leading-tight whitespace-nowrap" style={{ color: it.active ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>{it.label}</div>
                {it.onTap ? (
                  <button type="button" onClick={e => { e.stopPropagation(); it.onTap!() }} data-no-press
                    className={`${numCls} text-left underline decoration-dotted underline-offset-4 cursor-pointer`} style={numStyle}>{it.value}</button>
                ) : (
                  <div className={numCls} style={numStyle}>{it.value}</div>
                )}
                {/* 「공 x · 수 y」는 칸이 좁아 두 줄로(2026-12-04 — 한 줄이면 옆 어시스트 칸 글자와 겹쳤다) */}
                {it.sub && it.sub.split(' · ').map(part => (
                  <div key={part} className="text-[12px] font-semibold tabular-nums whitespace-nowrap leading-tight mt-0.5" style={{ color: 'var(--mm-muted)' }}>{part}</div>
                ))}
              </div>
            )
          })}
        </div>
      )}
      {footer}
    </div>
  )
}

function LeagueStatsPageInner({ initial }: { initial: StatsInitial | null }) {
  const params = useParams<{ orgSlug: string; leagueId: string }>()
  const { orgSlug, leagueId } = params
  // ?tab=seasonHigh 옛 링크(흡수 전 시즌하이 서브탭) 는 리더보드로 그대로 폴백된다 — 이 페이지는
  // ?tab 쿼리를 읽지 않으므로(자체 상태만으로 basic 진입) 자연히 폴백된다.
  // ?mode=awards(옛 어워즈 · 2026-10-14 삭제)는 이제 기본 표로 열린다.
  const searchParams = useSearchParams()

  // 페이지 간 분기 선택 공유 + 분기 목록의 단일 출처 (LeagueQuarterContext).
  //   목록·기본 분기(지금 분기) 판정은 컨텍스트가 한다 — 여기서 /quarters 를 다시 부르지 않는다.
  const { selectedQuarterId, setSelectedQuarterId, quarters, ready: quarterReady } = useLeagueQuarter()
  // 시작한 분기만(오늘 KST 기준 시작일이 지났거나 지금 분기) · 대회 분기 제외
  const startedQuarters = useMemo(() => {
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
    return quarters.filter(q => q.kind !== 'tournament' && (q.is_current || q.id === selectedQuarterId || !q.start_date || q.start_date <= today))
  }, [quarters, selectedQuarterId])
  const seasonYears = useMemo(() => [...new Set(startedQuarters.map(q => q.year))].sort((a, b) => b - a), [startedQuarters])
  const [seasonPick, setSeasonPick] = useState<number | null>(null)
  const selectedYear = quarters.find(q => q.id === selectedQuarterId)?.year
  const season = seasonPick ?? selectedYear ?? seasonYears[0] ?? new Date().getFullYear()
  const [rawPlayers, setPlayers] = useState<PlayerStat[]>(initial?.players ?? [])
  // 「소속」(2026-11-15 운영진) = 그 분기 정규 팀(이번 분기면 이 달 정규 먼저 — roster-cards 의 team), 없으면 「비정규」.
  //   기록은 어느 팀에서 뛰었든 합친 그대로다. 전체 기간이면 지금 분기 소속.
  const [affMap, setAffMap] = useState<Map<string, { name: string; color?: string | null } | null> | null>(null)
  useEffect(() => {
    if (!quarterReady) return
    // 소속만 받는다(affiliationOnly — 기록 숫자를 다시 읽지 않아 캐시 읽기 0회, 2026-11-30)
    const q = selectedQuarterId && selectedQuarterId !== 'all' ? `&quarterId=${selectedQuarterId}` : ''
    let off = false
    fetch(`/api/leagues/${leagueId}/roster-cards?affiliationOnly=1${q}`).then(r => r.ok ? r.json() : null).then(d => {
      if (off || !d?.players) return
      setAffMap(new Map((d.players as { id: string; team: { name: string; color?: string | null } | null }[]).map(p => [p.id, p.team])))
    }).catch(() => {})
    return () => { off = true }
  }, [leagueId, selectedQuarterId, quarterReady])
  const players = useMemo(() => affMap
    ? rawPlayers.map(p => { const t = affMap.get(p.player_id); return { ...p, team_name: t?.name ?? '비정규', team_color: t?.color ?? null } })
    // ↑ team_color = 그 분기 유니폼 색(얼굴 테두리 — 소속을 받기 전에는 테두리 없음)
    : rawPlayers, [rawPlayers, affMap])
  const [totalRounds, setTotalRounds] = useState(initial?.totalRounds ?? 0)  // 기간 내 열린 라운드 수 (자격 커트라인 분모)
  const [loading, setLoading] = useState(!initial)
  // 서버가 실어 보낸 분기 — 기억해 둔 분기가 같으면 첫 조회를 건너뛴다(한 번만)
  const initialPending = useRef(initial)
  const [gated, setGated] = useState(false)  // 401 — 회원 전용
  const [error, setError] = useState(false)  // 응답 실패·네트워크 오류 — 「데이터 없음」과 구분한다
  const [reloadKey, setReloadKey] = useState(0)  // 「다시 시도」 — 같은 조건으로 한 번 더 부른다
  const [sortKey, setSortKey] = useState<SortKey>('ppg')
  // 정렬 방향 — 종목을 고르면 「좋은 순」(턴오버·턴오버율만 적은 순)으로 시작하고,
  //   PC 표 머리를 다시 누르면 오름·내림이 뒤집힌다(2026-12-06 운영진). 순위 숫자는 방향과 무관하게 좋은 순 그대로.
  const goodDir = (k: SortKey): 'asc' | 'desc' => (LOW_BETTER.has(k) ? 'asc' : 'desc')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  // 「고급 지표」 표는 2026-12-04 운영진 결정으로 없앴다 — 속공 득점·더블더블·유효 야투율만 정렬 고르기에 합침(어시/턴오버·트리플더블 삭제).
  const [viewMode, setViewMode] = useState<ViewMode>('avg')
  // 「전체 순위 | 같은 포지션」 (2026-10-17) — 같은 포지션이면 그 그룹 선수만 모아 같은 규칙으로 순위를 다시 센다.
  //   자격 커트라인(leagueMinRounds)은 리그 전체 기준 그대로 — 그룹마다 기준이 달라지면 「가드 1위」가 다른 잣대가 된다.
  const [rankScope, setRankScope] = useState<'all' | 'pos'>('all')
  const [posGroup, setPosGroup] = useState<PositionGroupCode>('B')
  // 팀 필터(2026-11-08 운영진) — 여러 팀 고르기. 고른 팀 선수들 안에서 순위를 다시 매긴다(포지션 범위와 같은 방식).
  //   팀 = 스탯 행의 team_name(그 기간 마지막 경기의 팀 · 분기 팀명) 그대로.
  const [teamSel, setTeamSel] = useState<Set<string>>(new Set())
  const [filterOpen, setFilterOpen] = useState(false)
  // 따라다니는 정렬 줄(2026-11-08) — 위쪽 고정 메뉴 바로 아래에 붙고, 고르면 표 머리로 스크롤한다
  const sortBarRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [navH, setNavH] = useState(0)
  const barH = 0  // 따라다니던 정렬 줄은 2026-12-04 에 없앴다
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('.mm-rec-hide.sticky')
    const measure = () => {
      setNavH(nav ? nav.getBoundingClientRect().height : 0)
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (nav) ro.observe(nav)
    return () => ro.disconnect()
  }, [])
  // 종목·평균/누적·범위·방향을 바꾸면 목록이 잠깐 흐려졌다가 새 순서로 나타난다(2026-12-09 운영진 — 반응성 개선 ③).
  //   CSS 움직임 하나(0.2초) · 목록을 다시 그리지 않는다 · 동작 줄이기 기기에서는 없음. 처음 열 때는 안 한다.
  const fadeFirst = useRef(true)
  useEffect(() => {
    if (fadeFirst.current) { fadeFirst.current = false; return }
    const el = listRef.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.animate?.([{ opacity: 0.35, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
  }, [sortKey, sortDir, viewMode, rankScope, posGroup])
  // 종목을 바꾸면 목록 머리로 간다 — 머리가 이미 화면 위쪽 절반 안이면 움직이지 않는다
  //   (2026-12-05 운영진: TOP 3 사진 칸을 없애고 목록이 1위부터 — 종전엔 TOP 3 로 갔다)
  function scrollToList() {
    requestAnimationFrame(() => {
      const el = listRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top
      if (top >= navH && top < window.innerHeight * 0.55) return
      const target = navH + 8
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: window.scrollY + top - target, behavior: reduce ? 'auto' : 'smooth' })
    })
  }
  // 기본 모드의 덜 보는 열(공리·수리·턴오버)은 접어 둔다 — 데이터·정렬은 그대로(2026-10-26)
  const [rebOpen, setRebOpen] = useState(false)
  // 야투율(누적은 야투)을 누르면 모든 줄에 슛 종류 넷(레이업·골밑·미들·3점)이 펼쳐진다 — 박스스코어와 같은 표(2026-12-09 운영진)
  const [shotOpen, setShotOpen] = useState(false)
  // 폰 표 폭 — 슛 종류 펼친 칸을 화면 폭에 맞춘다
  const [phoneW, setPhoneW] = useState(0)
  // 로그인 회원 본인 — 표·카드 맨 위에 「내 기록」으로 고정한다(프로바이더 밖이면 null → 아무것도 안 그림)
  // 선수 카드는 레이아웃의 전역 카드 하나로 연다(2026-10-14, contexts/PlayerCardContext)
  const openPlayerCard = useOpenPlayerCard()
  const setQuickViewPlayer = (p: { id: string; name: string } | null) => { if (p) openPlayerCard?.({ playerId: p.id, playerName: p.name, quarterId: selectedQuarterId }) }
  // 최소 출전 임계값 — 자동으로 리그 최다 출전의 2/3 로 고정 (사용자 수동 조작 제거 · 2026-07-15)
  // 이전엔 수동 입력 + '전체 선수' 토글이 있어 "왜 내 값이 안 먹지" 혼란 유발 → 자동 임계값 하나만 유지
  // "더 보기" 노출 상한 — 모바일 카드뷰와 데스크탑 표뷰가 **한 상태를 공유**한다.
  // 뷰마다 따로 두면 화면 폭이 바뀔 때(회전·창 크기) 보이는 인원이 튄다.
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE)
  // 「전체 명단 보기」 — 자격 미달 선수도 표에 올린다. TOP5·1위 굵게는 계속 자격자만.
  // SSR 과 첫 렌더를 맞추려고 false 로 시작하고 저장값은 effect 에서 읽는다.
  const showAllKey = `league:${leagueId}:stats:showAll`
  const [showAll, setShowAll] = useState(false)
  useEffect(() => {
    try { setShowAll(localStorage.getItem(showAllKey) === '1') } catch { /* private mode */ }
  }, [showAllKey])
  const toggleShowAll = () => {
    const next = !showAll
    setShowAll(next)
    try { localStorage.setItem(showAllKey, next ? '1' : '0') } catch { /* private mode */ }
  }

  // 선택 분기가 확정되기 전(quarterReady=false)에는 조회하지 않는다 —
  //   종전엔 첫 렌더의 'all' 로 한 번, 지금 분기로 또 한 번 불러 시즌 전체 집계가 헛돌았다.
  useEffect(() => {
    if (!quarterReady) return
    const pre = initialPending.current
    initialPending.current = null
    if (pre && pre.quarterId === selectedQuarterId && reloadKey === 0) return
    setLoading(true)
    setError(false)
    const url = selectedQuarterId === 'all'
      ? `/api/leagues/${leagueId}/stats`
      : `/api/leagues/${leagueId}/stats?quarterId=${selectedQuarterId}`

    fetch(url)
      .then(r => {
        if (r.status === 401) { setGated(true); setLoading(false); return null }
        if (!r.ok) { setError(true); setLoading(false); return null }
        return r.json()
      })
      .then(d => { if (d) { setPlayers(d.players ?? []); setTotalRounds(d.total_rounds ?? 0); setLoading(false) } })
      .catch(() => { setError(true); setLoading(false) })
  }, [leagueId, selectedQuarterId, quarterReady, reloadKey])


  // 정렬 지표·정렬 방향·스탯 모드·평균/누적·분기를 바꾸면 늘려둔 노출 수를 초기값으로 되돌린다.
  // 안 되돌리면 "PPG 로 30명까지 펼쳐 둔 상태" 가 3P% 정렬에 그대로 남아, 보려던 상위권이 아니라
  // 엉뚱한 구간이 이어서 보인다.
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE)
  }, [sortKey, sortDir, viewMode, selectedQuarterId, showAll, rankScope, posGroup, teamSel])

  // 분기를 바꾸면 팀 구성이 달라지므로 팀 필터를 비운다
  const [teamSelQ, setTeamSelQ] = useState(selectedQuarterId)
  if (teamSelQ !== selectedQuarterId) { setTeamSelQ(selectedQuarterId); setTeamSel(new Set()) }
  const teamOptions = useMemo(() => {
    const m = new Set<string>()
    for (const p of players) if (p.team_name) m.add(p.team_name)
    return [...m].map(name => ({ name })).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  }, [players])
  // 팀 탭 「이 팀 선수 기록 보기」(?team=팀이름)로 들어오면 그 팀만 고른 채로 연다 — 한 번만(2026-12-04)
  const teamParam = searchParams.get('team')
  const teamParamDone = useRef(false)
  useEffect(() => {
    if (teamParamDone.current || !teamParam || teamOptions.length === 0) return
    teamParamDone.current = true
    if (teamOptions.some(t => t.name === teamParam)) setTeamSel(new Set([teamParam]))
  }, [teamParam, teamOptions])

  function handleSort(key: SortKey) {
    // 같은 머리를 다시 누르면 방향만 뒤집는다 · 다른 머리는 좋은 순으로 시작
    if (key === sortKey) { setSortDir(d => (d === 'desc' ? 'asc' : 'desc')); return }
    setSortKey(key)
    setSortDir(goodDir(key))
  }

  // 자동 임계값: 해당 기간 내 열린 라운드(경기일)의 30% 이상 참여.
  // total_rounds 를 못 받은 경우(구 캐시 응답 등)만 최다 출전자 기준으로 폴백.
  const maxPlayerGP = useMemo(() => players.reduce((m, p) => Math.max(m, p.gp), 0), [players])
  const roundBase = totalRounds > 0 ? totalRounds : maxPlayerGP
  // 순위 자격 = leagueMinRounds 한 벌(홈 리더·선수 카드와 같다, 2026-10-15)
  const autoMinGP = leagueMinRounds(totalRounds, players)
  const effectiveMinGP = autoMinGP

  // 순위 모집단 — 같은 포지션 모드면 그 그룹만(포지션 없는 선수는 이 모드에서만 빠진다)
  const rankPlayers = useMemo(
    () => players.filter(p =>
      (rankScope !== 'pos' || positionGroupOf(p.position) === posGroup) &&
      (teamSel.size === 0 || (p.team_name != null && teamSel.has(p.team_name)))),
    [players, rankScope, posGroup, teamSel],
  )
  const { eligible, ineligible } = splitEligible(rankPlayers, effectiveMinGP)
  const isIneligible = (p: PlayerStat) => p.gp < effectiveMinGP
  // 정렬은 자격·미달 구분 없이 한 줄로 — 미달자가 늘 아래에 깔리면 「정렬」이 거짓말이 된다.
  //   단, 성공률 정렬에서 **시도 부족**은 예외로 맨 아래(순위 없음)다 — 1개 던져 1개 넣은 100% 가
  //   1위에 앉으면 그 정렬은 아무것도 말해 주지 않는다(eligibility.ts MIN_ATTEMPTS_PER_DAY).
  const basicPctKey: PctStatKey | null = isPctStatKey(sortKey) ? sortKey : null
  const lowAttempts = (p: PlayerStat, k: PctStatKey | null) => k != null && !meetsAttemptMin(p, k)
  const sortNum = (p: PlayerStat): number => sortKey === 'fgapg'
    ? (p.gp > 0 ? p.fga / p.gp : 0)
    : sortKey === 'fg3apg' ? (p.gp > 0 ? p.fg3a / p.gp : 0)
    : ((p[sortKey as keyof PlayerStat] as number) ?? 0)
  const filtered = (showAll ? [...eligible, ...ineligible] : eligible)
    .sort((a, b) => {
      const la = lowAttempts(a, basicPctKey), lb = lowAttempts(b, basicPctKey)
      if (la !== lb) return la ? 1 : -1
      // 턴오버율은 공격 기회가 적으면 값이 없다(null) — 방향과 무관하게 맨 뒤
      if (sortKey === 'tov_pct') {
        const na = a.tov_pct == null, nb = b.tov_pct == null
        if (na !== nb) return na ? 1 : -1
      }
      const diff = sortNum(a) - sortNum(b)
      return sortDir === 'desc' ? -diff : diff
    })
  // 순위 = 늘 좋은 순 기준(방향을 뒤집어 봐도 1위는 1위). 시도 부족은 순위 없음.
  const rankOf = new Map<string, number>()
  {
    const good = filtered.filter(p => !lowAttempts(p, basicPctKey) && !(sortKey === 'tov_pct' && p.tov_pct == null))
    const ordered = sortDir === goodDir(sortKey) ? good : [...good].reverse()
    ordered.forEach((p, i) => rankOf.set(p.player_id, i + 1))
  }

  // 평균 컬럼 — 정렬용 숫자값
  function avg(p: PlayerStat, key: keyof PlayerStat) {
    return +((p[key] as number) ?? 0).toFixed(1)
  }
  // 표기 통일: 소수점 첫째 자리를 항상 노출 (23 → 23.0)
  const fmt1 = (v: number) => (Number.isFinite(v) ? v : 0).toFixed(1)

  const pctKeyOf = (key: string): PctStatKey | null => (isPctStatKey(key) ? key : null)

  // 테이블 컬럼 정의
  // label = 화면 글자(한국어). term = 옛 용어 사전 키 — 용어 툴팁은 2026-12-06 운영진 결정으로 뺐다(남은 값은 안 씀).
  // more = 「더 보기」로 접어 두는 열(공리·수리·턴오버, 2026-10-26). 앞쪽은 출전·득점·리바·어시·스틸·블록.
  type BasicCol = { key: SortKey; label: string; term: string; more?: boolean }
  const AVG_COLS: BasicCol[] = [
    { key: 'gp', label: '출전', term: 'R' }, { key: 'ppg', label: '득점', term: '득점' },
    { key: 'rpg', label: '리바', term: '리바' }, { key: 'apg', label: '어시', term: '어시' },
    { key: 'spg', label: '스틸', term: '스틸' }, { key: 'bpg', label: '블록', term: '블록' },
    { key: 'fg_pct', label: '야투율', term: 'FG%' }, { key: 'fg3_pct', label: '3점률', term: '3P%' }, { key: 'ft_pct', label: '자유투율', term: 'FT%' },
    { key: 'topg', label: '턴오버', term: '턴오버' },
    // 정렬로 골랐을 때만 표에 한 칸 더 나온다(2026-12-04 — 옛 「고급 지표」 표에서 남긴 셋 · 유효 야투율 → 트리플더블, 같은 날 운영진)
    { key: 'fbpg', label: '속공 득점', term: '속공', more: true },
    { key: 'dd2', label: '더블더블', term: '더블더블', more: true },
    { key: 'td3', label: '트리플더블', term: '트리플더블', more: true },
    // 야투 시도(하루 평균 = 시도 ÷ 출전일) — 많이 던지는 순(2026-12-09 운영진)
    { key: 'fgapg', label: '야투 시도', term: '야투 시도', more: true },
    { key: 'fg3apg', label: '3점 시도', term: '3점 시도', more: true },
    // (2026-11-03 운영진) 공리·수리·턴오버는 기본으로 보이고, 유효야투(eFG)는 「고급」으로. 「더 보기」 접힘 열은 없다.
  ]
  const TOTAL_COLS: BasicCol[] = [
    { key: 'gp', label: '출전', term: 'R' }, { key: 'pts', label: '득점', term: 'PTS' },
    { key: 'reb', label: '리바', term: 'REB' }, { key: 'ast', label: '어시', term: 'AST' },
    { key: 'stl', label: '스틸', term: 'STL' }, { key: 'blk', label: '블록', term: 'BLK' },
    { key: 'fgm', label: '야투', term: 'FGM' }, { key: 'fg3m', label: '3점', term: '3PM' }, { key: 'ftm', label: '자유투', term: 'FTM' },
    // MIN 은 누적 뷰에만 둔다 — 교체 기록이 거의 없어 이벤트 시각으로 추정한 값이라
    // 하루 평균까지 내면 오차가 두 번 곱해진다. 추정이 섞이면 값 옆에 * 를 붙인다.
    { key: 'tov', label: '턴오버', term: 'TOV' },
    { key: 'fb_pts', label: '속공 득점', term: '속공', more: true },
    { key: 'dd2', label: '더블더블', term: '더블더블', more: true },
    { key: 'td3', label: '트리플더블', term: '트리플더블', more: true },
    { key: 'fga', label: '야투 시도', term: '야투 시도', more: true },
    { key: 'fg3a', label: '3점 시도', term: '3점 시도', more: true },
  ]

  // 노출 상한 적용 — 세 모드가 **같은 visibleCount** 를 쓴다. 모드마다 따로 두면
  // Basic → Shooting 으로 옮길 때 보이는 인원이 튄다. 셋 다 같은 자격자 목록(filtered)에서
  // 정렬만 다시 한 것이라 남은 인원 수도 항상 같다.
  const visibleBasic = filtered.slice(0, visibleCount)

  const hiddenCount = Math.max(0, filtered.length - visibleCount)

  const ALL_COLS = viewMode === 'avg' ? AVG_COLS : TOTAL_COLS
  // 덜 보는 열(more)은 그 열로 정렬 중일 때만 표에 나온다
  const COLS = ALL_COLS.filter(c => !c.more || c.key === sortKey)

  // 리바운드 = 하나로 보이고, 누르면 공격·수비(2026-11-15 운영진)
  function rebSplit(p: PlayerStat, key: SortKey): string {
    if (key !== 'rpg') return `공 ${p.oreb} · 수 ${p.dreb}`
    // 하루 평균 = 누적 ÷ 출전일. 둘이 위 리바 숫자와 꼭 맞게 — 공격을 반올림하고 수비는 그 나머지(2026-11-15: 누적을 그대로 보여 합이 안 맞았다)
    const gp = p.gp > 0 ? p.gp : 1
    const total = avg(p, 'rpg')
    const o = +(p.oreb / gp).toFixed(1)
    return `공 ${fmt1(o)} · 수 ${fmt1(Math.max(0, +(total - o).toFixed(1)))}`
  }
  function cellVal(p: PlayerStat, key: SortKey): string {
    if (key === 'tov_pct') return p.tov_pct != null ? `${fmt1(p.tov_pct)}%` : '—'
    if (key === 'dd2') return String(p.dd2 ?? 0)
    if (key === 'td3') return String(p.td3 ?? 0)
    if (key === 'fbpg') return fmt1(p.fbpg ?? (p.gp > 0 ? (p.fb_pts ?? 0) / p.gp : 0))
    if (key === 'fgapg') return fmt1(p.gp > 0 ? p.fga / p.gp : 0)
    if (key === 'fg3apg') return fmt1(p.gp > 0 ? p.fg3a / p.gp : 0)
    if (key === 'fg3a') return String(p.fg3a)
    if (viewMode === 'avg') {
      if (key === 'gp') return String(p.gp)
      if (key === 'fg_pct')  return p.fga  > 0 ? `${fmt1(p.fg_pct)}%`  : '—'
      if (key === 'fg3_pct') return p.fg3a > 0 ? `${fmt1(p.fg3_pct)}%` : '—'
      if (key === 'ft_pct')  return p.fta  > 0 ? `${fmt1(p.ft_pct)}%`  : '—'
      if (key === 'efg_pct') return p.fga  > 0 ? `${fmt1(p.efg_pct)}%` : '—'
      return fmt1(avg(p, key as keyof PlayerStat))
    } else {
      if (key === 'fg_pct')  return p.fga  > 0 ? `${fmt1(p.fg_pct)}%`  : '—'
      if (key === 'fg3_pct') return p.fg3a > 0 ? `${fmt1(p.fg3_pct)}%` : '—'
      if (key === 'ft_pct')  return p.fta  > 0 ? `${fmt1(p.ft_pct)}%`  : '—'
      if (key === 'efg_pct') return p.fga  > 0 ? `${fmt1(p.efg_pct)}%` : '—'
      // 누적 뷰: 야투는 메이드/시도 형식
      if (key === 'fgm')  return `${p.fgm}/${p.fga}`
      if (key === 'fg3m') return `${p.fg3m}/${p.fg3a}`
      if (key === 'ftm')  return `${p.ftm}/${p.fta}`
      // ↑ 표에서는 칸 아래에 % 를 따로 붙인다(basicRow)
      if (key === 'minutes_est') {
        if (!p.minutes_est) return '—'
        return `${Math.round(p.minutes_est)}${p.minutes_est_used ? '*' : ''}`
      }
      return String((p as unknown as Record<string, number>)[key] ?? 0)
    }
  }

  const base = `/league/${orgSlug}/${leagueId}`
  // 리더보드·팀·기록실 3개 서브탭 (2026-09-28 명단 → 팀 화면 · 2026-10-14 어워즈 삭제 · 2026-10-16 기록실 승격).
  // 배열은 공유 헬퍼(statsTabs.ts)에서 가져온다 — 페이지마다 배열이
  // 복제되면 한 곳이 빠질 때 그 화면만 탭이 달라지는 사고가 난다.

  // 「내 기록」 맨 위 고정·노란 테두리는 2026-12-06 운영진 결정으로 뺐다(1위로 오인 · 촌스럽다) — 되살리지 말 것.
  // 모바일 카드 — 세 모드가 목록·고정 줄에서 같은 모양을 쓴다
  function basicCard(p: PlayerStat, rank: number | null, opts: { key?: string } = {}) {
    const sortCol = ALL_COLS.find(c => c.key === sortKey)
    // 보조 4칸은 고정 우선순위로 고른다 — 표 순서대로 앞 4칸을 쓰면 득점순일 때
    //   리바운드만 세 번 나오고 어시스트가 빠졌다(2026-10-11). 출전일은 이름 아래에 있다.
    const subPref: SortKey[] = viewMode === 'avg'
      ? ['ppg', 'rpg', 'apg', 'spg', 'bpg', 'topg']
      : ['pts', 'reb', 'ast', 'stl', 'fg3m', 'blk']
    const items: CardItem[] = subPref
      .filter(k => k !== sortKey)
      .slice(0, 4)
      .map(k => ALL_COLS.find(c => c.key === k))
      .filter((c): c is BasicCol => !!c)
      .map(c => (c.key === 'rpg' || c.key === 'reb')
        ? { key: c.key, label: c.label, value: cellVal(p, c.key), onTap: () => setRebOpen(o => !o), sub: rebOpen ? rebSplit(p, c.key) : undefined }
        // 누적의 성공/시도(「103/333」)는 좁은 칸에서 넘쳐 성공 수만 크게, 시도는 아랫줄(2026-12-06)
        : (c.key === 'fgm' || c.key === 'fg3m' || c.key === 'ftm')
          ? { key: c.key, label: c.label, value: String(p[c.key]), sub: `시도 ${c.key === 'fgm' ? p.fga : c.key === 'fg3m' ? p.fg3a : p.fta}` }
          : { key: c.key, label: c.label, value: cellVal(p, c.key) })
    const low = lowAttempts(p, basicPctKey)
    // 성공률로 정렬하면 큰 숫자 아래에 성공/시도, 누적의 성공/시도로 정렬하면 아래에 성공률(2026-11-09)
    const bigSub = (sortKey === 'fg_pct' || sortKey === 'fg3_pct' || sortKey === 'ft_pct') ? shotMadeAtt(p, sortKey)
      : (sortKey === 'fgm' || sortKey === 'fg3m' || sortKey === 'ftm') ? shotPct(p, sortKey)
      : (sortKey === 'rpg' || sortKey === 'reb') ? rebSplit(p, sortKey)
      : sortKey === 'fbpg' ? `누적 ${p.fb_pts ?? 0}점`
      : sortKey === 'fgapg' ? `누적 ${p.fga}개`
      : sortKey === 'fga' ? `성공 ${p.fgm}`
      : sortKey === 'fg3apg' ? `누적 ${p.fg3a}개`
      : sortKey === 'fg3a' ? `성공 ${p.fg3m}`
      : sortKey === 'efg_pct' ? `야투 ${p.fgm}/${p.fga}` : undefined
    return (
      <MobileStatCard key={opts.key ?? p.player_id} rank={low ? null : rank} p={p} ineligible={isIneligible(p)} lowAttempts={low}
        bigLabel={sortCol?.label ?? ''} bigValue={cellVal(p, sortKey)} bigSub={bigSub}
        items={items}
        onBigTap={(sortKey === 'fg_pct' || sortKey === 'fgm') ? () => setShotOpen(o => !o) : undefined}
        bigOpen={shotOpen}
        footer={(sortKey === 'fg_pct' || sortKey === 'fgm')
          ? (shotOpen ? <div className="mt-3" onClick={e => e.stopPropagation()}>{shotBox(p)}</div> : undefined)
          // 다른 종목으로 정렬할 때도 카드 맨 아래 「야투율」 한 줄을 누르면 슛 종류가 펼쳐진다(2026-12-09 운영진)
          : (
            <div className="mt-2.5 pt-1" style={{ borderTop: '1px solid var(--mm-rule)' }} onClick={e => e.stopPropagation()}>
              <button type="button" onClick={() => setShotOpen(o => !o)} aria-expanded={shotOpen} data-no-press
                className="w-full min-h-11 flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]">
                <span className="text-xs font-medium whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>야투율</span>
                <span className="t-num text-[15px] font-black whitespace-nowrap underline decoration-dotted underline-offset-4" style={{ color: 'var(--mm-ink)' }}>
                  {p.fga > 0 ? `${fmt1(p.fg_pct)}%` : '—'}
                </span>
                <span className="text-[12px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{p.fgm}/{p.fga}</span>
                <span className="ml-auto inline-flex items-center gap-0.5 text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
                  슛 종류
                  <ChevronDown size={16} aria-hidden className={`transition-transform duration-200 motion-reduce:transition-none ${shotOpen ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {shotOpen && <div className="mt-1">{shotBox(p)}</div>}
            </div>
          )}
        onOpen={() => setQuickViewPlayer({ id: p.player_id, name: p.name })} />
    )
  }
  // 폰 리더보드 = 촘촘한 표 + 옆으로 밀기(2026-12-17 운영진 — 박스스코어 폰 표와 같은 모양, NBA매니아 방식).
  //   왼쪽 순위·얼굴·이름(아래 짧은 팀 이름) 고정 · 고른 종목이 맨 앞 칸(노란 바탕) · 나머지는 옆으로 민다.
  //   머리글 누르면 그 종목 정렬(같은 머리 다시 = 방향 뒤집기, PC 와 같다) · 야투율(누적 = 야투) 칸을 누르면 모든 줄 아래 슛 종류.
  //   「가로 스크롤 금지」의 운영진 지정 예외.
  function phoneTable(list: PlayerStat[]) {
    const sel = COLS.find(c => c.key === sortKey)
    const cols = sel && sel.key !== 'gp' ? [sel, ...COLS.filter(c => c.key !== sel.key)] : COLS
    const shotKey = viewMode === 'avg' ? 'fg_pct' : 'fgm'
    const pair = (k: string) => k === 'fgm' || k === 'fg3m' || k === 'ftm'
    const pct = (k: string) => k === 'fg_pct' || k === 'fg3_pct' || k === 'ft_pct'
    const stick = 'sticky left-0 z-[1]'
    const cellMin = (label: string, k: string) => (pair(k) || pct(k) ? 'min-w-[3.8rem]' : label.length > 3 ? 'min-w-[3.6rem]' : 'min-w-[2.8rem]')
    return (
      <div className="px-2.5 pt-2.5 space-y-1.5">
        <p className="flex items-center gap-1 text-xs font-semibold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
          <ChevronsRight size={14} aria-hidden className="shrink-0" />
          옆으로 밀면 다른 기록. 머리글 클릭 시 정렬.
        </p>
        <div className="overflow-hidden" style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <div className="overflow-x-auto overscroll-x-contain" ref={el => { if (el && el.clientWidth !== phoneW) setPhoneW(el.clientWidth) }}>
            <table className="border-separate border-spacing-0 w-max min-w-full text-center" style={{ color: 'var(--mm-ink)' }}>
              <thead>
                <tr>
                  <th scope="col" className={`${stick} text-left pl-2 pr-1 py-1.5 text-[12px] font-bold`}
                    style={{ background: 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>순위 · 선수</th>
                  {cols.map(c => {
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
                  const low = lowAttempts(p, basicPctKey)
                  const rank = low ? null : (rankOf.get(p.player_id) ?? null)
                  const rt = rankTier(rank)
                  return (
                    <Fragment key={p.player_id}>
                    <tr data-pid={p.player_id}>
                      <th scope="row" className={`${stick} text-left pl-1.5 pr-2 py-1`} style={{ background: 'var(--mm-panel)', borderBottom: '1px solid var(--mm-rule)' }}>
                        <span className="flex items-center gap-1.5 min-h-11">
                          <span className="t-num text-[12px] font-black size-6 shrink-0 inline-flex items-center justify-center rounded-full"
                            style={{ color: rt.color, background: rt.bg, border: rt.border }}>{rank ?? '–'}</span>
                          <button type="button" onClick={() => setQuickViewPlayer({ id: p.player_id, name: p.name })}
                            className="flex items-center gap-1.5 text-left cursor-pointer" aria-label={`${p.name} 선수 카드 보기`}>
                            <Face p={p} size={24} />
                            <span className="flex flex-col leading-tight">
                              <span className="whitespace-nowrap text-sm font-bold">{p.name}</span>
                              <span className="whitespace-nowrap text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{affLabel(p)}</span>
                            </span>
                          </button>
                        </span>
                      </th>
                      {cols.map(c => {
                        const on = c.key === sortKey
                        const lowC = lowAttempts(p, pctKeyOf(c.key))
                        const sub = pct(c.key) ? shotMadeAtt(p, c.key) : pair(c.key) ? shotPct(p, c.key) : undefined
                        const main = pair(c.key) ? shotMadeAtt(p, c.key) : cellVal(p, c.key)
                        const tap = c.key === shotKey
                        const body = (
                          <span className="inline-flex flex-col items-center leading-tight">
                            <span className={`t-num whitespace-nowrap ${on ? 'text-base font-black' : 'text-sm font-semibold'} ${tap ? 'underline decoration-dotted underline-offset-4' : ''}`}
                              style={{ color: lowC ? 'var(--mm-muted)' : 'var(--mm-ink)' }}>{main}</span>
                            {sub && <span className="t-num whitespace-nowrap text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{sub}</span>}
                          </span>
                        )
                        return (
                          <td key={c.key} className="px-1 py-1 align-middle"
                            style={{ borderBottom: '1px solid var(--mm-rule)', background: on ? 'var(--mm-yellow-soft)' : undefined }}>
                            {tap ? (
                              <button type="button" onClick={() => setShotOpen(o => !o)} aria-expanded={shotOpen} data-no-press
                                aria-label={`${p.name} 슛 종류 ${shotOpen ? '접기' : '보기'}`} className="min-h-11 w-full cursor-pointer">{body}</button>
                            ) : body}
                          </td>
                        )
                      })}
                    </tr>
                    {shotOpen && (
                      <tr>
                        <td colSpan={cols.length + 1} className="p-0" style={{ borderBottom: '1px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
                          {/* 펼친 칸은 밀어도 화면 폭 안에 머문다 */}
                          <div className="sticky left-0 px-2 py-2" style={{ width: phoneW || undefined }}>{shotBox(p)}</div>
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
  // PC 표 공통 칸 — 순위 배지 · 선수 이름(고정 열)
  function rankCell(rank: number | null) {
    const rt = rankTier(rank)
    return (
      <td className={`py-2 pl-2 pr-1 text-right`} style={MID}>
        <span className="t-num text-base font-black inline-flex items-center justify-center rounded-full size-8"
          style={{ color: rt.color, background: rt.bg, border: rt.border }}>{rank ?? '–'}</span>
      </td>
    )
  }
  // 소속 — 1280↑ 은 따로 열, 그 아래(1024~1279)는 이름 아래 줄에(숫자 칸을 넉넉히 두려고, 2026-12-06)
  function affLabel(p: PlayerStat) {
    // 좁은 칸이라 짧은 이름(「챗지피지기」→「챗지피」, lib/league/teamShortName.ts — 2026-12-06 운영진)
    return !p.team_name || p.team_name === '비정규' ? '비정규' : teamChipName(p.team_name)
  }
  function affCell(p: PlayerStat) {
    const irr = affLabel(p) === '비정규'
    return (
      <td className={`hidden xl:table-cell px-1 py-2 text-left`} style={MID}>
        <span className="text-sm font-semibold whitespace-nowrap" style={{ color: irr ? 'var(--mm-muted)' : 'var(--mm-ink)' }}>
          {affLabel(p)}
        </span>
      </td>
    )
  }
  function nameCell(p: PlayerStat) {
    return (
      <th scope="row"
        className={`px-2 py-2 text-left font-normal transition-colors bg-[color:var(--mm-panel)] group-hover:bg-[color:var(--mm-panel-alt)]`}
        style={MID}>
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={() => setQuickViewPlayer({ id: p.player_id, name: p.name })}
            aria-label={`${p.name} 선수 카드 보기`} className="shrink-0 rounded-full cursor-pointer">
            <Face p={p} size={48} />
          </button>
          <div className="min-w-0">
            <button type="button" onClick={() => setQuickViewPlayer({ id: p.player_id, name: p.name })}
              className="font-bold transition-colors cursor-pointer text-left hover:underline underline-offset-2 block whitespace-nowrap"
              style={{ color: 'var(--mm-ink)', fontSize: '16px', letterSpacing: '-0.005em', lineHeight: 1.2 }}>
              {p.name}
            </button>
            <div className="text-[13px] font-medium mt-0.5 whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
              {[affLabel(p), positionLabelOf(p.position) + (p.number ? ` #${p.number}` : '')].filter(Boolean).map((t, i) => <span key={i} className={i === 0 ? 'xl:hidden' : ''}>{i > 0 ? <span className="xl:hidden"> · </span> : null}{t}</span>)}
            </div>
          </div>
        </div>
      </th>
    )
  }
  const rowStyle: React.CSSProperties = { borderBottom: '1px solid var(--mm-rule)' }

  function shotBox(p: PlayerStat) {
    const line = { lay_m: p.lu_m ?? 0, lay_a: p.lu_a ?? 0, post_m: p.ds_m ?? 0, post_a: p.ds_a ?? 0, mid_m: p.md_m ?? 0, mid_a: p.md_a ?? 0, fg3m: p.fg3m, fg3a: p.fg3a } as unknown as TotalLine
    return <ShotBreakdown r={line} />
  }
  /** 야투·3점·자유투의 「성공/시도」(누적 합) — 성공률 칸·카드에서 시도 수를 함께 보인다 */
  function shotMadeAtt(p: PlayerStat, key: string): string {
    if (key === 'fg_pct' || key === 'fgm') return `${p.fgm}/${p.fga}`
    if (key === 'fg3_pct' || key === 'fg3m') return `${p.fg3m}/${p.fg3a}`
    return `${p.ftm}/${p.fta}`
  }
  function shotPct(p: PlayerStat, key: string): string {
    const [m, a] = key === 'fgm' ? [p.fgm, p.fga] : key === 'fg3m' ? [p.fg3m, p.fg3a] : [p.ftm, p.fta]
    return a > 0 ? `${fmt1((m / a) * 100)}%` : '—'
  }
  function colHide(key: string): string {
    // 공리·수리는 1280↑ 에서만(리바 합은 남음) — 하루 평균 보기도 턴오버율 열이 생기며 1024 에서 %가 두 줄로 꺾였다(2026-11-08).
    //   지금 그 열로 정렬 중이면 숨기지 않는다.
    if ((key === 'oreb' || key === 'dreb' || key === 'orp' || key === 'drp') && key !== sortKey) return 'hidden xl:table-cell'
    // 「시간」(추정 출전 분) 열은 2026-11-04 운영진 결정으로 뺐다 — 추정값이라 정확하지 않다
    return ''
  }
  // 줄의 모든 칸 = 세로 가운데(2026-12-07 운영진 「상하 간격 통일」 — 위 정렬이라 득점 칸은 아래가 비어 보였다).
  //   큰 숫자는 늘 줄 한가운데 한 줄에 서고, 성공/시도·성공률 같은 아랫줄은 숫자 밑에 매단다(줄 높이에 안 셈).
  //   그래서 위아래 여백(ROW_PY)을 아랫줄이 들어갈 만큼 같게 둔다 — 하루 평균 1줄 · 누적 2줄.
  const MID: React.CSSProperties = { verticalAlign: 'middle' }
  // 리바운드를 펼치면 「공 x」·「수 y」 두 줄(한 줄이면 1024 에서 칸을 넘쳤다) — 그때는 모든 줄이 2줄 높이
  const subLines = viewMode === 'avg' && !rebOpen ? 1 : 2
  const ROW_PY = subLines === 1 ? 'py-[18px]' : 'py-[28px]'
  function basicRow(p: PlayerStat, rank: number | null) {
    return (
      <Fragment key={p.player_id}>
      <tr
        className="group transition-colors hover:bg-[color:var(--mm-panel-alt)]"
        style={rowStyle}>
        {rankCell(rank)}
        {nameCell(p)}
        {affCell(p)}
        {COLS.map(({ key }) => {
          // 성공률 칸은 시도 기준 미달이면 흐린 글자(순위 대상 아님)
          const low = lowAttempts(p, pctKeyOf(key))
          const on = sortKey === key
          // 숫자는 한 덩어리(줄바꿈 없음) · 고른 종목은 크게(A안). 칸 색칠(B안)은 2026-12-06 운영진 결정으로 취소 — 되살리지 말 것
          const num = `inline-block whitespace-nowrap tabular-nums leading-7 ${on ? 'text-base xl:text-lg font-black' : 'font-bold'}`
          const numStyle: React.CSSProperties = {
            color: low ? 'var(--mm-muted)' : on ? 'var(--mm-ink)' : 'var(--mm-ink-soft)',
            whiteSpace: 'nowrap',  // ⚠ .mm-fit td > * 가 white-space 를 normal 로 덮는다 — 인라인으로 고정
          }
          // 누적의 야투·3점·자유투 = 성공 수만 크게, 시도·성공률은 아랫줄(2026-12-06 — 「365/729」가 칸을 넘쳤다)
          const shotTotal = viewMode === 'total' && (key === 'fgm' || key === 'fg3m' || key === 'ftm')
          // 아랫줄 — 칸마다 같은 줄 수(subLines)를 늘 깔아 둔다. 성공률 칸만 아랫줄이 있으면 그 칸만 높아져
          //   득점~블록 숫자와 높이가 어긋났다(2026-12-06 운영진). 빈 줄은 보이지 않는 자리.
          const subs: string[] = []
          if ((key === 'rpg' || key === 'reb') && rebOpen) subs.push(...rebSplit(p, key).split(' · '))
          if (viewMode === 'avg' && (key === 'fg_pct' || key === 'fg3_pct' || key === 'ft_pct')) subs.push(shotMadeAtt(p, key))
          if (shotTotal) subs.push(`시도 ${key === 'fgm' ? p.fga : key === 'fg3m' ? p.fg3a : p.fta}`, shotPct(p, key))
          if (key === 'gp' && isIneligible(p)) subs.push('자격 미달')
          return (
            <td key={key} className={`${ROW_PY} text-center ${colHide(key)}`} style={MID}>
              <span className="relative inline-block align-top">
              {(key === 'fg_pct' || key === 'fgm') ? (
                // 야투율(누적은 야투)을 누르면 모든 줄 아래에 슛 종류 넷(2026-12-09 운영진 — 박스스코어와 같은 펼침)
                <button type="button" onClick={() => setShotOpen(o => !o)} aria-expanded={shotOpen}
                  className={`${num} cursor-pointer underline decoration-dotted underline-offset-4`} style={numStyle}>
                  {shotTotal ? String(p[key]) : cellVal(p, key)}
                </button>
              ) : (key === 'rpg' || key === 'reb') ? (
                // 리바운드 하나로 합치고, 누르면 모든 줄에 공격·수비가 펼쳐진다(2026-11-15 운영진)
                <button type="button" onClick={() => setRebOpen(o => !o)} aria-expanded={rebOpen}
                  className={`${num} cursor-pointer underline decoration-dotted underline-offset-4`} style={numStyle}>
                  {cellVal(p, key)}
                </button>
              ) : <span className={num} style={numStyle}>{shotTotal ? String(p[key]) : cellVal(p, key)}</span>}
              {subs.length > 0 && (
                <span className="absolute left-1/2 -translate-x-1/2 top-full -mt-0.5 flex flex-col items-center">
                  {subs.map((t, i) => (
                    <span key={i} className="block text-[12px] leading-[14px] font-semibold tabular-nums"
                      style={{ color: 'var(--mm-muted)', whiteSpace: 'nowrap' }}>{t}</span>
                  ))}
                </span>
              )}
              </span>
            </td>
          )
        })}
      </tr>
      {shotOpen && (
        <tr style={rowStyle}>
          <td colSpan={COLS.length + 3} className="px-3 pb-3 pt-1">
            <div className="max-w-md ml-auto mr-auto">{shotBox(p)}</div>
          </td>
        </tr>
      )}
      </Fragment>
    )
  }
  // 종목 고르기 = 칩 격자 · 순위 범위 = 세 칸 스위치(2026-12-04 운영진 — 드롭다운·방향 단추 지양).
  //   폰 4칸×2줄(주요 8개) + 「더 보기」(자유투·속공·더블더블·유효 야투율) · PC 는 12개 한 번에.
  //   고르면 아래 목록이 그 종목 1위부터 바뀐다(화면 밖이면 목록 머리로 스크롤).
  const EXTRA_KEYS = new Set<string>(['ft_pct', 'ftm', 'fbpg', 'fb_pts', 'dd2', 'td3', 'fgapg', 'fga', 'fg3apg', 'fg3a'])
  const sortCols = ALL_COLS.filter(c => c.key !== 'gp')
  const mainCols = sortCols.filter(c => !EXTRA_KEYS.has(c.key))
  const extraCols = sortCols.filter(c => EXTRA_KEYS.has(c.key))
  const [extraOpen, setExtraOpen] = useState(false)
  const extraShown = extraOpen || EXTRA_KEYS.has(sortKey)
  const pickSort = (k: string) => { setSortKey(k as SortKey); setSortDir(goodDir(k as SortKey)); scrollToList() }
  // 종목 = 칸이 맞붙은 남색 판(2026-12-04 운영진 3차 — 기간·팀 필터의 노란 알약과 모양이 같아 반복돼 보였다).
  //   고른 칸 = 남색 바탕 · 칸 사이 가는 선 · 바깥 모서리 한 번. 평균/누적·순위 범위 스위치도 같은 판 모양.
  const panelBtn = (on: boolean): React.CSSProperties => on
    ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }
    : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)' }
  // 필터 줄 앞 작은 이름표 — 분기·팀 줄이 무엇을 고르는지(2026-12-07 운영진)
  const ROW_LABEL = 'shrink-0 w-7 whitespace-nowrap text-xs font-bold text-[color:var(--mm-muted)]'
  const panelWrap: React.CSSProperties = { background: 'var(--mm-rule)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }
  const catBtn = (c: BasicCol) => (
    <button key={c.key} type="button" aria-pressed={sortKey === c.key} onClick={() => pickSort(c.key)}
      className="mm-press min-h-11 px-1 text-sm font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)]"
      style={{ ...panelBtn(sortKey === c.key), outline: '1px solid var(--mm-rule)' }}>
      {c.label}
    </button>
  )
  const scopeOpts: { v: string; label: string }[] = [{ v: 'all', label: '전체' }, ...POSITION_GROUPS.map(g => ({ v: g.code as string, label: g.label }))]
  const scopeValue = rankScope === 'pos' ? posGroup : 'all'
  const switchBtnCls = 'min-h-11 px-1 text-sm font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)]'
  // 하루 평균 / 누적 — 표 머리에 있어 바꾸려면 다시 올라와야 했다(2026-12-04 운영진) → 종목과 같은 상자로
  const viewToggle = (
    <div role="group" aria-label="하루 평균 또는 누적" className="mm-seg-full gap-px overflow-hidden mm-slide" style={panelWrap}>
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
          {m === 'avg' ? '하루 평균' : '누적'}
        </button>
      ))}
    </div>
  )
  const scopeSwitch = (
    <div role="group" aria-label="순위 범위" className="mm-seg-full gap-px overflow-hidden mm-slide" style={panelWrap}>
      <SlideMark />
      {scopeOpts.map(o => {
        const on = scopeValue === o.v
        return (
          <button key={o.v} type="button" aria-pressed={on}
            onClick={() => {
              if (o.v === 'all') setRankScope('all')
              else { setRankScope('pos'); setPosGroup(o.v as PositionGroupCode) }
              scrollToList()
            }}
            className={switchBtnCls} style={panelBtn(on)}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
  const qSel = startedQuarters.find(q => q.id === selectedQuarterId)
  const filterSummary: string[] = [
    qSel ? `${String(qSel.year).slice(2)}.${qSel.quarter}Q` : (seasonYears.length > 1 ? '통산' : '전체 기간'),
    `${ALL_COLS.find(c => c.key === sortKey)?.label ?? ''}순`,
    viewMode === 'avg' ? '하루 평균' : '누적',
    ...(rankScope === 'pos' ? [scopeOpts.find(o => o.v === posGroup)?.label ?? ''] : []),
    ...teamSel,
  ]
  const sortControls = (
      <div ref={sortBarRef} className="space-y-2">
        {/* 폰 = 두 줄(「프론트코트」가 한 줄에 같이 들면 좁다) · 태블릿↑ = 한 줄 */}
        <div className="grid gap-2 sm:grid-cols-[2fr_3fr] lg:max-w-2xl">
          {viewToggle}
          {scopeSwitch}
        </div>
        <div role="group" aria-label="종목" className="grid grid-cols-4 gap-px overflow-hidden lg:grid-cols-7 xl:grid-cols-14" style={{ ...panelWrap, background: 'var(--mm-panel)' }}>
          {mainCols.map(catBtn)}
          {/* PC 는 넉넉해 「더 보기」 없이 다 보인다 */}
          {extraCols.map(c => <span key={c.key} className="hidden lg:contents">{catBtn(c)}</span>)}
        </div>
        {extraCols.length > 0 && (
          <div className="lg:hidden">
            {extraShown ? (
              <div role="group" aria-label="그 밖의 종목" className="grid grid-cols-3 gap-px overflow-hidden sm:grid-cols-6" style={{ ...panelWrap, background: 'var(--mm-panel)' }}>{extraCols.map(catBtn)}</div>
            ) : (
              <button type="button" onClick={() => setExtraOpen(true)} aria-expanded={false}
                className="w-full min-h-11 text-xs font-bold cursor-pointer break-keep underline underline-offset-4"
                style={{ color: 'var(--mm-ink-soft)' }}>
                + 더 보기 · {extraCols.map(c => c.label).join(' · ')}
              </button>
            )}
          </div>
        )}
      </div>
  )

  if (gated) {
    return <StatGate fullPage title="스탯은 회원 전용" description="시즌 스탯·리더보드는 승인 회원 전용." />
  }

  return (
    <div className="mm-brand space-y-3 lg:space-y-4">
      {/* 「기록」 탭 서브탭 — 리더보드 · 선수 · 팀 (2026-11) */}
      <StatsGroupTabs base={base} active="leaderboard" />

      {/* 헤더 + 필터 — 모바일 2줄 / PC 가로 정렬 */}
      {/* 제목 · 분기 · 표 모드를 한 카드에 — 배경 위에 칩만 떠 있지 않게 (2026-10-13) */}
      <SectionCard variant="standalone" className="space-y-3">
        <h2 className="mm-page-title">리그 스탯</h2>
        {/* 필터 = 평소 접힘(2026-12-04 운영진 「리더보드를 열면 절반이 칩」) — 접힌 줄에 지금 고른 것을 보인다. 기본 = 득점순 */}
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
        <Fold open={filterOpen} className="space-y-3">
        {/* 1줄: 분기 선택 */}
        {/* 분기 고르기 — 아직 시작 안 한 분기는 빼고(2026-12-04 운영진 「27.1Q 때문에 칸이 좁다」),
            해가 둘 이상이면 시즌을 먼저 고른다(선수 카드와 같은 방식). */}
        {seasonYears.length > 1 && (
          // 시즌 = 맞붙은 판(2026-12-08 운영진 「드롭다운 지양」 — 고르기 상자였다) · 해가 둘 이상일 때만
          <div className="flex items-center gap-2">
            <span className={ROW_LABEL} aria-hidden>시즌</span>
            <div className="min-w-0 flex-1">
              <SegBoard ariaLabel="시즌" value={String(season)}
                items={seasonYears.map(y => ({ key: String(y), label: `${y}` }))}
                onChange={k => { const y = Number(k); setSeasonPick(y); const first = startedQuarters.filter(q => q.year === y).at(-1); if (first) setSelectedQuarterId(first.id) }} />
            </div>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span className={ROW_LABEL} aria-hidden>분기</span>
          <div className="min-w-0 flex-1">
            <QuarterChips
              quarters={startedQuarters.filter(q => seasonYears.length <= 1 || q.year === season)
                .map(q => ({ id: q.id, label: seasonYears.length > 1 ? `${q.quarter}Q` : `${String(q.year).slice(2)}.${q.quarter}Q`, isCurrent: q.is_current }))}
              allLabel={seasonYears.length > 1 ? '통산' : '전체'}
              value={selectedQuarterId}
              onChange={setSelectedQuarterId}
            />
          </div>
        </div>
        {/* 팀 필터 — 여러 개 고르기 */}
        {teamOptions.length > 1 && (() => {
          // 팀 칩 = 떨어진 알약 · 여러 개 고르기 · 고르면 체크(분기 판과 구분, 2026-12-07 운영진) · 비정규까지 한 줄 · 비정규만 옅은 회색 · 「팀 전체」는 고른 게 있을 때 아랫줄
          const chip = (t: { name: string }) => {
            const irr = t.name === '비정규', on = teamSel.has(t.name)
            return (
              <Chip key={t.name} as="button" size="xs" selected={on} icon={on ? Check : undefined}
                className={`flex-1 sm:flex-none min-w-0 !px-1 sm:!px-2.5 whitespace-nowrap ${irr && !on ? '!text-[color:var(--mm-muted)] !bg-[color:color-mix(in_srgb,var(--mm-muted)_12%,var(--mm-panel))]' : ''}`}
                onClick={() => setTeamSel(prev => { const n = new Set(prev); if (n.has(t.name)) n.delete(t.name); else n.add(t.name); return n })}>
                {teamChipName(t.name)}
              </Chip>
            )
          }
          const real = teamOptions.filter(t => t.name !== '비정규')
          const extra = teamOptions.filter(t => t.name === '비정규')
          return (
            <div role="group" aria-label="팀" className="space-y-1.5">
              <div className="flex flex-nowrap items-center gap-1"><span className={ROW_LABEL} aria-hidden>팀</span>{[...real, ...extra].map(chip)}</div>
              {teamSel.size > 0 && (
                <button type="button" onClick={() => setTeamSel(new Set())}
                  className="inline-flex items-center min-h-8 px-1 text-xs font-bold underline underline-offset-4 cursor-pointer"
                  style={{ color: 'var(--mm-ink-soft)' }}>
                  팀 전체
                </button>
              )}
            </div>
          )
        })()}
        {sortControls}
        </Fold>
      </SectionCard>

      {loading ? (
        <StatsSkeleton variant="body" />
      ) : error ? (
        <EmptyState
          icon={Trophy}
          title="스탯을 불러오지 못했어요"
          description="잠시 뒤 다시 시도해 주세요."
          action={
            <button
              type="button"
              onClick={() => setReloadKey(k => k + 1)}
              className="mm-press inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-11 text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
              style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', border: '1px solid var(--mm-ink)', borderRadius: 'var(--mm-radius-ctl)' }}
            >
              <RotateCw size={16} aria-hidden="true" />
              다시 시도
            </button>
          }
        />
      ) : players.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="아직 끝난 경기가 없어요"
          description={selectedQuarterId !== 'all' ? '이 분기 기록 없음 · 전체 기간은 볼 수 있어요' : '첫 경기가 끝나면 여기에 기록이 쌓여요'}
          action={selectedQuarterId !== 'all' ? (
            <button
              type="button"
              onClick={() => setSelectedQuarterId('all')}
              className="mm-press inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-11 text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
              style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', border: '1px solid var(--mm-ink)', borderRadius: 'var(--mm-radius-ctl)' }}
            >
              전체 기간 보기
            </button>
          ) : undefined}
        />
      ) : (
        <>
          {/* 「이 표 읽는 법」 접힘 상자는 머리의 「숫자 읽는 법」 시트로 합쳤다(2026-10-14) */}

          {/* 전체 스탯 테이블 */}
          <div ref={listRef} style={{ scrollMarginTop: navH + barH + 8 }}>
          <SectionCard variant="standalone" pad="none">
            {/* 테이블 컨트롤 — 모바일 2줄 / PC 1줄 */}
            {/* 폰: 컨트롤 묶음(actions)이 제목 아래 한 줄을 통째로 쓴다 — 버튼이 남는 폭을 나눠 채우게 */}
            <div className="relative">
            {/* 폰 정렬 방향 — PC 는 표 머리를 다시 누른다. 순위 숫자는 늘 좋은 순 그대로(2026-12-07 운영진) */}
            <button type="button" data-testid="mobile-sort-dir"
              onClick={() => setSortDir(d => (d === 'desc' ? 'asc' : 'desc'))}
              aria-label={sortDir === 'desc' ? '정렬: 큰 값부터 · 눌러서 작은 값부터' : '정렬: 작은 값부터 · 눌러서 큰 값부터'}
              className="lg:hidden absolute top-0.5 right-2 z-[1] inline-flex items-center justify-center w-11 h-11 cursor-pointer rounded-[var(--mm-radius-ctl)]"
              style={{ color: 'var(--mm-ink)' }}>
              {sortDir === 'desc' ? <ArrowDownWideNarrow size={20} aria-hidden /> : <ArrowUpNarrowWide size={20} aria-hidden />}
            </button>
            <SectionHeader
              title="전체 스탯"
              icon={<TrendingUp size={18} />}
              className="[&>div:last-child]:w-full sm:[&>div:last-child]:w-auto"
              actions={<>
                {/* 자동 임계값 뱃지 · 정규 참여자 필터 (수동 컨트롤 제거) */}
                {/* 폰: 기준 문구는 한 줄을 통째로 쓰고(맨 위), 버튼은 남는 폭을 나눠 채운다 —
                    종전엔 토글·문구·버튼이 제각각 줄바꿈돼 줄마다 오른쪽이 들쭉날쭉 비었다 */}
                <span
                  className="shrink-0 basis-full order-first sm:basis-auto sm:order-none text-xs font-medium tabular-nums"
                  style={{ color: 'var(--mm-muted)' }}
                >
                  {showAll ? `전체 명단 · 자격 최소 ${autoMinGP}일 출전` : `최소 ${autoMinGP}일 출전 · 전체 ${roundBase}일`}
                </span>
              </>}
            />
            </div>

            {(() => {
              const k = basicPctKey
              return k ? (
                <div className="px-4 py-2 lg:px-6" style={{ borderBottom: '1px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
                  <AttemptRuleCaption k={k} />
                </div>
              ) : null
            })()}

            <>
            {/* Basic — 모바일 카드뷰 (정렬 지표 크게 + 보조 4칸). 맨 위는 「내 기록」 고정 */}
            <div className="lg:hidden">{phoneTable(visibleBasic)}</div>

            {/* Basic — 데스크탑 테이블 */}
            <div className="hidden lg:block">
              <table className="mm-fit">
                <thead>
                  <tr style={{ background: 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>
                    <th scope="col" className="t-th text-right pl-2 pr-1 w-12" style={{ color: 'var(--mm-ink)' }}>#</th>
                    <th scope="col" className="t-th text-left px-2 w-[10.5rem] xl:w-[9.5rem]" style={{ color: 'var(--mm-ink)' }}>선수</th>
                    <th scope="col" className="hidden xl:table-cell t-th text-left px-1 w-[3.75rem]" style={{ color: "var(--mm-ink)" }}>소속</th>
                    {COLS.map(({ key, label }) => (
                      <th key={key} scope="col" aria-sort={ariaSort(sortKey === key, sortDir)}
                        // 누적 보기의 성공/시도 세 칸(「329/794」)은 다른 칸보다 넓게 — 똑같이 나누면 옆 칸과 겹쳤다(2026-11-04)
                        className={`t-th select-none ${colHide(key)}`}
                        style={{
                          color: sortKey === key ? 'var(--mm-panel)' : 'var(--mm-ink)',
                          background: sortKey === key ? 'var(--mm-ink)' : 'transparent',
                        }}>
                        <SortHeader label={label} active={sortKey === key} dir={sortDir} onSort={() => handleSort(key)} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleBasic.map(p => basicRow(p, rankOf.get(p.player_id) ?? null))}
                </tbody>
                {/* Career Totals Footer — 자격자 대상 리그 총합/평균 */}
                {/* 푸터는 토글과 무관하게 자격자 기준 — 「리그 평균」에 1경기 뛴 선수가 섞이면 기준선이 흔들린다 */}
                {eligible.length > 0 && (() => {
                  const totalOf = (k: keyof PlayerStat) => eligible.reduce((s, p) => s + ((p[k] as number) ?? 0), 0)
                  const avgOf = (k: keyof PlayerStat) => eligible.length > 0 ? totalOf(k) / eligible.length : 0
                  const totalFgm  = totalOf('fgm')
                  const totalFga  = totalOf('fga')
                  const totalFg3m = totalOf('fg3m')
                  const totalFg3a = totalOf('fg3a')
                  const totalFtm  = totalOf('ftm')
                  const totalFta  = totalOf('fta')
                  const leagueFgPct  = totalFga  > 0 ? +(totalFgm  / totalFga  * 100).toFixed(1) : 0
                  const leagueFg3Pct = totalFg3a > 0 ? +(totalFg3m / totalFg3a * 100).toFixed(1) : 0
                  const leagueFtPct  = totalFta  > 0 ? +(totalFtm  / totalFta  * 100).toFixed(1) : 0
                  const leagueEfgPct = totalFga  > 0 ? +((totalFgm + 0.5 * totalFg3m) / totalFga * 100).toFixed(1) : 0
                  // 리그 턴오버율 — 자격자 합계로 한 번에(선수 평균의 평균이 아님)
                  const leagueTovPct = tovPct({ fga: totalFga, fta: totalFta, tov: totalOf('tov') }, 1)
                  const fmtCell = (key: SortKey): string => {
                    if (key === 'tov_pct') return leagueTovPct != null ? `${fmt1(leagueTovPct)}%` : '—'
                    if (viewMode === 'avg') {
                      // 평균 모드: 리그 자격자 평균값
                      if (key === 'gp') return fmt1(avgOf('gp'))
                      if (key === 'fg_pct')  return `${fmt1(leagueFgPct)}%`
                      if (key === 'fg3_pct') return `${fmt1(leagueFg3Pct)}%`
                      if (key === 'ft_pct')  return `${fmt1(leagueFtPct)}%`
                      if (key === 'efg_pct') return `${fmt1(leagueEfgPct)}%`
                      const AVG_MAP: Partial<Record<SortKey, keyof PlayerStat>> = {
                        ppg: 'ppg', rpg: 'rpg', orp: 'orp', drp: 'drp',
                        apg: 'apg', spg: 'spg', bpg: 'bpg', topg: 'topg',
                      }
                      const src = AVG_MAP[key]
                      if (src) return fmt1(avgOf(src))
                      return '—'
                    }
                    // 누적 모드
                    if (key === 'gp') return String(totalOf('gp'))
                    if (key === 'fg_pct')  return `${fmt1(leagueFgPct)}%`
                    if (key === 'fg3_pct') return `${fmt1(leagueFg3Pct)}%`
                    if (key === 'ft_pct')  return `${fmt1(leagueFtPct)}%`
                    if (key === 'efg_pct') return `${fmt1(leagueEfgPct)}%`
                    if (key === 'fgm')  return String(totalFgm)
                    if (key === 'fg3m') return String(totalFg3m)
                    if (key === 'ftm')  return String(totalFtm)
                    if (key === 'minutes_est') return String(Math.round(totalOf('minutes_est')))
                    const totKey = key as keyof PlayerStat
                    return String(totalOf(totKey))
                  }
                  return (
                    <tfoot>
                      <tr style={{ borderTop: '2px solid var(--mm-ink)', background: 'var(--mm-panel-alt)' }}>
                        <td className="py-3 pl-2 pr-1"></td>
                        <td className="px-2 py-3" style={{ whiteSpace: 'nowrap' }}>
                          <span className="font-semibold text-base" style={{ color: 'var(--mm-ink)' }}>
                            {viewMode === 'avg' ? '리그 평균' : '리그 총합'}
                          </span>
                          <div className="text-sm font-medium mt-0.5" style={{ color: 'var(--mm-muted)' }}>자격자 {eligible.length}명</div>
                        </td>
                        <td className="hidden xl:table-cell"></td>
                        {COLS.map(({ key }) => (
                          <td key={key} className={`t-td-key tabular-nums ${colHide(key)}`} style={{ whiteSpace: 'nowrap' }}>
                            {fmtCell(key)}
                            {/* 누적이면 모든 칸에 아랫줄 한 줄(야투·3점·자유투의 「시도 N」) — 칸 높이를 맞춘다 */}
                            {viewMode === 'total' && (
                              <span aria-hidden={!(key === 'fgm' || key === 'fg3m' || key === 'ftm') || undefined}
                                className="block h-4 text-[12px] leading-4 font-semibold" style={{ color: 'var(--mm-muted)' }}>
                                {key === 'fgm' || key === 'fg3m' || key === 'ftm' ? `시도 ${key === 'fgm' ? totalFga : key === 'fg3m' ? totalFg3a : totalFta}` : '\u00a0'}
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  )
                })()}
              </table>
            </div>
            </>

            {/* 더 보기 — 이미 받아온 배열을 클라이언트에서 점진 노출한다(서버 재요청 없음).
                세 모드 · 두 뷰 바깥에 한 번만 둔다: 모드마다 복제하면 언젠가 한 곳만 고쳐지고,
                뷰마다 복제하면 두 상태가 갈린다. 남은 인원 수를 라벨에 적어 몇 번 눌러야
                끝인지 미리 가늠할 수 있게 한다(schedule 화면과 같은 관례). */}
            {hiddenCount > 0 && (
              <div className="flex justify-center px-4 py-3" style={{ borderTop: '1px solid var(--mm-rule)' }}>
                <button
                  type="button"
                  onClick={() => setVisibleCount(c => c + REVEAL_STEP)}
                  className="mm-press inline-flex items-center justify-center gap-1.5 text-xs font-bold px-5 py-2.5 min-h-11 transition-colors cursor-pointer hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-muted)', borderRadius: 'var(--mm-radius-ctl)' }}
                >
                  <ChevronDown size={14} aria-hidden />
                  더 보기 ({hiddenCount}명 남음)
                </button>
              </div>
            )}
            {/* 출전이 적어 순위에 없는 선수 — 맨 아래 한 줄로(2026-12-04, 종전 표 머리의 「전체 명단 보기」 단추) */}
            {(showAll || ineligible.length > 0) && (
              <div className="flex justify-center px-4 py-2" style={{ borderTop: '1px solid var(--mm-rule)' }}>
                <button type="button" onClick={toggleShowAll} aria-pressed={showAll}
                  className="inline-flex items-center min-h-11 px-2 text-xs font-bold underline underline-offset-4 cursor-pointer break-keep"
                  style={{ color: 'var(--mm-ink-soft)' }}>
                  {showAll ? '출전 적은 선수 숨기기' : `출전 적은 선수 ${ineligible.length}명 보기`}
                </button>
              </div>
            )}
          </SectionCard>
          </div>
        </>
      )}


    </div>
  )
}

// useSearchParams 는 Suspense 경계 내에서 호출해야 하므로 default export 에서 감싼다.
export default function StatsPageClient({ initial }: { initial: StatsInitial | null }) {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <LeagueStatsPageInner initial={initial} />
    </Suspense>
  )
}
