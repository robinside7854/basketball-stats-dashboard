'use client'
import { Fragment, useContext, useRef, useState, type ReactNode } from 'react'
import { useStickyHead } from './useStickyHead'
import { useBoxColumns } from '@/lib/boxscore/useBoxColumns'
import { ChevronsRight } from 'lucide-react'
import Avatar from '@/components/league/ui/Avatar'
import { teamChipName } from '@/lib/league/teamShortName'
import { type DailyStat, type DdMap, type PlayerPick, type PlayerRow, type TotalLine, MeTag, MyIdCtx, TovKinds } from './statTable'

// 폰 박스스코어 = 촘촘한 표 + 옆으로 밀기 (2026-12-17 운영진 — NBA매니아 모바일 박스스코어 방식).
//   이름 칸은 왼쪽에 고정 · 첫 화면 = 득점·리바·어시·스틸·블록·턴오버 · 옆으로 밀면 슈팅·리바 상세·슛 종류.
//   선수마다 카드 한 장(약 195px)이던 것을 한 줄(44px)로 — 폰 선수 기록 세로 길이를 크게 줄인다.
//   「가로 스크롤 금지」의 운영진 지정 예외. 표 하나 안에서 팀 묶음이 같이 밀린다(밀면 모든 팀이 슈팅으로).

type Row = PlayerRow | DailyStat
export type ScrollGroup = { key: string; name: string; rows: Row[]; total?: TotalLine; totalLabel?: string; totalGp?: number }

type SortKey = string
type Col = { key: string; label: string; sort?: SortKey; pair?: [string, string]; dd?: boolean; wide?: boolean }

const BASE: Col[] = [
  { key: 'pts', label: '득점', sort: 'pts', dd: true },
  { key: 'reb', label: '리바', sort: 'reb', dd: true },
  { key: 'ast', label: '어시', sort: 'ast', dd: true },
  { key: 'stl', label: '스틸', sort: 'stl', dd: true },
  { key: 'blk', label: '블록', sort: 'blk', dd: true },
  { key: 'tov', label: '턴오버', sort: 'tov' },
]
const MORE: Col[] = [
  { key: 'fg', label: '야투', sort: 'fgm', pair: ['fgm', 'fga'], wide: true },
  { key: 'fg3', label: '3점', sort: 'fg3m', pair: ['fg3m', 'fg3a'], wide: true },
  { key: 'ft', label: '자유투', sort: 'ftm', pair: ['ftm', 'fta'], wide: true },
  { key: 'oreb', label: '공격 리바', sort: 'oreb' },
  { key: 'dreb', label: '수비 리바', sort: 'dreb' },
  { key: 'lay', label: '레이업', pair: ['lay_m', 'lay_a'], wide: true },
  { key: 'post', label: '골밑', pair: ['post_m', 'post_a'], wide: true },
  { key: 'mid', label: '미들', pair: ['mid_m', 'mid_a'], wide: true },
]

const EXTRA: Col[] = [
  { key: 'fb_pts', label: '속공', sort: 'fb_pts' },
  { key: 'pf', label: '파울', sort: 'pf' },
]
const ALL_COLS = [...BASE, ...MORE, ...EXTRA]
const SORT_OF: Record<string, string> = { lay: 'lay_m', post: 'post_m', mid: 'mid_m' }

const n = (r: unknown, k: string) => Number((r as Record<string, unknown>)[k] ?? 0)

function Cell({ r, c, ring }: { r: unknown; c: Col; ring: boolean }) {
  if (c.pair) {
    const m = n(r, c.pair[0]), a = n(r, c.pair[1])
    return (
      <span className="inline-flex flex-col items-center leading-tight">
        <span className="t-num whitespace-nowrap text-sm font-semibold">{m}/{a}</span>
        <span className="t-num whitespace-nowrap text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{a > 0 ? `${Math.round(m / a * 1000) / 10}%` : '—'}</span>
      </span>
    )
  }
  const v = n(r, c.key)
  if (ring) {
    return <span className="t-num inline-flex items-center justify-center min-w-7 h-7 px-1 rounded-full text-sm font-black"
      style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>{v}</span>
  }
  return <span className={`t-num whitespace-nowrap ${c.key === 'pts' ? 'text-base font-black' : 'text-sm font-semibold'}`}>{v}</span>
}

export function MobileScrollTable({ groups, showGP = false, showTeam = false, ddKinds, onPlayerPick, hint = true }: {
  groups: ScrollGroup[]; showGP?: boolean; showTeam?: boolean; ddKinds?: DdMap; onPlayerPick?: PlayerPick; hint?: boolean
}) {
  const myId = useContext(MyIdCtx)
  const [sortKey, setSortKey] = useState<SortKey>('pts')
  const [atStart, setAtStart] = useState(true)
  // 턴오버 칸을 누르면 모든 줄 아래 턴오버 종류(2026-12-17 운영진 — 옛 카드의 턴오버 펼치기를 표에서도)
  const [tovOpen, setTovOpen] = useState(false)
  const [boxW, setBoxW] = useState(0)
  // 스크롤해도 머리 줄이 화면 위에 붙어 있게(2026-12-19 운영진) — 옆 밀기 칸 안이라 CSS sticky 대신 따라 내림
  const tableRef = useRef<HTMLTableElement | null>(null)
  useStickyHead(tableRef)
  // 고른 열(2026-12-25 운영진 — 열 고르기)이 있으면 그 순서로, 없으면 종전 열
  const picked = useBoxColumns().cols
  const gpCol: Col[] = showGP ? [{ key: 'gp', label: '경기', sort: 'gp' }] : []
  const cols: Col[] = picked
    ? [...gpCol, ...picked.map(k => { const c = ALL_COLS.find(x => x.key === k)!; return c.sort ? c : { ...c, sort: SORT_OF[k] } })]
    : [...BASE, ...gpCol, ...MORE]
  const cellW = (c: Col) => (c.wide ? 'min-w-[3.6rem]' : c.label.length > 3 ? 'min-w-[3.4rem]' : 'min-w-[2.6rem]')
  // 고정 이름 칸 — 바탕을 칠해야 밀린 숫자가 이름 밑으로 비치지 않는다
  const stick = 'sticky left-0 z-[1]'

  const head = (label: ReactNode, key: string) => (
    <tr key={key} data-sticky-head>
      <th scope="col" className={`${stick} text-left pl-2 pr-1 py-1.5 text-[12px] font-bold`}
        style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', borderBottom: '1px solid var(--mm-rule)' }}>{label}</th>
      {cols.map(c => {
        const on = c.sort === sortKey
        return (
          <th key={c.key} scope="col" className={`${cellW(c)} px-0.5 py-0 text-[12px] font-bold`}
            style={{ background: 'var(--mm-panel-alt)', borderBottom: '1px solid var(--mm-rule)' }}
            aria-sort={on ? 'descending' : undefined}>
            {c.sort ? (
              <button type="button" onClick={() => setSortKey(c.sort!)}
                className="w-full min-h-9 px-1 leading-tight break-keep cursor-pointer"
                style={{ color: on ? 'var(--mm-ink)' : 'var(--mm-muted)', textDecoration: on ? 'underline' : undefined, textUnderlineOffset: 4 }}>
                {c.label}
              </button>
            ) : <span className="block px-1 leading-tight break-keep" style={{ color: 'var(--mm-muted)' }}>{c.label}</span>}
          </th>
        )
      })}
    </tr>
  )

  return (
    <div className="space-y-1.5">
      {hint && (
        <p className="flex items-center gap-1 text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
          <ChevronsRight size={14} aria-hidden className="shrink-0" />
          <span>옆으로 밀기 · 지표명 누르면 정렬</span>
        </p>
      )}
      <div className="relative overflow-hidden" style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
        <div className="overflow-x-auto overscroll-x-contain" ref={el => { if (el && el.clientWidth !== boxW) setBoxW(el.clientWidth) }}
          onScroll={e => setAtStart(e.currentTarget.scrollLeft < 4)}>
          <table ref={tableRef} className="border-separate border-spacing-0 w-max min-w-full text-center" style={{ color: 'var(--mm-ink)' }}>
            {groups.map((g, gi) => {
              const rows = [...g.rows].sort((a, b) => n(b, sortKey) - n(a, sortKey) || n(b, 'pts') - n(a, 'pts'))
              return (
                <tbody key={g.key}>
                  {head(groups.length > 1 || g.name ? (
                    <span className="whitespace-nowrap">{g.name || '선수'}{g.total ? <span className="t-num ml-1" style={{ color: 'var(--mm-ink-soft)' }}>{g.total.pts}점</span> : null}</span>
                  ) : '선수', `h-${gi}`)}
                  {rows.map(r => {
                    const isMe = !!myId && r.player_id === myId
                    const dd = ddKinds?.get(r.player_id)
                    return (
                      <Fragment key={r.player_id}>
                      <tr data-pid={r.player_id} data-me={isMe || undefined}>
                        <th scope="row" className={`${stick} text-left pl-2 pr-1.5 py-1`}
                          style={{ background: 'var(--mm-panel)', borderBottom: '1px solid var(--mm-rule)',
                            // 밀었을 때 고정 칸 경계가 보이게
                            ...(atStart ? {} : { borderRight: '1px solid var(--mm-rule)' }) }}>
                          <span className="flex items-center gap-1.5 min-h-9">
                            <Avatar src={r.photo_url} name={r.name} size={24} decorative />
                            {onPlayerPick && r.player_id ? (
                              <button type="button" onClick={() => onPlayerPick(r.player_id, r.name)}
                                className="whitespace-nowrap text-sm font-bold text-left cursor-pointer hover:underline" style={{ color: 'var(--mm-ink)' }}>{r.name}</button>
                            ) : <span className="whitespace-nowrap text-sm font-bold">{r.name}</span>}
                            {isMe && <MeTag />}
                          </span>
                          {showTeam && r.team_name && (
                            <span className="block -mt-1.5 pl-[30px] whitespace-nowrap text-[12px] font-semibold leading-4" style={{ color: 'var(--mm-muted)' }}>{teamChipName(r.team_name)}</span>
                          )}
                        </th>
                        {cols.map(c => (
                          <td key={c.key} className="px-1 py-1 align-middle" style={{ borderBottom: '1px solid var(--mm-rule)',
                            background: c.sort === sortKey ? 'var(--mm-yellow-soft)' : undefined }}>
                            {c.key === 'tov' && n(r, 'tov') > 0 ? (
                              <button type="button" onClick={() => setTovOpen(o => !o)} aria-expanded={tovOpen} data-no-press
                                aria-label={`${r.name} 턴오버 종류 ${tovOpen ? '접기' : '보기'}`}
                                className="min-h-9 w-full cursor-pointer underline decoration-dotted underline-offset-4">
                                <Cell r={r} c={c} ring={false} />
                              </button>
                            ) : <Cell r={r} c={c} ring={!!dd && !!c.dd && n(r, c.key) >= 10} />}
                          </td>
                        ))}
                      </tr>
                      {tovOpen && n(r, 'tov') > 0 && (
                        <tr>
                          <td colSpan={cols.length + 1} className="p-0" style={{ borderBottom: '1px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
                            <div className="sticky left-0 px-3 py-1" style={{ width: boxW || undefined }}><TovKinds r={r as unknown as TotalLine} /></div>
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    )
                  })}
                  {g.total && (
                    <tr>
                      <th scope="row" className={`${stick} text-left pl-2 pr-1.5 py-1.5`} style={{ background: 'var(--mm-panel-alt)' }}>
                        <span className="whitespace-nowrap text-sm font-black">{g.totalLabel ?? '팀 합계'}</span>
                        {showGP && g.totalGp != null && <span className="t-num ml-1 text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{g.totalGp}경기</span>}
                      </th>
                      {cols.map(c => (
                        <td key={c.key} className="px-1 py-1.5" style={{ background: 'var(--mm-panel-alt)' }}>
                          {c.key === 'gp' ? <span className="t-num text-sm font-semibold">{g.totalGp ?? ''}</span> : <Cell r={g.total} c={c} ring={false} />}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              )
            })}
          </table>
        </div>
      </div>
    </div>
  )
}

