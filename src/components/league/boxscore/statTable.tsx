'use client'
import { useState, createContext, useContext, Fragment } from 'react'
import { ChevronDown, ChevronUp, Flame, Hand } from 'lucide-react'
import { doubleDoubleKind } from '@/lib/stats/doubleDouble'
import Avatar from '@/components/league/ui/Avatar'
import SortSelect from '@/components/league/ui/SortSelect'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Play, Link2 } from 'lucide-react'
import { toast } from 'sonner'

// 박스스코어 선수 표·카드와 공용 조각 — BoxscoreContent.tsx 에서 나눔(2026-11-15). 화면 모양은 그대로.

export type DdMap = Map<string, 'DD' | 'TD'>

export function ddMapOf(rows: { player_id: string; pts: number; reb: number; ast: number; stl: number; blk: number }[]): DdMap {
  return new Map(
    rows
      .map(d => [d.player_id, doubleDoubleKind(d)] as const)
      .filter((e): e is readonly [string, 'DD' | 'TD'] => e[1] !== null),
  )
}

/** 이름 클릭 핸들러. 없으면 이름은 버튼이 아니라 글자 그대로 그린다. */
export type PlayerPick = (playerId: string, name: string) => void

export const DD_LABEL = { DD: '더블더블', TD: '트리플더블' } as const

// 더블더블·트리플더블 칩 (2026-11-04 운영진 — 「DD/TD 는 심심하다」).
// 약어 대신 우리말 전체 이름 + 불꽃 아이콘. 트리플더블은 노랑 채움, 더블더블은 진한 잉크 채움으로 둘 다 또렷하게.
export function DdChip({ kind }: { kind: 'DD' | 'TD' }) {
  const full = DD_LABEL[kind]
  return (
    <span
      title={full}
      className="inline-flex items-center gap-0.5 h-5 pl-1 pr-1.5 text-[12px] font-black whitespace-nowrap shrink-0 align-middle"
      style={kind === 'TD'
        ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1.5px solid var(--mm-black)', borderRadius: 'var(--mm-radius-chip)', letterSpacing: '-0.01em' }
        : { background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-chip)', letterSpacing: '-0.01em' }}
    >
      <Flame size={13} strokeWidth={2.5} aria-hidden />
      {full}
    </span>
  )
}

export function DdLegend() {
  return (
    <p className="t-label break-keep" style={{ color: 'var(--mm-muted)' }}>
      더블더블 = 득점·리바운드·어시스트·스틸·블록 중 2개가 두 자릿수<br />트리플더블 = 3개 이상
    </p>
  )
}

export type PlayerRow = {
  player_id: string; name: string; number: number | null
  /** 이름 옆 얼굴 — 없으면 Avatar 가 첫 글자로 대체 */
  photo_url?: string | null
  team_id: string | null; team_name: string | null; team_color: string | null
  pts: number; reb: number; oreb: number; dreb: number
  ast: number; stl: number; blk: number; tov: number; pf: number
  fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number
  /** 속공 득점(2026-11) — 옛 캐시 응답엔 없을 수 있다 */
  fb_pts?: number
  /** 슛 종류별 성공·시도(2026-11-15) — 옛 캐시 응답엔 없을 수 있다 */
  lay_m?: number; lay_a?: number; post_m?: number; post_a?: number; mid_m?: number; mid_a?: number
  /** 턴오버 종류별(2026-12-12) — 옛 캐시 응답엔 없을 수 있다 */
  tov_pass?: number; tov_catch?: number; tov_dribble?: number; tov_viol?: number; tov_off?: number
  fg_pct: number | null; fg3_pct: number | null
}

export type GameData = {
  id: string; slot_num: number; round_num: number
  is_complete: boolean; is_started: boolean
  /** 친선전 — 목록에는 남고 「팀별 일일 전적」에서는 빠진다(lib/stats/dayRecord.ts). 옛 응답엔 없다 */
  is_exhibition?: boolean
  home_score: number; away_score: number
  home_team: { id: string; name: string; color: string } | null
  away_team: { id: string; name: string; color: string } | null
  youtube_url: string | null; youtube_start_offset: number
  /** 쿼터별 스코어. 쿼터를 나누지 않은 경기는 항목이 1개(또는 0개)라 화면에 그리지 않는다. */
  quarter_scores?: { quarter: number; home: number; away: number }[]
  players: PlayerRow[]
  /** 이 경기를 이루는 슬롯 번호. 대진 롤업으로 여러 슬롯이 묶이면 2개 이상이 된다(쿼터별 영상 등). */
  slot_nums?: number[]
  /** 묶인 슬롯 id 전부 — ?game= 딥링크가 중간 슬롯을 가리켜도 이 경기를 찾아야 한다. */
  slot_ids?: string[]
  /** 슬롯마다 붙은 영상. 쿼터별로 쪼갠 날은 여러 개다. */
  // quarter 가 있으면 경기 하나에 붙은 쿼터 영상(대회), 없으면 슬롯마다 붙은 영상(친선전).
  videos?: { slot_num: number; quarter?: number | null; url: string; start_offset: number }[]
}

export type DailyStat = {
  player_id: string; name: string; number: number | null; gp: number
  team_id: string | null; team_name: string | null; team_color: string | null
  /** "그날의 주인공" 히어로용 (2026-08-10) — daily-boxscore route 가 league_players 에서 조회해 실어줌 */
  photo_url?: string | null
  pts: number; reb: number; oreb: number; dreb: number
  ast: number; stl: number; blk: number; tov: number; pf: number
  fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number
  /** 속공 득점 — 옛 캐시 응답엔 없을 수 있다 */
  fb_pts?: number
  /** 슛 종류별 성공·시도(2026-11-15) — 옛 캐시 응답엔 없을 수 있다 */
  lay_m?: number; lay_a?: number; post_m?: number; post_a?: number; mid_m?: number; mid_a?: number
  /** 턴오버 종류별(2026-12-12) — 옛 캐시 응답엔 없을 수 있다 */
  tov_pass?: number; tov_catch?: number; tov_dribble?: number; tov_viol?: number; tov_off?: number
  fg_pct: number | null; fg3_pct: number | null
}

export type TeamAgg = {
  id: string; name: string; color: string | null
  pts: number; reb: number; oreb: number; dreb: number
  ast: number; stl: number; blk: number; tov: number; pf: number
  fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number; fb_pts: number
}

// 5·6 은 league_game_events.quarter CHECK(1~6) 상한에서 온 연장 슬롯이다.

export type ColDef = { key: string; label: string; sortKey?: string }

export const MyIdCtx = createContext<string | null>(null)
// 내 줄은 바탕색 없이 노란 테두리만 — 리더보드(MINE_OUTLINE)와 같은 모양(2026-11-08 운영진).
//   표 줄 · 폰 카드 · 맨 위 「나」 요약 줄 모두 같다.
export const MINE_OUTLINE = '2px solid var(--mm-yellow-strong)'
export function MeTag() {
  return <span className="shrink-0 px-1 text-[12px] font-black leading-4" style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 3 }}>나</span>
}

// 선수명. 누르면 선수 카드 모달이 열린다 — 글자 크기·굵기·색은 기존 그대로 두고
// 눌린다는 신호(커서·밑줄·포커스 링)만 더한다. player_id 가 없으면 글자로만 그린다.
export function PlayerName({ row, onPlayerPick, className = 'whitespace-nowrap' }: { row: PlayerRow | DailyStat; onPlayerPick?: PlayerPick; className?: string }) {
  const base = `font-semibold text-base ${className}`
  if (!onPlayerPick || !row.player_id) {
    return <span className={base} title={row.name} style={{ color: 'var(--mm-ink)' }}>{row.name}</span>
  }
  return (
    <button
      type="button"
      onClick={() => onPlayerPick(row.player_id, row.name)}
      title={`${row.name} 선수 카드 열기`}
      className={`${base} text-left cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]`}
      style={{ color: 'var(--mm-ink)' }}
    >{row.name}</button>
  )
}

// 「▶ 장면」 — 그날 이 선수 하이라이트로 바로 간다(2026-11-10 운영진 — 사람들이 가장 많이 보는 화면이 박스스코어라
//   하이라이트 탭을 따로 찾아오지 않아도 영상으로 넘어가게). 클립은 득점·어시스트 장면이라 둘 다 0 이면 그리지 않는다.
const DD_KEYS = new Set(['pts', 'reb', 'ast', 'stl', 'blk'])

export function ClipLink({ row }: { row: PlayerRow | DailyStat }) {
  const { orgSlug, leagueId, date } = useParams<{ orgSlug: string; leagueId: string; date: string }>()
  const r = row as PlayerRow
  if (!row.player_id || !date || ((r.pts ?? 0) === 0 && (r.ast ?? 0) === 0)) return null
  return (
    <Link
      href={`/league/${orgSlug}/${leagueId}/highlights?date=${date}&player=${encodeURIComponent(row.player_id)}`}
      className="mm-press shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-full active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
      style={{ color: 'var(--mm-ink)', background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', }}
      aria-label={`${row.name} 그날 장면 보기`}
      title="그날 장면 보기"
    >
      <Play size={11} fill="currentColor" className="ml-px" aria-hidden />
    </Link>
  )
}

// 선수 링크 공유(2026-11-28 운영진) — 그날 박스스코어 「선수 기록」 탭에서 이 선수 카드로 바로 가는 주소.
//   폰은 공유 창(카톡 등), 공유 창이 없으면 링크 복사. 받은 쪽은 BoxscoreContent 가 ?player= 를 읽어 스크롤한다.
export function PlayerShareLink({ row }: { row: PlayerRow | DailyStat }) {
  if (!row.player_id) return null
  async function share(e: React.MouseEvent) {
    e.stopPropagation()
    const u = new URL(window.location.href)
    u.search = ''
    u.searchParams.set('tab', 'players')
    u.searchParams.set('player', row.player_id)
    const url = u.toString()
    const coarse = window.matchMedia?.('(pointer: coarse)').matches
    if (coarse && typeof navigator.share === 'function') {
      try { await navigator.share({ url, title: `${row.name} 기록` }); return } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }
    try { await navigator.clipboard.writeText(url); toast.success('링크 복사 완료. 카톡방에 붙여 넣기.') }
    catch { window.prompt('아래 링크를 복사하세요', url) }
  }
  return (
    <button type="button" onClick={share}
      className="mm-press shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-full cursor-pointer"
      style={{ color: 'var(--mm-ink)', background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}
      aria-label={`${row.name} 기록 링크 공유`} title="링크 공유">
      <Link2 size={13} aria-hidden />
    </button>
  )
}

export const ftPct = (r: { ftm: number; fta: number }) => r.fta > 0 ? Math.round(r.ftm / r.fta * 1000) / 10 : null

/** 팀 합계 한 줄 — 경기별 표의 맨 아래 */
export type TotalLine = Omit<PlayerRow, 'player_id' | 'name' | 'number' | 'photo_url' | 'team_id' | 'team_name' | 'team_color'>

export function sumLine(rows: PlayerRow[]): TotalLine {
  const t = { pts: 0, fb_pts: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, lay_m: 0, lay_a: 0, post_m: 0, post_a: 0, mid_m: 0, mid_a: 0, tov_pass: 0, tov_catch: 0, tov_dribble: 0, tov_viol: 0, tov_off: 0 }
  for (const r of rows) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += r[k] ?? 0
  const pct = (m: number, a: number) => a > 0 ? Math.round(m / a * 1000) / 10 : null
  return { ...t, fg_pct: pct(t.fgm, t.fga), fg3_pct: pct(t.fg3m, t.fg3a) }
}

/** 합계 줄 옵션 — label 기본 「팀 합계」, gp 를 주면 G 칸에 그 값(하루 합산표 = 그날 경기 수) */
export type TotalOpts = { label?: string; gp?: number }

export type QuarterStandings = { label: string; days: number; teams: { key: string; name: string; color: string | null; W: number; L: number; D: number; PF: number; PA: number }[] }

/** 이미 승률 → 득실 순으로 정렬된 목록에 순위를 붙인다 — 승률·득실이 같으면 공동 순위(1·2·2·4) */
export function withRanks<T extends { W: number; L: number; D: number; PF: number; PA: number }>(rows: T[]): { row: T; rank: number }[] {
  const key = (r: T) => { const gp = r.W + r.L + r.D; return `${gp > 0 ? (r.W / gp).toFixed(4) : '0'}|${r.PF - r.PA}` }
  return rows.map((row, i) => ({ row, rank: rows.findIndex(x => key(x) === key(row)) + 1 || i + 1 }))
}

/** 「1위」 배지 — 1·2·3위는 금·은·동 바탕, 그 아래는 회색 */
export function RankBadge({ rank }: { rank: number }) {
  const tone = rank === 1 ? { bg: 'var(--rank-1-bg)', fg: 'var(--rank-1-fg)' }
    : rank === 2 ? { bg: 'var(--rank-2-bg)', fg: 'var(--rank-2-fg)' }
    : rank === 3 ? { bg: 'var(--rank-3-bg)', fg: 'var(--rank-3-fg)' }
    : { bg: 'var(--mm-panel-alt)', fg: 'var(--mm-muted)' }
  return (
    <span className="t-num shrink-0 inline-flex items-center justify-center h-6 min-w-9 px-1.5 text-xs font-bold"
      style={{ background: tone.bg, color: tone.fg, borderRadius: 'var(--mm-radius-chip)' }}>{rank}위</span>
  )
}

/** 리바 아래 「공 x · 수 y」 한 줄 */
export function RebSplit({ r }: { r: TotalLine }) {
  // 두 덩어리(2026-12-15) — PC 1024 표 리바 칸보다 「공 14 · 수 31」이 넓어 옆 칸으로 넘쳤다. 좁으면 「· 수」만 아랫줄로
  return <span className="block text-[12px] font-semibold tabular-nums" style={{ color: 'var(--mm-muted)' }}><span className="whitespace-nowrap">공 {r.oreb ?? 0}</span>{' '}<span className="whitespace-nowrap">· 수 {r.dreb ?? 0}</span></span>
}

/** 턴오버 종류 한 줄(2026-12-12 운영진) — 「턴오버」 값을 누르면 펼친다. 0개 종류는 숨기고, 종류 없이 기록된 것은 「종류 없음」 */
const TOV_KIND_ROWS: [keyof TotalLine, string][] = [['tov_pass', '패스'], ['tov_catch', '캐치'], ['tov_dribble', '드리블'], ['tov_viol', '바이얼레이션'], ['tov_off', '공격자 파울']]
export function TovKinds({ r }: { r: TotalLine }) {
  const items: [string, number][] = []
  let known = 0
  for (const [k, label] of TOV_KIND_ROWS) { const v = Number(r[k] ?? 0); known += v; if (v > 0) items.push([label, v]) }
  const rest = (r.tov ?? 0) - known
  if (rest > 0) items.push(['종류 없음', rest])
  // 한 줄(2026-12-12 운영진) — 칩 테두리 없이 「턴오버 N · 패스 2 · 드리블 1」 글 한 줄
  return (
    <span className="flex flex-wrap items-center gap-x-1 text-xs font-semibold leading-6">
      <span className="whitespace-nowrap font-bold" style={{ color: 'var(--mm-ink)' }}>턴오버 {r.tov ?? 0}</span>
      {items.length === 0
        ? <span className="whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>· 종류 없음</span>
        : items.map(([label, v]) => (
          <span key={label} className="whitespace-nowrap tabular-nums"
            style={{ color: label === '종류 없음' ? 'var(--mm-muted)' : 'var(--mm-ink-soft)' }}>
            <span aria-hidden style={{ color: 'var(--mm-muted)' }}>· </span>{label} {v}
          </span>
        ))}
    </span>
  )
}

// 성공/시도 칸 아래 성공률 한 줄 — 표에서 「~율」 칸을 따로 두지 않으려고(2026-11-03)
export function PctUnder({ rr, k }: { rr: TotalLine; k: string }) {
  const pair = k === 'fgm_fga' ? [rr.fgm, rr.fga] : k === 'fg3m_fg3a' ? [rr.fg3m, rr.fg3a] : k === 'ftm_fta' ? [rr.ftm, rr.fta] : null
  if (!pair) return null
  const [m, a] = pair
  return <span className="block text-[12px] font-semibold tabular-nums" style={{ color: 'var(--mm-muted)' }}>{a > 0 ? `${Math.round((m / a) * 1000) / 10}%` : '—'}</span>
}

/** 슛 종류 넷 — 레이업·골밑·미들·3점 (2026-11-15 운영진 — 「야투」를 누르면 펼친다) */
export function shotTypesOf(r: TotalLine) {
  return [
    { label: '레이업', m: r.lay_m ?? 0, a: r.lay_a ?? 0 },
    { label: '골밑', m: r.post_m ?? 0, a: r.post_a ?? 0 },
    { label: '미들', m: r.mid_m ?? 0, a: r.mid_a ?? 0 },
    { label: '3점', m: r.fg3m, a: r.fg3a },
  ]
}
export const SHOT_COLORS = ['var(--mm-yellow-strong)', 'var(--mm-or)', 'var(--mm-dr)', 'var(--mm-ink-soft)']

/** 시도 비중 도넛 — 가운데 = 야투 시도 수 (2026-11-15 운영진: 막대 대신 원형) */
export function ShotDonut({ parts, total }: { parts: { v: number; color: string }[]; total: number }) {
  const R = 22, C = 2 * Math.PI * R
  const offs = parts.reduce<number[]>((acc, p, i) => { acc.push(i === 0 ? 0 : acc[i - 1] + Math.max(0, parts[i - 1].v) / total * C); return acc }, [])
  return (
    <svg width={56} height={56} viewBox="0 0 56 56" className="shrink-0" role="img" aria-label={`야투 시도 ${total}개 비중`}>
      <circle cx={28} cy={28} r={R} fill="none" stroke="var(--mm-panel-alt)" strokeWidth={9} />
      {parts.map((p, i) => {
        if (p.v <= 0) return null
        const len = p.v / total * C
        return <circle key={i} cx={28} cy={28} r={R} fill="none" stroke={p.color} strokeWidth={9}
          strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offs[i]} transform="rotate(-90 28 28)" />
      })}
      <text x={28} y={31} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--mm-ink)">{total}</text>
    </svg>
  )
}

/** 슛 종류별 성공/시도·성공률·시도 비중 — 표 한 장(2026-12-01 운영진: 원형 차트 빼고 가로 넉넉히) */
export function ShotBreakdown({ r }: { r: TotalLine }) {
  const types = shotTypesOf(r)
  const total = types.reduce((n, t) => n + t.a, 0)
  if (total === 0) return <p className="text-xs py-1" style={{ color: 'var(--mm-muted)' }}>야투 시도가 없어요</p>
  const th = 'py-1.5 px-2 text-[12px] font-bold text-center whitespace-nowrap'
  const td = 't-num py-1.5 px-2 text-sm font-bold text-center whitespace-nowrap'
  return (
    <table className="w-full" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-chip)', borderCollapse: 'separate', borderSpacing: 0 }}>
      <thead>
        <tr style={{ color: 'var(--mm-muted)' }}>
          <th className={th + ' text-left'}>종류</th><th className={th}>성공/시도</th><th className={th}>성공률</th><th className={th}>비중</th>
        </tr>
      </thead>
      <tbody>
        {types.map((t, i) => (
          <tr key={t.label} style={{ borderTop: '1px solid var(--mm-rule)' }}>
            <td className="py-1.5 px-2 text-[13px] font-semibold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
              <span className="inline-block w-2 h-2 mr-1.5 align-middle" style={{ background: SHOT_COLORS[i], borderRadius: 999 }} aria-hidden />{t.label}
            </td>
            <td className={td} style={{ color: 'var(--mm-ink)' }}>{t.m}/{t.a}</td>
            <td className={td} style={{ color: 'var(--mm-ink-soft)' }}>{t.a > 0 ? `${Math.round(t.m / t.a * 100)}%` : '—'}</td>
            <td className={td} style={{ color: 'var(--mm-muted)' }}>{Math.round(t.a / total * 100)}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function StatTable({ rows, showGP = false, ddKinds, onPlayerPick, total, totalOpts }: { rows: (PlayerRow | DailyStat)[]; showGP?: boolean; ddKinds?: DdMap; onPlayerPick?: PlayerPick; total?: TotalLine; totalOpts?: TotalOpts }) {
  const myId = useContext(MyIdCtx)
  const [sortKey, setSortKey] = useState('pts')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  // 리바 값을 누르면 모든 줄에 공·수, 야투 값을 누르면 줄마다 슛 종류 펼침(2026-11-15 운영진)
  const [rebOpen, setRebOpen] = useState(false)
  const [shotOpen, setShotOpen] = useState(false)
  const [tovOpen, setTovOpen] = useState(false)

  const COLS: ColDef[] = [
    ...(showGP ? [{ key: 'gp', label: '경기', sortKey: 'gp' }] : []),
    { key: 'pts',     label: '득점',  sortKey: 'pts'  },
    { key: 'reb',     label: '리바',  sortKey: 'reb'  },
    { key: 'ast',     label: '어시',  sortKey: 'ast'  },
    { key: 'stl',     label: '스틸',  sortKey: 'stl'  },
    { key: 'blk',     label: '블록',  sortKey: 'blk'  },
    { key: 'tov',     label: '턴오버',  sortKey: 'tov'  },
    // 성공/시도 아래 줄에 성공률 — 「야투율·3점률·자유투율」 칸을 따로 두면 PC 에서도 표가 넘쳤다(2026-11-03 가로 스크롤 금지)
    { key: 'fgm_fga', label: '야투',   sortKey: 'fgm'  },
    { key: 'fg3m_fg3a', label: '3점', sortKey: 'fg3m' },
    { key: 'ftm_fta', label: '자유투',   sortKey: 'ftm'  },
    // 파울(PF)은 기록하지 않아 뺐다(2026-11-04 운영진)
  ]

  function handleSort(sk: string) {
    if (sk === sortKey) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortKey(sk); setSortDir('desc') }
  }

  const sorted = [...rows].sort((a, b) => {
    const rr = (x: PlayerRow | DailyStat) => sortKey === 'ft_pct' ? (ftPct(x) ?? 0) : (x as Record<string, unknown>)[sortKey] as number ?? 0
    const diff = rr(a) - rr(b)
    return sortDir === 'desc' ? -diff : diff
  })

  // 성공/시도는 「/」 뒤에서만 줄을 넘길 수 있게(2026-11-08 — 표 칸이 값 한가운데서 꺾이지 않도록 바꾼 뒤, 합계 줄 「185/477」이 옆 칸으로 넘쳤다)
  const withSlashBreak = (v: string) => v.includes('/') ? <>{v.split('/')[0]}/<wbr />{v.split('/')[1]}</> : v
  function cellVal(rr: TotalLine & { gp?: number }, key: string): string {
    if (key === 'gp')       return String(rr.gp ?? 1)
    if (key === 'pts')      return String(rr.pts)
    if (key === 'fb_pts')   return String(rr.fb_pts ?? 0)
    if (key === 'reb')      return String(rr.reb)
    if (key === 'oreb')     return String(rr.oreb ?? 0)
    if (key === 'dreb')     return String(rr.dreb ?? 0)
    if (key === 'ast')      return String(rr.ast)
    if (key === 'stl')      return String(rr.stl)
    if (key === 'blk')      return String(rr.blk)
    if (key === 'tov')      return String(rr.tov)
    if (key === 'fgm_fga')  return `${rr.fgm}/${rr.fga}`
    if (key === 'fg_pct')   return rr.fg_pct  != null ? `${rr.fg_pct}%`  : '—'
    if (key === 'fg3m_fg3a') return `${rr.fg3m}/${rr.fg3a}`
    if (key === 'fg3_pct')  return rr.fg3_pct != null ? `${rr.fg3_pct}%` : '—'
    if (key === 'ftm_fta')  return `${rr.ftm}/${rr.fta}`
    if (key === 'ft_pct')   { const v = ftPct(rr); return v != null ? `${v}%` : '—' }
    if (key === 'pf')       return String(rr.pf ?? 0)
    return '—'
  }

  return (
    <div>
      {/* 셀 크기·굵기는 globals.css 의 t-th / t-td / t-td-key 가 정본이다(가독성 업그레이드 2026-09-18).
          여기서 text-sm 같은 크기를 다시 주면 11벌 표가 또 갈라진다. 숫자는 본문체 tabular.
          mm-fit = 가로 스크롤 없이 칸 폭에 맞춘다(2026-11-03). */}
      <table className="mm-fit">
        <thead>
          <tr style={{ borderBottom: '1px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
            <th
              scope="col"
              className="t-th text-left p-0 px-3 w-[7.5rem] xl:w-44"
            >
              {/* 다른 열과 같은 두 줄 틀 — 아래 아이콘 줄 자리만 비워 이름 줄 높이를 맞춘다 */}
              <span className="h-14 flex flex-col justify-end gap-0.5 py-2"><span className="whitespace-nowrap">선수</span><span className="h-3.5 shrink-0" aria-hidden /></span>
            </th>
            {/* 소속은 따로 열(2026-11-27 운영진 — 이름 칸에 이름·소속·재생·더블더블이 몰렸다) */}
            <th scope="col" className="t-th text-left p-0 px-2 w-[5.5rem]">
              <span className="h-14 flex flex-col justify-end gap-0.5 py-2"><span className="whitespace-nowrap">소속</span><span className="h-3.5 shrink-0" aria-hidden /></span>
            </th>
            {COLS.map(c => {
              const isActive = sortKey === c.sortKey
              return (
                <th key={c.key}
                  scope="col"
                  aria-sort={c.sortKey ? (isActive ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none') : undefined}
                  className={c.sortKey ? 't-th p-0' : 't-th'}
                  style={isActive ? { color: 'var(--mm-yellow-strong)' } : undefined}>
                  {c.sortKey ? (
                    // 정렬은 th 안의 버튼으로 — th 에 onClick 을 걸면 키보드로 닿지 않는다
                    <button
                      type="button"
                      onClick={() => handleSort(c.sortKey!)}
                      // 머리 칸 높이 통일(2026-11-09 운영진) — 1024 에서 「턴오버」「자유투」만 아이콘이 아랫줄로 밀려 높낮이가 달랐다.
                      //   모든 열을 「위: 이름 한 줄 · 아래: 정렬 아이콘」 같은 두 줄 틀로 그린다.
                      className="mm-press w-full h-14 flex flex-col items-center justify-end gap-0.5 px-0.5 py-2 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-inset"
                      style={{ font: 'inherit', color: 'inherit', letterSpacing: 'inherit', textTransform: 'inherit', borderRadius: 'var(--mm-radius-ctl)' }}
                    >
                      <span className="whitespace-nowrap">{c.label}</span>
                      {isActive
                        ? (sortDir === 'desc' ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />)
                        : null}
                    </button>
                  ) : c.label}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => {
            const rr = r as PlayerRow & DailyStat
            const isMe = !!myId && rr.player_id === myId
            return (
              <Fragment key={rr.player_id}>
              <tr
                className={`transition-colors duration-200 hover:bg-[color:var(--mm-yellow-soft)] ${i % 2 === 0 ? 'bg-[color:var(--mm-panel)]' : 'bg-[color:var(--mm-panel-alt)]'}`}
                style={{ borderBottom: '1px solid var(--mm-rule)', ...(isMe ? { outline: MINE_OUTLINE, outlineOffset: -2 } : null) }}
                data-me={isMe || undefined}
                data-pid={rr.player_id}
              >
                <th scope="row" className="py-2 px-3 text-left font-normal">
                  <div className="flex items-center gap-2">
                    {/* 팀 색 점 대신 얼굴(팀 색 테두리) — 점(8px)보다 16px 넓을 뿐이라 이름 칸 min-w 안에 든다 */}
                    <Avatar src={rr.photo_url} name={rr.name} size={24} decorative />
                    <div className="leading-tight min-w-0">
                      {/* 선수명은 본문체 600 — 유니폼체(좁음)와 900 굵기를 뺀 것이 이번 작업의 요지 */}
                      <span className="flex items-center gap-1.5 min-w-0">
                        <PlayerName row={rr} onPlayerPick={onPlayerPick} />
                        {isMe && <MeTag />}
                        <ClipLink row={rr} />
                      </span>
                    </div>
                  </div>
                </th>
                <td className="t-td text-left px-2 whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{rr.team_name ?? '—'}</td>
                {COLS.map(c => {
                  const isActive = sortKey === c.sortKey
                  // 강조는 굵기(t-td-key = 700)로만. 예전엔 인라인 900 이라 토큰 하향을 안 탔다.
                  // OR/DR 색은 토큰 — 하드코딩 주황·파랑이 라이트 3.9:1 / 다크 3.17:1 로 미달이었다.
                  const key = isActive || c.key === 'pts'
                  const color = isActive ? 'var(--mm-yellow-strong)'
                    : c.key === 'oreb' ? 'var(--mm-or)'
                    : c.key === 'dreb' ? 'var(--mm-dr)'
                    : undefined
                  return (
                    <td key={c.key} className={key ? 't-td-key' : 't-td'} style={color ? { color } : undefined}>
                      {/* 더블더블 = 칩 대신 두 자릿수 칸을 노란 동그라미로(2026-11-27 운영진) */}
                      {(() => {
                        // 더블더블 = 칩 대신 두 자릿수 칸을 노란 동그라미로(2026-11-27 운영진)
                        //   동그라미가 된 칸도 리바·야투·턴오버 펼치기 단추는 그대로(2026-12-12 — 더블더블이면 리바 상세가 안 열렸다)
                        const ring = !!ddKinds?.get(rr.player_id) && DD_KEYS.has(c.key) && Number((rr as unknown as Record<string, unknown>)[c.key] ?? 0) >= 10
                        const value = ring ? (
                          <span className="inline-flex items-center justify-center min-w-[2rem] h-8 px-1.5 rounded-full font-black"
                            title={ddKinds!.get(rr.player_id) === 'TD' ? '트리플더블' : '더블더블'}
                            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>{cellVal(rr, c.key)}</span>
                        ) : withSlashBreak(cellVal(rr, c.key))
                        return c.key === 'reb' || c.key === 'fgm_fga' || c.key === 'tov' ? (
                          <button type="button" onClick={() => (c.key === 'reb' ? setRebOpen(o => !o) : c.key === 'tov' ? setTovOpen(o => !o) : setShotOpen(o => !o))}
                            aria-expanded={c.key === 'reb' ? rebOpen : c.key === 'tov' ? tovOpen : shotOpen}
                            title={c.key === 'reb' ? '공격·수비 리바운드 보기' : c.key === 'tov' ? '턴오버 종류 보기' : '슛 종류별 보기'}
                            className={`w-full cursor-pointer ${ring ? '' : 'underline decoration-dotted underline-offset-4'}`}
                            style={{ font: 'inherit', color: 'inherit', textDecorationColor: 'var(--mm-muted)' }}>
                            {value}
                            <PctUnder rr={rr} k={c.key} />
                            {c.key === 'reb' && rebOpen && <RebSplit r={rr} />}
                          </button>
                        ) : (<>
                          {value}
                          <PctUnder rr={rr} k={c.key} />
                        </>)
                      })()}
                    </td>
                  )
                })}
              </tr>
              {(shotOpen || (tovOpen && rr.tov > 0)) && (
                <tr style={{ borderBottom: '1px solid var(--mm-rule)' }}>
                  <td colSpan={COLS.length + 2} className="px-3 py-2 space-y-2" style={{ background: 'var(--mm-panel)' }}>
                    {shotOpen && <ShotBreakdown r={rr} />}
                    {tovOpen && rr.tov > 0 && <TovKinds r={rr} />}
                  </td>
                </tr>
              )}
              </Fragment>
            )
          })}
        </tbody>
        {total && (
          <tfoot>
            <tr style={{ borderTop: '2px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
              <th scope="row" colSpan={2} className="t-th text-left px-3" style={{ color: 'var(--mm-ink)' }}>{totalOpts?.label ?? '팀 합계'}</th>
              {COLS.map(c => (
                <td key={c.key} className="t-td-key" style={{ color: 'var(--mm-ink)' }}>
                  {c.key === 'gp' ? (totalOpts?.gp != null ? String(totalOpts.gp) : '') : withSlashBreak(cellVal(total, c.key))}
                  {c.key !== 'gp' && <PctUnder rr={total} k={c.key} />}
                  {c.key === 'reb' && rebOpen && <RebSplit r={total} />}
                </td>
              ))}
            </tr>
            {tovOpen && total.tov > 0 && (
              <tr style={{ background: 'var(--mm-panel-alt)' }}>
                <td colSpan={COLS.length + 2} className="px-3 pb-2"><TovKinds r={total} /></td>
              </tr>
            )}
          </tfoot>
        )}
      </table>
    </div>
  )
}

// 모바일 카드 뷰 — 세로 스택, 스크롤 없이 한눈에 요약
// 카드 본문 숫자 격자 — 선수 카드와 팀 합계 카드가 같이 쓴다.
//   본문은 17px(text-base). 12.75px 한 단계에 몰려 있던 것이 모바일 가독성의 주범이었다.
//   값 숫자는 본문체 tabular(t-num) 600. 라벨은 한 단계 작게 둬 360px 에서 4칸이 한 줄에 든다.
// 모바일 선수 기록 한 칸 묶음 (2026-11-04 운영진)
//   기본 = 득점·리바·어시·스틸·블록·턴오버 6칸. 기록 칸을 누르면 슈팅(야투·3점·자유투 성공/시도 + %)으로 바뀐다 —
//   한 카드를 누르면 모든 카드가 같이 바뀐다(같은 줄끼리 비교하라고). 파울(PF)은 기록을 안 해 뺐고, 성공률 막대도 뺐다.
export type LineView = 'basic' | 'shoot'
export function LineGrid({ r, view, dd, tovOpen = false, onTov }: { r: TotalLine; view: LineView; dd?: 'DD' | 'TD'; tovOpen?: boolean; onTov?: () => void }) {
  if (view === 'shoot') {
    const cells: [string, number, number][] = [['야투', r.fgm, r.fga], ['3점', r.fg3m, r.fg3a], ['자유투', r.ftm, r.fta]]
    return (
      <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {cells.map(([label, m, a]) => (
          <div key={label} className="text-center py-1.5" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-chip)' }}>
            <div className="text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{label}</div>
            <div className="t-num text-base font-bold leading-tight" style={{ color: 'var(--mm-ink)' }}>{m}/{a}</div>
            <div className="t-num text-xs font-semibold" style={{ color: 'var(--mm-ink-soft)' }}>{a > 0 ? `${Math.round((m / a) * 1000) / 10}%` : '—'}</div>
          </div>
        ))}
        </div>
        <ShotBreakdown r={r} />
      </div>
    )
  }
  const cells: [string, number][] = [['득점', r.pts], ['리바', r.reb], ['어시', r.ast], ['스틸', r.stl], ['블록', r.blk], ['턴오버', r.tov]]
  return (
    <div className="space-y-1.5">
    <div className="grid grid-cols-6 gap-1">
      {cells.map(([label, v], i) => {
        // 더블더블 = 두 자릿수 칸을 노란 동그라미로(2026-11-27 운영진 — 칩 대신, PC 표와 같게 · 턴오버는 제외)
        const ring = !!dd && label !== '턴오버' && v >= 10
        // 턴오버 칸은 누르면 종류 펼침(2026-12-12) — 카드 전체 누르기(슈팅 전환)와 겹치지 않게 전파를 막는다
        const tovBtn = label === '턴오버' && !!onTov && v > 0
        const Cell = tovBtn ? 'button' : 'div'
        return (
        <Cell key={label} {...(tovBtn ? { type: 'button' as const, 'aria-expanded': tovOpen, 'aria-label': `턴오버 ${v} · 종류 보기`,
            onClick: (e: React.MouseEvent) => { e.stopPropagation(); onTov!() }, onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() } : {})}
          className={`flex flex-col items-center justify-start text-center py-1.5 ${tovBtn ? 'w-full cursor-pointer' : ''}`} style={{ background: i === 0 ? 'var(--mm-yellow-soft)' : tovOpen && tovBtn ? 'var(--mm-yellow-soft)' : 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-chip)' }}>
          <div className="text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>{label}</div>
          {/* 숫자 줄 높이 = 동그라미 높이로 고정 — 칸마다 이름·숫자 줄이 같은 높이에 선다(2026-12-12 운영진) */}
          <div className="h-[1.9rem] flex items-center justify-center">
          {ring ? (
            <span className="t-num inline-flex items-center justify-center min-w-[1.9rem] h-[1.9rem] px-1 rounded-full font-black leading-none"
              title={dd === 'TD' ? '트리플더블' : '더블더블'}
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>{v}</span>
          ) : (
          <div className={`t-num leading-tight ${i === 0 ? 'text-lg font-bold' : 'text-base font-semibold'} ${tovBtn ? 'underline decoration-dotted underline-offset-4' : ''}`} style={{ color: 'var(--mm-ink)' }}>{v}</div>
          )}
          </div>
          {label === '리바' && <div className="t-num text-[12px] font-semibold leading-tight" style={{ color: 'var(--mm-muted)' }}><div className="whitespace-nowrap">공 {r.oreb ?? 0}</div><div className="whitespace-nowrap">수 {r.dreb ?? 0}</div></div>}
        </Cell>
        )
      })}
    </div>
    {tovOpen && r.tov > 0 && <div className="px-1"><TovKinds r={r} /></div>}
    </div>
  )
}

export function MobileStatCards({ rows, showGP = false, ddKinds, onPlayerPick, hideSort = false, total, totalOpts }: { rows: (PlayerRow | DailyStat)[]; showGP?: boolean; ddKinds?: DdMap; onPlayerPick?: PlayerPick; hideSort?: boolean; total?: TotalLine; totalOpts?: TotalOpts }) {
  const myId = useContext(MyIdCtx)
  // 2026-10-31 운영진: 스틸·블록·3점도 정렬 — 같으면 득점 순
  type MobileSortKey = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fg3m'
  const [sortKey, setSortKey] = useState<MobileSortKey>('pts')
  const [view, setView] = useState<LineView>('basic')
  const [tovOpen, setTovOpen] = useState(false)
  const toggleTov = () => setTovOpen(o => !o)
  const flip = () => setView(v => (v === 'basic' ? 'shoot' : 'basic'))
  const num = (r: unknown, k: string) => ((r as Record<string, unknown>)[k] as number) ?? 0
  const sorted = [...rows].sort((a, b) => num(b, sortKey) - num(a, sortKey) || num(b, 'pts') - num(a, 'pts'))
  const sortBtns: { key: MobileSortKey; label: string }[] = [
    { key: 'pts', label: '득점' },
    { key: 'reb', label: '리바' },
    { key: 'ast', label: '어시' },
    { key: 'stl', label: '스틸' },
    { key: 'blk', label: '블록' },
    { key: 'fg3m', label: '3점' },
  ]
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {!hideSort ? <SortSelect value={sortKey} options={sortBtns} onChange={setSortKey} /> : <span />}
        <button type="button" onClick={flip} aria-pressed={view === 'shoot'}
          className="mm-press inline-flex items-center gap-1 min-h-11 px-3 text-xs font-bold cursor-pointer"
          style={{ color: 'var(--mm-ink-soft)', background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-chip)' }}>
          {view === 'basic' ? '슈팅 기록 보기' : '기본 기록 보기'}
        </button>
      </div>
      {/* 기록 칸을 누르면 바뀐다는 사실이 화면에 안 보였다(2026-11-04 운영진) */}
      <p className="flex items-start gap-1.5 px-2.5 py-2 text-xs font-semibold leading-snug" role="note"
        style={{ color: 'var(--mm-ink-soft)', background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-chip)' }}>
        <Hand size={14} className="shrink-0 mt-px" aria-hidden />
        {view === 'basic'
          ? <span className="break-keep">기록 칸 클릭 시 <b style={{ color: 'var(--mm-ink)' }}>슈팅 기록</b>·슛 종류로 전환.<br />턴오버 칸 클릭 시 턴오버 종류.</span>
          : <span className="break-keep"><b style={{ color: 'var(--mm-ink)' }}>슈팅 기록</b> 보기 중. 다시 클릭 시 기본 기록.</span>}
      </p>
      {/* 선수마다 카드 한 장(2026-11-04) — 얇은 구분선만 있던 줄이 서로 섞여 보였다. 태블릿은 두 줄씩 */}
      <div className="space-y-2 md:space-y-0 md:grid md:grid-cols-2 md:gap-2">
      {sorted.map(r => {
        const rr = r as PlayerRow & DailyStat
        const isMe = !!myId && rr.player_id === myId
        return (
          <div key={rr.player_id} className="p-3" data-me={isMe || undefined} data-pid={rr.player_id}
            style={{ background: 'var(--mm-panel)', border: isMe ? MINE_OUTLINE : '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Avatar src={rr.photo_url} name={rr.name} size={56} decorative />
                {/* 팀명·경기 수는 이름 아래 줄로 — 한 줄에 다 두면 360px 에서 이름이 「이…」로 잘렸다 */}
                <span className="flex flex-col min-w-0">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <PlayerName row={rr} onPlayerPick={onPlayerPick} className="truncate min-w-0 leading-tight" />
                    {isMe && <MeTag />}
                    <ClipLink row={rr} />
                  </span>
                  {(rr.team_name || showGP) && (
                    <span className="flex items-center gap-1.5 min-w-0 text-xs leading-tight mt-0.5" style={{ color: 'var(--mm-muted)' }}>
                      {rr.team_name && <span className="truncate min-w-0">{rr.team_name}</span>}
                      {showGP && <span className="font-semibold shrink-0 tabular-nums">{rr.gp}경기</span>}
                    </span>
                  )}
                </span>
              </div>
              {/* 슈팅 보기에서도 득점은 오른쪽 위에 남긴다(2026-11-28 운영진) */}
              {view === 'shoot' && (
                <span className="shrink-0 flex flex-col items-end leading-none">
                  <span className="t-num text-2xl font-black tabular-nums" style={{ color: 'var(--mm-ink)' }}>{rr.pts ?? 0}</span>
                  <span className="text-[12px] font-bold mt-0.5" style={{ color: 'var(--mm-muted)' }}>득점</span>
                </span>
              )}
            </div>
            {/* 기록 칸 아무 데나 누르면 기본 ↔ 슈팅 */}
            <div role="button" tabIndex={0} onClick={flip} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip() } }}
              aria-label={view === 'basic' ? '눌러서 슈팅 기록 보기' : '눌러서 기본 기록 보기'} className="cursor-pointer">
              <LineGrid r={rr} view={view} dd={ddKinds?.get(rr.player_id)} tovOpen={tovOpen} onTov={toggleTov} />
            </div>
          </div>
        )
      })}
      {total && (
        <div className="p-3" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-card)' }}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="flex items-baseline gap-2 min-w-0">
              <span className="text-base font-black truncate min-w-0" style={{ color: 'var(--mm-ink)' }}>{totalOpts?.label ?? '팀 합계'}</span>
              {showGP && totalOpts?.gp != null && <span className="text-xs font-semibold shrink-0 tabular-nums" style={{ color: 'var(--mm-muted)' }}>{totalOpts.gp}경기</span>}
            </span>
          </div>
          <div role="button" tabIndex={0} onClick={flip} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip() } }} className="cursor-pointer">
            <LineGrid r={total} view={view} tovOpen={tovOpen} onTov={toggleTov} />
          </div>
        </div>
      )}
      </div>
    </div>
  )
}

