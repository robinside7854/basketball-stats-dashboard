'use client'
// 파란날개 폰 박스스코어 표 (2026-12-20 리뉴얼 4단계 — 미라클 `MobileScrollTable` 과 같은 방식)
//   이름 칸 왼쪽 고정 · 첫 화면 = 득점·리바·어시·스틸·블록·턴오버 · 옆으로 밀면 야투·3점·자유투·공격/수비 리바.
//   머리글을 누르면 정렬(다시 누르면 방향 뒤집힘) · 득점~블록 10 이상 = 노란 동그라미(두 자리 기록).
//   「가로 스크롤 금지」의 운영진 지정 예외(폰 박스스코어·리더보드와 같음).
import { Fragment, useState } from 'react'
import { ChevronDown, ChevronsRight } from 'lucide-react'
import { TeamShotBox, type ShotFields } from './teamShots'
import type { PlayerBoxScore } from '@/types/database'

type Row = PlayerBoxScore & { games_played?: number }
type SortKey = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov' | 'fgm' | 'fg3m' | 'ftm' | 'oreb' | 'dreb' | 'games_played'
type Col = { key: string; label: string; sort: SortKey; pair?: [keyof Row, keyof Row]; circle?: boolean; wide?: boolean }

const COLS: Col[] = [
  { key: 'pts', label: '득점', sort: 'pts', circle: true },
  { key: 'reb', label: '리바', sort: 'reb', circle: true },
  { key: 'ast', label: '어시', sort: 'ast', circle: true },
  { key: 'stl', label: '스틸', sort: 'stl', circle: true },
  { key: 'blk', label: '블록', sort: 'blk', circle: true },
  { key: 'tov', label: '턴오버', sort: 'tov' },
  { key: 'fg', label: '야투', sort: 'fgm', pair: ['fgm', 'fga'], wide: true },
  { key: 'fg3', label: '3점', sort: 'fg3m', pair: ['fg3m', 'fg3a'], wide: true },
  { key: 'ft', label: '자유투', sort: 'ftm', pair: ['ftm', 'fta'], wide: true },
  { key: 'oreb', label: '공격 리바', sort: 'oreb' },
  { key: 'dreb', label: '수비 리바', sort: 'dreb' },
]

const num = (r: Partial<Row>, k: string) => Number((r as Record<string, unknown>)[k] ?? 0)
const pct = (m: number, a: number) => (a ? `${Math.round((m / a) * 1000) / 10}%` : '-')

export default function TeamScrollTable({ rows, total, totalLabel = '팀 합계', fmt = String, gp = false, totalGp, onPlayer, shotsOf, totalShots }: {
  rows: Row[]
  total?: Partial<PlayerBoxScore>
  totalLabel?: string
  /** 숫자 표기 — 경기당 평균이면 소수 한 자리 */
  fmt?: (v: number) => string
  /** 대회 전체 — 「경기」 칸을 맨 앞에 */
  gp?: boolean
  totalGp?: number
  onPlayer: (id: string) => void
  /** 야투 칸을 누르면 줄마다 슛 종류 표(2026-12-20 사용자) — 누적 개수로 준다(평균 보기여도) */
  shotsOf?: (r: Row) => ShotFields
  totalShots?: ShotFields
}) {
  const [shotOpen, setShotOpen] = useState(false)
  const [boxW, setBoxW] = useState(0)
  const [sort, setSort] = useState<SortKey>('pts')
  const [desc, setDesc] = useState(true)
  const cols: Col[] = gp ? [{ key: 'games_played', label: '경기', sort: 'games_played' }, ...COLS] : COLS
  const sorted = [...rows].sort((a, b) => (desc ? 1 : -1) * (num(b, sort) - num(a, sort)) || a.player_name.localeCompare(b.player_name))
  const pick = (k: SortKey) => { if (k === sort) setDesc(d => !d); else { setSort(k); setDesc(true) } }

  const cell = (r: Partial<Row>, c: Col, isTotal: boolean) => {
    if (c.pair) {
      const m = num(r, c.pair[0] as string), a = num(r, c.pair[1] as string)
      const body = (
        <>
          <div className="whitespace-nowrap">{fmt(m)}/{fmt(a)}</div>
          <div className="text-[12px] font-normal whitespace-nowrap inline-flex items-center gap-0.5" style={{ color: 'var(--mm-muted)' }}>
            {pct(m, a)}{c.key === 'fg' && shotsOf && <ChevronDown size={12} aria-hidden className={shotOpen ? 'rotate-180' : ''} />}
          </div>
        </>
      )
      if (c.key === 'fg' && shotsOf) {
        return (
          <button type="button" onClick={() => setShotOpen(o => !o)} aria-expanded={shotOpen}
            aria-label={shotOpen ? '슛 종류 접기' : '슛 종류 보기'}
            className="min-h-11 w-full flex flex-col items-center justify-center cursor-pointer underline decoration-dotted underline-offset-2">
            {body}
          </button>
        )
      }
      return body
    }
    if (c.key === 'games_played') return isTotal ? (totalGp ?? '-') : (r.games_played ?? 0)
    const v = num(r, c.key)
    const big = c.circle && !isTotal && !gp && v >= 10
    return big
      ? <span className="inline-flex items-center justify-center min-w-[1.9rem] h-[1.9rem] px-1 rounded-full font-black" style={{ background: 'var(--pnd-wing, var(--mm-yellow))', color: '#fff' }}>{fmt(v)}</span>
      : <span style={{ color: v ? undefined : 'var(--mm-muted)' }}>{fmt(v)}</span>
  }

  const stickyBg = (bg: string) => ({ background: bg, boxShadow: '2px 0 0 var(--mm-rule)' })

  return (
    <div>
      <p className="mb-1.5 text-[12px] font-bold break-keep space-y-0.5" style={{ color: 'var(--mm-muted)' }}>
        <span className="flex items-center gap-1 whitespace-nowrap"><ChevronsRight size={14} aria-hidden /> 옆으로 밀기 · 지표명 누르면 정렬</span>
        <span className="block whitespace-nowrap">이름 = 선수 카드{shotsOf ? ' · 야투 = 슛 종류' : ''}</span>
      </p>
      <div className="overflow-x-auto overscroll-x-contain" ref={el => { if (el && el.clientWidth !== boxW) setBoxW(el.clientWidth) }}
        style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
        <table className="text-sm text-center border-collapse tabular-nums w-max min-w-full">
          <thead>
            <tr style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-muted)' }}>
              <th className="sticky left-0 z-10 px-2 py-2 text-left text-xs font-bold whitespace-nowrap" style={stickyBg('var(--mm-panel-alt)')}>선수</th>
              {cols.map(c => {
                const on = sort === c.sort
                return (
                  <th key={c.key} className="p-0 text-xs font-bold" style={on ? { background: 'var(--mm-yellow-soft, #FFF5CC)', color: 'var(--mm-ink)' } : undefined}>
                    <button type="button" onClick={() => pick(c.sort)} aria-pressed={on}
                      className={`min-h-11 w-full px-2 whitespace-nowrap cursor-pointer ${c.wide ? 'min-w-[4.5rem]' : 'min-w-[3rem]'}`}>
                      {c.label}{on ? (desc ? ' ↓' : ' ↑') : ''}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map(r => (
              <Fragment key={r.player_id}>
              <tr className="border-t" style={{ borderColor: 'var(--mm-rule)' }}>
                <td className="sticky left-0 z-10 p-0 text-left" style={stickyBg('var(--mm-panel)')}>
                  <button type="button" onClick={() => onPlayer(r.player_id)}
                    className="min-h-11 w-full px-2 flex items-center gap-1.5 text-left cursor-pointer">
                    <span className="text-[12px] font-mono w-5 shrink-0" style={{ color: 'var(--mm-muted)' }}>{r.player_number}</span>
                    <span className="pnd-name font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{r.player_name}</span>
                  </button>
                </td>
                {cols.map(c => (
                  <td key={c.key} className={`px-2 py-1 ${sort === c.sort ? 'font-black' : ''}`} style={{ color: 'var(--mm-ink)' }}>
                    {cell(r, c, false)}
                  </td>
                ))}
              </tr>
              {shotOpen && shotsOf && <ShotRow span={cols.length + 1} w={boxW}><TeamShotBox r={shotsOf(r)} /></ShotRow>}
              </Fragment>
            ))}
            {total && (
              <tr className="border-t-2 font-bold" style={{ borderColor: 'var(--mm-ink)', background: 'var(--mm-panel-alt)' }}>
                <td className="sticky left-0 z-10 px-2 py-2 text-left whitespace-nowrap" style={{ ...stickyBg('var(--mm-panel-alt)'), color: 'var(--mm-ink)' }}>{totalLabel}</td>
                {cols.map(c => (
                  <td key={c.key} className="px-2 py-1" style={{ color: 'var(--mm-ink)' }}>{cell(total, c, true)}</td>
                ))}
              </tr>
            )}
            {total && shotOpen && totalShots && <ShotRow span={cols.length + 1} w={boxW} label={totalLabel}><TeamShotBox r={totalShots} /></ShotRow>}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** 펼친 슛 종류 줄 — 표가 옆으로 밀려도 화면 폭 그대로 왼쪽에 붙어 있게(sticky) */
function ShotRow({ span, w, label, children }: { span: number; w: number; label?: string; children: React.ReactNode }) {
  return (
    <tr style={{ background: 'var(--mm-panel)' }}>
      <td colSpan={span} className="p-0">
        <div className="sticky left-0 px-2 pb-2 pt-0.5" style={{ width: w || undefined }}>
          {label && <p className="text-[12px] font-bold mb-1" style={{ color: 'var(--mm-muted)' }}>{label}</p>}
          {children}
        </div>
      </td>
    </tr>
  )
}
