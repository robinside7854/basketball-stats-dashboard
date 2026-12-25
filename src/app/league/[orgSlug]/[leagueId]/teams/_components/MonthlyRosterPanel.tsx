'use client'
// 달별 정규 멤버 (마이그레이션 120, 2026-11-07 운영진 요청 — 「달마다 정규가 정해지기도 한다」)
//
// 2026-11-08 운영진: 분기를 먼저 고르지 않고 **달을 바로 고른다** · 팀 고르기 대신
//   **선수 이름을 마우스로 끌어 팀 칸에 놓는다**(PC 전용 작업).
//   달이 든 분기는 날짜로 찾는다 — 그 분기 소속이 「기본값」, 여기서 옮긴 것이 「이 달만」이다.
// 고친 달의 경기만 기록 화면 명단이 바뀐다. 순위·팀 이름·스탯은 계속 분기 단위.
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, RotateCcw, GripVertical, Crown, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { SegBoard } from '@/components/league/ui/SegBoard'
import RosterFoldRow from './RosterFoldRow'
import { UNIFORMS, UNIFORM_LABEL, type Uniform } from '@/lib/league/uniformPhoto'
import { monthsBetween, monthLabel, monthOf } from '@/lib/league/monthlyRoster'
import type { Quarter } from '@/types/league'
import type { Team } from '../_types'

type Row = {
  id: string
  name: string
  is_active?: boolean | null
  is_guest?: boolean | null
  team_id: string | null
  is_regular: boolean | null
  month_override?: boolean
  quarter_team_id?: string | null
  quarter_is_regular?: boolean | null
}

type Overrides = Record<string, Record<string, { name: string | null; color: string | null }>>

/** 「정규 아님」 칸 */
const NONE = '__none__'

function todayKst(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
}

/** 다음 달(YYYY-MM-01) */
function nextMonthOf(m: string): string {
  const y = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7))
  return mm === 12 ? `${y + 1}-01-01` : `${y}-${String(mm + 1).padStart(2, '0')}-01`
}

export default function MonthlyRosterPanel({ leagueId, quarters, teams, teamOverrides, headers, onChanged, leaders, onToggleLeader, open, onToggle }: {
  onChanged?: () => void
  /** 접힌 줄(2026-12-19) — 접혀 있어도 이번 달 요약을 위해 그 달 명단은 읽는다 */
  open: boolean
  onToggle: () => void
  /** 분기 → 팀 → 팀장 선수 id. 팀장은 분기 단위다(league_quarter_leaders) */
  leaders: Record<string, Record<string, string | null>>
  onToggleLeader: (quarterId: string, teamId: string, playerId: string) => void
  leagueId: string
  quarters: Quarter[]
  teams: Team[]
  teamOverrides: Overrides
  headers: HeadersInit
}) {
  // 달 → 그 달이 든 분기. 기간이 없는 분기·대회는 뺀다(어느 달인지 알 수 없고, 대회엔 정규가 없다).
  const monthQuarter = useMemo(() => {
    const map = new Map<string, Quarter>()
    const list = quarters
      .filter(q => q.kind !== 'tournament')
      .slice()
      .sort((a, b) => (a.year - b.year) || (a.quarter - b.quarter))
    for (const q of list) for (const m of monthsBetween(q.start_date, q.end_date)) map.set(m, q)
    return map
  }, [quarters])
  const months = useMemo(() => [...monthQuarter.keys()].sort(), [monthQuarter])

  const todayMonth = monthOf(todayKst())!
  const refYear = Number(todayMonth.slice(0, 4))

  // 고르기 전 기본 = 오늘의 달(없으면 마지막 달) — 상태로 옮겨 담지 않고 계산한다
  const [picked, setMonth] = useState<string>('')
  const month = picked || (months.includes(todayMonth) ? todayMonth : (months[months.length - 1] ?? ''))
  const [rows, setRows] = useState<Row[]>([])
  const [loadedKey, setLoadedKey] = useState('')
  // 그 달 팀 유니폼 색(121) — 고르면 이번 달 선수 프로필 사진이 그 색 유니폼으로 바뀐다
  const [uniforms, setUniforms] = useState<Record<string, Uniform>>({})
  const [uniKey, setUniKey] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<string | null>(null)
  // 이름을 눌러 옮기기(폰도 됨, 2026-12-19) · 폰에서 펼친 팀 칸 · 지난 달 넘기기
  const [moveFor, setMoveFor] = useState<string | null>(null)
  const [openCols, setOpenCols] = useState<Set<string>>(new Set())
  const [showPast, setShowPast] = useState(false)

  const qId = monthQuarter.get(month)?.id ?? ''
  const key = `${qId}|${month}`
  const loading = loadedKey !== key

  useEffect(() => {
    if (!month) return
    let alive = true
    fetch(`/api/leagues/${leagueId}/month-uniforms?month=${month}`)
      .then(r => (r.ok ? r.json() : []))
      .then((rows: { team_id: string; uniform: Uniform }[]) => {
        if (!alive) return
        setUniforms(Object.fromEntries(rows.map(r => [r.team_id, r.uniform])))
        setUniKey(month)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [leagueId, month])

  async function pickUniform(teamId: string, u: Uniform) {
    const prev = uniforms
    const nextVal = uniforms[teamId] === u ? null : u
    setUniforms(cur => { const n = { ...cur }; if (nextVal) n[teamId] = nextVal; else delete n[teamId]; return n })
    const res = await fetch(`/api/leagues/${leagueId}/month-uniforms`, {
      method: 'PUT', headers, body: JSON.stringify({ month, team_id: teamId, uniform: nextVal }),
    }).catch(() => null)
    if (!res?.ok) { setUniforms(prev); toast.error('유니폼 색 저장 실패'); return }
    onChanged?.()
  }

  useEffect(() => {
    if (!qId || !month) return
    let alive = true
    const done = (list: Row[]) => { if (alive) { setRows(list); setLoadedKey(`${qId}|${month}`) } }
    fetch(`/api/leagues/${leagueId}/quarters/${qId}/players?month=${month}`)
      .then(r => (r.ok ? r.json() : []))
      // 게스트는 달별 정규 대상이 아니라 뺀다(2026-11-09 운영진)
      .then((data: Row[]) => done(data.filter(r => r.is_active !== false && !r.is_guest)))
      .catch(() => done([]))
    return () => { alive = false }
  }, [leagueId, qId, month])

  const teamName = (tid: string) => teamOverrides[qId]?.[tid]?.name ?? teams.find(t => t.id === tid)?.name ?? '팀'

  const regularTeamOf = (r: Row) => (r.team_id && r.is_regular ? r.team_id : null)
  const quarterRegularTeamOf = (r: Row) => (r.quarter_team_id && r.quarter_is_regular ? r.quarter_team_id : null)

  // 그 분기에 실제로 쓰인 팀만 칸으로 — 상시 팀을 전부 늘어놓으면 지난 분기 팀이 섞인다.
  const columnTeams = useMemo(() => {
    const ids = new Set<string>()
    for (const r of rows) {
      const q = r.quarter_team_id && r.quarter_is_regular ? r.quarter_team_id : null
      if (q) ids.add(q)
      if (r.team_id && r.is_regular) ids.add(r.team_id)
    }
    const list = teams.filter(t => ids.has(t.id))
    return list.length > 0 ? list : teams
  }, [rows, teams])

  const byName = (a: Row, b: Row) => a.name.localeCompare(b.name, 'ko')
  const columns = [
    ...columnTeams.map(t => ({ key: t.id, players: rows.filter(r => regularTeamOf(r) === t.id).sort(byName) })),
    {
      key: NONE,
      players: rows.filter(r => !regularTeamOf(r) || !columnTeams.some(t => t.id === regularTeamOf(r))).sort(byName),
    },
  ]
  const changedCount = rows.filter(r => r.month_override).length

  async function moveTo(playerId: string, col: string) {
    const r = rows.find(x => x.id === playerId)
    if (!r) return
    const from = regularTeamOf(r) ?? NONE
    if (from === col) return
    const teamId = col === NONE ? null : col
    // 바로 옮겨 보이고, 저장이 실패하면 되돌린다 — 끌어 놓은 손이 기다리지 않게
    setRows(prev => prev.map(x => x.id === r.id ? { ...x, team_id: teamId, is_regular: teamId ? true : null, month_override: true } : x))
    setSavingId(r.id)
    const res = await fetch(`/api/leagues/${leagueId}/quarters/${qId}/players`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ league_player_id: r.id, team_id: teamId, is_regular: teamId !== null, month }),
    }).catch(() => null)
    setSavingId(null)
    if (!res?.ok) {
      // 그 선수 한 명만 되돌린다 — 그사이 옮겨 저장된 다른 사람까지 화면에서 되돌아가지 않게(2026-11-10)
      setRows(prev => prev.map(x => x.id === r.id ? r : x))
      toast.error('이동 실패. 재시도 필요')
      return
    }
    onChanged?.()
  }

  async function revert(r: Row) {
    setSavingId(r.id)
    const res = await fetch(`/api/leagues/${leagueId}/quarters/${qId}/players?playerId=${r.id}&month=${month}`, {
      method: 'DELETE',
      headers,
    }).catch(() => null)
    setSavingId(null)
    if (!res?.ok) { toast.error('되돌리지 못했어요'); return }
    onChanged?.()
    setRows(prev => prev.map(x => x.id === r.id
      ? { ...x, team_id: x.quarter_team_id ?? null, is_regular: x.quarter_team_id ? (x.quarter_is_regular ?? false) : null, month_override: false }
      : x))
  }

  if (months.length === 0) return null

  // 달 고르기(2026-12-19 운영진 「월이 많아진다」) — 손댈 일이 있는 이번 달 · 다음 달만 판으로, 지난 달은 넘기기로.
  const nextMonth = nextMonthOf(todayMonth)
  const nearMonths = [todayMonth, nextMonth].filter(m => months.includes(m))
  const pastMonths = months.filter(m => m < todayMonth)
  const pastIdx = pastMonths.indexOf(month)
  const isQuarterFirst = (m: string) => ['01', '04', '07', '10'].includes(m.slice(5, 7))
  const uniCount = columnTeams.filter(t => uniforms[t.id]).length
  const regularCount = rows.filter(r => regularTeamOf(r)).length
  const summary = loading
    ? monthLabel(month, refYear)
    : `${monthLabel(month, refYear)} · 정규 ${regularCount}명 · 유니폼 ${uniCount}/${columnTeams.length}${changedCount > 0 ? ` · 바꾼 사람 ${changedCount}` : ''}`
  const colName = (key: string) => (key === NONE ? '정규 아님' : teamName(key))
  const pick = (m: string) => { setMonth(m); setMoveFor(null) }

  const renderChip = (r: Row) => {
    const qTeam = quarterRegularTeamOf(r)
    const tid = regularTeamOf(r)
    const isLeader = !!(tid && qId && leaders[qId]?.[tid] === r.id)
    return (
      <li
        key={r.id}
        draggable={savingId !== r.id}
        onDragStart={e => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'move'; setDragId(r.id) }}
        onDragEnd={() => { setDragId(null); setOverCol(null) }}
        className={`group flex items-center pr-1 min-h-11 rounded-md border bg-[var(--mm-panel)] select-none transition-colors duration-200 ${
          moveFor === r.id ? 'border-[var(--mm-ink)]' : r.month_override ? 'border-[var(--mm-yellow)]' : 'border-[var(--mm-rule)] hover:border-[var(--mm-ink-soft)]'
        } ${dragId === r.id ? 'opacity-40' : ''}`}
      >
        <button type="button" draggable={false} onClick={() => setMoveFor(v => (v === r.id ? null : r.id))}
          aria-expanded={moveFor === r.id}
          title={r.month_override ? `분기 기본: ${qTeam ? teamName(qTeam) : '정규 아님'}` : '누르면 옮길 곳 고르기 · PC 는 끌어 놓기도 됨'}
          className="inline-flex items-center gap-1 pl-1.5 pr-1 min-h-11 cursor-pointer lg:cursor-grab">
          <GripVertical size={14} className="hidden lg:block text-[var(--mm-muted)] shrink-0" aria-hidden />
          <span className="text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap">{r.name}</span>
        </button>
        {/* 왕관 = 팀장에게만 보인다. 다른 선수는 마우스를 올렸을 때만 흐린 왕관 */}
        {tid && qId && (
          <button
            type="button"
            draggable={false}
            onClick={() => onToggleLeader(qId, tid, r.id)}
            aria-label={isLeader ? `${r.name} 팀장 해제` : `${r.name} 팀장으로 지정`}
            title={isLeader ? '팀장 해제' : '팀장으로 지정'}
            className={`w-7 h-7 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] cursor-pointer transition-opacity duration-200 hover:bg-[var(--mm-panel-alt)] ${
              isLeader ? 'text-[var(--mm-ink)]' : 'hidden lg:inline-flex text-[var(--mm-muted)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
            }`}
          >
            <Crown size={14} />
          </button>
        )}
        {savingId === r.id && <Loader2 size={12} className="animate-spin text-[var(--mm-muted)]" />}
        {r.month_override && savingId !== r.id && (
          <button
            type="button"
            onClick={() => revert(r)}
            aria-label={`${r.name} 분기대로 되돌리기`}
            title={`분기대로 (${qTeam ? teamName(qTeam) : '정규 아님'})`}
            className="w-7 h-7 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] text-[var(--mm-muted)] hover:text-[var(--mm-ink)] hover:bg-[var(--mm-panel-alt)] cursor-pointer"
          >
            <RotateCcw size={13} />
          </button>
        )}
      </li>
    )
  }

  // 옮길 곳 — 그 이름이 든 칸 아래에 한 줄
  const movePicker = (colKey: string, players: Row[]) => {
    const r = moveFor ? players.find(x => x.id === moveFor) : null
    if (!r) return null
    const targets = columns.map(c => c.key).filter(k => k !== colKey)
    return (
      <div className="mt-8px space-y-8px">
        <p className="text-xs font-bold text-[var(--mm-ink-soft)] whitespace-nowrap">{r.name} → 옮길 곳</p>
        <div className="mm-seg mm-seg-full gap-8px">
          {targets.map(k => (
            <button key={k} type="button" onClick={() => { setMoveFor(null); void moveTo(r.id, k) }}
              className="mm-press min-h-11 px-2 text-sm font-bold whitespace-nowrap rounded-[var(--mm-radius-ctl)] border border-[var(--mm-ink)] bg-[var(--mm-panel)] text-[var(--mm-ink)] cursor-pointer">
              {colName(k)}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <RosterFoldRow title="달별 정규 멤버" sub={summary} open={open} onToggle={onToggle}>
      <div className="space-y-16px">
        <div className="space-y-8px">
          {nearMonths.length > 0 && (
            <SegBoard
              full
              ariaLabel="달 고르기"
              value={nearMonths.includes(month) && !(showPast && pastIdx >= 0) ? month : null}
              onChange={m => { setShowPast(false); pick(m) }}
              items={nearMonths.map(m => ({ key: m, label: `${monthLabel(m, refYear)} · ${m === todayMonth ? '이번 달' : '다음 달'}` }))}
            />
          )}
          {pastMonths.length > 0 && (showPast ? (
            <div className="flex items-center gap-8px">
              <button type="button" aria-label="이전 달" disabled={pastIdx <= 0}
                onClick={() => pick(pastMonths[pastIdx - 1])}
                className="mm-press w-11 h-11 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] text-[var(--mm-ink)] disabled:opacity-40 cursor-pointer">
                <ChevronLeft size={18} />
              </button>
              <span className="flex-1 text-center text-sm font-black text-[var(--mm-ink)] whitespace-nowrap t-num">
                {pastIdx >= 0 ? monthLabel(month, refYear) : '지난 달'}
              </span>
              <button type="button" aria-label="다음 달" disabled={pastIdx < 0 || pastIdx >= pastMonths.length - 1}
                onClick={() => pick(pastMonths[pastIdx + 1])}
                className="mm-press w-11 h-11 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] text-[var(--mm-ink)] disabled:opacity-40 cursor-pointer">
                <ChevronRight size={18} />
              </button>
              <button type="button" onClick={() => { setShowPast(false); pick(todayMonth) }}
                className="min-h-11 px-2 text-xs font-bold underline underline-offset-2 text-[var(--mm-ink-soft)] whitespace-nowrap cursor-pointer">
                닫기
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => { setShowPast(true); pick(pastMonths[pastMonths.length - 1]) }}
              className="min-h-11 text-xs font-bold underline underline-offset-2 text-[var(--mm-ink-soft)] whitespace-nowrap cursor-pointer">
              지난 달 보기
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-24px flex justify-center"><Loader2 className="animate-spin text-[var(--mm-muted)]" /></div>
        ) : (
          <>
            <p className="text-xs font-bold text-[var(--mm-ink-soft)] whitespace-nowrap">
              {month > todayMonth && isQuarterFirst(month) ? '분기 첫 달 · 드래프트 반영으로 정해짐' : '이름 누르면 옮기기 · 노란 테 = 이 달만'}
            </p>
            {/* PC(lg↑) = 칸을 나란히 + 끌어 놓기 · 그 아래 = 팀마다 한 줄, 누르면 이름이 펼쳐짐 */}
            <div
              className="grid gap-8px lg:gap-16px lg:[grid-template-columns:var(--mrp-cols)]"
              style={{ ['--mrp-cols' as string]: `repeat(${columns.length}, minmax(0, 1fr))` }}
            >
              {columns.map(c => {
                const isNone = c.key === NONE
                const colOpen = openCols.has(c.key) || c.players.some(p => p.id === moveFor)
                const changed = c.players.filter(p => p.month_override).length
                return (
                  <div
                    key={c.key}
                    onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overCol !== c.key) setOverCol(c.key) }}
                    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol(null) }}
                    onDrop={e => {
                      e.preventDefault()
                      const id = e.dataTransfer.getData('text/plain')
                      setOverCol(null); setDragId(null)
                      if (id) moveTo(id, c.key)
                    }}
                    className={`min-w-0 rounded-md border-2 px-2.5 py-1 lg:py-2 lg:min-h-40 transition-colors duration-200 ${
                      overCol === c.key
                        ? 'border-[var(--mm-ink)] bg-[var(--mm-panel-alt)]'
                        : isNone ? 'border-dashed border-[var(--mm-rule)]' : 'border-[var(--mm-rule)]'
                    }`}
                  >
                    <div className="flex items-center gap-4px">
                      <button type="button" aria-expanded={colOpen}
                        onClick={() => setOpenCols(prev => { const n = new Set(prev); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); return n })}
                        className="min-w-0 flex-1 flex items-center gap-2 min-h-11 text-left cursor-pointer lg:cursor-default lg:pointer-events-none">
                        <span className="font-black text-[var(--mm-ink)] whitespace-nowrap">{colName(c.key)}</span>
                        <span className="text-sm font-bold text-[var(--mm-muted)] whitespace-nowrap t-num">{c.players.length}명</span>
                        {changed > 0 && <span className="text-xs font-bold text-[var(--mm-ink-soft)] whitespace-nowrap t-num">바꾼 {changed}</span>}
                        <ChevronDown size={16} aria-hidden className={`lg:hidden ml-auto shrink-0 text-[var(--mm-ink-soft)] transition-transform duration-200 ${colOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {/* 이 달 유니폼 색 — 동그라미 셋(정규 아님 칸 = 회색 고정) */}
                      {!isNone && uniKey === month && (
                        <div role="group" aria-label={`${colName(c.key)} ${monthLabel(month, refYear)} 유니폼 색`} className="shrink-0 flex items-center">
                          {UNIFORMS.map(u => {
                            const on = (uniforms[c.key] ?? null) === u
                            return (
                              <button key={u} type="button" aria-pressed={on} onClick={() => pickUniform(c.key, u)}
                                aria-label={`유니폼 ${UNIFORM_LABEL[u]}`} title={`유니폼 ${UNIFORM_LABEL[u]}${on ? ' (다시 누르면 해제)' : ''}`}
                                className="w-9 h-11 inline-flex items-center justify-center cursor-pointer">
                                <span aria-hidden className="w-5 h-5 rounded-full"
                                  style={{
                                    background: u === 'yellow' ? '#F2B705' : u === 'white' ? '#ffffff' : '#1a1a1a',
                                    boxShadow: on ? '0 0 0 2px var(--mm-panel), 0 0 0 4px var(--mm-ink)' : 'inset 0 0 0 1.5px var(--mm-ink-soft)',
                                    opacity: on || !uniforms[c.key] ? 1 : 0.45,
                                  }} />
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                    <div className={`${colOpen ? '' : 'hidden'} lg:block pb-8px`}>
                      {c.players.length === 0
                        ? <p className="text-sm text-[var(--mm-muted)] py-8px">비어 있음</p>
                        : <ul className="flex flex-wrap gap-8px">{c.players.map(renderChip)}</ul>}
                      {movePicker(c.key, c.players)}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </RosterFoldRow>
  )
}
