'use client'
// 「명단」 탭(기록 탭 맨 왼쪽, 종전 「선수」) — 지금 팀에 있는 선수 전원을 카드로 (2026-10-16 부활).
//   예전 명단 화면(roster)을 없앤 뒤 「전체 명단을 한눈에 못 본다」는 요청으로 되살렸다.
//   수정·삭제·분기 배정은 팀 탭 RosterEditor 에만 있다. 여기엔 어드민 「+ 선수 등록」(이름·포지션)만 둔다.
//   숫자(출석일·열린 날)는 /roster-cards 가 computeLeagueStats 캐시에서 그대로 가져온다(선수 카드·스탯 탭과 같은 값).
//   사용자 피드백(2026-10-16): 등번호·출석 막대·게스트는 보이지 않는다. 얼굴을 크게.
//   2026-11-08 운영진: 소속팀(그 분기 · 지금 분기면 이 달 정규)·+1 을 보이고, 기본 정렬 = 출석순,
//   팀·포지션 필터 칩(여러 개 고르기 — 같은 묶음 안은 「또는」, 팀과 포지션 사이는 「그리고」).
import { parseRosterPaste } from '@/lib/club/rosterPaste'
import { teamChipName } from '@/lib/league/teamShortName'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { BadgeCheck, Check, ChevronDown, Download, Loader2, SlidersHorizontal, Pencil, Plus, Search, Upload, UserX, Users } from 'lucide-react'
import SlideMark from '@/components/league/ui/SlideMark'
import Fold from '@/components/league/ui/Fold'
import dynamic from 'next/dynamic'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { Chip, EmptyState, SectionCard, Sheet } from '@/components/league/ui'
import StatsGroupTabs from '@/components/league/StatsGroupTabs'
import { useLeagueQuarter } from '@/contexts/LeagueQuarterContext'
import { useParams } from 'next/navigation'
import { useOpenPlayerCard } from '@/contexts/PlayerCardContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import type { RosterCard, RosterCardsResponse } from '@/app/api/leagues/[leagueId]/roster-cards/route'
import { COURT_GROUPS, POSITION_GROUPS, courtGroupOf, positionGroupLabel, positionGroupOf, type CourtGroupCode, type PositionGroupCode } from '@/lib/league/positionGroup'

type Period = 'quarter' | 'all'
/** 팀 필터의 「비정규」 칸 — 그 분기 정규 팀이 없는 선수(리더보드와 같은 칩, 2026-12-08 운영진) */
const IRREGULAR = '__irregular'
// 2026-11-04 운영진: 선수 탭 = 「명단」(기록 탭 맨 왼쪽). 순위(득점·리바… 칩 15개 · 하루 평균/누적)는
//   리더보드 한 곳으로 모았다 — 두 화면이 같은 숫자를 같은 방식으로 줄 세우고 있었다.
//   여기 남은 정렬은 이름순 · 출석순 둘뿐. 되돌리기: docs/renewal-rollback.md 의 M3.
type Order = 'name' | 'attendance'
const ORDERS: { key: Order; label: string }[] = [{ key: 'attendance', label: '출석순' }, { key: 'name', label: '이름순' }]

// 포지션은 가드·포워드·센터 세 가지(2026-10-17). 옛 5코드(PG·SG…)는 positionGroupOf 로 묶어 읽는다.
const OPTIMIZABLE = /^https:\/\/[^/]+\.supabase\.(co|in)\//

/** 카드의 positions(저장 문자열을 쉼표로 쪼갠 것) → 그룹 하나 */
function groupOfCard(p: RosterCard): PositionGroupCode | null {
  return positionGroupOf(p.positions.join(','))
}

/** 폰 폭(640px 미만) — 폰에서는 순위를 사진 카드 대신 목록으로 그린다(2026-11-04) */
function useIsPhone() {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const on = () => setPhone(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return phone
}

// 명단 편집(선수 정보·키·+1·가입률·달별 정규·분기 관리) — 2026-11-14 운영진: 팀 탭에서 「명단」 탭 「편집」으로 옮김. ?edit=1 일 때만 받는다.
const RosterEditor = dynamic(() => import('../teams/_components/RosterEditor'), { ssr: false })

export default function PlayersPageClient({ leagueId }: { leagueId: string }) {
  const isPhone = useIsPhone()
  const openCard = useOpenPlayerCard()
  const { isEditMode, leagueHeaders } = useLeagueEditMode()
  const [data, setData] = useState<RosterCardsResponse | null>(null)
  const [error, setError] = useState(false)
  const [order, setOrder] = useState<Order>('attendance')
  // 필터 — 빈 집합이면 전부. 팀끼리·포지션끼리는 「또는」, 둘 사이는 「그리고」
  const [teamSel, setTeamSel] = useState<Set<string>>(new Set())
  const [posSel, setPosSel] = useState<Set<CourtGroupCode>>(new Set())
  const toggleIn = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n }
  const resetFilters = () => { track('roster_click', { what: 'filter_reset' }); setTeamSel(new Set()); setPosSel(new Set()) }
  const { orgSlug } = useParams<{ orgSlug: string }>()
  const [addOpen, setAddOpen] = useState(false)
  // 등록하면 명단 편집(게스트 이름 칸)도 다시 읽게 한다
  const [rosterKey, setRosterKey] = useState(0)
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const editing = isEditMode && searchParams.get('edit') === '1'
  const { selectedQuarterId: editQId, quarters: editQuarters, reloadQuarters } = useLeagueQuarter()
  const [editTeams, setEditTeams] = useState<React.ComponentProps<typeof RosterEditor>['teams']>([])
  useEffect(() => {
    if (!editing || !editQId) return
    let cancelled = false
    const url = editQId === 'all' ? `/api/leagues/${leagueId}/teams` : `/api/leagues/${leagueId}/teams?quarterId=${editQId}`
    fetch(url).then(r => (r.ok ? r.json() : null)).then(ts => { if (!cancelled && Array.isArray(ts)) setEditTeams(ts) }).catch(() => null)
    return () => { cancelled = true }
  }, [leagueId, editQId, editing])
  function toggleEditing() {
    track('roster_click', { what: editing ? 'edit_close' : 'edit' })
    const qs = new URLSearchParams(searchParams.toString())
    if (editing) { qs.delete('edit'); void reloadQuarters(); refetchRef.current?.() } else qs.set('edit', '1')
    const q = qs.toString()
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false })
  }
  const refetchRef = useRef<(() => void) | null>(null)

  // 분기는 고르지 않는다(2026-12-08 운영진) — 늘 서버가 고른 지금 분기 기준.
  const [filterOpen, setFilterOpen] = useState(false)

  const load = useCallback(async () => {
    const r = await fetch(`/api/leagues/${leagueId}/roster-cards`, { cache: 'no-store' })
    if (!r.ok) throw new Error(String(r.status))
    return (await r.json()) as RosterCardsResponse
  }, [leagueId])

  useEffect(() => {
    let alive = true
    load()
      .then(d => { if (alive) { setData(d); setError(false) } })
      .catch(() => { if (alive) setError(true) })
    return () => { alive = false }
  }, [load])

  const refetch = useCallback(() => {
    load().then(d => { setData(d); setError(false) }).catch(() => {})
  }, [load])
  useEffect(() => { refetchRef.current = refetch }, [refetch])
  // 편집 중(?edit=1)이면 위 명단 카드를 눌러 연 선수 카드에서 고치고 지운다 — 아래 「선수 정보 고치기」 목록과 명단이 두 벌이던 것을 합쳤다(2026-12-08 운영진)
  const editHooks = editing ? { onSaved: refetch, onDeleted: refetch } : {}

  // 기본 기간 = 이번 분기. 분기에 열린 날이 아직 0일이면(분기 첫 주 전) 전체로 시작한다.
  const effPeriod: Period = (data?.quarter && data.quarter.total_rounds > 0 ? 'quarter' : 'all')
  const totalRounds = effPeriod === 'quarter' ? (data?.quarter?.total_rounds ?? 0) : (data?.all_total_rounds ?? 0)

  const attOf = useCallback(
    (p: RosterCard) => (effPeriod === 'quarter' ? (p.attendance.quarter ?? { gp: 0, rate: 0 }) : p.attendance.all),
    [effPeriod],
  )

  // 출석순은 공동 순위(1·2·2·4) — 출석률이 같으면 같은 순위. 이름순에는 순위 번호가 없다.
  const { list, rankOf } = useMemo(() => {
    const rows = (data?.players ?? []).filter(p =>
      (teamSel.size === 0 || teamSel.has(p.team?.id ?? IRREGULAR)) &&
      (posSel.size === 0 || (() => { const g = courtGroupOf(p.positions.join(',')); return g != null && posSel.has(g) })()))
    const byName = (a: RosterCard, b: RosterCard) => a.name.localeCompare(b.name, 'ko')
    const ranks = new Map<string, number>()
    if (order === 'name') return { list: [...rows].sort(byName), rankOf: ranks }
    const att = [...rows].sort((a, b) => attOf(b).rate - attOf(a).rate || attOf(b).gp - attOf(a).gp || byName(a, b))
    let prev = NaN, rank = 0
    att.forEach((p, i) => { const v = attOf(p).rate; if (v !== prev) { rank = i + 1; prev = v } ranks.set(p.id, rank) })
    return { list: att, rankOf: ranks }
  }, [data, order, attOf, teamSel, posSel])

  const total = data?.players.length ?? 0
  const members = (data?.players ?? []).filter(p => p.has_account).length

  return (
    <div className="mm-brand space-y-3 lg:space-y-4">
      {/* 「기록」 탭 서브탭 — 리더보드 · 선수 · 팀 (2026-11 운영진) */}
      <StatsGroupTabs base={`/league/${orgSlug}/${leagueId}`} active="players" />
      <SectionCard pad="none">
        <div className="px-4 py-4 lg:px-6 lg:py-5 space-y-3">
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h1 className="mm-page-title">명단</h1>
              <p className="text-sm mt-1 tabular-nums" style={{ color: 'var(--mm-muted)' }}>
                {data ? <>선수 {total}명{isEditMode && <> · 가입 {members}명</>}</> : ' '}
              </p>
              {editing && <p className="text-sm mt-0.5 font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>선수를 누르면 고치기·삭제.</p>}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {isEditMode && (
                <button
                  type="button"
                  onClick={toggleEditing}
                  aria-pressed={editing}
                  className="inline-flex items-center gap-1 px-3 min-h-11 text-sm font-black whitespace-nowrap cursor-pointer"
                  style={editing
                    ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-chip)' }
                    : { background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}
                >
                  <Pencil size={15} aria-hidden /><span className="hidden sm:inline">{editing ? '편집 닫기' : '편집'}</span><span className="sm:hidden">{editing ? '닫기' : '편집'}</span>
                </button>
              )}
              {isEditMode && (
                <button
                  type="button"
                  onClick={() => { track('roster_click', { what: 'add' }); setAddOpen(true) }}
                  className="mm-press inline-flex items-center gap-1 px-3 min-h-11 text-sm font-black whitespace-nowrap cursor-pointer transition-[filter] duration-200 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-chip)' }}
                >
                  <Plus size={16} aria-hidden />등록
                </button>
              )}
            </div>
          </div>

          {data && (() => {
            // 필터 = 평소 접힘 · 리더보드와 같은 모양(2026-12-08 운영진). 분기는 고르지 않는다 — 지금 분기 기준.
            //   정렬 = 칸이 맞붙은 판(하나만) · 팀·포지션 = 떨어진 알약 + 고르면 체크(여러 개) · 비정규만 옅은 회색.
            const ROW_LABEL = 'shrink-0 w-12 whitespace-nowrap text-xs font-bold text-[color:var(--mm-muted)]'
            const panelWrap: React.CSSProperties = { background: 'var(--mm-rule)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }
            const panelBtn = (on: boolean): React.CSSProperties => on
              ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }
              : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)' }
            const hasIrregular = data.players.some(p => p.team == null)
            const teamOpts = [...data.teams.map(t => ({ id: t.id, label: teamChipName(t.name) })),
              ...(hasIrregular ? [{ id: IRREGULAR, label: '비정규' }] : [])]
            const pill = (key: string, label: string, on: boolean, onClick: () => void, faint = false) => (
              <Chip key={key} as="button" size="xs" selected={on} icon={on ? Check : undefined}
                className={`flex-1 sm:flex-none min-w-0 !px-1 sm:!px-2.5 whitespace-nowrap ${faint && !on ? '!text-[color:var(--mm-muted)] !bg-[color:color-mix(in_srgb,var(--mm-muted)_12%,var(--mm-panel))]' : ''}`}
                onClick={onClick}>
                {label}
              </Chip>
            )
            const summary = [
              effPeriod === 'all' ? '전체 기간' : (data.quarter?.label ?? '이번 분기'),
              ORDERS.find(o => o.key === order)?.label ?? '',
              teamSel.size ? teamOpts.filter(t => teamSel.has(t.id)).map(t => t.label).join('·') : '모든 팀',
              posSel.size ? COURT_GROUPS.filter(g => posSel.has(g.code)).map(g => g.label).join('·') : '모든 포지션',
            ]
            return (
              <div className="space-y-2">
                <button type="button" onClick={() => setFilterOpen(o => !o)} aria-expanded={filterOpen}
                  className="mm-press w-full min-h-11 px-3 flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <SlidersHorizontal size={16} aria-hidden className="shrink-0" style={{ color: 'var(--mm-ink)' }} />
                  <span className="text-sm font-bold shrink-0" style={{ color: 'var(--mm-ink)' }}>필터</span>
                  <span className="flex-1 min-w-0 text-xs font-semibold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
                    {summary.map((t, i) => <Fragment key={i}>{i > 0 ? ' · ' : ''}<span className="whitespace-nowrap">{t}</span></Fragment>)}
                  </span>
                  <ChevronDown size={18} aria-hidden className={`shrink-0 transition-transform duration-200 motion-reduce:transition-none ${filterOpen ? 'rotate-180' : ''}`} />
                </button>
                <Fold open={filterOpen} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className={ROW_LABEL} aria-hidden>정렬</span>
                    <div role="group" aria-label="정렬" className="mm-seg w-full sm:w-auto gap-px overflow-hidden mm-slide" style={panelWrap}>
                      <SlideMark />
                      {ORDERS.map(o => (
                        <button key={o.key} type="button" aria-pressed={order === o.key}
                          onClick={() => { track('roster_click', { what: `sort_${o.key}` }); setOrder(o.key) }}
                          className="min-h-11 px-1 sm:px-4 text-sm font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)]"
                          style={panelBtn(order === o.key)}>
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {teamOpts.length > 0 && (
                    <div role="group" aria-label="팀" className="flex flex-nowrap items-center gap-1">
                      <span className={ROW_LABEL} aria-hidden>팀</span>
                      {teamOpts.map(t => pill(t.id, t.label, teamSel.has(t.id),
                        () => { track('roster_click', { what: 'filter_team' }); setTeamSel(prev => toggleIn(prev, t.id)) }, t.id === IRREGULAR))}
                    </div>
                  )}
                  <div role="group" aria-label="포지션" className="flex flex-nowrap items-center gap-1">
                    <span className={ROW_LABEL} aria-hidden>포지션</span>
                    {COURT_GROUPS.map(g => pill(g.code, g.label, posSel.has(g.code),
                      () => { track('roster_click', { what: 'filter_pos' }); setPosSel(prev => toggleIn(prev, g.code)) }))}
                  </div>
                  {(teamSel.size > 0 || posSel.size > 0) && (
                    <button type="button" onClick={resetFilters}
                      className="inline-flex items-center min-h-9 px-1 text-xs font-bold underline underline-offset-4 cursor-pointer"
                      style={{ color: 'var(--mm-ink-soft)' }}>
                      필터 풀기
                    </button>
                  )}
                </Fold>
              </div>
            )
          })()}

        </div>
      </SectionCard>

      {error ? (
        <SectionCard><EmptyState icon={UserX} title="명단을 불러오지 못했어요" description="잠시 뒤 다시 열어 주세요." /></SectionCard>
      ) : !data ? (
        <CardGrid>
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="aspect-[4/5.6] mm-shimmer" style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }} />
          ))}
        </CardGrid>
      ) : list.length === 0 ? (
        <SectionCard>
          <EmptyState
            icon={total === 0 ? Users : Search}
            title={total === 0 ? '아직 등록된 선수가 없어요' : '조건에 맞는 선수가 없어요'}
            action={total > 0 ? (
              <Chip as="button" size="md" onClick={resetFilters}>필터 풀기</Chip>
            ) : undefined}
          />
        </SectionCard>
      ) : isPhone ? (
        // 폰: 작은 사진 카드 3칸(넓은 폰 4칸) — 세로 목록은 길었다(2026-12-07 운영진)
        <ol className="grid grid-cols-3 min-[480px]:grid-cols-4 gap-2" data-testid="roster-phone-grid">
          {list.map((p, i) => {
            const rank = order === 'attendance' ? (rankOf.get(p.id) ?? null) : null
            const a = attOf(p)
            return (
              <li key={p.id} className="min-w-0">
                <PhoneTile p={p} rank={rank} priority={i < 6}
                  att={totalRounds === 0 ? null : { pct: Math.round(a.rate * 100), gp: a.gp, total: a.total ?? totalRounds }}
                  onOpen={openCard ? () => { track('roster_click', { what: 'card' }); openCard({
                    playerId: p.id,
                    playerName: p.name,
                    quarterId: effPeriod === 'quarter' ? (data.quarter?.id ?? 'all') : 'all',
                    ...editHooks,
                  }) } : undefined} />
              </li>
            )
          })}
        </ol>
      ) : (
        <CardGrid>
          {list.map((p, i) => (
            <PlayerCardTile
              key={p.id}
              p={p}
              gp={attOf(p).gp}
              rate={attOf(p).rate}
              stat={null}
              total={attOf(p).total}
              totalRounds={totalRounds}
              priority={i < 4}
              onOpen={openCard ? () => { track('roster_click', { what: 'card' }); openCard({
                playerId: p.id,
                playerName: p.name,
                quarterId: effPeriod === 'quarter' ? (data.quarter?.id ?? 'all') : 'all',
                ...editHooks,
              }) } : undefined}
            />
          ))}
        </CardGrid>
      )}

      {editing && editQId && <RosterEditor key={rosterKey} leagueId={leagueId} quarterId={editQId} teams={editTeams} quarters={editQuarters} />}

      {isEditMode && (
        <AddPlayerSheet
          open={addOpen}
          onClose={() => setAddOpen(false)}
          leagueId={leagueId}
          headers={leagueHeaders}
          quarterIds={editQuarters.map(q => q.id)}
          onAdded={() => { refetch(); setRosterKey(k => k + 1) }}
        />
      )}
    </div>
  )
}

function PhoneTile({ p, rank, att, priority, onOpen }: {
  p: RosterCard; rank: number | null; att: { pct: number; gp: number; total: number } | null; priority: boolean; onOpen?: () => void
}) {
  // 가입·미가입 표시는 운영진에게만(2026-12-04 — 회원에게는 쓸모없는 정보)
  const showJoin = useLeagueEditMode().isEditMode
  const group = groupOfCard(p)
  const initial = p.name.trim().charAt(0) || '?'
  return (
    <button type="button" onClick={onOpen} disabled={!onOpen}
      className="mm-press w-full h-full flex flex-col overflow-hidden text-left cursor-pointer disabled:cursor-default border border-[color:var(--mm-rule)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
      style={{ background: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-ctl)' }}
      aria-label={`${p.name}${rank != null ? ` 출석 ${rank}위` : ''} 선수 카드 열기`}>
      <span className="relative block w-full aspect-square overflow-hidden" style={{ background: 'var(--mm-panel-alt)' }}>
        {p.photo_url ? (
          OPTIMIZABLE.test(p.photo_url) ? (
            <Image src={p.photo_url} alt="" fill sizes="34vw" preload={priority} className="object-cover object-top" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- 옵티마이저 허용 호스트가 아님(Avatar 와 같은 규칙)
            <img src={p.photo_url} alt="" loading={priority ? 'eager' : 'lazy'} className="absolute inset-0 w-full h-full object-cover object-top" />
          )
        ) : (
          <span aria-hidden className="absolute inset-0 flex items-center justify-center font-black text-3xl select-none" style={{ color: 'var(--mm-muted)' }}>{initial}</span>
        )}
        {rank != null && (
          <span className="absolute left-1 top-1 min-w-6 h-6 px-1 inline-flex items-center justify-center font-jersey font-black text-[13px] tabular-nums"
            style={rank <= 3
              ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }
              : { background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}>
            {rank}
          </span>
        )}
        {p.plus_one && (
          <span className="absolute right-1 top-1 h-5 px-1 inline-flex items-center font-black text-[12px] tabular-nums"
            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }}>+1</span>
        )}
      </span>
      <span className="flex flex-col gap-0.5 px-1.5 py-1.5 min-w-0 flex-1">
        <span className="font-black text-sm leading-tight break-keep" style={{ color: 'var(--mm-ink)' }}>{p.name}</span>
        <span className="text-[12px] font-bold leading-tight break-keep" style={{ color: p.team ? 'var(--mm-ink-soft)' : 'var(--mm-muted)' }}>
          <span className="whitespace-nowrap">{p.team ? teamChipName(p.team.name) : '비정규'}</span>
          {group && <> · <span className="whitespace-nowrap">{positionGroupLabel(group)}</span></>}
        </span>
        <span className="mt-auto pt-0.5 text-[12px] tabular-nums leading-tight" style={{ color: 'var(--mm-muted)', opacity: rank == null && att ? 0.7 : 1 }}>
          {att ? <>출석 <span className="font-bold" style={{ color: 'var(--mm-ink)' }}>{att.pct}%</span></> : '출석 –'}
          {showJoin && !p.has_account && <span className="block">미가입</span>}
        </span>
      </span>
    </button>
  )
}

/** 소속팀(색 점 + 이름) · +1 — 정규가 아니면 「비정규」 */
function TeamBadge({ p }: { p: RosterCard }) {
  const h = 'h-6 text-[12px]'
  return (
    <>
      <span className={`inline-flex items-center gap-1 px-1.5 font-bold whitespace-nowrap ${h}`}
        style={{ background: 'var(--mm-panel-alt)', color: p.team ? 'var(--mm-ink)' : 'var(--mm-muted)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}>
        {p.team ? p.team.name : '비정규'}
      </span>
      {p.plus_one && (
        <span className={`inline-flex items-center px-1.5 font-black tabular-nums ${h}`}
          title="플러스원 — 야투 성공마다 1점 더"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }}>
          +1
        </span>
      )}
    </>
  )
}

function CardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 lg:gap-3">{children}</div>
}

function PlayerCardTile({ p, gp, rate, total, totalRounds, priority, onOpen, stat }: {
  p: RosterCard; gp: number; rate: number; total?: number; totalRounds: number; priority: boolean; onOpen?: () => void
  /** 고른 순위 지표 — 없으면(출석·이름 정렬) 종전처럼 출석만 */
  stat: { label: string; main: string; sub: string | null; rank: number | null } | null
}) {
  // 가입·미가입 표시는 운영진에게만(2026-12-04 — 회원에게는 쓸모없는 정보)
  const showJoin = useLeagueEditMode().isEditMode
  const pct = Math.round(rate * 100)
  const noRounds = totalRounds === 0
  const initial = p.name.trim().charAt(0) || '?'
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!onOpen}
      className="group text-left min-w-0 flex flex-col overflow-hidden cursor-pointer transition-[translate,scale,border-color] duration-200 border border-[color:var(--mm-rule)] hover:-translate-y-0.5 hover:border-[color:var(--mm-yellow-strong)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[color:var(--mm-yellow-strong)] active:translate-y-0 disabled:cursor-default disabled:hover:translate-y-0 disabled:hover:border-[color:var(--mm-rule)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      style={{ background: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-ctl)' }}
      aria-label={`${p.name} 선수 카드 열기`}
    >
      {/* 얼굴이 주인공 — 카드 폭 전체, 4:5 */}
      <div className="relative w-full aspect-[4/5] overflow-hidden" style={{ background: 'var(--mm-panel-alt)' }}>
        {p.photo_url ? (
          OPTIMIZABLE.test(p.photo_url) ? (
            <Image
              src={p.photo_url}
              alt=""
              fill
              sizes="(min-width:1280px) 20vw, (min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
              preload={priority}
              className="object-cover object-top transition-[filter,scale] duration-300 ease-out group-hover:brightness-105 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- 옵티마이저 허용 호스트가 아님(Avatar 와 같은 규칙)
            <img src={p.photo_url} alt="" loading={priority ? 'eager' : 'lazy'} className="absolute inset-0 w-full h-full object-cover object-top" />
          )
        ) : (
          <span aria-hidden className="absolute inset-0 flex items-center justify-center font-black text-5xl lg:text-6xl select-none" style={{ color: 'var(--mm-muted)' }}>
            {initial}
          </span>
        )}
        {stat?.rank != null && (
          <span
            className="absolute left-2 top-2 min-w-8 h-8 px-1.5 inline-flex items-center justify-center font-jersey font-black text-lg tabular-nums"
            style={stat.rank <= 3
              ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }
              : { background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}
            aria-label={`${stat.label} ${stat.rank}위`}
          >
            {stat.rank}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1.5 p-2.5 lg:p-3 min-w-0 flex-1">
        <p className="font-black text-[15px] lg:text-base leading-tight truncate" style={{ color: 'var(--mm-ink)' }}>{p.name}</p>
        <div className="flex flex-wrap gap-1 min-h-6">
          {groupOfCard(p) && (
            <span
              className="inline-flex items-center h-6 px-1.5 text-[12px] font-bold"
              style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}
            >
              {positionGroupLabel(groupOfCard(p))}
            </span>
          )}
          <TeamBadge p={p} />
          {showJoin && (p.has_account
            ? <Chip tone="positive" icon={BadgeCheck}>가입</Chip>
            : <Chip tone="neutral">미가입</Chip>)}
        </div>
        {stat ? (
          // 고른 지표 숫자 하나를 크게 + 성공률은 성공/시도 — 순위 밖(출전일·시도 부족)이면 흐리게
          <div className="mt-auto" style={{ opacity: stat.rank == null ? 0.5 : 1 }}>
            <p className="flex items-baseline gap-1">
              <span className="font-jersey font-black tabular-nums leading-none text-[26px]" style={{ color: 'var(--mm-ink)' }}>{stat.main}</span>
              <span className="text-xs font-bold truncate" style={{ color: 'var(--mm-muted)' }}>{stat.label}</span>
            </p>
            {stat.sub && <p className="text-xs tabular-nums mt-0.5" style={{ color: 'var(--mm-muted)' }}>{stat.sub}</p>}
          </div>
        ) : (
          <p className="mt-auto text-xs tabular-nums" style={{ color: 'var(--mm-muted)' }}>
            출석 {noRounds ? '–' : <>{gp}/{total ?? totalRounds}일 · <span className="font-bold" style={{ color: 'var(--mm-ink)' }}>{pct}%</span></>}
          </p>
        )}
      </div>
    </button>
  )
}

function AddPlayerSheet({ open, onClose, leagueId, headers, quarterIds, onAdded }: {
  open: boolean; onClose: () => void; leagueId: string; headers: Record<string, string>; quarterIds: string[]; onAdded: () => void
}) {
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<PositionGroupCode | null>(null)
  const [saving, setSaving] = useState(false)
  const [bulkUploading, setBulkUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [pasteText, setPasteText] = useState('')
  const pasted = useMemo(() => parseRosterPaste(pasteText), [pasteText])

  // 여러 명 저장 한 벌 — 붙여 넣기·엑셀이 같이 쓴다. 이미 있는 이름은 서버가 건너뛰고, 새 선수는 모든 분기에 비정규로.
  async function sendBulk(list: { name: string; position: string | null; birth_date: string | null; number: number | null }[]) {
    const res = await fetch(`/api/leagues/${leagueId}/players/bulk`, {
      method: 'POST', headers, body: JSON.stringify({ players: list }),
    })
    const data = await res.json().catch(() => null) as { inserted?: number; ids?: string[]; skipped?: string[]; error?: string } | null
    if (!res.ok) { toast.error(res.status === 401 ? '어드민만 등록할 수 있어요' : (data?.error ?? '등록하지 못했어요')); return false }
    const ids = data?.ids ?? []
    if (ids.length && quarterIds.length) {
      await Promise.all(ids.flatMap(id => quarterIds.map(qid => fetch(`/api/leagues/${leagueId}/quarters/${qid}/players`, {
        method: 'PATCH', headers, body: JSON.stringify({ league_player_id: id, team_id: null, is_regular: false }),
      }).catch(() => null))))
    }
    const skipped = data?.skipped ?? []
    toast.success(`${data?.inserted ?? 0}명 등록${skipped.length ? ` · 이미 있음 ${skipped.length}명 건너뜀` : ''}`)
    setName(''); setPicked(null); setPasteText('')
    onClose()
    onAdded()
    return true
  }

  async function submitPaste() {
    if (pasted.rows.length === 0) return
    setBulkUploading(true)
    try {
      await sendBulk(pasted.rows.map(r => ({
        name: r.name,
        position: r.position ? (positionGroupOf(r.position) ?? r.position) : null,
        birth_date: r.birth6 ? `${Number(r.birth6.slice(0, 2)) > 40 ? '19' : '20'}${r.birth6.slice(0, 2)}-${r.birth6.slice(2, 4)}-${r.birth6.slice(4, 6)}` : null,
        number: r.number,
      })))
    } catch {
      toast.error('등록하지 못했어요. 잠시 뒤 다시 해 주세요')
    } finally {
      setBulkUploading(false)
    }
  }

  // 엑셀 여러 명 등록 — 옛 명단 편집 「템플릿·대량 등록」을 이 창으로 옮겼다(2026-12-08 운영진 「등록 단추 하나로」)
  async function downloadTemplate() {
    const xlsx = await import('xlsx')
    const ws = xlsx.utils.aoa_to_sheet([
      ['이름', '등번호', '포지션', '생년월일'],
      ['홍길동', 7, 'G', '1995-03-15'],
      ['김철수', 23, 'F', '1998-07-22'],
    ])
    ws['!cols'] = [{ wch: 12 }, { wch: 8 }, { wch: 10 }, { wch: 14 }]
    const wb = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(wb, ws, '선수명단')
    xlsx.writeFile(wb, '선수명단_템플릿.xlsx')
  }

  async function handleBulkUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setBulkUploading(true)
    try {
      const xlsx = await import('xlsx')
      const wb = xlsx.read(await file.arrayBuffer())
      const rows = xlsx.utils.sheet_to_json<Record<string, string | number>>(wb.Sheets[wb.SheetNames[0]], { defval: '' })
      const uploadPlayers = rows
        .filter(r => String(r['이름'] ?? '').trim())
        .map(r => {
          const rawPos = String(r['포지션'] ?? '').trim()
          return {
            name: String(r['이름']).trim(),
            position: rawPos ? (positionGroupOf(rawPos) ?? rawPos) : null,
            birth_date: String(r['생년월일'] ?? '').trim() || null,
            number: /^\d{1,3}$/.test(String(r['등번호'] ?? '').trim()) ? Number(String(r['등번호']).trim()) : null,
          }
        })
      if (uploadPlayers.length === 0) { toast.error('파일에 선수 이름이 없어요'); return }
      await sendBulk(uploadPlayers)
    } catch {
      toast.error('파일을 읽지 못했어요')
    } finally {
      setBulkUploading(false)
    }
  }

  function close() {
    if (saving) return
    setName(''); setPicked(null); setPasteText('')
    onClose()
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault()
    const clean = name.trim()
    if (!clean) { toast.error('이름을 입력해 주세요'); return }
    setSaving(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/players`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: clean, position: picked }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => null) as { error?: string } | null
        toast.error(res.status === 401 ? '어드민만 등록할 수 있어요' : (j?.error ?? '등록하지 못했어요'))
        return
      }
      // 모든 분기에 비정규로 넣어 둔다(옛 명단 편집 「선수 추가」와 같은 동작)
      const created = await res.json().catch(() => null) as { id?: string } | null
      if (created?.id && quarterIds.length > 0) {
        await Promise.all(quarterIds.map(qid => fetch(`/api/leagues/${leagueId}/quarters/${qid}/players`, {
          method: 'PATCH', headers,
          body: JSON.stringify({ league_player_id: created.id, team_id: null, is_regular: false }),
        }).catch(() => null)))
      }
      toast.success(`${clean} 선수를 등록했어요`)
      setName(''); setPicked(null)
      onClose()
      onAdded()
    } catch {
      toast.error('등록하지 못했어요. 잠시 뒤 다시 해 주세요')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={close} title="선수 등록" width="sm">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>이름 (필수)</span>
          <input
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={30}
            placeholder="예: 홍길동"
            className="mt-1 w-full min-h-11 px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}
          />
        </label>
        <fieldset>
          <legend className="text-xs font-bold mb-1.5" style={{ color: 'var(--mm-muted)' }}>포지션 (선택)</legend>
          <div className="mm-seg gap-1.5">
            {POSITION_GROUPS.map(({ code, label }) => {
              const on = picked === code
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked(on ? null : code)}
                  className="min-h-11 min-w-11 px-3 text-sm font-bold cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={on
                    ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)', border: '1px solid var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }
                    : { background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </fieldset>
        <p className="text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>팀 배정은 「편집」의 달별 정규 멤버에서.</p>
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={close}
            className="flex-1 min-h-11 text-sm font-bold cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-chip)' }}
          >
            취소
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="mm-press flex-1 inline-flex items-center justify-center gap-1 min-h-11 text-sm font-black cursor-pointer transition-[filter] duration-200 hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-chip)' }}
          >
            {saving && <Loader2 size={14} className="animate-spin" aria-hidden />}등록
          </button>
        </div>
      </form>
      <div className="mt-4 pt-3 space-y-2" style={{ borderTop: '1px solid var(--mm-rule)' }}>
        <p className="text-sm font-bold break-keep" style={{ color: 'var(--mm-ink)' }}>여러 명 한 번에</p>
        <p className="text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>한 줄에 한 명. 「이름 — 등번호」 그대로 붙여 넣기.</p>
        <textarea
          value={pasteText}
          onChange={e => setPasteText(e.target.value)}
          rows={5}
          placeholder={'윤지용 — 1번\n전영현 — 2번\n홍길동 G 7'}
          aria-label="여러 명 붙여 넣기"
          className="w-full px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}
        />
        {pasted.rows.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="읽은 선수">
            {pasted.rows.map(r => (
              <li key={r.name} className="px-2 py-1 text-xs font-bold whitespace-nowrap" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}>
                {r.number !== null && <span className="tabular-nums" style={{ color: 'var(--mm-muted)' }}>{r.number} </span>}{r.name}
              </li>
            ))}
          </ul>
        )}
        {pasted.problems.length > 0 && (
          <p className="text-xs break-keep" style={{ color: 'var(--mm-danger, #b42318)' }}>{pasted.problems.join(' · ')}</p>
        )}
        <button
          type="button"
          onClick={submitPaste}
          disabled={bulkUploading || pasted.rows.length === 0}
          className="mm-press w-full inline-flex items-center justify-center gap-1 min-h-11 text-sm font-black cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-chip)' }}
        >
          {bulkUploading && <Loader2 size={14} className="animate-spin" aria-hidden />}{pasted.rows.length > 0 ? `${pasted.rows.length}명 등록` : '여러 명 등록'}
        </button>
        <p className="pt-2 text-xs font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>엑셀로도 돼요.</p>
        <div className="mm-seg mm-seg-full gap-2">
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-chip)' }}
          >
            <Download size={14} aria-hidden />양식 받기
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={bulkUploading}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors duration-200 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-chip)' }}
          >
            {bulkUploading ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Upload size={14} aria-hidden />}엑셀 올리기
          </button>
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleBulkUpload} />
        </div>
      </div>
    </Sheet>
  )
}
