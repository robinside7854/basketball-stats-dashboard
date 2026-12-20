'use client'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import { sortJerseyNum } from '@/lib/utils'
import { useTeam } from '@/contexts/TeamContext'
import { useEditMode } from '@/contexts/EditModeContext'
import { Trophy, ChevronRight, ChevronDown, Check } from 'lucide-react'
import { SegBoard } from '@/components/league/ui/SegBoard'
import Sheet from '@/components/league/ui/Sheet'

const PlayerDetailModal = dynamic(() => import('@/components/roster/PlayerDetailModal'), { ssr: false })
import type { Tournament, Game, PlayerBoxScore } from '@/types/database'
import SubTabNav from '@/components/layout/SubTabNav'
import ShareBoxscoreButton from '@/components/ShareBoxscoreButton'
import { gameSubTabs } from '@/components/layout/subTabs'
import { CLUB_BASELINE, baselineCaption, type PctKind } from '@/lib/stats/shootingBaseline'
import TeamScrollTable from '@/components/boxscore/TeamScrollTable'
import { shotsFromEvents, sumShots, TeamShotBox, type ShotFields } from '@/components/boxscore/teamShots'
import { ROUND_PRIORITY, UNKNOWN_ROUND_PRIORITY } from '@/lib/tournament/rounds'
import { tournamentShortName } from '@/lib/tournament/shortName'

type SortKey = 'player_number' | 'pts' | 'fg_pct' | 'fg3_pct' | 'ft_pct' | 'oreb' | 'dreb' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov' | 'pf' | 'efg_pct' | 'ts_pct'

type SeasonSortKey = SortKey | 'pts_avg' | 'reb_avg' | 'ast_avg'
type ViewMode = 'game' | 'season'

type SeasonBoxScore = PlayerBoxScore & ShotFields & { pts_avg: number; reb_avg: number; ast_avg: number; games_played: number }

// 누적 ↔ 평균 전환 대상(개수 스탯). 성공률·eFG%·TS% 는 나누지 않는다.
const COUNT_KEYS = ['pts', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta', 'oreb', 'dreb', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf'] as const

type GameSummary = {
  game_id: string
  date: string
  opponent: string
  our_score: number
  opponent_score: number
  round: string | null
  totals: Partial<PlayerBoxScore>
  team_quarter_pts: Record<number, number>
}

type GameBoxData = {
  boxScores: (PlayerBoxScore & ShotFields)[]
  teamTotals: Partial<PlayerBoxScore>
  quarterPts: Record<string, Record<number, number>>
}

// 지표별 '괜찮다' 기준선 — 하나(50%)로 통일하면 안 된다. (2026-08-15 수정)
//   FT% 는 65~80% 가 보통이라 50% 는 사실 하위권인데 초록(좋음)으로 칭찬되고 있었고,
//   3P% 는 30~35% 가 보통이라 40% 면 아주 좋은데 50% 미달이라 노랑으로 깎이고 있었다.
//   값은 `@/lib/stats/shootingBaseline` 한 곳에만 둔다 — 화면마다 하드코딩하면
//   같은 선수가 화면 따라 다른 색이 된다. 여기는 팀 대시보드이므로 CLUB 기준선.
//   eFG%·TS% 는 기준선을 정한 적이 없으므로 색을 칠하지 않는다(스탯 탭도 이 둘은 무채색).

function Pct({ val, kind, suffix = '' }: { val: number; kind?: PctKind; suffix?: string }) {
  const good = kind ? CLUB_BASELINE[kind] : null
  const cls = val <= 0
    ? 'text-[var(--mm-muted)]'
    : good == null
      ? 'text-[var(--mm-ink)]'
      : val >= good ? 'text-green-400' : 'text-[var(--mm-yellow-strong)]'
  return <span className={cls}>{val > 0 ? `${val.toFixed(1)}${suffix}` : '-'}</span>
}

// 「상대별 팀 스탯」 고정 열 (2026-10-06) — 폰에서 가로로 밀면 상대 이름이 사라져 어느 경기 줄인지 알 수 없었다.
//   상대(7rem) · 결과 두 칸을 왼쪽에 고정한다. 결과 칸의 left 는 상대 칸 폭과 같아야 한다(둘을 같이 고칠 것).
//   고정 칸은 배경이 투명하면 밀려 들어온 숫자가 비쳐 보이므로 반드시 배경색을 준다.
// 폰: 상대 이름 한 줄(폭은 이름만큼) · 고정은 상대 칸만 — 결과 칸은 함께 밀린다(2026-12-02 운영진)
const OPP_COL = 'sticky left-0 z-10 whitespace-nowrap md:whitespace-normal shadow-[2px_0_0_var(--mm-rule)] md:shadow-none md:w-28 md:min-w-28 md:max-w-28'
const RES_COL = 'md:sticky md:left-28 md:z-10 md:shadow-[2px_0_0_var(--mm-rule)]'

// 「상대별 팀 스탯」 아래 합계 줄 (2026-10-05 · 경기당 평균 줄은 사용자 요청으로 뺐다) — 종전엔 경기별 줄만 있어 대회 전체 팀 기록을 볼 수 없었다.
//   위 줄들과 같은 원천(game_summaries)을 더한다 — 다른 원천(선수 합계)을 쓰면 표 안에서 숫자가 어긋날 수 있다.
const FOOT_KEYS = ['pts', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta', 'oreb', 'dreb', 'reb', 'ast', 'stl', 'blk', 'tov'] as const

function SummaryFoot({ games }: { games: GameSummary[] }) {
  const n = games.length
  const sum: Record<string, number> = {}
  for (const k of FOOT_KEYS) sum[k] = games.reduce((acc, g) => acc + (g.totals[k] ?? 0), 0)
  const qSum = [1, 2, 3, 4, 5].map(q => games.reduce((acc, g) => acc + (g.team_quarter_pts[q] || 0), 0))
  const ourPts = games.reduce((a, g) => a + g.our_score, 0)
  const oppPts = games.reduce((a, g) => a + g.opponent_score, 0)
  const w = games.filter(g => g.our_score > g.opponent_score).length
  const l = games.filter(g => g.our_score < g.opponent_score).length
  const d = n - w - l
  const row = (label: string) => {
    const v = (k: string) => sum[k]
    const made = (m: string, a: string) => `${sum[m]}-${sum[a]}`
    return (
      <tr className="font-bold bg-[var(--mm-panel-alt)] border-t-2 border-[var(--mm-ink)]">
        <td className={`${OPP_COL} bg-[var(--mm-panel-alt)] px-1.5 md:px-2 py-1.5 text-left text-[var(--mm-ink)]`}>
          <div className="whitespace-nowrap">합계</div>
          <div className="text-[12px] text-[var(--mm-muted)] font-normal leading-tight whitespace-nowrap">{label}</div>
        </td>
        <td className={`${RES_COL} bg-[var(--mm-panel-alt)] px-1.5 md:px-2 py-1.5 whitespace-nowrap`}>
          {/* 두 줄 — 한 줄이면 고정 열이 넓어져 폰에서 밀어 볼 칸이 줄어든다 */}
          <div className="text-[var(--mm-ink)]">{w}승 {l}패{d ? ` ${d}무` : ''}</div>
          <div className="text-[12px] text-[var(--mm-muted)] font-normal leading-tight">{ourPts}-{oppPts}</div>
        </td>
        <td className="px-2 py-1.5 text-[var(--mm-yellow-strong)]">{v('pts')}</td>
        {qSum.map((q, i) => <td key={i} className="hidden md:table-cell px-2 py-1.5 text-[var(--mm-ink)]">{q || '-'}</td>)}
        <td className="px-2 py-1.5 text-[var(--mm-ink)] whitespace-nowrap">{made('fgm', 'fga')}</td>
        <td className="px-2 py-1.5"><Pct val={pctOf(sum.fgm, sum.fga)} kind="fg" /></td>
        <td className="px-2 py-1.5 text-[var(--mm-ink)] whitespace-nowrap">{made('fg3m', 'fg3a')}</td>
        <td className="px-2 py-1.5"><Pct val={pctOf(sum.fg3m, sum.fg3a)} kind="fg3" /></td>
        <td className="px-2 py-1.5 text-[var(--mm-ink)] whitespace-nowrap">{made('ftm', 'fta')}</td>
        <td className="px-2 py-1.5"><Pct val={pctOf(sum.ftm, sum.fta)} kind="ft" /></td>
        <td className="hidden md:table-cell px-2 py-1.5">{v('oreb')}</td>
        <td className="hidden md:table-cell px-2 py-1.5">{v('dreb')}</td>
        <td className="px-2 py-1.5">{v('reb')}</td>
        <td className="px-2 py-1.5 text-[var(--mm-ink)]">{v('ast')}</td>
        <td className="px-2 py-1.5 text-green-400">{v('stl')}</td>
        <td className="px-2 py-1.5 text-indigo-400">{v('blk')}</td>
        <td className="px-2 py-1.5 text-red-400">{v('tov')}</td>
      </tr>
    )
  }
  if (n === 0) return null
  return (
    <tfoot>
      {row(`${n}경기`)}
    </tfoot>
  )
}

// 팀 합계(성공·시도만 있음)에 성공률을 채운다 — 표·카드·요약이 같은 계산을 쓰게
function pctOf(made?: number, att?: number) {
  return att ? Math.round(((made ?? 0) / att) * 1000) / 10 : 0
}

// 경기별 「주요 기록 요약」 — 전체 박스스코어(24칸)를 다 읽지 않고도 누가 무엇을 했는지 보이게.
//   항목은 사용자 지정(2026-10-05): 득점·리바·어시·스틸·블록·야투%·3점%·자유투%.
//   PC·모바일 같은 표 하나. 항목별 1위는 노랑 굵게(동률이면 모두). 정렬은 득점순 고정 —
//   아래 전체 표의 정렬을 따라가면 요약이 매번 뒤섞여 요약 구실을 못 한다.
const SUMMARY_COLS: { key: 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fg_pct' | 'fg3_pct' | 'ft_pct'; label: string; kind?: PctKind }[] = [
  { key: 'pts', label: '득점' }, { key: 'reb', label: '리바' }, { key: 'ast', label: '어시' },
  { key: 'stl', label: '스틸' }, { key: 'blk', label: '블록' },
  { key: 'fg_pct', label: '야투%', kind: 'fg' }, { key: 'fg3_pct', label: '3점%', kind: 'fg3' }, { key: 'ft_pct', label: '자유투%', kind: 'ft' },
]

function KeyStatSummary({ boxScores, teamTotals, onPlayer, gp, teamGp }: {
  boxScores: (PlayerBoxScore & { games_played?: number })[]
  teamTotals: Partial<PlayerBoxScore>
  onPlayer: (id: string) => void
  // 대회 전체에서만 넘긴다 — 누적 숫자는 출전 경기 수를 같이 봐야 읽힌다
  gp?: boolean
  teamGp?: number
}) {
  const rows = [...boxScores].sort((a, b) => b.pts - a.pts || sortJerseyNum(a.player_number, b.player_number))
  // 폰은 두 묶음을 번갈아 본다(2026-12-02 운영진 — 8칸이라 가로로 길었다): 기본 = 기록(개수), 누르면 슈팅(성공률).
  //   PC(md↑)는 종전대로 8칸 모두.
  const [view, setView] = useState<'vol' | 'shot'>('vol')
  const toggle = () => setView(v => (v === 'vol' ? 'shot' : 'vol'))
  const colVis = (c: { kind?: PctKind }) => ((c.kind ? view === 'vol' : view === 'shot') ? 'hidden md:table-cell ' : '')
  const madeAtt: Record<string, [keyof PlayerBoxScore, keyof PlayerBoxScore]> = { fg_pct: ['fgm', 'fga'], fg3_pct: ['fg3m', 'fg3a'], ft_pct: ['ftm', 'fta'] }
  const best = Object.fromEntries(SUMMARY_COLS.map(c => [c.key, Math.max(0, ...rows.map(r => r[c.key]))])) as Record<string, number>
  const team: Record<string, number> = {
    pts: teamTotals.pts ?? 0, reb: teamTotals.reb ?? 0, ast: teamTotals.ast ?? 0, stl: teamTotals.stl ?? 0, blk: teamTotals.blk ?? 0,
    fg_pct: pctOf(teamTotals.fgm, teamTotals.fga), fg3_pct: pctOf(teamTotals.fg3m, teamTotals.fg3a), ft_pct: pctOf(teamTotals.ftm, teamTotals.fta),
  }
  return (
    <div className="mb-4 hidden md:block">
      <div className="flex items-center gap-2 mb-1">
        <h4 className="text-sm font-bold text-[var(--mm-ink)] flex-1">주요 기록 요약</h4>
        <div className="md:hidden"><div className="mm-seg gap-1" role="group" aria-label="보기">
          {([['vol', '기록'], ['shot', '슈팅']] as const).map(([k, t]) => (
            <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k}
              className={`min-h-9 px-3 rounded-lg text-xs font-bold cursor-pointer ${view === k ? 'bg-[var(--mm-ink)] text-[var(--mm-panel)]' : 'border border-[var(--mm-rule)] text-[var(--mm-ink-soft)]'}`}>{t}</button>
          ))}
        </div></div>
      </div>
      <p className="md:hidden text-[12px] text-[var(--mm-muted)] mb-2 break-keep">
        {view === 'vol' ? '기본은 득점·리바·어시·스틸·블록이에요. 숫자를 누르면 슈팅 성공률로 바뀌어요.' : '야투·3점·자유투 성공률이에요. 숫자를 누르면 기록으로 돌아가요.'}
      </p>
      <div className="overflow-x-auto md:overflow-x-auto rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)]">
        <table className="w-full text-xs md:text-sm text-center border-collapse tabular-nums">
          <thead>
            <tr className="bg-[var(--mm-panel-alt)] text-[var(--mm-muted)]">
              <th className="sticky left-0 bg-[var(--mm-panel-alt)] px-1.5 md:px-2 py-2 text-left font-medium whitespace-nowrap">선수</th>
              {gp && <th className="hidden md:table-cell px-1 md:px-2 py-2 font-medium whitespace-nowrap">경기</th>}
              {SUMMARY_COLS.map(c => <th key={c.key} className={`${colVis(c)}px-1 md:px-2 py-2 font-medium whitespace-nowrap`}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.player_id} className="border-t border-[var(--mm-rule)]">
                <td className="sticky left-0 bg-[var(--mm-panel)] px-1.5 md:px-2 py-1.5 text-left whitespace-nowrap">
                  <button onClick={() => onPlayer(r.player_id)} className="font-medium text-[var(--mm-ink)] hover:text-[var(--mm-yellow-strong)] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap">
                    {r.player_name}
                  </button>
                  {gp && <div className="md:hidden text-[12px] text-[var(--mm-muted)] leading-tight">{r.games_played ?? 0}경기</div>}
                </td>
                {gp && <td className="hidden md:table-cell px-1 md:px-2 py-1.5 text-[var(--mm-muted)]">{r.games_played ?? '-'}</td>}
                {SUMMARY_COLS.map(c => {
                  const v = r[c.key]
                  const top = v > 0 && v === best[c.key]
                  return (
                    <td key={c.key} onClick={toggle} className={`${colVis(c)}px-1 md:px-2 py-1.5 cursor-pointer md:cursor-auto ${top ? 'font-black' : ''}`}>
                      {c.kind
                        ? (top ? <span className="text-[var(--mm-yellow-strong)]">{v.toFixed(1)}</span> : <Pct val={v} kind={c.kind} />)
                        : <span className={top ? 'text-[var(--mm-yellow-strong)]' : v ? 'text-[var(--mm-ink)]' : 'text-[var(--mm-muted)]'}>{v}</span>}
                      {c.kind && <div className="md:hidden text-[12px] font-normal text-[var(--mm-muted)] whitespace-nowrap">{Number(r[madeAtt[c.key][0]] ?? 0)}/{Number(r[madeAtt[c.key][1]] ?? 0)}</div>}
                    </td>
                  )
                })}
              </tr>
            ))}
            <tr className="border-t-2 border-[var(--mm-ink)] bg-[var(--mm-panel-alt)] font-bold">
              <td className="sticky left-0 bg-[var(--mm-panel-alt)] px-1 md:px-2 py-1.5 text-left whitespace-nowrap text-[var(--mm-ink)]">팀 합계</td>
              {gp && <td className="hidden md:table-cell px-1 md:px-2 py-1.5 text-[var(--mm-muted)]">{teamGp ?? '-'}</td>}
              {SUMMARY_COLS.map(c => (
                <td key={c.key} onClick={toggle} className={`${colVis(c)}px-1 md:px-2 py-1.5 cursor-pointer md:cursor-auto`}>
                  {c.kind ? <Pct val={team[c.key]} kind={c.kind} /> : <span className="text-[var(--mm-ink)]">{team[c.key]}</span>}
                  {c.kind && <div className="md:hidden text-[12px] font-normal text-[var(--mm-muted)] whitespace-nowrap">{Number(teamTotals[madeAtt[c.key][0]] ?? 0)}/{Number(teamTotals[madeAtt[c.key][1]] ?? 0)}</div>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-[var(--mm-muted)] mt-1 break-keep">득점순{gp ? ' · 대회 누적' : ''} · 노란 굵은 숫자 = {gp ? '대회' : '이 경기'} 항목별 1위 · 선수 이름을 누르면 상세 기록</p>
    </div>
  )
}

// 가장 최근 대회 — 목록 API 가 경기 날짜 최신순으로 준다. 경기가 있는 대회를 먼저.
function latestTournament(ts: Tournament[]): Tournament {
  return ts.find(t => (t as { last_date?: string | null }).last_date) ?? ts[0]
}

// PC 표 야투 칸 — 누르면 모든 줄 아래 슛 종류(레이업·골밑·미들·3점) 표가 펼쳐진다
function FgButton({ open, onClick, children }: { open: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-label={open ? '슛 종류 접기' : '슛 종류 보기'}
      className="min-h-11 w-full px-1 inline-flex items-center justify-center gap-0.5 whitespace-nowrap cursor-pointer text-[var(--mm-ink)] underline decoration-dotted underline-offset-2">
      {children}<ChevronDown size={12} aria-hidden className={open ? 'rotate-180' : ''} />
    </button>
  )
}
function PcShotRow({ span, name, children }: { span: number; name: string; children: React.ReactNode }) {
  return (
    <tr className="border-b border-[var(--mm-rule)]">
      <td colSpan={span} className="px-2 pb-2 pt-1 text-left">
        <div className="max-w-md">
          <p className="text-xs font-bold text-[var(--mm-muted)] mb-1">{name} · 슛 종류</p>
          {children}
        </div>
      </td>
    </tr>
  )
}

export default function BoxScoreClient() {
  const team = useTeam()
  const { isEditMode } = useEditMode()
  const [tournaments, setTournaments] = useState<Tournament[]>([])
  const [games, setGames] = useState<Game[]>([])
  const [selectedTId, setSelectedTId] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('game')
  const [pickOpen, setPickOpen] = useState(false)

  // 공유 링크로 들어온 경우(?t=대회&g=경기 / ?t=대회&view=season) 그 화면으로 바로 연다.
  //   경기는 목록이 로드된 뒤에야 펼칠 수 있으므로 id 를 잡아 두었다가 아래 effect 에서 연다.
  const searchParams = useSearchParams()
  const pendingGameId = useRef<string | null>(null)
  const urlApplied = useRef(false)
  useEffect(() => {
    if (urlApplied.current) return
    urlApplied.current = true
    const t = searchParams.get('t')
    if (!t) return
    setSelectedTId(t)
    if (searchParams.get('view') === 'season') setViewMode('season')
    pendingGameId.current = searchParams.get('g')
  }, [searchParams])

  // 멀티 오픈: 여러 경기 동시 펼침
  const [expandedGIds, setExpandedGIds] = useState<Set<string>>(new Set())
  const [gameData, setGameData] = useState<Record<string, GameBoxData | 'loading'>>({})

  const [sortKey, setSortKey] = useState<SortKey>('pts')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

  const [playerModal, setPlayerModal] = useState<string | null>(null)
  // PC 표 — 야투 칸을 누르면 모든 줄 아래 슛 종류(2026-12-20 사용자)
  const [pcShots, setPcShots] = useState(false)

  async function toggleExpand(gameId: string) {
    // 이미 펼쳐진 경기는 닫기
    if (expandedGIds.has(gameId)) {
      setExpandedGIds(prev => { const n = new Set(prev); n.delete(gameId); return n })
      return
    }
    // 새로 펼치기
    setExpandedGIds(prev => new Set([...prev, gameId]))

    // 박스스코어 데이터 로드 (처음 펼칠 때만)
    if (!gameData[gameId]) {
      setGameData(prev => ({ ...prev, [gameId]: 'loading' }))
      try {
        const d = await fetch(`/api/stats/${gameId}`).then(r => r.json())
        // 야투 상세(슛 종류)는 이 경기 기록에서 센다 — 응답 events 에 종류·결과가 있다
        const shots = shotsFromEvents(d.events || [])
        setGameData(prev => ({
          ...prev,
          [gameId]: {
            boxScores: (d.boxScores || []).map((b: PlayerBoxScore) => ({ ...b, ...(shots[b.player_id] ?? {}) })),
            teamTotals: d.teamTotals || {},
            quarterPts: d.quarterPts || {},
          },
        }))
      } catch {
        setGameData(prev => ({ ...prev, [gameId]: { boxScores: [], teamTotals: {}, quarterPts: {} } }))
      }
    }

  }

  const [seasonScores, setSeasonScores] = useState<SeasonBoxScore[]>([])
  const [seasonTotals, setSeasonTotals] = useState<Partial<PlayerBoxScore>>({})
  const [seasonSortKey, setSeasonSortKey] = useState<SeasonSortKey>('pts')
  const [seasonSortDir, setSeasonSortDir] = useState<'asc' | 'desc'>('desc')
  const [totalGames, setTotalGames] = useState(0)
  const [seasonAvg, setSeasonAvg] = useState(false)
  const [gameSummaries, setGameSummaries] = useState<GameSummary[]>([])

  useEffect(() => { fetch(`/api/tournaments?team=${team}`).then(r => r.json()).then(setTournaments) }, [team])

  // 처음 열면 가장 최근 대회를 고른다(2026-12-01 폰 최적화 — 「대회를 선택하면…」 빈 화면부터 보였다).
  //   공유 링크(?t=)로 들어오면 위 effect 가 이미 골라 두므로 건드리지 않는다.
  useEffect(() => {
    if (selectedTId || tournaments.length === 0) return
    setSelectedTId(latestTournament(tournaments).id)
  }, [tournaments, selectedTId])

  useEffect(() => {
    if (!selectedTId) return
    fetch(`/api/games?tournamentId=${selectedTId}`)
      .then(r => r.json())
      .then((loadedGames: Game[]) => setGames(loadedGames))
    if (viewMode === 'season') {
      fetch(`/api/stats/season?tournamentId=${selectedTId}&team=${team}`).then(r => r.json()).then(d => {
        setSeasonScores(d.players || [])
        setSeasonTotals(d.teamTotals || {})
        setTotalGames(d.total_games ?? 0)
        setGameSummaries(d.game_summaries || [])
      })
    }
  }, [selectedTId, viewMode, team])

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortKey(key); setSortDir('desc') }
  }

  function handleSeasonSort(key: SeasonSortKey) {
    if (seasonSortKey === key) setSeasonSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSeasonSortKey(key); setSeasonSortDir('desc') }
  }

  // 전체 기록 보기: 누적(기본) / 경기당 평균 — 종전엔 한 표에 누적(PTS)과 평균(평균P·RPG)이 섞여 있었다(2026-10-06).
  //   평균 모드는 개수 스탯을 그 선수가 뛴 경기 수로 나눈다. 성공률(%)은 어느 모드든 같다.
  //   정렬도 화면에 보이는 값으로 한다 — 누적으로 정렬된 채 평균을 보여 주면 순서가 숫자와 어긋난다.
  const seasonView: SeasonBoxScore[] = seasonAvg
    ? seasonScores.map(s => {
        const gp = s.games_played || 0
        const per = (v: number) => (gp ? Math.round((v / gp) * 10) / 10 : 0)
        const o = { ...s }
        for (const k of COUNT_KEYS) (o as Record<string, unknown>)[k] = per(s[k])
        return o
      })
    : seasonScores
  const seasonSorted = [...seasonView].sort((a, b) => {
    if (seasonSortKey === 'player_number') {
      const r = sortJerseyNum(a.player_number, b.player_number)
      return seasonSortDir === 'desc' ? -r : r
    }
    const av = a[seasonSortKey as keyof SeasonBoxScore] as number
    const bv = b[seasonSortKey as keyof SeasonBoxScore] as number
    return seasonSortDir === 'desc' ? bv - av : av - bv
  })
  // 슛 종류 표는 평균 보기여도 누적 개수로(성공률·비중은 같다)
  const seasonRaw = new Map(seasonScores.map(s => [s.player_id, s as ShotFields]))
  const fmtN = (v: number) => (seasonAvg ? v.toFixed(1) : String(v))
  const teamN = (v?: number) => fmtN(seasonAvg ? (totalGames ? Math.round(((v ?? 0) / totalGames) * 10) / 10 : 0) : (v ?? 0))

  function SortTh({ label, k, className }: { label: string; k?: SortKey; className?: string }) {
    if (!k) return <th className={`px-2 py-2 border-b border-[var(--mm-rule)] font-medium whitespace-nowrap ${className ?? ''}`}>{label}</th>
    const active = sortKey === k
    return (
      <th
        className={`px-2 py-2 border-b border-[var(--mm-rule)] font-medium whitespace-nowrap cursor-pointer select-none hover:text-[var(--mm-ink)] transition-colors ${active ? 'text-[var(--mm-yellow-strong)]' : ''} ${className ?? ''}`}
        onClick={() => handleSort(k)}
      >
        {label}{active ? (sortDir === 'desc' ? ' ↓' : ' ↑') : ''}
      </th>
    )
  }

  function SeasonSortTh({ label, k, className }: { label: string; k?: SeasonSortKey; className?: string }) {
    if (!k) return <th className={`px-2 py-2 border-b border-[var(--mm-rule)] font-medium whitespace-nowrap ${className ?? ''}`}>{label}</th>
    const active = seasonSortKey === k
    return (
      <th
        className={`px-2 py-2 border-b border-[var(--mm-rule)] font-medium whitespace-nowrap cursor-pointer select-none hover:text-[var(--mm-ink)] transition-colors ${active ? 'text-[var(--mm-yellow-strong)]' : ''} ${className ?? ''}`}
        onClick={() => handleSeasonSort(k)}
      >
        {label}{active ? (seasonSortDir === 'desc' ? ' ↓' : ' ↑') : ''}
      </th>
    )
  }

  const selT = tournaments.find(t => t.id === selectedTId)

  // 공유 링크의 경기를 펼치고 그 카드로 스크롤
  useEffect(() => {
    const gid = pendingGameId.current
    if (!gid || !games.some(g => g.id === gid)) return
    pendingGameId.current = null
    toggleExpand(gid)
    setTimeout(() => document.getElementById(`game-${gid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    // toggleExpand 는 매 렌더 새로 만들어지지만 여기선 목록이 바뀔 때 한 번만 부르면 된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games])

  return (
    <div>
      <SubTabNav tabs={gameSubTabs(isEditMode)} />

      {/* 머리 = 제목 · 대회 고르기 · [경기별 | 대회 전체] (2026-12-20 리뉴얼 4단계 — 고르기 상자 없앰) */}
      <div className="mb-4 space-y-3">
        <div>
          <h1 className="mm-page-title" style={{ color: 'var(--mm-ink)' }}>박스스코어</h1>
          {selT && (
            <button type="button" onClick={() => setPickOpen(true)}
              className="mm-press mt-2 flex w-full sm:w-auto items-center gap-2 min-h-11 px-3 py-2 text-left font-bold text-sm break-keep"
              style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', color: 'var(--mm-ink)' }}
              aria-label="대회 바꾸기">
              <Trophy size={16} aria-hidden className="shrink-0" style={{ color: 'var(--pnd-wing, var(--mm-yellow-strong))' }} />
              <span className="flex-1">{tournamentShortName(selT.name, selT.year)}</span>
              <span className="hidden sm:inline shrink-0 text-xs" style={{ color: 'var(--mm-muted)' }}>대회 바꾸기</span>
              <ChevronRight size={16} aria-hidden className="shrink-0" style={{ color: 'var(--mm-muted)' }} />
            </button>
          )}
        </div>
        <SegBoard<ViewMode>
          ariaLabel="보기"
          full
          value={viewMode}
          onChange={setViewMode}
          items={[{ key: 'game', label: '경기별' }, { key: 'season', label: '대회 전체' }]}
        />
      </div>

      <Sheet open={pickOpen} onClose={() => setPickOpen(false)} title="대회 고르기" width="lg">
        <div className="space-y-4">
          {Array.from(new Set(tournaments.map(t => t.year))).sort((x, y) => y - x).map(y => (
            <div key={y}>
              <div className="mb-1.5 text-xs font-black" style={{ color: 'var(--mm-muted)' }}>{y}년</div>
              <div className="divide-y overflow-hidden" style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', borderColor: 'var(--mm-rule)' }}>
                {tournaments.filter(t => t.year === y).map(t => {
                  const on = t.id === selectedTId
                  return (
                    <button key={t.id} type="button" aria-pressed={on}
                      onClick={() => { setSelectedTId(t.id); setExpandedGIds(new Set()); setGameData({}); setPickOpen(false) }}
                      className="mm-press flex w-full items-center gap-2 min-h-11 px-3 py-2 text-left text-sm font-bold break-keep cursor-pointer"
                      style={on ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' } : { background: 'var(--mm-panel)', color: 'var(--mm-ink)' }}>
                      <span className="flex-1">{tournamentShortName(t.name, t.year)}</span>
                      {on && <Check size={16} aria-hidden className="shrink-0" />}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </Sheet>

      {viewMode === 'game' && selectedTId && games.length > 0 && (() => {
        // 정본 = src/lib/tournament/rounds.ts. 종전에는 여기 '준결승' 이 빠져 있어
        // 준결승 경기 묶음이 '친선' 과 같은 폴백값으로 밀려 맨 뒤에 붙었다.
        // 라운드 묶음 목록은 경기별 스코어 판으로 바뀌었다(2026-12-20 리뉴얼 4단계)

        function GameCardWithScore({ g }: { g: Game }) {
          const isWin = g.our_score > g.opponent_score
          const isDraw = g.our_score === g.opponent_score
          const isExpanded = expandedGIds.has(g.id)
          const gData = gameData[g.id]
          const isLoading = gData === 'loading'
          const boxScores = (!isLoading && gData) ? gData.boxScores : []
          const teamTotals = (!isLoading && gData) ? gData.teamTotals : {}
          const quarterPts = (!isLoading && gData) ? gData.quarterPts : {}
          // 폰 카드의 쿼터 득점 줄은 2026-12-02 뺐다(지표가 많다 — 운영진). 쿼터 득점은 PC 표에만.

          const sorted = [...boxScores].sort((a, b) => {
            if (sortKey === 'player_number') {
              const r = sortJerseyNum(a.player_number, b.player_number)
              return sortDir === 'desc' ? -r : r
            }
            const av = a[sortKey] as number, bv = b[sortKey] as number
            return sortDir === 'desc' ? bv - av : av - bv
          })

          return (
            <div id={`game-${g.id}`} className="scroll-mt-20">
              {isExpanded && (
                <div className="flex items-center gap-2 px-4 py-2.5 font-bold text-sm break-keep"
                  style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-ctl) var(--mm-radius-ctl) 0 0' }}>
                  <span className="flex-1">
                    <span className="whitespace-nowrap">{g.round ?? '친선'}</span>{' · '}
                    <span className="whitespace-nowrap">vs {g.opponent}</span>
                  </span>
                  <span className="whitespace-nowrap tabular-nums text-base font-black">{g.our_score} : {g.opponent_score}</span>
                  <span className="whitespace-nowrap text-xs font-black px-1.5 py-0.5 rounded"
                    style={{ background: isWin ? 'var(--mm-positive)' : isDraw ? 'var(--mm-muted)' : 'var(--mm-negative)', color: '#fff' }}>
                    {isWin ? '승' : isDraw ? '무' : '패'}
                  </span>
                </div>
              )}
              {isExpanded && (
                <div className="border border-[var(--mm-rule)] border-t-0 rounded-b-[var(--mm-radius-ctl)] bg-[var(--mm-panel)] p-3">
                  {isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--mm-muted)]">
                      <span className="inline-block w-4 h-4 border-2 border-[var(--mm-ink)] border-t-transparent rounded-full animate-spin" />
                      로딩 중...
                    </div>
                  ) : boxScores.length === 0 ? (
                    <div className="text-center py-8 text-[var(--mm-muted)] text-sm">기록된 데이터가 없습니다</div>
                  ) : (
                    <>
                      <div className="flex justify-end mb-2">
                        <ShareBoxscoreButton label="이 경기 공유" query={{ t: g.tournament_id, g: g.id }} />
                      </div>
                      <KeyStatSummary boxScores={boxScores} teamTotals={teamTotals} onPlayer={setPlayerModal} />
                      <h4 className="text-sm font-bold text-[var(--mm-ink)] mb-2">전체 박스스코어</h4>

                      {/* 폰 = 이름 고정 · 옆으로 밀기 표 (2026-12-20 리뉴얼 4단계) */}
                      <div className="md:hidden">
                        <TeamScrollTable rows={boxScores} total={teamTotals} onPlayer={setPlayerModal}
                          shotsOf={r => r as PlayerBoxScore & ShotFields} totalShots={sumShots(boxScores)} />
                      </div>

                      {/* 데스크탑 테이블 (md 이상) */}
                      <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm text-center border-collapse">
                        <thead>
                          <tr className="bg-[var(--mm-panel-alt)] text-[var(--mm-muted)]">
                            <SortTh label="#"    k="player_number" className="text-left" />
                            <SortTh label="이름"                   className="text-left" />
                            <SortTh label="PTS"  k="pts" />
                            <SortTh label="Q1" />
                            <SortTh label="Q2" />
                            <SortTh label="Q3" />
                            <SortTh label="Q4" />
                            <SortTh label="OT" />
                            <SortTh label="FG" />
                            <SortTh label="FG%"  k="fg_pct" />
                            <SortTh label="3P" />
                            <SortTh label="3P%"  k="fg3_pct" />
                            <SortTh label="FT" />
                            <SortTh label="FT%"  k="ft_pct" />
                            <SortTh label="OR"   k="oreb" />
                            <SortTh label="DR"   k="dreb" />
                            <SortTh label="REB"  k="reb" />
                            <SortTh label="AST"  k="ast" />
                            <SortTh label="STL"  k="stl" />
                            <SortTh label="BLK"  k="blk" />
                            <SortTh label="TOV"  k="tov" />
                            <SortTh label="PF"   k="pf" />
                            <SortTh label="eFG%" k="efg_pct" />
                            <SortTh label="TS%"  k="ts_pct" />
                          </tr>
                        </thead>
                        <tbody>
                          {sorted.map(s => (
                            <Fragment key={s.player_id}>
                            <tr className="border-b border-[var(--mm-rule)] hover:bg-[var(--mm-panel-alt)] transition-colors">
                              <td className="px-2 py-2 font-bold text-[var(--mm-ink)] text-left">{s.player_number}</td>
                              <td className="px-2 py-2 text-left font-medium whitespace-nowrap">
                                <button onClick={() => setPlayerModal(s.player_id)} className="hover:text-[var(--mm-yellow-strong)] hover:underline underline-offset-2 transition-colors cursor-pointer">
                                  {s.player_name}
                                </button>
                                {s.double_double && !s.triple_double && <span className="ml-1 text-xs bg-[var(--mm-yellow)] text-[var(--mm-black)] px-1 rounded">DD</span>}
                                {s.triple_double && <span className="ml-1 text-xs bg-[var(--mm-ink)] text-[var(--mm-panel)] px-1 rounded">TD</span>}
                              </td>
                              <td className={`px-2 py-2 font-bold ${sortKey === 'pts' ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-ink)]'}`}>{s.pts}</td>
                              <td className="px-2 py-2 text-[var(--mm-muted)] text-xs">{quarterPts[s.player_id]?.[1] || '-'}</td>
                              <td className="px-2 py-2 text-[var(--mm-muted)] text-xs">{quarterPts[s.player_id]?.[2] || '-'}</td>
                              <td className="px-2 py-2 text-[var(--mm-muted)] text-xs">{quarterPts[s.player_id]?.[3] || '-'}</td>
                              <td className="px-2 py-2 text-[var(--mm-muted)] text-xs">{quarterPts[s.player_id]?.[4] || '-'}</td>
                              <td className="px-2 py-2 text-[var(--mm-muted)] text-xs">{quarterPts[s.player_id]?.[5] || '-'}</td>
                              <td className="px-1 py-1"><FgButton open={pcShots} onClick={() => setPcShots(o => !o)}>{s.fgm}-{s.fga}</FgButton></td>
                              <td className="px-2 py-2"><Pct val={s.fg_pct} kind="fg" /></td>
                              <td className="px-2 py-2 text-[var(--mm-ink)]">{s.fg3m}-{s.fg3a}</td>
                              <td className="px-2 py-2"><Pct val={s.fg3_pct} kind="fg3" /></td>
                              <td className="px-2 py-2 text-[var(--mm-ink)]">{s.ftm}-{s.fta}</td>
                              <td className="px-2 py-2"><Pct val={s.ft_pct} kind="ft" /></td>
                              <td className="px-2 py-2">{s.oreb}</td>
                              <td className="px-2 py-2">{s.dreb}</td>
                              <td className={`px-2 py-2 font-medium ${sortKey === 'reb' ? 'text-[var(--mm-yellow-strong)]' : ''}`}>{s.reb}</td>
                              <td className={`px-2 py-2 font-medium ${sortKey === 'ast' ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-ink)]'}`}>{s.ast}</td>
                              <td className={`px-2 py-2 ${sortKey === 'stl' ? 'text-[var(--mm-yellow-strong)]' : 'text-green-400'}`}>{s.stl}</td>
                              <td className={`px-2 py-2 ${sortKey === 'blk' ? 'text-[var(--mm-yellow-strong)]' : 'text-indigo-400'}`}>{s.blk}</td>
                              <td className={`px-2 py-2 ${sortKey === 'tov' ? 'text-[var(--mm-yellow-strong)]' : 'text-red-400'}`}>{s.tov}</td>
                              <td className="px-2 py-2 text-[var(--mm-yellow-strong)]">{s.pf}</td>
                              <td className="px-2 py-2"><Pct val={s.efg_pct} /></td>
                              <td className="px-2 py-2"><Pct val={s.ts_pct} /></td>
                            </tr>
                            {pcShots && <PcShotRow span={24} name={s.player_name}><TeamShotBox r={s} /></PcShotRow>}
                            </Fragment>
                          ))}
                          <tr className="bg-[var(--mm-panel-alt)] font-bold border-t-2 border-[var(--mm-ink)]">
                            <td colSpan={2} className="px-2 py-2 text-left text-[var(--mm-ink)]">팀 합계</td>
                            <td className="px-2 py-2 text-[var(--mm-ink)]">{teamTotals.pts ?? 0}</td>
                            {[1,2,3,4,5].map(q => {
                              const qTotal = Object.values(quarterPts).reduce((sum, pMap) => sum + (pMap[q] || 0), 0)
                              return <td key={q} className="px-2 py-2 text-[var(--mm-ink)] text-xs">{qTotal || '-'}</td>
                            })}
                            <td className="px-1 py-1"><FgButton open={pcShots} onClick={() => setPcShots(o => !o)}>{teamTotals.fgm ?? 0}-{teamTotals.fga ?? 0}</FgButton></td>
                            <td className="px-2 py-2"><Pct val={teamTotals.fga ? pctOf(teamTotals.fgm, teamTotals.fga) : 0} kind="fg" /></td>
                            <td className="px-2 py-2">{teamTotals.fg3m ?? 0}-{teamTotals.fg3a ?? 0}</td>
                            <td className="px-2 py-2"><Pct val={teamTotals.fg3a ? pctOf(teamTotals.fg3m, teamTotals.fg3a) : 0} kind="fg3" /></td>
                            <td className="px-2 py-2">{teamTotals.ftm ?? 0}-{teamTotals.fta ?? 0}</td>
                            <td className="px-2 py-2"><Pct val={teamTotals.fta ? pctOf(teamTotals.ftm, teamTotals.fta) : 0} kind="ft" /></td>
                            <td className="px-2 py-2">{teamTotals.oreb ?? 0}</td>
                            <td className="px-2 py-2">{teamTotals.dreb ?? 0}</td>
                            <td className="px-2 py-2">{teamTotals.reb ?? 0}</td>
                            <td className="px-2 py-2 text-[var(--mm-ink)]">{teamTotals.ast ?? 0}</td>
                            <td className="px-2 py-2 text-green-400">{teamTotals.stl ?? 0}</td>
                            <td className="px-2 py-2 text-indigo-400">{teamTotals.blk ?? 0}</td>
                            <td className="px-2 py-2 text-red-400">{teamTotals.tov ?? 0}</td>
                            <td className="px-2 py-2 text-[var(--mm-yellow-strong)]">{teamTotals.pf ?? 0}</td>
                            <td colSpan={2} />
                          </tr>
                          {pcShots && <PcShotRow span={24} name="팀 합계"><TeamShotBox r={sumShots(boxScores)} /></PcShotRow>}
                        </tbody>
                      </table>
                      </div>
                      <p className="hidden md:block text-xs text-[var(--mm-muted)] mt-2">헤더 클릭 시 해당 스탯 기준 정렬 (↓ 내림차순 / ↑ 오름차순) · 야투 누르면 슛 종류</p>
                      {/* 색이 무슨 뜻인지 밝히지 않으면 "38%인데 왜 초록?" 이 된다 */}
                      <p className="text-[11px] text-[var(--mm-muted)] mt-1 break-keep">{baselineCaption(CLUB_BASELINE)}</p>

                    </>
                  )}
                </div>
              )}
            </div>
          )
        }

        // 경기별 스코어 판 (2026-12-20 리뉴얼 4단계 — 미라클 경기별 스코어 판과 같은 모양)
        //   폰 2칸 · 태블릿↑ 3칸 · 날짜→라운드 순 · 누르면 판 아래 그 경기 박스스코어(다시 누르면 접힘).
        const ordered = [...games].sort((a, b) => String(a.date).localeCompare(String(b.date))
          || (ROUND_PRIORITY[b.round ?? ''] ?? UNKNOWN_ROUND_PRIORITY) - (ROUND_PRIORITY[a.round ?? ''] ?? UNKNOWN_ROUND_PRIORITY))
        const openGames = ordered.filter(g => expandedGIds.has(g.id))
        return (
          <div className="mb-6 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 overflow-hidden"
              style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
              role="group" aria-label="경기별 스코어">
              {ordered.map(g => {
                const on = expandedGIds.has(g.id)
                const win = g.our_score > g.opponent_score, draw = g.our_score === g.opponent_score
                return (
                  <button key={g.id} type="button" aria-pressed={on}
                    onClick={() => { if (on) setExpandedGIds(new Set()); else { setExpandedGIds(new Set()); toggleExpand(g.id) } }}
                    className="min-h-11 px-2 py-2.5 text-center cursor-pointer break-keep"
                    style={{ outline: '1px solid var(--mm-rule)', ...(on ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' } : { background: 'var(--mm-panel)', color: 'var(--mm-ink)' }) }}>
                    <div className="text-xs font-bold" style={{ opacity: 0.75 }}>
                      <span className="whitespace-nowrap">{g.round ?? '친선'}</span>{' · '}<span>vs {g.opponent}</span>
                    </div>
                    <div className="mt-0.5 text-lg font-black tabular-nums whitespace-nowrap">
                      <span style={on ? undefined : { color: win ? 'var(--mm-ink)' : draw ? 'var(--mm-muted)' : 'var(--mm-negative)' }}>{g.our_score}</span>
                      <span className="mx-1 text-sm font-bold" style={{ opacity: 0.6 }}>:</span>
                      <span style={{ opacity: on ? 0.8 : 0.6 }}>{g.opponent_score}</span>
                    </div>
                  </button>
                )
              })}
            </div>
            {openGames.length === 0 && (
              <p className="text-sm font-bold text-center break-keep" style={{ color: 'var(--mm-muted)' }}>경기를 누르면 그 경기 박스스코어가 열려요</p>
            )}
            {openGames.map(g => <GameCardWithScore key={g.id} g={g} />)}
          </div>
        )
      })()}

      {viewMode === 'game' && !selectedTId && (
        <div className="text-center py-16 text-[var(--mm-muted)]">대회를 선택하면 경기 목록이 표시됩니다</div>
      )}

      {viewMode === 'season' && (
        <>
          {!selectedTId && (
            <div className="text-center py-16 text-[var(--mm-muted)]">대회를 선택하면 전체 누적 스탯이 표시됩니다</div>
          )}

          {selectedTId && seasonScores.length === 0 && (
            <div className="text-center py-16 text-[var(--mm-muted)]">기록된 데이터가 없습니다</div>
          )}

          {/* 대회 기록 공유는 맨 위(2026-12-02 운영진 — 표 아래라 찾기 어려웠다) */}
          {selectedTId && seasonScores.length > 0 && (
            <div className="flex justify-end mb-2">
              <ShareBoxscoreButton label="대회 기록 공유" query={{ t: selectedTId, view: 'season' }} />
            </div>
          )}

          {gameSummaries.length > 0 && (
            <div className="mb-6">
              <p className="text-xs text-[var(--mm-muted)] mb-2 font-semibold uppercase tracking-wide">상대별 팀 스탯</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-center border-collapse">
                  <thead>
                    <tr className="bg-[var(--mm-panel-alt)] text-[var(--mm-muted)]">
                      <th className={`${OPP_COL} bg-[var(--mm-panel-alt)] px-1.5 md:px-2 py-1.5 text-left border-b border-[var(--mm-rule)]`}>상대</th>
                      <th className={`${RES_COL} bg-[var(--mm-panel-alt)] px-1.5 md:px-2 py-1.5 border-b border-[var(--mm-rule)]`}>결과</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)] text-[var(--mm-yellow-strong)]">PTS</th>
                      <th className="hidden md:table-cell px-2 py-1.5 border-b border-[var(--mm-rule)]">Q1</th>
                      <th className="hidden md:table-cell px-2 py-1.5 border-b border-[var(--mm-rule)]">Q2</th>
                      <th className="hidden md:table-cell px-2 py-1.5 border-b border-[var(--mm-rule)]">Q3</th>
                      <th className="hidden md:table-cell px-2 py-1.5 border-b border-[var(--mm-rule)]">Q4</th>
                      <th className="hidden md:table-cell px-2 py-1.5 border-b border-[var(--mm-rule)]">OT</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)]">FG</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)]">FG%</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)]">3P</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)]">3P%</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)]">FT</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)]">FT%</th>
                      <th className="hidden md:table-cell px-2 py-1.5 border-b border-[var(--mm-rule)]">OR</th>
                      <th className="hidden md:table-cell px-2 py-1.5 border-b border-[var(--mm-rule)]">DR</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)]">REB</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)] text-[var(--mm-ink)]">AST</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)] text-green-400">STL</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)] text-indigo-400">BLK</th>
                      <th className="px-2 py-1.5 border-b border-[var(--mm-rule)] text-red-400">TOV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gameSummaries.map(g => {
                      const won = g.our_score > g.opponent_score
                      const fgPct = (g.totals.fga ?? 0) > 0 ? Math.round(((g.totals.fgm ?? 0) / g.totals.fga!) * 1000) / 10 : 0
                      const fg3Pct = (g.totals.fg3a ?? 0) > 0 ? Math.round(((g.totals.fg3m ?? 0) / g.totals.fg3a!) * 1000) / 10 : 0
                      return (
                        <tr key={g.game_id} className="border-b border-[var(--mm-rule)] hover:bg-[var(--mm-panel-alt)]">
                          {/* 날짜 열은 뺐다(사용자 요청) — 날짜는 눌러 둔 채(title)로만 남긴다 */}
                          <td className={`${OPP_COL} bg-[var(--mm-ground)] px-1.5 md:px-2 py-1.5 text-left font-medium`} title={g.date}>
                            <div className="whitespace-nowrap md:whitespace-normal leading-tight">{g.opponent}</div>
                            {g.round && <div className="text-[12px] text-[var(--mm-muted)] font-normal leading-tight">{g.round}</div>}
                          </td>
                          <td className={`${RES_COL} bg-[var(--mm-ground)] px-1.5 md:px-2 py-1.5 font-bold whitespace-nowrap`}>
                            <div className={won ? 'text-[var(--mm-positive)]' : 'text-[var(--mm-negative)]'}>{won ? '승' : '패'}</div>
                            <div className="text-[12px] text-[var(--mm-muted)] font-normal leading-tight">{g.our_score}-{g.opponent_score}</div>
                          </td>
                          <td className="px-2 py-1.5 font-bold text-[var(--mm-yellow-strong)]">{g.totals.pts ?? 0}</td>
                          {[1,2,3,4,5].map(q => (
                            <td key={q} className="hidden md:table-cell px-2 py-1.5 text-[var(--mm-muted)]">{g.team_quarter_pts[q] || '-'}</td>
                          ))}
                          <td className="px-2 py-1.5 text-[var(--mm-ink)]">{g.totals.fgm ?? 0}-{g.totals.fga ?? 0}</td>
                          <td className="px-2 py-1.5"><Pct val={fgPct} kind="fg" /></td>
                          <td className="px-2 py-1.5 text-[var(--mm-ink)]">{g.totals.fg3m ?? 0}-{g.totals.fg3a ?? 0}</td>
                          <td className="px-2 py-1.5"><Pct val={fg3Pct} kind="fg3" /></td>
                          <td className="px-2 py-1.5 text-[var(--mm-ink)]">{g.totals.ftm ?? 0}-{g.totals.fta ?? 0}</td>
                          <td className="px-2 py-1.5"><Pct val={(g.totals.fta ?? 0) > 0 ? Math.round(((g.totals.ftm ?? 0) / g.totals.fta!) * 1000) / 10 : 0} kind="ft" /></td>
                          <td className="hidden md:table-cell px-2 py-1.5">{g.totals.oreb ?? 0}</td>
                          <td className="hidden md:table-cell px-2 py-1.5">{g.totals.dreb ?? 0}</td>
                          <td className="px-2 py-1.5">{g.totals.reb ?? 0}</td>
                          <td className="px-2 py-1.5 text-[var(--mm-ink)]">{g.totals.ast ?? 0}</td>
                          <td className="px-2 py-1.5 text-green-400">{g.totals.stl ?? 0}</td>
                          <td className="px-2 py-1.5 text-indigo-400">{g.totals.blk ?? 0}</td>
                          <td className="px-2 py-1.5 text-red-400">{g.totals.tov ?? 0}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <SummaryFoot games={gameSummaries} />
                </table>
              </div>
            </div>
          )}

          {seasonSorted.length > 0 && (
            <div>
              <KeyStatSummary boxScores={seasonScores} teamTotals={seasonTotals} onPlayer={setPlayerModal} gp teamGp={totalGames} />
              <h4 className="text-sm font-bold text-[var(--mm-ink)] mb-2">전체 기록</h4>
              {/* 버튼 위치가 모드에 따라 움직이지 않게 — 왼쪽 글자는 모드와 무관하게 고정하고 줄바꿈하지 않는다.
                  (종전엔 평균 모드에서 설명이 붙어 줄이 넘어가면서 버튼이 다음 줄 왼쪽으로 튀었다) */}
              <div className="flex items-center justify-between gap-3 mb-1">
                <span className="text-sm text-[var(--mm-muted)] whitespace-nowrap">총 <span className="text-[var(--mm-ink)] font-bold">{totalGames}</span>경기</span>
                <SegBoard<'sum' | 'avg'>
                  ariaLabel="누적 또는 경기당 평균"
                  size="sm"
                  value={seasonAvg ? 'avg' : 'sum'}
                  onChange={k => setSeasonAvg(k === 'avg')}
                  items={[{ key: 'sum', label: '누적' }, { key: 'avg', label: '경기당 평균' }]}
                />
              </div>
              <p className="text-[11px] text-[var(--mm-muted)] mb-3 h-4">{seasonAvg ? '경기당 평균 = 각 선수가 실제 뛴 경기 수로 나눈 값' : '대회 누적 기록'}</p>
              {/* 폰 = 이름 고정 · 옆으로 밀기 표 (2026-12-20 리뉴얼 4단계) */}
              <div className="md:hidden">
                <TeamScrollTable rows={seasonView} total={seasonAvg ? undefined : seasonTotals} fmt={fmtN} gp totalGp={totalGames} onPlayer={setPlayerModal}
                  shotsOf={r => seasonRaw.get(r.player_id) ?? {}} totalShots={sumShots(seasonScores)} />
              </div>
              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-center border-collapse">
                <thead>
                  <tr className="bg-[var(--mm-panel-alt)] text-[var(--mm-muted)]">
                    <SeasonSortTh label="#"    k="player_number" className="text-left" />
                    <SeasonSortTh label="이름"                   className="text-left" />
                    <th className="px-2 py-2 border-b border-[var(--mm-rule)] font-medium whitespace-nowrap text-[var(--mm-muted)]">GP</th>
                    <SeasonSortTh label="PTS"  k="pts" />
                    <SeasonSortTh label="FG" />
                    <SeasonSortTh label="FG%"  k="fg_pct" />
                    <SeasonSortTh label="3P" />
                    <SeasonSortTh label="3P%"  k="fg3_pct" />
                    <SeasonSortTh label="FT" />
                    <SeasonSortTh label="FT%"  k="ft_pct" />
                    <SeasonSortTh label="OR"   k="oreb" />
                    <SeasonSortTh label="DR"   k="dreb" />
                    <SeasonSortTh label="REB"  k="reb" />
                    <SeasonSortTh label="AST"  k="ast" />
                    <SeasonSortTh label="STL"  k="stl" />
                    <SeasonSortTh label="BLK"  k="blk" />
                    <SeasonSortTh label="TOV"  k="tov" />
                    <SeasonSortTh label="PF"   k="pf" />
                    <SeasonSortTh label="eFG%" k="efg_pct" />
                    <SeasonSortTh label="TS%"  k="ts_pct" />
                  </tr>
                </thead>
                <tbody>
                  {seasonSorted.map(s => (
                    <Fragment key={s.player_id}>
                    <tr className="border-b border-[var(--mm-rule)] hover:bg-[var(--mm-panel-alt)] transition-colors">
                      <td className="px-2 py-2 font-bold text-[var(--mm-ink)] text-left">{s.player_number}</td>
                      <td className="px-2 py-2 text-left font-medium whitespace-nowrap">
                        <button onClick={() => setPlayerModal(s.player_id)} className="hover:text-[var(--mm-yellow-strong)] hover:underline underline-offset-2 transition-colors cursor-pointer">
                          {s.player_name}
                        </button>
                      </td>
                      <td className="px-2 py-2 text-[var(--mm-muted)] text-xs">{s.games_played}</td>
                      <td className={`px-2 py-2 font-bold ${seasonSortKey === 'pts' ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-ink)]'}`}>{fmtN(s.pts)}</td>
                      <td className="px-1 py-1"><FgButton open={pcShots} onClick={() => setPcShots(o => !o)}>{fmtN(s.fgm)}-{fmtN(s.fga)}</FgButton></td>
                      <td className="px-2 py-2"><Pct val={s.fg_pct} kind="fg" /></td>
                      <td className="px-2 py-2 text-[var(--mm-ink)]">{fmtN(s.fg3m)}-{fmtN(s.fg3a)}</td>
                      <td className="px-2 py-2"><Pct val={s.fg3_pct} kind="fg3" /></td>
                      <td className="px-2 py-2 text-[var(--mm-ink)]">{fmtN(s.ftm)}-{fmtN(s.fta)}</td>
                      <td className="px-2 py-2"><Pct val={s.ft_pct} kind="ft" /></td>
                      <td className={`px-2 py-2 ${seasonSortKey === 'oreb' ? 'text-[var(--mm-yellow-strong)]' : ''}`}>{fmtN(s.oreb)}</td>
                      <td className={`px-2 py-2 ${seasonSortKey === 'dreb' ? 'text-[var(--mm-yellow-strong)]' : ''}`}>{fmtN(s.dreb)}</td>
                      <td className={`px-2 py-2 font-medium ${seasonSortKey === 'reb' ? 'text-[var(--mm-yellow-strong)]' : ''}`}>{fmtN(s.reb)}</td>
                      <td className={`px-2 py-2 font-medium ${seasonSortKey === 'ast' ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-ink)]'}`}>{fmtN(s.ast)}</td>
                      <td className={`px-2 py-2 ${seasonSortKey === 'stl' ? 'text-[var(--mm-yellow-strong)]' : 'text-green-400'}`}>{fmtN(s.stl)}</td>
                      <td className={`px-2 py-2 ${seasonSortKey === 'blk' ? 'text-[var(--mm-yellow-strong)]' : 'text-indigo-400'}`}>{fmtN(s.blk)}</td>
                      <td className={`px-2 py-2 ${seasonSortKey === 'tov' ? 'text-[var(--mm-yellow-strong)]' : 'text-red-400'}`}>{fmtN(s.tov)}</td>
                      <td className="px-2 py-2 text-[var(--mm-yellow-strong)]">{fmtN(s.pf)}</td>
                      <td className="px-2 py-2"><Pct val={s.efg_pct} /></td>
                      <td className="px-2 py-2"><Pct val={s.ts_pct} /></td>
                    </tr>
                    {pcShots && <PcShotRow span={20} name={s.player_name}><TeamShotBox r={seasonRaw.get(s.player_id) ?? {}} /></PcShotRow>}
                    </Fragment>
                  ))}
                  <tr className="bg-[var(--mm-panel-alt)] font-bold border-t-2 border-[var(--mm-ink)]">
                    <td colSpan={2} className="px-2 py-2 text-left text-[var(--mm-ink)]">{seasonAvg ? '팀 경기당' : '팀 합계'}</td>
                    <td className="px-2 py-2 text-[var(--mm-muted)] text-xs">{totalGames}</td>
                    <td className="px-2 py-2 text-[var(--mm-ink)]">{teamN(seasonTotals.pts)}</td>
                    <td className="px-1 py-1"><FgButton open={pcShots} onClick={() => setPcShots(o => !o)}>{teamN(seasonTotals.fgm)}-{teamN(seasonTotals.fga)}</FgButton></td>
                    <td className="px-2 py-2"><Pct val={seasonTotals.fga ? Math.round((seasonTotals.fgm! / seasonTotals.fga!) * 1000) / 10 : 0} kind="fg" /></td>
                    <td className="px-2 py-2">{teamN(seasonTotals.fg3m)}-{teamN(seasonTotals.fg3a)}</td>
                    <td className="px-2 py-2"><Pct val={seasonTotals.fg3a ? Math.round((seasonTotals.fg3m! / seasonTotals.fg3a!) * 1000) / 10 : 0} kind="fg3" /></td>
                    <td className="px-2 py-2">{teamN(seasonTotals.ftm)}-{teamN(seasonTotals.fta)}</td>
                    <td className="px-2 py-2"><Pct val={seasonTotals.fta ? Math.round((seasonTotals.ftm! / seasonTotals.fta!) * 1000) / 10 : 0} kind="ft" /></td>
                    <td className="px-2 py-2">{teamN(seasonTotals.oreb)}</td>
                    <td className="px-2 py-2">{teamN(seasonTotals.dreb)}</td>
                    <td className="px-2 py-2">{teamN(seasonTotals.reb)}</td>
                    <td className="px-2 py-2 text-[var(--mm-ink)]">{teamN(seasonTotals.ast)}</td>
                    <td className="px-2 py-2 text-green-400">{teamN(seasonTotals.stl)}</td>
                    <td className="px-2 py-2 text-indigo-400">{teamN(seasonTotals.blk)}</td>
                    <td className="px-2 py-2 text-red-400">{teamN(seasonTotals.tov)}</td>
                    <td className="px-2 py-2 text-[var(--mm-yellow-strong)]">{teamN(seasonTotals.pf)}</td>
                    <td colSpan={2} />
                  </tr>
                  {pcShots && <PcShotRow span={20} name="팀 합계"><TeamShotBox r={sumShots(seasonScores)} /></PcShotRow>}
                </tbody>
              </table>
              </div>
              <p className="hidden md:block text-xs text-[var(--mm-muted)] mt-2">헤더 클릭 시 해당 스탯 기준 정렬{seasonAvg ? ' · 경기당 평균' : ' · 대회 누적'} · 야투 누르면 슛 종류</p>
            </div>
          )}
        </>
      )}

      {playerModal && (
        <PlayerDetailModal
          playerId={playerModal}
          onClose={() => setPlayerModal(null)}
        />
      )}
    </div>
  )
}
