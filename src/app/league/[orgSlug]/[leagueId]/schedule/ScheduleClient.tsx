'use client'
import PeriodPicker from '@/components/league/PeriodPicker'
import LeagueSubTabs from '@/components/league/LeagueSubTabs'
import { useState, useEffect, useRef, Suspense, Fragment } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { CalendarDays, Trash2, Loader2, BarChart2, Pencil, Clock, MapPin, Users, CalendarOff, PenLine, CheckCircle2, ClipboardList, Youtube, MoreHorizontal, ChevronRight } from 'lucide-react'
import { BasketballLoader } from '@/components/league/BasketballIcons'
import EmptyState from '@/components/league/EmptyState'
import SubTabLoadingSkeleton from '@/components/league/SubTabLoadingSkeleton'
import TournamentSchedule from '@/components/league/TournamentSchedule'
import { RecordBar } from '@/components/league/ui/viz'
import Chip from '@/components/league/ui/Chip'
import { pickStatsQuarter, seasonOf, startedQuarters } from '@/lib/league/currentQuarter'
import { useLeagueQuarter } from '@/contexts/LeagueQuarterContext'
import { tallyDayRecord, identityKeyOf, type DayRecord } from '@/lib/stats/dayRecord'
import RsvpPageClient from '@/components/league/rsvp/RsvpPageClient'
import Sheet from '@/components/league/ui/Sheet'
import VideoSyncSheet from '@/components/league/schedule/VideoSyncSheet'
import { Pager, pageSlice } from '@/components/league/wallet/walletParts'
import { useClub } from '@/contexts/ClubContext'

// is_skipped = 휴관 등으로 안 모인 주. 지우는 대신 표시로 남긴다 —
// 지우면 '일정 등록'을 누를 때마다 start_date 기준으로 다시 만들어져 되살아난다.
// start_time·place·capacity 는 앞으로 있을 경기에만 채운다(참여신청용). 과거 날짜는 전부 null 이다 —
// 이제 와서 알 수도 없고, 기록을 보는 데 필요하지도 않다.
type ScheduleDate = {
  id: string; date: string; is_skipped?: boolean
  start_time?: string | null; place?: string | null; capacity?: number | null
}
// 날짜 카드에 보여 줄 그날 결과 — 팀별 승패. 규칙은 lib/stats/dayRecord.ts 한 벌(홈·하이라이트·박스스코어와 같다):
//   친선전 제외(친선전뿐인 날은 친선전으로 세고 「친선전」 표시) · 정체성 키(team_id + 그 분기 이름)로 묶음 · 승률 → 득실.
//   (종전엔 이름으로 묶고 승−패 순이라, 같은 날 홈과 순서가 달랐다.)
type DayGame = {
  id: string; slot_num: number | null; is_exhibition: boolean
  home: string; away: string; home_score: number; away_score: number
}
type DayResult = { record: DayRecord; games: DayGame[] }
type CompleteGame = {
  id: string; slot_num?: number | null
  date: string; quarter_id?: string; is_exhibition?: boolean
  home_score: number | null; away_score: number | null
  is_complete?: boolean | null; is_started?: boolean | null; youtube_url?: string | null
  home_team_id: string | null; away_team_id: string | null
  // /games 가 분기 이름(override)으로 이미 풀어 준다
  home_team?: { id: string; name: string; color: string | null } | null
  away_team?: { id: string; name: string; color: string | null } | null
}

function buildDayResults(games: CompleteGame[]): Record<string, DayResult> {
  const byDate: Record<string, CompleteGame[]> = {}
  for (const g of games) (byDate[g.date] ??= []).push(g)
  const side = (t: CompleteGame['home_team']) => t ? { key: identityKeyOf(t.id, t.name), name: t.name, color: t.color } : null
  const out: Record<string, DayResult> = {}
  for (const [date, gs] of Object.entries(byDate)) {
    const sorted = [...gs].sort((x, y) => (x.slot_num ?? 999) - (y.slot_num ?? 999))
    out[date] = {
      record: tallyDayRecord(sorted.map(g => ({
        home: side(g.home_team), away: side(g.away_team),
        home_score: g.home_score, away_score: g.away_score,
        is_complete: true, is_exhibition: g.is_exhibition,
      }))),
      games: sorted.filter(g => g.home_team && g.away_team).map(g => ({
        id: g.id, slot_num: g.slot_num ?? null, is_exhibition: !!g.is_exhibition,
        home: g.home_team!.name, away: g.away_team!.name,
        home_score: g.home_score ?? 0, away_score: g.away_score ?? 0,
      })),
    }
  }
  return out
}

/** 오늘(로컬) YYYY-MM-DD. 미래 일정 판정 기준 — 문자열 비교로 시간대 문제를 피한다. */
/** 그날 순위 — 승률·득실이 같으면 공동 순위(teams 는 compareDayTeams 순서로 이미 정렬돼 있다) */
function dayRankOf(teams: { wins: number; losses: number; draws: number; ptsFor: number; ptsAgainst: number }[], i: number): number {
  const key = (t: typeof teams[number]) => `${(t.wins / Math.max(1, t.wins + t.losses + t.draws)).toFixed(4)}|${t.ptsFor - t.ptsAgainst}`
  return teams.findIndex(t => key(t) === key(teams[i])) + 1
}

function DayRankBadge({ rank }: { rank: number }) {
  const tone = rank <= 3 ? { background: `var(--rank-${rank}-bg)`, color: `var(--rank-${rank}-fg)` } : { background: 'var(--mm-panel)', color: 'var(--mm-muted)' }
  return (
    <span className="t-num inline-flex items-center justify-center h-6 min-w-8 px-1 text-xs font-bold" style={{ ...tone, borderRadius: 'var(--mm-radius-chip)' }}>
      {rank}위
    </span>
  )
}

function todayYmd(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** '20:00:00' → '20:00'. DB 는 time 이라 초까지 온다. */
function hhmm(t?: string | null): string {
  return t ? t.slice(0, 5) : ''
}

// 한 쪽에 보일 날짜 카드 수 — 쪽 번호로 넘긴다(2026-12-05 운영진 — 「더 보기」로 늘어나던 목록을 다른 화면과 같게).
const PAGE_SIZE = 10

// ⚠ 이 컴포넌트는 반드시 파일 최상단(모듈 스코프)에 둔다. 렌더 함수 안에서 정의하면
//    리렌더마다 새 컴포넌트 타입이 되어 입력칸이 매번 교체되고, 한글 IME 조합이 글자마다
//    끊긴다("체육관" → "ㅊ ㅔ ..."). 장소는 한글 입력칸이라 여기에 정통으로 걸린다.
function ScheduleDetailEditor({
  sd, saving, defaults, onSave, onCancel,
}: {
  sd: ScheduleDate
  saving: boolean
  /** 고정 대관 — 빈칸으로 두면 이 값이 쓰인다. 미리 채워 넣지 않는다(아래 주석 참조). */
  defaults: { start_time: string | null; place: string | null; capacity: number | null } | null
  onSave: (patch: { start_time: string; place: string; capacity: string }) => void
  onCancel: () => void
}) {
  // ⚠ 고정 대관 값을 미리 채워 넣지 않는다. 채우면 저장하는 순간 그 날짜의 '예외'로 굳어,
  //    나중에 설정에서 장소를 바꿔도 이 날만 옛 장소에 남는다. 빈칸 = 고정 대관을 따른다.
  const [time, setTime] = useState(hhmm(sd.start_time))
  const [place, setPlace] = useState(sd.place ?? '')
  const [capacity, setCapacity] = useState(sd.capacity ? String(sd.capacity) : '')

  const ph = {
    time: defaults?.start_time ? `기본 ${hhmm(defaults.start_time)}` : '미정',
    place: defaults?.place ? `기본 ${defaults.place}` : '예: 상암 체육관',
    capacity: defaults?.capacity ? `기본 ${defaults.capacity}명` : '무제한',
  }

  return (
    <div
      className="flex flex-col gap-8px pt-8px"
      style={{ borderTop: '1px solid var(--mm-rule)' }}
    >
      <div className="grid grid-cols-2 sm:grid-cols-[120px_1fr_110px] gap-8px">
        <label className="flex flex-col gap-4px min-w-0">
          <span className="t-label font-medium">시작 시간</span>
          <Input type="time" value={time} onChange={e => setTime(e.target.value)} className="min-h-[44px]" />
        </label>
        {/* 폰: 장소를 먼저 한 줄로 두고 시간·정원을 나란히 — 시간·정원이 각자 반 칸만 차지해 오른쪽이 비던 배치 */}
        <label className="flex flex-col gap-4px min-w-0 col-span-2 sm:col-span-1 order-first sm:order-none">
          <span className="t-label font-medium">장소</span>
          <Input value={place} onChange={e => setPlace(e.target.value)} placeholder={ph.place} className="min-h-[44px]" />
        </label>
        <label className="flex flex-col gap-4px min-w-0">
          <span className="t-label font-medium">정원</span>
          <Input
            type="number" min={1} inputMode="numeric"
            value={capacity} onChange={e => setCapacity(e.target.value)}
            placeholder={ph.capacity} className="min-h-[44px]"
          />
        </label>
      </div>
      {/* 빈칸의 뜻을 밝힌다 — 저장하고 나서 값이 사라진 걸 발견하면 되돌릴 방법이 없다. */}
      <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>
        {defaults && (defaults.start_time || defaults.place)
          ? '비워 두면 설정의 고정 대관을 따릅니다 · 이 날만 다를 때 입력하세요'
          : '비워 두면 표시하지 않습니다 · 정원 빈칸 = 무제한'}
      </p>
      <div className="flex items-center gap-8px">
        <button
          type="button"
          onClick={() => onSave({ start_time: time, place, capacity })}
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 text-sm font-black whitespace-nowrap px-4 py-2 min-h-11 cursor-pointer disabled:opacity-50 transition-shadow duration-200"
          style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)' }}
        >
          {saving && <Loader2 size={14} className="animate-spin" aria-hidden />}
          저장
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center justify-center text-sm font-bold whitespace-nowrap px-4 py-2 min-h-11 cursor-pointer transition-colors hover:bg-[color:var(--mm-panel-alt)]"
          style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }}
        >
          취소
        </button>
      </div>
    </div>
  )
}

/**
 * 「경기」 탭 본문 — 묶음 성격에 따라 완전히 다른 화면이다.
 *
 *   리그   → 아래 ScheduleContent (날짜를 깔고 그 날짜에 슬롯을 채운다)
 *   대회   → TournamentSchedule   (대회 → 경기 를 손으로 등록한다)
 *
 * 리그 일정은 "매주 같은 요일에 모인다"를 전제로 start_date 부터 주간 날짜를 자동 생성한다.
 * 대회 묶음에 그게 돌아 **토요일 43개**가 깔려 있었고, 정작 대회 경기는 한 건도 없는데
 * 화면은 일정으로 가득 차 있었다(2026-08-30 사용자 지적). 이제 대회는 이 갈래로 빠진다.
 */
/** 시간 · 장소 · 참석 인원 한 줄(2026-12-18 운영진 — 「정원」 같은 글자 없이 그날 참석 인원만).
 *  장소만 줄 수 있고(넘치면 장소 안에서 어절째 넘김), 시간·인원은 한 덩어리. */
function InfoLine({ time, place, yes, className = '' }: { time: string | null | undefined; place: string | null | undefined; yes: number | null; className?: string }) {
  return (
    <div className={`flex items-center gap-x-16px ${className}`} style={{ color: 'var(--mm-ink-soft)' }}>
      {time && <span className="inline-flex shrink-0 items-center gap-4px whitespace-nowrap"><Clock size={14} aria-hidden style={{ color: 'var(--mm-muted)' }} />{hhmm(time)}</span>}
      {place && <span className="inline-flex min-w-0 items-center gap-4px"><MapPin size={14} aria-hidden className="shrink-0" style={{ color: 'var(--mm-muted)' }} /><span className="break-keep">{place}</span></span>}
      {yes != null && <span className="inline-flex shrink-0 items-center gap-4px whitespace-nowrap" aria-label={`참석 ${yes}명`}><Users size={14} aria-hidden style={{ color: 'var(--mm-muted)' }} />{yes}명</span>}
    </div>
  )
}

type VenueDefaults = { start_time: string | null; place: string | null; capacity: number | null }

// 리그/대회 판정과 고정 대관 값은 서버(page.tsx)가 넘긴다 (2026-10-26 점검 MVP 3) —
//   종전엔 판정 하나를 위해 `/api/leagues/{id}` 를 받고 나서야 일정 요청을 시작했고(2단 대기),
//   일정 쪽에서 같은 주소를 또 받았다(요청 4 → 2).
function GamesTab({ mode, venueDefaults, youtubeChannel }: { mode: 'league' | 'tournament'; venueDefaults: VenueDefaults | null; youtubeChannel: string | null }) {
  const { leagueId, orgSlug } = useParams<{ orgSlug: string; leagueId: string }>()
  if (mode === 'tournament') {
    return (
      <div className="mm-brand space-y-24px">
        <LeagueSubTabs group="games" />
        <TournamentSchedule leagueId={leagueId} base={`/league/${orgSlug}/${leagueId}`} />
      </div>
    )
  }
  return <ScheduleContent venueDefaults={venueDefaults} youtubeChannel={youtubeChannel} />
}

function ScheduleContent({ venueDefaults, youtubeChannel }: { venueDefaults: VenueDefaults | null; youtubeChannel: string | null }) {
  const params = useParams<{ orgSlug: string; leagueId: string }>()
  const { orgSlug, leagueId } = params
  const { isEditMode, leagueHeaders } = useLeagueEditMode()
  // 참가 명단 펼친 날짜(어드민) — 마감 뒤 명단 고치기는 여기서(2026-11-09 운영진). 기록이 시작되면 잠긴다.
  const [rosterDate, setRosterDate] = useState<string | null>(null)
  // 「영상 연동」 창을 연 날짜(어드민) · 날짜별 기록·영상 진행(어드민만 — 전체 경기를 읽어 센다)
  const [videoDate, setVideoDate] = useState<string | null>(null)
  const [moreDate, setMoreDate] = useState<string | null>(null)
  const [dayProgress, setDayProgress] = useState<Record<string, { videos: number; done: number; live: number }>>({})
  const searchParams = useSearchParams()
  // 구 /boxscore 목록에서 리다이렉트로 들어온 ?quarter= 보존 — 공유된 링크의 분기 필터가 이어지게 한다.
  const quarterFromRedirect = searchParams.get('quarter')

  const [dates, setDates] = useState<ScheduleDate[]>([])
  const [loading, setLoading] = useState(true)
  const [deletingDate, setDeletingDate] = useState<string | null>(null)
  const [datesWithStats, setDatesWithStats] = useState<Set<string>>(new Set())
  // 분기 목록은 LeagueQuarterContext 하나에서 받는다(2026-10-12 리뉴얼 5단계 — 종전엔 여기서 `/quarters` 를 또 불렀다).
  const { quarters, ready: quartersReady } = useLeagueQuarter()
  const [selectedQFilter, setSelectedQFilter] = useState<'all' | string>(quarterFromRedirect || 'all')
  const [dateQuarterMap, setDateQuarterMap] = useState<Record<string, string>>({})
  const [dayResults, setDayResults] = useState<Record<string, DayResult>>({})
  const [page, setPage] = useState(0)
  const { features } = useClub()
  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [savingDate, setSavingDate] = useState<string | null>(null)
  const today = todayYmd()

  async function load() {
    setLoading(true)
    const [dRes, gRes] = await Promise.all([
      fetch(`/api/leagues/${leagueId}/schedule-dates`),
      // 어드민은 전체 경기를 읽어 날짜별 「영상 N개 · 기록 M/N」을 센다(2026-12-05). 회원은 마감 경기만.
      fetch(`/api/leagues/${leagueId}/games${isEditMode ? '' : '?complete=true'}`),
    ])
    if (dRes.ok) setDates(await dRes.json())
    if (gRes.ok) {
      const all: CompleteGame[] = await gRes.json()
      const games = isEditMode ? all.filter(g => g.is_complete) : all
      if (isEditMode) {
        const prog: Record<string, { videos: number; done: number; live: number }> = {}
        for (const g of all) {
          const p = (prog[g.date] ??= { videos: 0, done: 0, live: 0 })
          if (g.youtube_url) p.videos++
          if (g.is_complete) p.done++
          else if (g.is_started) p.live++
        }
        setDayProgress(prog)
      }
      setDatesWithStats(new Set(games.map(g => g.date)))
      setDayResults(buildDayResults(games))
      const dqMap: Record<string, string> = {}
      for (const g of games) {
        if (g.date && g.quarter_id && !dqMap[g.date]) dqMap[g.date] = g.quarter_id
      }
      setDateQuarterMap(dqMap)
    }
    setLoading(false)
  }

  // 기본 필터는 이번 분기 — 스탯·팀 탭과 같은 기준(2026-10-11). 리다이렉트로 분기가 지정됐으면 그걸 쓴다.
  //   분기 목록이 확정된 뒤 **한 번만** 고른다.
  const qDefaultedRef = useRef(false)
  useEffect(() => {
    if (!quartersReady || qDefaultedRef.current) return
    qDefaultedRef.current = true
    if (quarterFromRedirect) return
    const cur = pickStatsQuarter(quarters)
    if (cur) setSelectedQFilter(cur.id)
  }, [quartersReady, quarters, quarterFromRedirect])

  useEffect(() => { load() }, [leagueId, isEditMode])

  // 리다이렉트로 들어온 quarter 파라미터가 실존하는 분기인지 로드 후 검증 — 없는 값이면
  // (오래된 링크·오타) 조용히 '전체' 로 폴백한다.
  useEffect(() => {
    if (selectedQFilter !== 'all' && !seasonOf(selectedQFilter) && quarters.length > 0 && !quarters.some(q => q.id === selectedQFilter)) {
      setSelectedQFilter('all')
    }
  }, [quarters, selectedQFilter])

  // 분기 필터를 바꾸면 첫 쪽으로
  useEffect(() => { setPage(0) }, [selectedQFilter])

  // 시간·장소·정원 저장 — 예정 일정에만 쓴다.
  async function saveDetails(date: string, patch: { start_time: string; place: string; capacity: string }) {
    setSavingDate(date)
    const res = await fetch(`/api/leagues/${leagueId}/schedule-dates`, {
      method: 'PATCH',
      headers: { ...leagueHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, ...patch }),
    })
    setSavingDate(null)
    if (res.ok) {
      const updated: ScheduleDate = await res.json()
      // 목록 전체를 다시 불러오지 않는다 — 한 칸 고쳤는데 화면이 통째로 깜빡이면
      // 여러 날짜를 연달아 입력할 때 방금 어디를 고쳤는지 놓친다.
      setDates(prev => prev.map(d => (d.date === date ? { ...d, ...updated } : d)))
      setEditingDate(null)
      toast.success('일정 정보 저장 완료')
    } else {
      const d = await res.json().catch(() => ({}))
      toast.error(d.error ?? '저장 실패')
    }
  }

  // 대관 없음 지정/해제. 지정하면 참여신청 대상에서 빠진다(서버가 is_skipped 를 보고 거른다).
  async function toggleSkip(date: string, next: boolean) {
    setSavingDate(date)
    const res = await fetch(`/api/leagues/${leagueId}/schedule-dates`, {
      method: 'PATCH',
      headers: { ...leagueHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, is_skipped: next }),
    })
    setSavingDate(null)
    if (res.ok) {
      const updated: ScheduleDate = await res.json()
      setDates(prev => prev.map(d => (d.date === date ? { ...d, ...updated } : d)))
      if (next) setEditingDate(null)
      toast.success(next ? '대관 없음으로 지정 — 이 주는 모이지 않습니다' : '대관 없음 해제')
    } else {
      const d = await res.json().catch(() => ({}))
      toast.error(d.error ?? '변경 실패')
    }
  }

  async function removeDate(date: string) {
    if (!confirm(`${date} 일정을 삭제하시겠습니까?\n해당 날짜의 빈 경기 슬롯도 함께 삭제됩니다.\n(이미 기록이 있는 경기는 지워지지 않습니다)`)) return
    setDeletingDate(date)

    // 해당 날짜의 경기 슬랏부터 지운다.
    // 이전 구현은 PATCH 에 `{ _delete: true }` 를 보냈는데 그런 처리가 라우트에 없어
    // 계속 조용히 실패했다 — 응답을 안 봤기 때문에 화면만 성공으로 보였고, 날짜만
    // 사라지고 슬랏은 리그에 남았다. 이제 전용 DELETE 를 쓰고 결과를 확인한다.
    const gamesRes = await fetch(`/api/leagues/${leagueId}/games?date=${date}`).catch(() => null)
    if (!gamesRes?.ok) {
      setDeletingDate(null)
      toast.error('해당 날짜의 경기를 확인하지 못해 중단했습니다')
      return
    }
    const games: { id: string }[] = await gamesRes.json()

    const results = await Promise.all(
      games.map(g =>
        fetch(`/api/leagues/${leagueId}/games?gameId=${g.id}`, {
          method: 'DELETE',
          headers: leagueHeaders,
        }).catch(() => null)
      )
    )
    // 409 = 기록이 있어 서버가 거절한 경기. 남은 슬랏이 있으면 날짜를 지우면 안 된다 —
    // 날짜만 사라지고 경기가 떠도는 게 바로 지금까지의 상태였다.
    const blocked = results.filter(r => r?.status === 409).length
    const failed = results.filter(r => !r || (!r.ok && r.status !== 409)).length
    if (blocked > 0 || failed > 0) {
      setDeletingDate(null)
      toast.error(
        blocked > 0
          ? `기록이 있는 경기 ${blocked}건이 있어 일정을 삭제하지 않았습니다`
          : '경기 슬랏을 지우지 못해 일정을 삭제하지 않았습니다'
      )
      load()
      return
    }

    const dateRes = await fetch(`/api/leagues/${leagueId}/schedule-dates?date=${date}`, {
      method: 'DELETE',
      headers: leagueHeaders,
    }).catch(() => null)
    setDeletingDate(null)
    if (dateRes?.ok) toast.success('일정 삭제 완료')
    else toast.error('일정을 삭제하지 못했습니다')
    load()
  }

  function formatDate(dateStr: string) {
    const d = new Date(dateStr + 'T00:00:00')
    const days = ['일', '월', '화', '수', '목', '금', '토']
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`
  }
  // 폰은 연도를 뺀 짧은 날짜(2026-11-04) — 「2026년 10월 31일 (토)」 한 줄이 박스스코어 버튼을 다음 줄로 밀었다
  function formatDateShort(dateStr: string) {
    const d = new Date(dateStr + 'T00:00:00')
    const days = ['일', '월', '화', '수', '목', '금', '토']
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`
  }

  // 분기 판정은 '그 날 치른 경기의 분기'가 정본이다. 하지만 앞으로 있을 날짜에는 경기가 없어
  // 그 지도에 안 잡힌다 — 분기 탭을 누르면 예정 일정이 통째로 사라져 보인다.
  // 그래서 경기가 없을 때만 분기의 기간(start_date~end_date)으로 되짚는다. 기간이 비어 있는
  // 분기는 되짚지 못하는데, 그건 '전체'에서만 보이면 되는 문제라 억지로 맞추지 않는다.
  function quarterOf(date: string): string | undefined {
    const fromGames = dateQuarterMap[date]
    if (fromGames) return fromGames
    return quarters.find(q => q.start_date && q.end_date && date >= q.start_date && date <= q.end_date)?.id
  }

  // 앞으로 있을 날(오늘 포함 · 아직 결과 없음) — 맨 위 「다음 경기」 칸의 재료(분기 칩과 무관, 2026-12-05 운영진)
  const isUpcomingDate = (sd: ScheduleDate) => sd.date >= today && !datesWithStats.has(sd.date)
  const upcomingAsc = dates.filter(isUpcomingDate).sort((a, b) => a.date.localeCompare(b.date))
  const nextDate = upcomingAsc.find(sd => !sd.is_skipped) ?? null
  const laterDates = upcomingAsc.filter(sd => sd !== nextDate).slice(0, 3)
  // 다음 경기 참석 인원(「참」 수) — 정원 대신 이 숫자만 보인다(2026-12-18 운영진).
  //   회원은 이번 주 신청만 받으므로 응답 날짜가 다음 경기 날과 같을 때만 쓴다.
  const nextYmd = nextDate?.date ?? null
  const [nextYes, setNextYes] = useState<{ date: string; n: number } | null>(null)
  useEffect(() => {
    if (!nextYmd || !features.rsvp) return
    let alive = true
    fetch(`/api/leagues/${leagueId}/rsvp?date=${nextYmd}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((j: { window?: { gameDate?: string } | null; entries?: { answer: string | null }[] } | null) => {
        if (!alive || !j || j.window?.gameDate !== nextYmd || !Array.isArray(j.entries)) return
        setNextYes({ date: nextYmd, n: j.entries.filter(e => e.answer === 'yes').length })
      })
      .catch(() => {})
    return () => { alive = false }
  }, [nextYmd, leagueId, features.rsvp])
  const yesCountOf = (date: string) => (nextYes && nextYes.date === date ? nextYes.n : null)
  // 회원 목록 = 결과가 있는 날만(앞날은 위 「다음 경기」 칸 · 「경기 없음」·기록 전 날은 뺀다). 운영진은 고칠 것이 있어 전부.
  const filteredSortedDates = [...dates]
    .filter(sd => selectedQFilter === 'all' || (seasonOf(selectedQFilter) ? sd.date.startsWith(`${seasonOf(selectedQFilter)}-`) : false) || quarterOf(sd.date) === selectedQFilter)
    .filter(sd => isEditMode || datesWithStats.has(sd.date))
    .sort((a, b) => b.date.localeCompare(a.date))
  const visibleDates = pageSlice(filteredSortedDates, page, PAGE_SIZE)

  return (
    <>
    <div className="mm-brand space-y-24px">
      <LeagueSubTabs group="games" />
      <div
        className="px-16px py-16px lg:px-24px lg:py-24px space-y-16px"
        style={{
          background: 'var(--mm-panel)',
          border: '1px solid var(--mm-rule)',
          borderRadius: 'var(--mm-radius-card)', boxShadow: 'var(--mm-edge-light), var(--mm-shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-16px">
        <div>
          <h2 className="mm-page-title">경기 일정</h2>
        </div>
        </div>
        {/* 분기 필터 — 제목 카드 안으로 (배경 위에 칩만 떠 있지 않게, 2026-10-13) */}
        {/* 리뉴얼 R4 (2026-10-31): 분기 칩은 운영진에게만 → 2026-11-24 운영진: 회원도 분기로 본다 */}
        {/* 아직 시작 안 한 분기(미리 만들어진 27.1Q 등)는 칩에서 뺀다 — 2026-12-05 운영진 */}
        {!loading && dates.length > 0 && quarters.length > 0 && (
          // 분기 = 리더보드·팀 탭과 같은 맞붙은 판(2026-12-08 운영진 「같은 기능은 같은 모양」 — 떨어진 둥근 칩이었다)
          <div className="pt-16px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
            <PeriodPicker quarters={startedQuarters(quarters, selectedQFilter, today)} value={selectedQFilter} onChange={setSelectedQFilter} />
          </div>
        )}
      </div>

      {/* 「영상으로 일정 맞추기」·「경기 날짜 추가」는 뺐다(2026-11-26 운영진 — 일정은 미리 등록한다) */}
      {/* 날짜 목록 */}
      {loading ? (
        <div className="flex justify-center py-12">
          <BasketballLoader size={24} />
        </div>
      ) : dates.length === 0 ? (
        <EmptyState
          Icon={CalendarDays}
          title="등록된 일정이 없습니다"
          description="일정을 추가하면 여기에 보여요."
          isEditMode={isEditMode}
          editorHint="참가신청 날짜가 일정으로 등록돼요."
        />
      ) : (
        <>
        {/* 다음 경기 — 맨 위 한 칸(2026-12-05 운영진 「회원에게 중요한 것부터」). 시간·장소는 고정 대관을 따른다 */}
        {nextDate && (() => {
          const t = nextDate.start_time ?? venueDefaults?.start_time ?? null
          const pl = nextDate.place ?? venueDefaults?.place ?? null
          const yesN = yesCountOf(nextDate.date)
          // 2026-12-18 운영진: 단추는 아래 한 줄 전체(머리 줄 오른쪽에 떨어지면 왼쪽이 어중간하게 비었다) ·
          //   시간·장소·참석 인원은 한 줄 · 「정원」 글자 없이 그날 참석 인원만
          return (
            <section
              aria-label="다음 경기"
              className="px-16px py-16px lg:px-24px space-y-16px lg:relative"
              style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-ink)', borderRadius: 'var(--mm-radius-card)', boxShadow: 'var(--mm-edge-light), var(--mm-shadow-sm)' }}
            >
              <div className="flex items-center gap-16px">
                <Chip tone="accent">다음 경기</Chip>
                <span className="font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)', fontSize: '20px', lineHeight: 1.2 }}>{formatDateShort(nextDate.date)}</span>
              </div>
              {(t || pl || yesN != null) && (
                <InfoLine time={t} place={pl} yes={yesN} className="text-sm" />
              )}
              {features.rsvp && (
                <Link
                  href={`/league/${orgSlug}/${leagueId}/rsvp`}
                  className="flex w-full items-center justify-center gap-1 text-sm font-bold whitespace-nowrap px-3 min-h-11 rounded-[var(--mm-radius-ctl)] lg:absolute lg:top-16px lg:right-24px lg:w-auto lg:px-5"
                  style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)' }}
                >
                  참가 명단<ChevronRight size={16} aria-hidden />
                </Link>
              )}
              {laterDates.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-16px gap-y-4px pt-8px text-xs" style={{ borderTop: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }}>
                  <span className="font-bold whitespace-nowrap">그다음</span>
                  {laterDates.map(sd => (
                    <span key={sd.id} className="whitespace-nowrap">
                      {formatDateShort(sd.date)}{sd.is_skipped ? ' · 쉬어요' : ''}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )
        })()}
        {filteredSortedDates.length === 0 ? (
          <p className="py-24px text-center text-sm" style={{ color: 'var(--mm-muted)' }}>이 기간 경기 없음.</p>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-24px">
          {visibleDates.map(sd => {
            const isFuture = sd.date >= today
            // 앞으로 있을 경기. 접힌 날은 제외한다 — 접혔다는 건 '안 모인다'는 뜻이라
            // 예정으로 부르면 거짓말이 되고, 참여신청도 받으면 안 된다.
            // ⚠ 오늘도 isFuture 다(`>=`). 경기를 마감한 당일에는 이미 결과가 있는데 '예정'으로 남아
            //   박스스코어 버튼이 숨었다(2026-10-10 신고 — 홈 「최근 라운드」에선 열리는데 일정표엔 없다).
            //   마감된 경기가 있는 날은 예정이 아니다.
            const upcoming = isFuture && !sd.is_skipped && !datesWithStats.has(sd.date)
            // 이 날만의 예외가 있는가 — 편집 버튼 라벨('시간·장소' vs '수정')을 가른다.
            const hasOwnDetails = !!(sd.start_time || sd.place || sd.capacity)
            // 화면에 실제로 보일 값. 고정 대관은 예정 일정에만 씌운다 —
            // 과거 32개 날짜에 오늘 설정한 장소를 소급해 붙이면 없던 사실이 생긴다.
            const eff = upcoming
              ? {
                start_time: sd.start_time ?? venueDefaults?.start_time ?? null,
                place: sd.place ?? venueDefaults?.place ?? null,
                capacity: sd.capacity ?? venueDefaults?.capacity ?? null,
              }
              : { start_time: sd.start_time ?? null, place: sd.place ?? null, capacity: sd.capacity ?? null }
            // 회원 화면은 기록이 없는 날 박스스코어 자리를 그리지 않는다(누를 수 없는 점선 버튼만 남았다, 2026-11-08). 운영진은 자리 맞춤용으로 둔다
            const boxscoreEl = datesWithStats.has(sd.date) ? (
              <Link
                href={`/league/${orgSlug}/${leagueId}/boxscore/${sd.date}`}
                className="inline-flex items-center justify-center gap-1.5 text-sm font-black whitespace-nowrap px-4 py-2 min-h-11 transition-colors cursor-pointer btn-press"
                style={{ background: 'var(--mm-yellow-soft)', color: 'var(--mm-yellow-strong)', border: '1px solid var(--mm-yellow)' }}
              >
                <BarChart2 size={14} />박스스코어
              </Link>
            ) : null
            // 회원 카드는 통째로 누르면 박스스코어(2026-12-05 운영진) — 카드 안에 다른 단추가 없다
            const memberLink = !isEditMode && datesWithStats.has(sd.date)
            return (
            <div
              key={sd.id}
              data-report-card
              className={`relative flex flex-col gap-8px px-16px py-16px lg:px-24px ${memberLink ? 'mm-lift' : ''}`}
              style={{
                background: 'var(--mm-panel)',
                border: '1px solid var(--mm-rule)',
                borderRadius: 'var(--mm-radius-card)', boxShadow: 'var(--mm-edge-light), var(--mm-shadow-sm)',
              }}
            >
              {/* 날짜 바로 옆에 박스스코어를 붙인다 — PC 2열에서 justify-between 이면 날짜와 버튼 사이가
                  카드 폭만큼 벌어져 눈이 왕복했다(2026-10-12). 좁으면 버튼만 다음 줄로 내려간다. */}
              <div className="flex flex-wrap items-center gap-x-16px gap-y-8px">
              <div className="flex items-center gap-8px min-w-0">
                <CalendarDays size={20} className="shrink-0" style={{ color: 'var(--mm-yellow-strong)' }} />
                {/* ⚠ overflowWrap:'anywhere' 를 걸면 안 된다. 편집 모드에서 오른쪽 버튼들이
                    자리를 차지하면 남은 폭이 한 글자까지 좁아지고, 그때 날짜가 세로로
                    한 글자씩 쪼개진다("2 0 2 6 년 8 월..."). 날짜는 절대 단어 중간에서
                    끊으면 안 되는 문자열이다 — break-keep 만으로 충분하다. */}
                <span
                  className="font-bold break-keep min-w-0"
                  style={{ color: 'var(--mm-ink)', fontSize: 'clamp(16px, 4.2vw, 20px)', letterSpacing: '-0.005em', lineHeight: 1.2 }}
                >
                  <span className="sm:hidden">{formatDateShort(sd.date)}</span>
                  <span className="hidden sm:inline">{formatDate(sd.date)}</span>
                </span>
                {upcoming && (
                  <Chip tone="accent">예정</Chip>
                )}
                {/* 같은 플래그(is_skipped)를 시제로만 가른다 — 담는 사실은 '이 날은 경기가 없다'로
                    같다. 앞으로의 주에 '미실시'라고 쓰면 아직 벌어지지도 않은 일을 단정하게 된다. */}
                {sd.is_skipped && (
                  <Chip
                    tone="neutral"
                    title={isFuture
                      ? '대관이 없어 이번 주는 모이지 않습니다.'
                      : '영상도 기록도 없이 일주일이 지나 미실시로 정리된 날짜입니다. 자동 등록으로 다시 생기지 않습니다.'}
                  >
                    {isFuture ? '이번 주 쉬어요' : '경기 없음'}
                  </Chip>
                )}
              </div>
              {memberLink && (
                <>
                  <Link
                    href={`/league/${orgSlug}/${leagueId}/boxscore/${sd.date}`}
                    aria-label={`${formatDate(sd.date)} 박스스코어`}
                    className="absolute inset-0 z-[1]"
                    style={{ borderRadius: 'var(--mm-radius-card)' }}
                  />
                  <ChevronRight size={18} aria-hidden className="ml-auto shrink-0" style={{ color: 'var(--mm-muted)' }} />
                </>
              )}
              </div>

              {/* 기록 · 영상 칸(어드민, 오늘·지난 날짜) — 「경기 기록」 탭을 여기로 합쳤다(2026-12-05 운영진).
                  날짜 목록은 이 탭 하나 · 기록 화면은 「기록하기」로, 영상은 그 자리 창에서 붙인다. */}
              {isEditMode && !sd.is_skipped && sd.date <= today && (() => {
                const p = dayProgress[sd.date] ?? { videos: 0, done: 0, live: 0 }
                // 그날 영상 수 = 그날 경기 수(영상 1편 = 1경기). 영상만큼 마감했으면 「기록 완료」
                const allDone = p.done > 0 && p.live === 0 && p.done >= p.videos
                return (
                  <div className="flex flex-wrap items-center gap-x-16px gap-y-8px px-16px py-8px" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
                    <span className="inline-flex flex-wrap items-center gap-x-8px text-xs font-bold tabular-nums" style={{ color: 'var(--mm-ink-soft)' }}>
                      <span className="whitespace-nowrap">{p.videos > 0 ? `영상 ${p.videos}개` : '영상 없음'}</span>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-4px whitespace-nowrap">
                        {allDone && <CheckCircle2 size={14} aria-hidden style={{ color: '#047857' }} />}
                        {allDone ? '기록 완료' : p.videos > 0 ? `기록 ${p.done}/${p.videos}` : `기록 ${p.done}경기`}
                      </span>
                      {p.live > 0 && <span className="whitespace-nowrap">· 기록 중 {p.live}</span>}
                    </span>
                    <span className="mm-seg gap-8px ml-auto">
                      <Link
                        href={`/league/${orgSlug}/${leagueId}/record?date=${sd.date}`}
                        className="inline-flex items-center gap-1.5 justify-center text-sm font-bold whitespace-nowrap px-3 min-h-11 cursor-pointer rounded-[var(--mm-radius-ctl)]"
                        style={allDone
                          ? { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)' }
                          : { background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)' }}
                      >
                        <PenLine size={14} aria-hidden />{allDone ? '다시 기록' : '기록하기'}
                      </Link>
                      <button
                        type="button"
                        onClick={() => setVideoDate(sd.date)}
                        className="inline-flex items-center gap-1.5 justify-center text-sm font-bold whitespace-nowrap px-3 min-h-11 cursor-pointer rounded-[var(--mm-radius-ctl)]"
                        style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)' }}
                      >
                        <Youtube size={14} aria-hidden />영상 연동
                      </button>
                    </span>
                  </div>
                )
              })()}

              {/* 편집 액션 — 폭이 모자라면 줄바꿈된다. 날짜를 밀지 않는다. */}
              {isEditMode && (
                <div className="flex flex-wrap items-center gap-8px">
                  {/* 기록 진입점 — 날짜 목록은 여기 하나다 (2026-10-11). 기록 화면에 따로 있던
                      날짜 목록을 걷어냈다. 오늘·지난 날짜에만 둔다(앞날은 기록할 것이 없다). */}
                  {!upcoming && boxscoreEl}
                  {!sd.is_skipped && (
                    <button
                      onClick={() => setRosterDate(rosterDate === sd.date ? null : sd.date)}
                      className="inline-flex items-center justify-center gap-1.5 text-sm font-bold whitespace-nowrap pr-2 min-h-11 cursor-pointer underline underline-offset-4 decoration-1"
                      style={{ color: 'var(--mm-ink)' }}
                      aria-expanded={rosterDate === sd.date}
                      // 박스 대신 밑줄(2026-11-24 운영진 — 「기록하기」·「박스스코어」 버튼과 모양이 겹쳤다)
                    >
                      <ClipboardList size={14} aria-hidden />
                      참가 명단
                    </button>
                  )}
                  {/* 가끔 쓰는 것(대관 없음 · 시간·장소 · 삭제)은 「⋯」 뒤로(2026-12-05 운영진 — 한 줄에 단추 여섯 개가 섞였다).
                      떠 있는 메뉴가 아니라 카드 안에서 한 줄 펼친다(폰에서 화면 밖으로 나갈 일이 없다). */}
                  <button
                    type="button"
                    onClick={() => setMoreDate(moreDate === sd.date ? null : sd.date)}
                    aria-expanded={moreDate === sd.date}
                    aria-label="더 보기"
                    className="inline-flex items-center justify-center min-h-11 min-w-11 ml-auto cursor-pointer rounded-[var(--mm-radius-ctl)] hover:bg-[color:var(--mm-panel-alt)]"
                    style={{ color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)' }}
                  >
                    <MoreHorizontal size={16} aria-hidden />
                  </button>
                </div>
              )}
              {isEditMode && moreDate === sd.date && (
                <div className="flex flex-wrap items-center gap-8px pt-8px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
                  {/* 대관 없음 토글 — 지정하면 그 주는 모이지 않는 것으로 표시한다.
                      되돌릴 수 있어야 한다: 대관이 뒤늦게 잡히는 일이 흔하다. */}
                  {isFuture && (
                    <button
                      onClick={() => toggleSkip(sd.date, !sd.is_skipped)}
                      disabled={savingDate === sd.date}
                      className="inline-flex items-center gap-1.5 justify-center text-sm font-bold whitespace-nowrap px-3 py-2 min-h-11 transition-colors cursor-pointer disabled:opacity-50 hover:bg-[color:var(--mm-panel-alt)]"
                      style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }}
                    >
                      <CalendarOff size={14} aria-hidden />
                      {sd.is_skipped ? '되돌리기' : '대관 없음'}
                    </button>
                  )}
                  {upcoming && (
                    <button
                      onClick={() => setEditingDate(editingDate === sd.date ? null : sd.date)}
                      className="inline-flex items-center justify-center gap-1.5 text-sm font-bold whitespace-nowrap px-3 py-2 min-h-11 transition-colors cursor-pointer hover:bg-[color:var(--mm-panel-alt)]"
                      style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)' }}
                      aria-expanded={editingDate === sd.date}
                    >
                      <Pencil size={14} aria-hidden />
                      {hasOwnDetails ? '수정' : '시간·장소'}
                    </button>
                  )}
                  <button
                    onClick={() => removeDate(sd.date)}
                    disabled={deletingDate === sd.date}
                    className="inline-flex items-center justify-center gap-1.5 text-sm font-bold whitespace-nowrap px-3 min-h-11 transition-colors cursor-pointer disabled:opacity-40 hover:bg-[color:var(--mm-panel-alt)]"
                    style={{ border: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }}
                  >
                    {deletingDate === sd.date
                      ? <Loader2 size={14} className="animate-spin" />
                      : <Trash2 size={14} />}
                    일정 삭제
                  </button>
                </div>
              )}

              {/* 그날 결과 — 팀별 승패 (2026-10-11). 예전엔 「일정·결과」인데 결과가 하나도 없어서
                  누가 이겼는지 보려면 날짜마다 박스스코어를 열어야 했다. 승패는 색만이 아니라 숫자로 쓴다. */}
              {!upcoming && dayResults[sd.date] && (() => {
                const { record: rec } = dayResults[sd.date]
                if (rec.regularGames === 0 && rec.exhibitionGames === 0) return null
                return (
                <div className="px-16px py-8px space-y-8px" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <div className="flex flex-wrap items-center gap-x-8px text-xs tabular-nums" style={{ color: 'var(--mm-ink-soft)' }}>
                    {rec.regularGames > 0 && <span className="font-bold">{rec.regularGames}경기</span>}
                    {rec.exhibitionGames > 0 && <span className="font-medium">친선 {rec.exhibitionGames}경기</span>}
                    {/* 친선전뿐인 날 — 승패를 숨기지 않고 친선전으로 센 것임을 밝힌다(순위·스탯에는 안 들어간다) */}
                    {rec.exhibitionOnly && rec.teams.length > 0 && <Chip tone="neutral">친선전 전적</Chip>}
                  </div>
                  {/* 팀별 그날 승패 — 이름 칸 폭 고정 + 막대(칸 안에 「2승」 글자). 360px 에서도 이름 6자 + 막대 3칸이 들어간다 */}
                  {rec.teams.length > 0 && (
                    <div className="grid grid-cols-[auto_minmax(0,5.5rem)_1fr] sm:grid-cols-[auto_minmax(0,7rem)_1fr] items-center gap-x-8px gap-y-8px max-w-md">
                      {rec.teams.map((t, ti) => (
                        <Fragment key={t.key}>
                          {/* 그날 순위(2026-11-04 — 박스스코어와 같은 금·은·동). 순서로만 짐작하던 것을 숫자로 */}
                          <DayRankBadge rank={dayRankOf(rec.teams, ti)} />
                          <span className="inline-flex items-center min-w-0" title={t.name}>
                            <span className={`text-xs truncate ${ti === 0 ? 'font-black' : 'font-bold'}`} style={{ color: 'var(--mm-ink)' }}>{t.name}</span>
                          </span>
                          <RecordBar wins={t.wins} losses={t.losses} draws={t.draws} height={22} />
                        </Fragment>
                      ))}
                    </div>
                  )}
                </div>
                )
              })()}

              {/* 시간·장소·정원 — 입력된 것만 그린다. 비어 있으면 줄 자체가 없다.
                  '미정'을 나열하면 과거 날짜 32개가 전부 '미정 · 미정'으로 도배된다. */}
              {/* 리뉴얼 R4: 시간·장소·정원은 앞으로 열릴 날에만(지난 날 카드는 결과 막대만) */}
              {(eff.start_time || eff.place || yesCountOf(sd.date) != null) && (upcoming || isEditMode) && (
                <InfoLine time={eff.start_time} place={eff.place} yes={yesCountOf(sd.date)} className="text-xs" />
              )}

              {/* 참가 명단은 팝업 창으로(2026-11-11 운영진 — 카드 안에 펼치면 일정 목록이 세로로 너무 길어졌다) */}
              {isEditMode && rosterDate === sd.date && (
                <Sheet open onClose={() => setRosterDate(null)} title={`참가 명단 · ${sd.date.slice(5).replace('-', '.')}`} width="wide">
                  <RsvpPageClient leagueId={leagueId} base={`/league/${orgSlug}/${leagueId}`} initialDate={sd.date} embedded />
                </Sheet>
              )}
              {isEditMode && videoDate === sd.date && (
                <VideoSyncSheet
                  leagueId={leagueId} base={`/league/${orgSlug}/${leagueId}`} date={sd.date}
                  channel={youtubeChannel} headers={leagueHeaders}
                  onClose={() => setVideoDate(null)} onChanged={load}
                />
              )}
              {isEditMode && upcoming && editingDate === sd.date && (
                <ScheduleDetailEditor
                  sd={sd}
                  defaults={venueDefaults}
                  saving={savingDate === sd.date}
                  onCancel={() => setEditingDate(null)}
                  onSave={patch => saveDetails(sd.date, patch)}
                />
              )}
            </div>
          )})}
        </div>

        )}
        <Pager page={page} total={filteredSortedDates.length} size={PAGE_SIZE} onChange={setPage} />
        </>
      )}
    </div>
    </>
  )
}

// searchParams(useSearchParams)를 읽는 컴포넌트는 Suspense 경계 없이 페이지 최상단에 두면
// 빌드가 실패한다 — 내부 컴포넌트를 분리하고 여기서 감싼다. 폴백은 다른 서브탭과 동일한
// 스켈레톤(SubTabLoadingSkeleton) 재사용 — 검색 파라미터는 즉시 읽히므로 실제로는 거의 보이지 않는다.
export default function ScheduleClient({ mode, venueDefaults, youtubeChannel }: { mode: 'league' | 'tournament'; venueDefaults: VenueDefaults | null; youtubeChannel: string | null }) {
  return (
    <Suspense fallback={<SubTabLoadingSkeleton />}>
      <GamesTab mode={mode} venueDefaults={venueDefaults} youtubeChannel={youtubeChannel} />
    </Suspense>
  )
}
