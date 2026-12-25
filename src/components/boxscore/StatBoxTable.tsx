'use client'
// 파란날개 박스스코어 표 한 벌 (2026-12-21 홈 경기 팝업 → 2026-12-22 경기 탭 경기별·대회 전체도 같은 표)
//   열 = 스탯 탭 기본 지표(득점·리바·어시·스틸·블록·야투·3점·자유투·턴오버) · 영어 약어 없음.
//   성공/시도 아래 줄에 % · 머리글을 누르면 정렬(같은 칸 다시 누르면 방향 반전, 턴오버는 적은 순부터).
//   폰·작은 태블릿(md 아래) = 스탯 탭 폰 표와 같은 모양(이름 고정 + 옆으로 밀기), md↑ = 한 화면 표(mm-fit).
//   대회 전체 = 「경기」 칸을 맨 앞에(`gp`) · 경기당 평균이면 `fmt` 로 소수 한 자리.
//   야투 칸을 누르면 줄마다 슛 종류 넷(`shotsOf` 를 넘긴 곳만, 2026-12-20 사용자).
import { Fragment, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, ChevronsRight } from 'lucide-react'
import type { PlayerBoxScore } from '@/types/database'
import { TeamShotBox, type ShotFields } from './teamShots'

type Row = PlayerBoxScore & { games_played?: number }
type BoxKey = 'games_played' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fgm' | 'fg3m' | 'ftm' | 'tov' | 'q1' | 'q2' | 'q3' | 'q4' | 'q5'
/** 쿼터별 득점 — 선수 id → 쿼터(1~4, 5 = 연장) → 점수 */
export type QuarterPts = Record<string, Record<number, number>>
const Q_COLS: { key: BoxKey; label: string; q: number }[] = [
  { key: 'q1', label: '1Q', q: 1 }, { key: 'q2', label: '2Q', q: 2 }, { key: 'q3', label: '3Q', q: 3 }, { key: 'q4', label: '4Q', q: 4 }, { key: 'q5', label: '연장', q: 5 },
]
const Q_OF: Partial<Record<BoxKey, number>> = { q1: 1, q2: 2, q3: 3, q4: 4, q5: 5 }
const STAT_COLS: { key: BoxKey; label: string }[] = [
  { key: 'pts', label: '득점' }, { key: 'reb', label: '리바' }, { key: 'ast', label: '어시' },
  { key: 'stl', label: '스틸' }, { key: 'blk', label: '블록' },
  { key: 'fgm', label: '야투' }, { key: 'fg3m', label: '3점' }, { key: 'ftm', label: '자유투' },
  { key: 'tov', label: '턴오버' },
]
const GP_COL = { key: 'games_played' as const, label: '경기' }
const SHOT_ATT: Partial<Record<BoxKey, 'fga' | 'fg3a' | 'fta'>> = { fgm: 'fga', fg3m: 'fg3a', ftm: 'fta' }
const LOW_BETTER = new Set<BoxKey>(['tov'])

function shotPctText(m: number, a: number): string {
  return a > 0 ? `${(Math.round((m / a) * 1000) / 10).toFixed(1)}%` : '—'
}

function DdChip({ r }: { r: PlayerBoxScore }) {
  if (!r.triple_double && !r.double_double) return null
  const td = r.triple_double
  return (
    <span className="whitespace-nowrap text-[12px] font-bold px-8px rounded"
      style={td ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)' } : { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }}>
      {td ? '트리플더블' : '더블더블'}
    </span>
  )
}

export default function StatBoxTable({ rows, totals, totalLabel = '팀 합계', onPlayer, gp = false, totalGp, fmt = String, shotsOf, totalShots, quarterPts }: {
  rows: Row[]
  /** 팀 합계 줄 — 없으면 줄을 그리지 않는다(경기당 평균 보기 등) */
  totals?: Partial<PlayerBoxScore>
  totalLabel?: string
  onPlayer: (id: string) => void
  /** 대회 전체 — 「경기」 칸을 맨 앞에 */
  gp?: boolean
  totalGp?: number
  /** 숫자 표기 — 경기당 평균이면 소수 한 자리 */
  fmt?: (v: number) => string
  /** 야투 칸을 누르면 줄마다 슛 종류(누적 개수로 준다) */
  shotsOf?: (r: Row) => ShotFields
  totalShots?: ShotFields
  /** 쿼터별 득점 칸(경기 하나 보기 — 턴오버 뒤에 1Q~4Q, 연장 점수가 있으면 「연장」) */
  quarterPts?: QuarterPts
}) {
  const qCols = useMemo(() => {
    if (!quarterPts) return []
    const hasOt = Object.values(quarterPts).some(m => Object.entries(m).some(([q, v]) => Number(q) >= 5 && v > 0))
    return Q_COLS.filter(c => c.q <= 4 || hasOt)
  }, [quarterPts])
  const cols = [...(gp ? [GP_COL, ...STAT_COLS] : STAT_COLS), ...qCols]
  // 연장(5쿼터 이상)은 한 칸에 모은다
  const qVal = (pid: string | undefined, q: number): number => {
    if (!quarterPts) return 0
    const sumOf = (m: Record<number, number>) => q >= 5
      ? Object.entries(m).reduce((s, [k, v]) => s + (Number(k) >= 5 ? v : 0), 0)
      : (m[q] ?? 0)
    if (pid) return sumOf(quarterPts[pid] ?? {})
    return Object.values(quarterPts).reduce((s, m) => s + sumOf(m), 0)
  }
  const valOf = (r: Partial<Row>, k: BoxKey): number => {
    const q = Q_OF[k]
    return q ? qVal(r.player_id, q) : Number(r[k as keyof Row] ?? 0)
  }
  const [sortKey, setSortKey] = useState<BoxKey>('pts')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [shotOpen, setShotOpen] = useState(false)
  const [phoneW, setPhoneW] = useState(0)
  function handleSort(k: BoxKey) {
    if (k === sortKey) { setSortDir(d => (d === 'desc' ? 'asc' : 'desc')); return }
    setSortKey(k)
    setSortDir(LOW_BETTER.has(k) ? 'asc' : 'desc')
  }
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const diff = valOf(a, sortKey) - valOf(b, sortKey)
    // 같으면 득점 많은 순 → 등번호 순
    return (sortDir === 'desc' ? -diff : diff) || (b.pts - a.pts) || Number(a.player_number) - Number(b.player_number)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, sortKey, sortDir, quarterPts])

  const cell = (r: Partial<Row>, k: BoxKey, on: boolean, isTotal: boolean) => {
    if (k === 'games_played') {
      const v = isTotal ? totalGp : r.games_played
      return <span className={`t-num whitespace-nowrap ${on ? 'font-black' : 'font-semibold'}`} style={{ color: 'var(--mm-ink)' }}>{v ?? '-'}</span>
    }
    const q = Q_OF[k]
    if (q) {
      const v = isTotal ? qVal(undefined, q) : qVal(r.player_id, q)
      return <span className={`t-num whitespace-nowrap ${on ? 'font-black' : 'font-semibold'}`} style={{ color: v ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>{v || '-'}</span>
    }
    const att = SHOT_ATT[k]
    const v = Number(r[k as keyof Row] ?? 0)
    if (!att) {
      return <span className={`t-num whitespace-nowrap ${on ? 'font-black' : 'font-semibold'}`} style={{ color: v ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>{fmt(v)}</span>
    }
    const a = Number(r[att] ?? 0)
    const body = (
      <span className="inline-flex flex-col items-center leading-tight">
        <span className={`t-num ${on ? 'font-black' : 'font-semibold'}`} style={{ color: 'var(--mm-ink)' }}>{fmt(v)}/<wbr />{fmt(a)}</span>
        <span className="t-num whitespace-nowrap text-[12px] font-semibold inline-flex items-center gap-4px" style={{ color: 'var(--mm-muted)' }}>
          {shotPctText(v, a)}
          {k === 'fgm' && shotsOf && <ChevronDown size={12} aria-hidden className={shotOpen ? 'rotate-180' : ''} />}
        </span>
      </span>
    )
    if (k === 'fgm' && shotsOf) {
      return (
        <button type="button" onClick={() => setShotOpen(o => !o)} aria-expanded={shotOpen}
          aria-label={shotOpen ? '슛 종류 접기' : '슛 종류 보기'}
          className="w-full min-h-11 inline-flex items-center justify-center cursor-pointer underline decoration-dotted underline-offset-2">
          {body}
        </button>
      )
    }
    return body
  }

  const arrow = (on: boolean, size: number) => on && (sortDir === 'desc'
    ? <ChevronDown size={size} className="ml-4px shrink-0" aria-hidden />
    : <ChevronUp size={size} className="ml-4px shrink-0" aria-hidden />)
  const ariaSort = (on: boolean) => (on ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none') as 'ascending' | 'descending' | 'none'
  const nameBtn = (r: Row) => (
    <button type="button" onClick={() => onPlayer(r.player_id)} aria-label={`${r.player_name} 선수 상세 보기`}
      className="pnd-name font-bold whitespace-nowrap text-left cursor-pointer" style={{ color: 'var(--mm-ink)' }}>
      {r.player_name}
    </button>
  )
  const span = cols.length + 1

  return (
    <>
      {/* 폰 — 스탯 탭 폰 표와 같은 모양 */}
      <div className={`${qCols.length ? 'lg:hidden' : 'md:hidden'} space-y-8px`}>
        <p className="flex items-center gap-4px text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
          <ChevronsRight size={14} aria-hidden className="shrink-0" />
          <span>옆으로 밀기 · 지표명 누르면 정렬</span>
        </p>
        <div className="overflow-hidden" style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <div className="overflow-x-auto overscroll-x-contain" ref={el => { if (el && el.clientWidth !== phoneW) setPhoneW(el.clientWidth) }}>
            <table className="border-separate border-spacing-0 w-max min-w-full text-center" style={{ color: 'var(--mm-ink)' }}>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-[1] text-left pl-2 pr-1 py-1.5 text-[12px] font-bold"
                    style={{ background: 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>선수</th>
                  {cols.map(c => {
                    const on = c.key === sortKey
                    return (
                      <th key={c.key} scope="col" aria-sort={ariaSort(on)}
                        className={`${SHOT_ATT[c.key] ? 'min-w-[3.8rem]' : c.label.length > 2 ? 'min-w-[3.4rem]' : 'min-w-[2.8rem]'} px-0.5 text-[12px] font-bold`}
                        style={{ background: on ? 'var(--mm-yellow-soft)' : 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>
                        <button type="button" onClick={() => handleSort(c.key)}
                          className="w-full min-h-11 px-1 leading-tight break-keep cursor-pointer inline-flex items-center justify-center"
                          style={{ color: on ? 'var(--mm-ink)' : 'var(--mm-muted)' }}>
                          {c.label}{arrow(on, 12)}
                        </button>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {sorted.map(r => (
                  <Fragment key={r.player_id}>
                    <tr>
                      <th scope="row" className="sticky left-0 z-[1] text-left pl-2 pr-2 py-1 font-normal"
                        style={{ background: 'var(--mm-panel)', borderBottom: '1px solid var(--mm-rule)' }}>
                        <span className="flex flex-col justify-center min-h-11 leading-tight text-sm">
                          <span className="flex items-center gap-8px">
                            <span className="t-num text-[12px] font-bold" style={{ color: 'var(--mm-muted)' }}>#{r.player_number}</span>
                            {nameBtn(r)}
                          </span>
                          {!gp && <span className="mt-4px"><DdChip r={r} /></span>}
                        </span>
                      </th>
                      {cols.map(c => {
                        const on = c.key === sortKey
                        return (
                          <td key={c.key} className="px-1 py-1 align-middle text-sm"
                            style={{ borderBottom: '1px solid var(--mm-rule)', background: on ? 'var(--mm-yellow-soft)' : undefined }}>
                            {cell(r, c.key, on, false)}
                          </td>
                        )
                      })}
                    </tr>
                    {shotOpen && shotsOf && <PhoneShotRow span={span} w={phoneW} label={r.player_name}><TeamShotBox r={shotsOf(r)} /></PhoneShotRow>}
                  </Fragment>
                ))}
                {totals && (
                  <tr>
                    <th scope="row" className="sticky left-0 z-[1] text-left pl-2 pr-2 py-2 text-sm font-bold whitespace-nowrap"
                      style={{ background: 'var(--mm-panel-alt)', borderTop: '2px solid var(--mm-ink)' }}>{totalLabel}</th>
                    {cols.map(c => (
                      <td key={c.key} className="px-1 py-2 text-sm" style={{ background: 'var(--mm-panel-alt)', borderTop: '2px solid var(--mm-ink)' }}>
                        {cell(totals, c.key, false, true)}
                      </td>
                    ))}
                  </tr>
                )}
                {totals && shotOpen && totalShots && <PhoneShotRow span={span} w={phoneW} label={totalLabel}><TeamShotBox r={totalShots} /></PhoneShotRow>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* md↑(쿼터 칸이 있으면 lg↑ — 768 에서 칸이 넘쳤다) — 한 화면 표(스탯 탭 PC 표와 같은 머리글) */}
      <div className={`hidden ${qCols.length ? 'lg:block' : 'md:block'} overflow-hidden`} style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
        <table className="mm-fit text-sm text-center" style={{ color: 'var(--mm-ink)' }}>
          <thead>
            <tr style={{ background: 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}>
              <th scope="col" className="t-th text-right pr-1 w-10" style={{ color: 'var(--mm-ink)' }}>#</th>
              <th scope="col" className="t-th text-left px-2 w-[9.5rem]" style={{ color: 'var(--mm-ink)' }}>선수</th>
              {cols.map(({ key, label }) => {
                const on = sortKey === key
                return (
                  <th key={key} scope="col" aria-sort={ariaSort(on)} className="t-th select-none py-2"
                    style={{ color: on ? 'var(--mm-panel)' : 'var(--mm-ink)', background: on ? 'var(--mm-ink)' : 'transparent' }}>
                    <button type="button" onClick={() => handleSort(key)}
                      className="inline-flex flex-wrap items-center justify-center w-full min-h-8 text-center break-keep cursor-pointer select-none bg-transparent border-0 p-0 [font:inherit] text-inherit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]">
                      <span className="break-keep">{label}</span>{arrow(on, 14)}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map(r => (
              <Fragment key={r.player_id}>
                <tr className="transition-colors hover:bg-[color:var(--mm-panel-alt)]" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
                  <td className="py-2 pr-1 text-right t-num font-bold" style={{ color: 'var(--mm-muted)' }}>{r.player_number}</td>
                  <th scope="row" className="px-2 py-2 text-left font-normal">
                    <div className="flex flex-wrap items-center gap-x-8px gap-y-4px">{nameBtn(r)}{!gp && <DdChip r={r} />}</div>
                  </th>
                  {cols.map(({ key }) => (
                    <td key={key} className="py-2" style={{ background: sortKey === key ? 'var(--mm-yellow-soft)' : undefined }}>
                      {cell(r, key, sortKey === key, false)}
                    </td>
                  ))}
                </tr>
                {shotOpen && shotsOf && <PcShotRow span={span + 1} label={r.player_name}><TeamShotBox r={shotsOf(r)} /></PcShotRow>}
              </Fragment>
            ))}
          </tbody>
          {totals && (
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--mm-ink)', background: 'var(--mm-panel-alt)' }}>
                <td />
                <th scope="row" className="px-2 py-2.5 text-left font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{totalLabel}</th>
                {cols.map(({ key }) => (
                  <td key={key} className="py-2.5">{cell(totals, key, false, true)}</td>
                ))}
              </tr>
              {shotOpen && totalShots && <PcShotRow span={span + 1} label={totalLabel}><TeamShotBox r={totalShots} /></PcShotRow>}
            </tfoot>
          )}
        </table>
      </div>
    </>
  )
}

/** 폰 — 펼친 슛 종류 줄. 표가 옆으로 밀려도 화면 폭 그대로 왼쪽에 붙어 있게(sticky) */
function PhoneShotRow({ span, w, label, children }: { span: number; w: number; label: string; children: React.ReactNode }) {
  return (
    <tr style={{ background: 'var(--mm-panel)' }}>
      <td colSpan={span} className="p-0" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
        <div className="sticky left-0 px-8px pb-8px pt-4px text-left" style={{ width: w || undefined }}>
          <p className="text-[12px] font-bold mb-4px" style={{ color: 'var(--mm-muted)' }}>{label} · 슛 종류</p>
          {children}
        </div>
      </td>
    </tr>
  )
}

function PcShotRow({ span, label, children }: { span: number; label: string; children: React.ReactNode }) {
  return (
    <tr style={{ borderBottom: '1px solid var(--mm-rule)' }}>
      <td colSpan={span} className="px-2 pb-2 pt-1 text-left">
        <div className="max-w-md">
          <p className="text-xs font-bold mb-4px" style={{ color: 'var(--mm-muted)' }}>{label} · 슛 종류</p>
          {children}
        </div>
      </td>
    </tr>
  )
}
