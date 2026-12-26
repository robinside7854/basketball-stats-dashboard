'use client'

import { SegBoard } from '@/components/league/ui/SegBoard'
import { teamChipName } from '@/lib/league/teamShortName'
import { QuarterChips } from '@/components/league/QuarterChips'
import { track } from '@vercel/analytics'
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react'
import { playOpen, playClose, motionOk, type Opening, type PressOrigin } from '@/lib/motion/pressOrigin'
import Image from 'next/image'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { Loader2, X, Crown, Pencil, Camera, Flame, Medal, Film, Lock, LogIn, ChevronDown, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { compressImage } from '@/lib/util/imageCompress'
import { useSwipe } from '@/hooks/useSwipe'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import StatHelpTooltip from '@/components/stats/StatHelpTooltip'
import { CountUp } from '@/components/league/StatCell'
import { BasketballLoader } from '@/components/league/BasketballIcons'
import HalfCourtShotChart from '@/components/league/HalfCourtShotChart'
import { LEAGUE_BASELINE } from '@/lib/stats/shootingBaseline'
type LeagueZone = { post: number; layup: number; mid: number; three: number }
import PlayerMiniTabs, { PLAYER_TABS, type PlayerTabKey } from '@/components/league/player/PlayerMiniTabs'
import { useOptionalCurrentUser } from '@/contexts/LeagueAuthContext'
import { useLeagueQuarter } from '@/contexts/LeagueQuarterContext'
import DynamicDuoPanel from '@/components/league/player/DynamicDuoPanel'
import LastPlayedLine from '@/components/league/ui/LastPlayedLine'
import { shouldShowLastPlayed } from '@/lib/format/lastPlayed'
import QuarterTable from '@/components/league/player/QuarterTable'
import QuarterTrend from '@/components/league/player/QuarterTrend'
import PlayerTeamLine from '@/components/league/player/PlayerTeamLine'
import PlayerAwardsTab from '@/components/league/player/PlayerAwardsTab'
import { ZoneAwards } from '@/components/league/player/AwardShelf'
import type { PercentileBarsResult } from '@/lib/stats/percentileBars'
import type { HexRadarResult } from '@/lib/stats/hexRadar'
import type { QuarterTableRow } from '@/lib/stats/quarterTable'
import MonthTable from '@/components/league/player/MonthTable'
import { PlayerLastDayCard, PlayerFormHeadline } from '@/components/league/player/PlayerFormCard'
import { DailyByTeam, VsTeamsStrip } from '@/components/league/player/DailyLogTable'
import NbaComps, { NbaLocked } from '@/components/league/player/NbaComps'
import { PlayStyleTags, PlayStyleDefense, PlayStyleScoring } from '@/components/league/player/PlayStyleCard'
import type { PlayStyle } from '@/lib/stats/playStyle'
import type { PlayerForm } from '@/lib/stats/playerForm'
import type { QuarterTotal } from '@/components/league/player/QuarterTable'
import type { Quarter } from '@/types/league'
import { positionGroupOf, positionGroupLabel, POSITION_GROUPS, type PositionGroupCode } from '@/lib/league/positionGroup'
import { seasonOf, startedQuarters } from '@/lib/league/currentQuarter'

// 차트 4종 — 2026-10-12 리뉴얼 5단계에서 recharts 를 자체 인라인 SVG 로 바꿨다(수 KB).
//   더 이상 따로 쪼개 늦게 받을 이유가 없어 바로 import 한다(모달 자체가 호출부에서 lazy 로드된다).
import InfoTip from '@/components/league/ui/InfoTip'
import { Ring } from '@/components/league/ui/viz'
import { PlayerHexRadar, PlayerShotDonut } from '@/components/league/charts/PlayerQuickViewCharts'

import { type PlayerInfo, type Rankings, type Detail, type CardMeta, mergeMeta, type CareerSummary, MM_POSITION_STYLE, ACCENT_DEFAULT, pctColor, CareerBlock, DetailSkeleton, DetailRetry, pickStrengths } from '@/components/league/player/quickViewParts'
interface Props {
  leagueId: string
  playerId: string
  playerName: string // 로딩 전 즉시 표시용
  onClose: () => void
  /** 누른 자리 — 주면 카드가 거기서 꺼내져 펼쳐진다(2026-12-25 운영진). 전역 카드만 넘긴다 */
  origin?: PressOrigin | null
  isEditMode?: boolean
  leagueHeaders?: Record<string, string>
  onSaved?: () => void
  onDeleted?: () => void
  /** 처음 고른 기간(분기 id) — 카드를 연 화면의 분기. null 이면 전체 */
  initialQuarterId?: string | null
  /** 처음 열 미니 탭 — 없으면 요약(내 카드는 마지막으로 본 탭) */
  initialTab?: PlayerTabKey
  /** 「나와 비교」 — [나, 이 선수] 와 지금 고른 분기를 넘긴다. 없으면 버튼을 그리지 않는다(편집 전용 카드 등) */
  onCompare?: (ids: [string, string], quarterId: string | null) => void
}

// 미니 탭 기억 (2026-10-15) — 매번 첫 탭부터 다시 누르게 하지 않으려고.
//   (2026-10-26) **내 카드에서만** 기억한다. 종전엔 리그 단위로 기억해, 내 카드에서 「커리어 하이」를 본 뒤
//   남의 카드를 열어도 커리어 하이로 열렸다 — 남의 카드는 늘 「요약」부터.
const tabStorageKey = (leagueId: string) => `player-card:${leagueId}:my-tab`
function readStoredTab(leagueId: string): PlayerTabKey | null {
  try {
    const v = localStorage.getItem(tabStorageKey(leagueId))
    return v && PLAYER_TABS.some(t => t.key === v) ? (v as PlayerTabKey) : null
  } catch { return null }
}

/**
 * 카드 안에서 다른 선수(다이나믹 듀오 짝꿍)로 갈아탈 수 있게 감싼다.
 * 내부 상태(분기·탭·편집 패널·받아 둔 상세 등)를 깨끗이 비우려고 key 로 통째로 다시 만든다.
 */
const FIRST_TILES = new Set(['득점', '리바', '어시'])
// 나의 강점 짧은 이름 — 폰 한 줄에 셋이 들어가게(2026-12-03 운영진)
const STRENGTH_TAG: Record<string, string> = { ppg: '득점력', rpg: '리바운드', apg: '패스', spg: '스틸', bpg: '블록', fg_pct: '슛 정확도', fg3_pct: '3점슛', ft_pct: '자유투', fg3m: '3점슛' }
const STRENGTH_SHORT: Record<string, string> = { ppg: '득점', rpg: '리바', apg: '어시', spg: '스틸', bpg: '블록', fg_pct: '야투', fg3_pct: '3점', ft_pct: '자유투', fg3m: '3점슛' }

export default function PlayerQuickViewModal(props: Props) {
  const [current, setCurrent] = useState({ id: props.playerId, name: props.playerName })
  // 호출부가 다른 선수를 열면 그쪽을 따른다(렌더 중 동기화 — effect 로 하면 한 번 옛 선수가 그려진다)
  const [prevPropId, setPrevPropId] = useState(props.playerId)
  if (prevPropId !== props.playerId) {
    setPrevPropId(props.playerId)
    setCurrent({ id: props.playerId, name: props.playerName })
  }
  return (
    <PlayerQuickViewInner
      key={current.id}
      {...props}
      playerId={current.id}
      playerName={current.name}
      // 카드 안에서 다른 선수로 넘어가면 처음 누른 자리는 그 선수 것이 아니다
      origin={current.id === props.playerId ? props.origin : null}
      onOpenPlayer={(id, name) => setCurrent({ id, name })}
    />
  )
}

function PlayerQuickViewInner({ leagueId, playerId, playerName, onClose, isEditMode, leagueHeaders, onSaved, onDeleted, onOpenPlayer, initialQuarterId = null, initialTab, onCompare, origin = null }: Props & { onOpenPlayer?: (id: string, name: string) => void }) {
  // 「나와 비교」 — 로그인 회원이 남의 카드를 볼 때만 (프로바이더 밖이면 null)
  const me = useOptionalCurrentUser()?.user ?? null
  const isMine = !!me?.player_id && me.player_id === playerId
  // 분기 칩 — 리그 레이아웃이 이미 받아 둔 분기 목록(LeagueQuarterContext). 종전엔 카드가 `/quarters` 를 또 받았다.
  const { quarters: ctxQuarters, currentQuarter, statsQuarter } = useLeagueQuarter()
  const quarters: Quarter[] = ctxQuarters

  const [player, setPlayer] = useState<PlayerInfo | null>(null)
  // 받아 둔 상세 — 키 = 'all'(전체 기간) | 분기 id. 분기를 오가도 한 번 받은 것은 다시 받지 않는다.
  const [details, setDetails] = useState<Record<string, Detail>>({})
  const [failedKeys, setFailedKeys] = useState<Record<string, true>>({})
  const [meta, setMeta] = useState<CardMeta>({})
  const [gated, setGated] = useState(false)  // 401 — 상세 스탯은 승인 회원 전용 (2026-07-28)
  const [career, setCareer] = useState<CareerSummary | null>(null)
  // 카드를 연 화면의 분기로 시작한다(2026-10-15) — 스탯 탭 4분기에서 열면 카드도 4분기
  const [selectedQuarterId, setSelectedQuarterId] = useState<string | null>(seasonOf(initialQuarterId) ? null : initialQuarterId)
  // 시즌(연도) 고르기 — 2026-12-03 운영진: 연도를 먼저 고르고 그 시즌 분기 칩. null = 통산(여러 해일 때만 보임)
  const seasonQuarters = startedQuarters(quarters.filter(q => q.kind !== 'tournament'), selectedQuarterId)
  const seasonYears = Array.from(new Set(seasonQuarters.map(q => q.year))).sort((a, b) => b - a)
  const [season, setSeason] = useState<number | null>(() => {
    const q0 = quarters.find(q => q.id === initialQuarterId) ?? statsQuarter
    return seasonOf(initialQuarterId) ?? q0?.year ?? null
  })
  const seasonYear = season ?? (seasonYears.length === 1 ? seasonYears[0] : null)
  // 분기별 기록표 — 무거워서(분기마다 집계) 「기록 → 분기별」을 열 때만 받는다(`detail?quarterRows=only`)
  const [quarterRows, setQuarterRows] = useState<QuarterTableRow[] | null>(null)
  // 분기별 기록표의 「전체」·「합계」 줄 — 같은 요청에 실려 온다(전체 기간 정본 한 줄)
  const [quarterTotal, setQuarterTotal] = useState<QuarterTotal | null>(null)
  // 「기록」 탭 안 보기 — 일별 | 월별 | 분기별
  const [recordView, setRecordView] = useState<'daily' | 'month' | 'quarter'>('daily')
  // 요약 숫자 칸 — 하루 평균 ↔ 누적 스위치(2026-12-03 운영진 — 누적은 「더 보기」에 숨어 있었다)
  const [showEditPanel, setShowEditPanel] = useState(false)
  const [togglingP1, setTogglingP1] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editForm, setEditForm] = useState({ name: '', position: '', height: '' })
  const [savingEdit, setSavingEdit] = useState(false)
  // 사진 업로드 state
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  // 뷰 모드에서 아바타 클릭 시 라이트박스 확대
  const [photoLightboxOpen, setPhotoLightboxOpen] = useState(false)
  // Tab 이 카드 뒤 화면으로 새지 않게(2026-12 점검) — 사진 크게 보기가 위에 뜨면 잠시 놓는다
  const trapRef = useFocusTrap(!photoLightboxOpen)

  // 꺼내 펼치기 · 접어 넣기(2026-12-25 운영진) — 누른 자리에서 나오고 그 자리로 돌아간다
  const avatarRef = useRef<HTMLDivElement>(null)
  const [fromOrigin] = useState(() => !!origin && motionOk())
  const originRef = useRef(origin)
  const closingRef = useRef(false)
  const aliveRef = useRef(false)
  const openingRef = useRef<Opening | null>(null)
  useLayoutEffect(() => {
    aliveRef.current = true
    const panel = modalScrollRef.current
    const opening = fromOrigin && panel ? playOpen(panel, originRef.current, avatarRef.current) : null
    openingRef.current = opening
    return () => { aliveRef.current = false; opening?.stop() }
  }, [fromOrigin])
  // 닫기 단추·배경·Esc·쓸어내리기 = 움직임 뒤에 닫는다. 다른 화면으로 가는 링크는 onClose 로 바로 닫는다
  const requestClose = useCallback(() => {
    if (closingRef.current) return
    const root = trapRef.current, panel = modalScrollRef.current
    if (!root || !panel) { onClose(); return }
    closingRef.current = true
    void playClose(root, panel, originRef.current, openingRef.current, avatarRef.current).then(() => { if (aliveRef.current) onClose() })
  }, [onClose, trapRef])

  // 스와이프-투-디스미스: 헤더에서 아래로 100px+ 드래그 시 close.
  // 드래그 중에는 모달을 손가락 따라 이동시켜 자연스러운 피드백.
  const [dragY, setDragY] = useState(0)
  const swipeHandlers = useSwipe({
    threshold: 100,
    onSwipeDown: () => requestClose(),
    onDrag: (_dx, dy) => {
      // 아래로만 이동 허용 (위로 드래그는 무시)
      if (dy > 0) setDragY(Math.min(dy, 300))
    },
    onDragEnd: () => setDragY(0),
    edgeGuardPx: 0,  // 헤더 영역이므로 엣지 가드 불필요
  })
  const [shotView, setShotView] = useState<'court'|'donut'>('court')
  // 미니 탭 — 처음 탭 = 호출부가 정한 탭 → (내 카드면) 마지막으로 본 탭 → 요약
  const [activeTab, setActiveTab] = useState<PlayerTabKey>(() => initialTab ?? (isMine ? readStoredTab(leagueId) : null) ?? 'summary')
  const routeParams = useParams<{ orgSlug?: string; org?: string }>()
  const orgSlug = routeParams?.orgSlug ?? routeParams?.org ?? ''

  // Hero 가 뷰포트 밖으로 나가면 sticky top 에 미니 header (사진·이름·포지션·소속 — 2026-12-10) 표시
  const heroRef = useRef<HTMLDivElement>(null)
  const modalScrollRef = useRef<HTMLDivElement>(null)
  const actionBarRef = useRef<HTMLDivElement>(null)
  const [heroOutOfView, setHeroOutOfView] = useState(false)
  // 미니 탭이 sticky 액션바 밑에 정확히 붙도록 액션바 실제 높이를 측정 (safe-area 편차 대응)
  const [actionBarH, setActionBarH] = useState(52)
  useEffect(() => {
    const el = actionBarRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setActionBarH(el.offsetHeight))
    ro.observe(el)
    setActionBarH(el.offsetHeight)
    return () => ro.disconnect()
  }, [])

  // ── 데이터 받기 (2026-10-26 요청 6 → 1~2) ─────────────────────────────
  //   종전: `/players`(전원 명단) · `/quarters` · `/career` · `/detail` · `/detail?quarterRows=only` ·
  //   (분기로 열면) `/detail?quarterId=` — 열 때마다 6요청, 상세 계산이 서버에서 세 번 돌았다.
  //   지금: 연 기간의 상세 **한 번**(첫 요청에 선수 기본 정보·기간 무관 값이 실린다 — profile=1).
  //   나머지는 필요할 때만 — 전체 기간(분기를 보다 「커리어 하이」·「플레이스타일」 듀오를 열 때),
  //   분기별 기록표(「기록 → 분기별」), 리그 통산·대회(「더 보기」를 펼칠 때).
  const requestedRef = useRef(new Set<string>())
  // 머리 정보(이름·사진 등)를 받기 전까지는 모든 상세 요청에 profile 을 붙인다 — 첫 요청이 실패하는 사이
  //   분기를 바꾸면 머리 정보를 영영 못 받던 문제(2026-10-26 리뷰). 겹쳐 나가도 같은 값이라 해가 없다.
  const havePlayerRef = useRef(false)
  const requestDetail = useCallback((key: string) => {
    if (requestedRef.current.has(key)) return
    requestedRef.current.add(key)
    const withProfile = !havePlayerRef.current
    const qs = new URLSearchParams()
    if (key.startsWith('season:')) qs.set('season', key.slice(7))
    else if (key !== 'all') qs.set('quarterId', key)
    if (withProfile) qs.set('profile', '1')
    const q = qs.toString()
    fetch(`/api/leagues/${leagueId}/players/${playerId}/detail${q ? `?${q}` : ''}`)
      .then(async r => {
        // 펼쳐지는 동안에는 내용을 바꾸지 않는다 — 도중에 기록이 들어오면 화면이 덜컥했다(2026-12-25)
        const settled = () => openingRef.current?.done ?? Promise.resolve()
        if (r.status === 401) {
          await settled()
          // 비승인 회원 — 상세는 막혀도 머리(이름·사진)는 보인다. 그때만 명단에서 이 선수를 찾는다.
          setGated(true)
          const all: PlayerInfo[] | null = await fetch(`/api/leagues/${leagueId}/players`).then(x => (x.ok ? x.json() : null)).catch(() => null)
          if (all) setPlayer(all.find(p => p.id === playerId) ?? null)
          return
        }
        if (!r.ok) throw new Error(String(r.status))
        const d: Detail = await r.json()
        await settled()
        setDetails(m => ({ ...m, [key]: d }))
        setMeta(m => mergeMeta(m, d))
        if (withProfile && d.player) { havePlayerRef.current = true; setPlayer(d.player) }
      })
      .catch(() => {
        // 다음에 다시 시도할 수 있게 비워 둔다. 첫 요청이 실패했으면 머리 정보도 다음 요청에 다시 싣는다.
        requestedRef.current.delete(key)
        setFailedKeys(f => ({ ...f, [key]: true }))
      })
  }, [leagueId, playerId])

  // 시즌이 하나뿐이면 시즌 전체 = 통산 → 'all' 그대로(받아 둔 것·캐시 재사용)
  const detailKey = selectedQuarterId ?? (season != null && seasonYears.length > 1 ? `season:${season}` : 'all')
  useEffect(() => { requestDetail(detailKey) }, [detailKey, requestDetail])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // 라이트박스가 열려있으면 먼저 라이트박스만 닫고 모달은 유지
      if (photoLightboxOpen) {
        setPhotoLightboxOpen(false)
        return
      }
      requestClose()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [requestClose, photoLightboxOpen])

  // 머리 정보가 오면 편집 폼·사진을 맞춘다 (렌더 중 동기화 — 같은 선수 정보가 다시 와도 한 번만)
  //   (id 기준 — 저장 후 setPlayer 로 이름·+1 을 고쳐도 사진·폼을 옛 값으로 되돌리지 않는다)
  const [syncedPlayerId, setSyncedPlayerId] = useState<string | null>(null)
  if (player && player.id !== syncedPlayerId) {
    setSyncedPlayerId(player.id)
    setEditForm({ name: player.name, position: player.position ?? '', height: player.height_cm ? String(player.height_cm) : '' })
    setPhotoUrl(player.photo_url ?? null)
  }

  // 분기 칸 아래 작은 글씨 = 그 분기 소속(짧은 이름) · 정규 팀이 없으면 「비정규」 · 명단에 없던 분기는 「–」(2026-12-26 운영진)
  const quarterTeam = (qid: string): string | undefined => {
    const hist = meta.team_history
    if (!hist?.length) return undefined
    const h = hist.find(x => x.quarter_id === qid)
    return !h ? '–' : h.is_regular && h.team_name ? teamChipName(h.team_name) : '비정규'
  }

  const activeDetail = details[detailKey] ?? null
  const allDetail = details['all'] ?? null
  // 숫자는 **고른 기간의 상세만** 보인다(2026-10-26 리뷰 — 실패·로딩 중에 다른 기간 숫자가 그 분기 이름 아래 보였다).
  //   탭 구성(availableTabs)만 직전 값을 빌려 써서, 분기를 바꾸는 동안 탭이 사라졌다 돌아오지 않게 한다.
  const anyDetail = activeDetail ?? Object.values(details)[0] ?? null
  const viewDetail = activeDetail
  const loading = !gated && !anyDetail && !failedKeys[detailKey]
  const quarterLoading = !activeDetail && !!anyDetail && !failedKeys[detailKey]
  const quarterFailed = !gated && !activeDetail && !!failedKeys[detailKey]
  const retryDetail = () => { setFailedKeys(f => { const n = { ...f }; delete n[detailKey]; return n }); requestDetail(detailKey) }

  // Hero 관찰 — 본문이 처음 열릴 때(로딩 → 내용) 다시 붙인다
  useEffect(() => {
    if (!heroRef.current || !modalScrollRef.current) return
    const io = new IntersectionObserver(
      ([entry]) => setHeroOutOfView(!entry.isIntersecting),
      { root: modalScrollRef.current, threshold: 0.1 },
    )
    io.observe(heroRef.current)
    return () => io.disconnect()
  }, [loading])

  // 순위 범위 — 「전체 | 같은 포지션」 (2026-10-17). 같은 포지션 순위는 서버가 같은 규칙으로 만든다(position_ranks).
  //   포지션이 없는 선수는 position_ranks 가 null 이라 토글이 안 보이고 늘 전체다.
  // (2026-12-06 운영진) 요약 순위는 늘 전체 — 출전 자격만 채우면 같은 모수에서 겨룬다.
  //   종전 「백코트/프론트 순위」 스위치는 카드를 옮겨 다녀도 켜진 채라 사람마다 모수(N명)가 달라 보였다.
  const rk: Rankings | undefined = viewDetail?.rankings

  // 커리어 하이·다이나믹 듀오는 **전체 기간** 값이다 — 분기를 보고 있으면 전체 기간 상세를 따로(필요할 때만) 받는다.
  //   (2026-12-03 운영진) 커리어 하이·다이나믹 듀오도 고른 분기를 따른다 — 서버는 이미 기간 경기로 계산한다.
  const careerHigh = viewDetail?.career_high ?? null
  const duoSource = viewDetail

  // 데이터가 있는 탭만 노출 — 빈 탭 클릭 후 아무것도 안 나오는 상황 방지
  const availableTabs = useMemo(() => {
    const s = new Set<PlayerTabKey>(['summary'])
    const v = anyDetail
    if (v?.player_stats || (v?.game_log?.length ?? 0) > 0 || (v?.monthly_stats?.length ?? 0) > 0 || (quarterRows?.length ?? 0) > 0) s.add('records')
    // 듀오는 플레이스타일 맨 아래(2026-12-04 운영진) — 듀오만 있어도 플레이스타일 탭을 연다
    if ((v?.shot_breakdown?.total_fga ?? 0) > 0 || v?.play_style || (duoSource?.dynamic_duo?.length ?? 0) > 0 || v?.nba_lock) s.add('style')
    if (v) s.add('awards')  // 수상(2026-12-26 운영진)
    // 「커리어 하이」 탭은 리뉴얼 R3 에서 요약 「더 보기」로 옮겼다 — 탭으로는 열지 않는다
    return s
  }, [anyDetail, duoSource, quarterRows])

  // 고른 탭에 보일 것이 없으면 그동안 요약을 보여 준다. activeTab 은 그대로 두어 데이터가 오면 그 탭으로 돌아간다.
  const shownTab: PlayerTabKey = availableTabs.has(activeTab) ? activeTab : 'summary'

  const changeTab = (key: PlayerTabKey) => {
    setActiveTab(key)
    track('player_card_tab', { tab: key })  // 어느 탭을 여는지만 — 개인 정보 없음
    if (isMine) {
      try { localStorage.setItem(tabStorageKey(leagueId), key) } catch { /* 저장소가 막혀 있으면 기억만 생략 */ }
    }
    // 긴 탭 → 짧은 탭 전환 시 화면이 비어 보이지 않도록 탭 바가 상단에 오도록 스크롤 정렬.
    // (0 으로 올리면 히어로가 다시 나와 탭이 화면 밖으로 밀림)
    const scroller = modalScrollRef.current
    const tabsEl = scroller?.querySelector('[role="tablist"]') as HTMLElement | null
    if (!scroller || !tabsEl) return
    const target = Math.max(0, tabsEl.offsetTop - actionBarH)
    if (scroller.scrollTop > target) scroller.scrollTo({ top: target, behavior: 'smooth' })
  }

  // 전체 기간 상세 — 분기를 보다 커리어 하이(요약 「더 보기」)·플레이스타일(듀오)을 열 때만
  const [moreOpen] = useState(false)
  const needAll = false && moreOpen && !!allDetail  // 전체 기간을 따로 받지 않는다(2026-12-03 — 모두 고른 분기 기준)
  useEffect(() => { if (needAll) requestDetail('all') }, [needAll, requestDetail])

  // 분기별 기록표 — 「기록 → 분기별」을 열 때만 한 번
  const quarterRowsAskedRef = useRef(false)
  const wantQuarterRows = !gated && shownTab === 'records' && recordView === 'quarter'
  useEffect(() => {
    if (!wantQuarterRows || quarterRowsAskedRef.current) return
    quarterRowsAskedRef.current = true
    fetch(`/api/leagues/${leagueId}/players/${playerId}/detail?quarterRows=only`)
      .then(r => (r.ok ? r.json() : null))
      .then((d: { quarter_rows?: QuarterTableRow[]; quarter_total?: QuarterTotal | null } | null) => {
        setQuarterRows(d?.quarter_rows ?? [])
        setQuarterTotal(d?.quarter_total ?? null)
      })
      .catch(() => setQuarterRows([]))
  }, [wantQuarterRows, leagueId, playerId])

  // 리그 통산·대회 기록 — 요약의 「더 보기」를 펼칠 때만. 401(미승인 회원)은 gated 로 이미 막혀 여기 오지 않는다.
  const careerAskedRef = useRef(false)
  const loadCareer = () => {
    if (careerAskedRef.current || gated) return
    careerAskedRef.current = true
    fetch(`/api/leagues/${leagueId}/players/${playerId}/career`)
      .then(r => (r.ok ? r.json() : null))
      .then((c: CareerSummary | null) => { if (c) setCareer(c) })
      .catch(() => {})
  }

  // 포지션은 세 그룹(가드·포워드·센터)으로만 보인다 — 옛 5코드(PG·SF…)로 저장된 선수도 읽을 때 묶는다(positionGroup.ts)
  const positionGroup = positionGroupOf(player?.position)
  const positionGroupName = positionGroupLabel(positionGroup)

  // 분기 탭 레이블
  const quarterLabel = (q: Quarter) => `${String(q.year).slice(2)}.${q.quarter}Q`
  // 고른 기간이 이미 끝났나 — 끝난 분기(end_date < 오늘 KST) · 지난해 시즌
  const todayKst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
  const selQ = selectedQuarterId ? quarters.find(q => q.id === selectedQuarterId) : null
  const periodEnded = selQ
    ? !!selQ.end_date && selQ.end_date < todayKst
    : detailKey.startsWith('season:') && season != null && season < Number(todayKst.slice(0, 4))
  const periodLabel = selectedQuarterId ? '이 분기' : detailKey.startsWith('season:') ? `${season} 시즌` : '전체 기간'
  const displayName = player?.name ?? playerName
  // 지난 경기일의 팀 전적 — 일별 기록 마지막 날(오래된 → 최근 순)
  const lastLog = viewDetail?.game_log?.length ? viewDetail.game_log[viewDetail.game_log.length - 1] : null

  const accent = ACCENT_DEFAULT
  // 커리어 하이 칸 — 요약 「더 보기」 안(리뉴얼 R3, 2026-10-31. 종전 「커리어 하이」 탭)
  const renderCareerHigh = () => {
              if (!careerHigh) return <div className="flex justify-center py-24px"><BasketballLoader size={20} /></div>
              const CH_LABEL: Record<string, string> = {
                pts: '득점', reb: '리바', ast: '어시', stl: '스틸', blk: '블록',
                fgPct: '야투율', fg3m: '3점 성공', ftm: '자유투 성공',
              }
              const CH_ORDER = ['pts', 'reb', 'ast', 'fg3m', 'stl', 'blk', 'ftm', 'fgPct']
              const CH_MAIN = ['pts', 'reb', 'ast', 'fg3m']
              const entries = CH_ORDER
                .filter(k => careerHigh[k])
                .map(k => [k, careerHigh[k]] as const)
              const chCell = ([key, ch]: readonly [string, { value: number; extra?: string; date?: string }]) => {
                      const clickable = Boolean(ch.date)
                      const inner = (
                        <>
                          <div className="flex flex-wrap items-baseline gap-x-8px">
                            <p className="font-jersey text-2xl sm:text-3xl font-black leading-none tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{ch.value}{key === 'fgPct' ? '%' : ''}</p>
                            <p className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{CH_LABEL[key] ?? key}</p>
                          </div>
                          {ch.date && (
                            <p
                              className="text-xs mt-8px font-medium"
                              style={{ color: clickable ? 'var(--mm-yellow-strong)' : 'var(--mm-muted)' }}
                            >
                              {ch.date}{clickable && <span className="ml-4px text-xs" style={{ color: 'var(--mm-muted)' }}>→</span>}
                            </p>
                          )}
                          {ch.extra && <p className="text-xs mt-4px" style={{ color: 'var(--mm-muted)' }}>{ch.extra}</p>}
                        </>
                      )
                      return clickable ? (
                        <Link
                          key={key}
                          href={`/league/${orgSlug}/${leagueId}/boxscore/${ch.date}`}
                          onClick={onClose}
                          className="block text-left rounded-[var(--mm-radius-ctl)] px-16px py-8px group transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1 hover:bg-[color:var(--mm-yellow-soft)]"
                          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}
                          title={`${ch.date} 경기 기록 보기`}
                        >
                          {inner}
                        </Link>
                      ) : (
                        <div
                          key={key}
                          className="rounded-sm px-16px py-8px"
                          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}
                        >
                          {inner}
                        </div>
                      )
                    }
              if (entries.length === 0) {
                return <div className="px-16px py-24px text-center text-sm" style={{ color: 'var(--mm-muted)' }}>아직 기록이 없어요</div>
              }
              return (
                <div>
                  <p className="text-xs font-black mb-16px" style={{ color: 'var(--mm-yellow-strong)' }}>
                    하루 최고 기록
                    <span className="ml-8px text-xs font-normal" style={{ color: 'var(--mm-muted)' }}>{periodLabel} · 날짜를 누르면 그날 경기 기록</span>
                  </p>
                  {/* 득점·리바·어시·3점 넷만 먼저, 나머지는 「더 보기」(2026-12-04 운영진) */}
                  <div className="grid grid-cols-2 gap-8px">
                    {entries.filter(([k]) => CH_MAIN.includes(k)).map(chCell)}
                  </div>
                  {entries.some(([k]) => !CH_MAIN.includes(k)) && (
                    <details className="group mt-4px">
                      <summary className="list-none cursor-pointer min-h-11 inline-flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
                        <ChevronDown size={14} aria-hidden className="transition-transform group-open:rotate-180" />최고 기록 더 보기
                      </summary>
                      <div className="grid grid-cols-2 gap-8px">
                        {entries.filter(([k]) => !CH_MAIN.includes(k)).map(chCell)}
                      </div>
                    </details>
                  )}
                </div>
              )
              }

  // 슛 성공률 3칸 + 턴오버율 — 요약에서 플레이스타일 탭으로 옮겼다(2026-12-04 운영진). 순위는 전체 기준
  const renderShooting = () => {
    if (!viewDetail?.player_stats) return null
    const rk = viewDetail.rankings
    return (
      <>
                <div className="grid grid-cols-3 gap-8px sm:gap-8px">
                  {[
                    // 슛 정확도 순위 — 순위 자격 + 스탯 탭과 같은 최소 시도(하루 평균 기준). 미달이면 순위 칸 없음
                    { label: '야투율', term: 'FG%', pct: viewDetail.player_stats.fg_pct, m: viewDetail.player_stats.fgm, a: viewDetail.player_stats.fga, rt: rk?.fg_pct },
                    { label: '3점률', term: '3P%', pct: viewDetail.player_stats.fg3_pct, m: viewDetail.player_stats.fg3m, a: viewDetail.player_stats.fg3a, rt: rk?.fg3_pct },
                    { label: '자유투율', term: 'FT%', pct: viewDetail.player_stats.ft_pct, m: viewDetail.player_stats.ftm, a: viewDetail.player_stats.fta, rt: rk?.ft_pct },
                  ].map(({ label, term, pct, m, a, rt }) => {
                    const rank = rt?.rank ?? 0
                    const total = rt?.total ?? 0
                    const isChamp = rank === 1
                    return (
                      <div
                        key={label}
                        className="rounded-sm px-8px py-8px sm:p-8px text-center"
                        style={isChamp
                          ? { background: 'var(--mm-yellow)', border: '1px solid var(--mm-black)', color: 'var(--mm-black)' }
                          : { background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }
                        }
                      >
                        <p className="text-xs mb-4px font-bold flex items-center justify-center" style={{ color: isChamp ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)' }}>
                          <span>{label}</span>
                          <StatHelpTooltip statKey={term} />
                        </p>
                        <p className="font-jersey text-xl font-black leading-none tabular-nums" style={{ color: isChamp ? 'var(--mm-black)' : 'var(--mm-ink)' }}>
                          {a > 0 ? <><CountUp value={pct} decimals={1} />%</> : '—'}
                        </p>
                        <p className="text-xs mt-4px font-mono" style={{ color: isChamp ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)' }}>{m}/{a}</p>
                        {rank > 0 && a > 0 && (
                          <p
                            className="text-xs font-black mt-4px flex items-center justify-center gap-4px whitespace-nowrap tabular-nums"
                            style={{ color: isChamp ? 'var(--mm-black)' : rank <= 3 ? 'var(--mm-yellow-strong)' : 'var(--mm-muted)' }}
                          >
                            {isChamp && <Crown size={14} aria-hidden strokeWidth={2.5} />}
                            {(rank === 2 || rank === 3) && <Medal size={14} aria-hidden strokeWidth={2.5} />}
                            {rank}위{total > 0 && <span className="opacity-60"> · {total}명</span>}
                          </p>
                        )}
                        {/* 출전은 채웠는데 시도가 적어 순위에서 빠진 경우 — 스탯 탭의 「시도 부족」과 같은 말 */}
                        {rank === 0 && a > 0 && viewDetail.player_stats!.gp >= (rk?.min_rounds ?? Infinity) && (
                          <p className="text-xs font-bold mt-4px" style={{ color: 'var(--mm-muted)' }}>시도 부족</p>
                        )}
                      </div>
                    )
                  })}
                </div>

                {/* 턴오버율 (2026-11-08 운영진) — 공격을 끝낸 기회 중 턴오버로 끝난 비중. 낮을수록 좋다(advanced.ts tovPct).
                    스탯 탭 리더보드와 같은 값·같은 순위 자격. 기회 20번 미만이면 「—」 */}
                {viewDetail.player_stats.tov_pct !== undefined && (() => {
                  const ps = viewDetail.player_stats!
                  const v = ps.tov_pct ?? null
                  const rt = rk?.tov_pct
                  const rank = v != null ? (rt?.rank ?? 0) : 0
                  const poss = Math.round(ps.fga + 0.44 * ps.fta + ps.tov)
                  return (
                    <div
                      className="mt-8px sm:mt-8px rounded-sm px-16px py-8px flex items-center justify-between gap-16px"
                      style={rank === 1
                        ? { background: 'var(--mm-yellow)', border: '1px solid var(--mm-black)', color: 'var(--mm-black)' }
                        : { background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}
                    >
                      <div className="min-w-0" style={{ wordBreak: 'keep-all' }}>
                        <p className="text-xs font-bold flex items-center" style={{ color: rank === 1 ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)' }}>
                          <span>턴오버율</span>
                          <StatHelpTooltip statKey="TOV%" />
                        </p>
                        <p className="text-xs mt-4px" style={{ color: rank === 1 ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)' }}>
                          {v != null ? <>공격 기회 {poss}번 중 턴오버 {ps.tov}번 · 낮을수록 좋아요</> : <>공격 기회가 20번 이상이면 보여요</>}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-jersey text-xl font-black leading-none tabular-nums" style={{ color: rank === 1 ? 'var(--mm-black)' : 'var(--mm-ink)' }}>
                          {v != null ? <><CountUp value={v} decimals={1} />%</> : '—'}
                        </p>
                        {rank > 0 && (
                          <p
                            className="text-xs font-black mt-4px flex items-center justify-end gap-4px whitespace-nowrap tabular-nums"
                            style={{ color: rank === 1 ? 'var(--mm-black)' : rank <= 3 ? 'var(--mm-yellow-strong)' : 'var(--mm-muted)' }}
                          >
                            {rank === 1 && <Crown size={14} aria-hidden strokeWidth={2.5} />}
                            {(rank === 2 || rank === 3) && <Medal size={14} aria-hidden strokeWidth={2.5} />}
                            {rank}위{(rt?.total ?? 0) > 0 && <span className="opacity-60"> · {rt!.total}명</span>}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })()}
      </>
    )
  }

  return (
    <>
    <div className={`fixed inset-0 z-50 flex items-center justify-center sm:p-16px${fromOrigin ? '' : ' mm-fade-in'}`}
      ref={trapRef}
      onClick={e => { if (e.target === e.currentTarget) requestClose() }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-modal-name"
    >
      <div className={`absolute inset-0 bg-black/75 will-change-[opacity]${fromOrigin ? ' mm-fade-in' : ''}`} onClick={requestClose} />

      <div
        ref={modalScrollRef}
        className={`relative border-0 sm:border rounded-none w-full max-w-lg sm:max-w-xl h-[100dvh] ${gated ? 'sm:h-auto' : 'sm:h-[90vh]'} sm:max-h-[90vh] overflow-y-auto z-10${fromOrigin ? '' : ' mm-sheet-in'}`}
        style={{
          background: 'var(--mm-panel)',
          borderColor: 'var(--mm-rule)',
          boxShadow: 'var(--mm-shadow-lg)',
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: dragY === 0 ? 'transform 200ms ease-out' : 'none',
        }}>
        {/* Sticky top action bar — 편집/닫기 + 스와이프 다운 드래그 핸들 */}
        {/* touch 이벤트를 이 영역에만 붙여 하위 스크롤과 충돌 회피 */}
        <div
          ref={actionBarRef}
          className="sticky top-0 z-20 px-16px pt-safe-or-2 pb-8px flex items-center gap-8px touch-pan-y"
          style={{
            background: 'var(--mm-panel)',
            borderBottom: '1px solid var(--mm-rule)',
          }}
          {...swipeHandlers}
        >
          {/* 스와이프 드래그 핸들 인디케이터 (모바일에서만) */}
          <div
            className="absolute top-1 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full sm:hidden"
            style={{ background: 'var(--mm-rule)' }}
            aria-hidden
          />

          {/* Sticky mini header — hero 가 뷰포트 밖으로 나가면 선수 identity 표시 */}
          <div
            className={`flex items-center gap-2 flex-1 min-w-0 transition-all duration-200 ${
              heroOutOfView ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-2 pointer-events-none'
            }`}
            aria-hidden={!heroOutOfView}
          >
            {/* (2026-12-10 운영진) 스크롤하면 이름만 남았다 → 사진 · 이름 · 포지션 · 소속 */}
            <span className="relative w-9 h-9 shrink-0 rounded-full overflow-hidden flex items-center justify-center" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }} aria-hidden>
              {photoUrl
                ? <Image src={photoUrl} alt="" fill sizes="36px" className="object-cover object-top" />
                : <span className="font-jersey text-sm font-black" style={{ color: 'var(--mm-ink)' }}>{Array.from(displayName.trim())[0] ?? ''}</span>}
            </span>
            <span className="min-w-0 flex flex-col leading-tight">
              <span className="flex items-center gap-8px min-w-0">
                <span className="font-jersey text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{displayName}</span>
                {positionGroupName && <span className="inline-block px-1.5 py-0.5 text-xs font-black leading-none font-sans rounded-sm whitespace-nowrap" style={MM_POSITION_STYLE}>{positionGroupName}</span>}
              </span>
              {!gated && meta.current_team && (
                <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
                  {meta.current_team.team_name ?? '소속 팀 없음'}{!meta.current_team.is_regular && ' · 비정규'}
                </span>
              )}
            </span>
          </div>

          {/* 우측 액션 (기본 상태에서는 flex-1 로 밀림) */}
          <div className={`flex items-center gap-4px shrink-0 ${heroOutOfView ? '' : 'ml-auto'}`}>
          {isEditMode && (
            // 편집 = 작은 색 채운 칩(2026-12-10 운영진 — 테두리가 바깥으로 삐져 보였다). 누르는 자리는 44 그대로, 보이는 칩만 작게. 켜지면 노란 칩
            <button
              onClick={() => setShowEditPanel(v => !v)}
              aria-label={showEditPanel ? '편집 닫기' : '선수 정보 편집'}
              aria-pressed={showEditPanel}
              data-no-press
              className="group cursor-pointer inline-flex items-center justify-center min-h-11 min-w-11 outline-none focus-visible:outline-none"
            >
              <span
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors duration-200 group-hover:brightness-95 group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-[color:var(--mm-yellow-strong)]"
                style={showEditPanel
                  ? { background: 'var(--mm-yellow)', color: 'var(--mm-ink)' }
                  : { background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)' }}
              >
                <Pencil size={13} aria-hidden />
                편집
              </span>
            </button>
          )}
          <button
            onClick={requestClose}
            aria-label="닫기"
            className="rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors duration-200 inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1 hover:bg-[color:var(--mm-panel-alt)]"
            style={{ color: 'var(--mm-muted)' }}
          >
            <X size={20} />
          </button>
          </div>
        </div>

        {/* Hero header — 큰 아바타 + 이름 (프로 선수 프로필 스타일) */}
        <div
          ref={heroRef}
          className="relative overflow-hidden"
          style={{
            // (2026-10-26) 폰 첫 화면에 숫자가 보이도록 위아래를 줄였다(종전 16·20px)
            padding: 'clamp(12px, 3vw, 24px) clamp(16px, 4vw, 24px) clamp(12px, 3vw, 28px)',
            borderBottom: '1px solid var(--mm-rule)',
          }}
        >
          {/* 저지 워터마크 등번호 — 배경에 크게 */}
          {player?.number != null && (
            <div
              aria-hidden
              className="absolute -right-2 sm:right-2 top-1 pointer-events-none select-none font-jersey font-black leading-none tracking-tighter"
              style={{ fontSize: 'clamp(96px, 30vw, 200px)', color: 'var(--mm-yellow-soft)' }}
            >
              {player.number}
            </div>
          )}
          <div className="relative flex items-start gap-16px sm:gap-24px">
            {/* 아바타 (편집모드 = 호버 오버레이 업로드 · 뷰모드 = 클릭 시 라이트박스 확대) */}
            {/* 크기: 폰 96px(종전 160px — 첫 화면에 숫자가 안 보였다) · 640px 이상 192px */}
            <div className="relative shrink-0 group/avatar">
              <div
                ref={avatarRef}
                className={`relative w-24 sm:w-48 rounded-none overflow-hidden flex items-center justify-center ${!isEditMode && photoUrl ? `cursor-zoom-in hover:brightness-105 transition-all duration-200` : ''}`}
                style={{
                  aspectRatio: '4/5',
                  background: 'var(--mm-panel-alt)',
                  border: '2px solid var(--mm-black)',
                  // (2026-12-10) 그림자 없음 — 우드톤 --mm-shadow-md 가 「아래 4px 갈색 띠」라 사진 밑에 갈색 선으로 보였다
                }}
                onClick={() => {
                  // 뷰 모드에서 사진 있을 때만 라이트박스 오픈
                  if (!isEditMode && photoUrl) setPhotoLightboxOpen(true)
                }}
                role={!isEditMode && photoUrl ? 'button' : undefined}
                tabIndex={!isEditMode && photoUrl ? 0 : undefined}
                onKeyDown={e => {
                  if (!isEditMode && photoUrl && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault()
                    setPhotoLightboxOpen(true)
                  }
                }}
                title={!isEditMode && photoUrl ? '클릭해서 크게 보기' : undefined}
              >
                {/* 날아온 얼굴을 큰 사진이 올 때까지 깔아 둔다 — 빈 칸이 번쩍이지 않게 */}
                {origin?.photo && (!player || photoUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={origin.photo} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover object-top" />
                )}
                {photoUrl ? (
                  // next/image · 모달은 열림 즉시 표시 → priority (모달 자체가 클릭 후 마운트라 초기 렌더 blocker 아님)
                  // sizes = 클램프 안된 고정 폭(w-40 sm:w-48) 근사
                  <Image
                    src={photoUrl}
                    alt={player?.name ?? ''}
                    fill
                    sizes="(max-width: 640px) 96px, 192px"
                    priority
                    className="object-cover object-top"
                  />
                ) : origin?.photo && !player ? null : (
                  // 사진이 없으면 이름 첫 글자 하나 (종전 뒤 두 글자는 폰 96px 칸에서 넘쳤다)
                  <span className="font-jersey text-4xl sm:text-6xl font-black leading-none text-center" style={{ color: 'var(--mm-ink)' }} aria-hidden>
                    {Array.from(displayName.trim())[0] ?? ''}
                  </span>
                )}
              </div>
              {/* 편집 모드 — 아바타 호버 시 사진 업로드 오버레이 */}
              {isEditMode && (
                <label
                  className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/avatar:opacity-100 cursor-pointer transition-opacity duration-200"
                  style={{ background: 'rgba(0,0,0,0.60)' }}
                >
                  {uploadingPhoto
                    ? <Loader2 size={20} className="animate-spin text-white" />
                    : <span className="text-white text-xs font-bold text-center px-8px inline-flex items-center gap-4px"><Camera size={14} aria-hidden /> 사진</span>}
                  <input type="file" accept="image/*" className="hidden"
                    disabled={uploadingPhoto}
                    onChange={async e => {
                      const file = e.target.files?.[0]
                      if (!file || !leagueHeaders) return
                      setUploadingPhoto(true)
                      try {
                        // Vercel 서버리스 413 방지 — 800x600 리사이즈 + JPEG 재인코딩
                        const compressed = await compressImage(file, 600, 800, 0.82)
                        const fd = new FormData()
                        fd.append('file', compressed)
                        const res = await fetch(`/api/leagues/${leagueId}/players/${playerId}/photo`, {
                          method: 'POST', body: fd,
                        })
                        if (res.ok) {
                          const d = await res.json()
                          setPhotoUrl(d.url)
                          // 새 원본 업로드 = original_photo_url 도 갱신됨 (서버에서)
                          toast.success('사진 저장됨')
                          onSaved?.()
                        } else {
                          const err = await res.json().catch(() => ({}))
                          toast.error(`업로드 실패: ${err.error ?? res.status}`)
                        }
                      } catch (ex) {
                        const msg = ex instanceof Error ? ex.message : String(ex)
                        toast.error(`업로드 실패: ${msg}`)
                      } finally { setUploadingPhoto(false) }
                    }}
                  />
                </label>
              )}
            </div>

            {/* 이름 + 정보 (아바타 크기와 비례해 확대) — hero stagger reveal */}
            <div className="relative flex-1 min-w-0 pt-4px sm:pt-16px">
              {/* 현 소속팀 (2026-10-16) — 카드 머리에서 가장 먼저. 상세가 오기 전엔 자리만 잡아 둔다 */}
              {gated ? null : meta.current_team === undefined && loading ? (
                <div className="h-6 w-28 mb-8px rounded-sm mm-shimmer" aria-hidden />
              ) : meta.current_team ? (
                <PlayerTeamLine team={meta.current_team} className="mb-8px" />
              ) : null}
              {player?.number != null && (
                <div
                  className="text-sm sm:text-base font-mono mb-4px leading-none"
                  style={{ color: 'var(--mm-muted)' }}
                >
                  #{player.number}
                </div>
              )}
              <h1
                id="player-modal-name"
                className="font-jersey text-3xl sm:text-5xl font-black leading-[0.95] tracking-tight mb-8px sm:mb-16px break-words"
                style={{ color: 'var(--mm-ink)' }}
              >
                {displayName}
                {/* 이름 옆 = 포지션(2026-12-03 운영진 — 「나」 표시 자리) */}
                {positionGroupName && <span className="ml-8px align-middle inline-block px-8px py-4px text-sm font-black leading-none font-sans rounded-sm whitespace-nowrap" style={MM_POSITION_STYLE}>{positionGroupName}</span>}
              </h1>
              <div
                className="flex items-center gap-8px flex-wrap"
              >
                {player?.plus_one && (
                  <span
                    className="text-sm font-black px-8px py-4px rounded-sm"
                    style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)' }}
                  >+1</span>
                )}
                {orgSlug && (
                  <Link
                    href={`/league/${orgSlug}/${leagueId}/highlights?player=${encodeURIComponent(playerId)}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 text-sm font-bold px-3.5 py-1 rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                    style={{ background: 'var(--mm-black)', color: 'var(--mm-yellow)', border: '1px solid var(--mm-black)' }}
                    aria-label={`${displayName} 하이라이트 보기`}
                  >
                    <Film size={16} aria-hidden /> 하이라이트 보기
                  </Link>
                )}
                {/* 「AI 막는 법」 단추는 2026-12-13 운영진이 뺐다 — 되살리지 말 것 */}
                {/* 「나와 비교」 단추는 2026-11-15 뺐다 — 선수 비교는 11-02 운영진 결정으로 없앤 기능 */}
                {/* 베스트샷·인증 표시는 2026-12-03 운영진이 뺐다 — 베스트샷은 하이라이트 탭에서 본다 */}
              </div>
            </div>
          </div>
          {/* 분기별 소속·수상 줄은 뺐다(2026-12-26 운영진) — 소속 = 아래 분기 칸 작은 글씨, 수상 = 「수상」 탭 */}
          {/* 마지막 출전일 + 그 뒤 결장 경기일 (2026-10-14) — **최근 28일 안에 출전이 없을 때만** 보인다(2026-10-16).
              최근에 나온 사람에게는 의미 없는 줄이라 뺐다. detail 이 없으면(비회원 게이트·로딩) 그리지 않는다. */}
          {meta.last_played !== undefined && shouldShowLastPlayed(meta.last_played) && (
            <LastPlayedLine lastPlayed={meta.last_played} className="relative mt-8px" />
          )}
        </div>

        {showEditPanel && isEditMode && (() => {
          // 포지션 단일 선택 — 가드(G)·포워드(F)·센터(C). 옛 5코드로 저장된 값도 그룹으로 읽어 선택 상태를 보인다.
          //   같은 버튼을 다시 누르면 선택 해제(포지션 없음).
          const selectedGroup = positionGroupOf(editForm.position)
          const pickPosition = (code: PositionGroupCode) => {
            setEditForm(f => ({ ...f, position: selectedGroup === code ? '' : code }))
          }
          const nameId = `player-edit-name-${playerId}`
          const positionId = `player-edit-position-${playerId}`
          return (
          <div
            className="px-16px py-16px space-y-16px"
            style={{ borderBottom: '1px solid var(--mm-rule)', background: 'var(--mm-panel-alt)' }}
          >
            <p className="text-xs font-black uppercase tracking-[0.20em]" style={{ color: 'var(--mm-yellow-strong)' }}>선수 정보 수정</p>
            <p className="text-xs -mt-1" style={{ color: 'var(--mm-muted)' }}>프로필 사진은 위 아바타에 마우스를 올려 업로드하세요.</p>

            <div className="grid grid-cols-1 gap-8px">
              <div>
                <label htmlFor={nameId} className="text-xs block mb-4px font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--mm-muted)' }}>이름</label>
                <input
                  id={nameId}
                  value={editForm.name}
                  onChange={e => setEditForm(f => ({...f, name: e.target.value}))}
                  className="w-full rounded-sm px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1"
                  style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)' }}
                />
              </div>
              <div>
                <label htmlFor={`${nameId}-h`} className="text-xs block mb-4px font-bold" style={{ color: 'var(--mm-muted)' }}>키 (cm)</label>
                <input
                  id={`${nameId}-h`}
                  type="number" inputMode="numeric" min={120} max={230} placeholder="예: 178"
                  value={editForm.height}
                  onChange={e => setEditForm(f => ({...f, height: e.target.value}))}
                  className="w-full rounded-sm px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1"
                  style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)' }}
                />
              </div>
              <div>
                <label id={positionId} className="text-xs block mb-4px font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--mm-muted)' }}>포지션</label>
                <div role="group" aria-labelledby={positionId} className="mm-seg gap-8px">
                  {POSITION_GROUPS.map(({ code, label }) => {
                    const active = selectedGroup === code
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={active}
                        onClick={() => pickPosition(code)}
                        className="px-3 py-1.5 rounded-[var(--mm-radius-ctl)] text-xs font-bold border transition-colors duration-200 cursor-pointer min-h-11 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1"
                        style={active
                          ? { background: 'var(--mm-yellow)', borderColor: 'var(--mm-black)', color: 'var(--mm-black)' }
                          : { background: 'var(--mm-panel)', borderColor: 'var(--mm-rule)', color: 'var(--mm-ink-soft)' }
                        }
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div>
                <button onClick={async () => {
                  if (!leagueHeaders) return
                  // 머리 정보를 아직 못 받았거나 이름이 비면 저장하지 않는다 — 빈 이름으로 덮어쓰는 사고 방지(2026-10-26 리뷰)
                  if (!player || !editForm.name.trim()) { toast.error('이름을 확인해 주세요'); return }
                  setSavingEdit(true)
                  const res = await fetch(`/api/leagues/${leagueId}/players?playerId=${playerId}`, {
                    method: 'PATCH', headers: {...leagueHeaders, 'Content-Type': 'application/json'},
                    body: JSON.stringify({ name: editForm.name, position: positionGroupOf(editForm.position) ?? null, height_cm: editForm.height || null }),
                  })
                  setSavingEdit(false)
                  if (!res.ok) {
                    const err = await res.json().catch(() => ({ error: '저장 실패' }))
                    toast.error(err.error || '저장 실패')
                    return
                  }
                  // 머리의 이름·포지션도 바로 바뀌게 — 명단을 다시 받기 전까지 화면이 옛 값으로 남지 않도록
                  setPlayer(p => p ? { ...p, name: editForm.name, position: positionGroupOf(editForm.position) ?? null, height_cm: editForm.height ? Math.round(Number(editForm.height)) : null } : p)
                  onSaved?.(); setShowEditPanel(false)
                }} disabled={savingEdit}
                  className="w-full py-2 rounded-[var(--mm-radius-ctl)] text-xs font-black uppercase tracking-[0.16em] cursor-pointer min-h-11 whitespace-nowrap transition-colors duration-200 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)' }}
                >
                  {savingEdit ? '저장 중...' : '저장'}
                </button>
              </div>
            </div>
            {/* Plus_one toggle */}
            <div
              className="flex items-center justify-between py-8px px-16px rounded-sm"
              style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)' }}
            >
              <span className="text-xs" style={{ color: 'var(--mm-ink-soft)' }}>+1 플러스원 선수</span>
              <button
                onClick={async () => {
                  if (!leagueHeaders || !player) return
                  setTogglingP1(true)
                  const newVal = !player.plus_one
                  const res = await fetch(`/api/leagues/${leagueId}/players?playerId=${playerId}`, {
                    method: 'PATCH', headers: {...leagueHeaders, 'Content-Type': 'application/json'},
                    body: JSON.stringify({ plus_one: newVal }),
                  }).catch(() => null)
                  setTogglingP1(false)
                  if (!res?.ok) { toast.error('+1 변경 실패'); return }
                  // 머리 배지·버튼도 바로 바뀌게(종전엔 다시 열 때까지 옛 값이었다)
                  setPlayer(p => p ? { ...p, plus_one: newVal } : p)
                  onSaved?.()
                }}
                disabled={togglingP1}
                aria-pressed={player?.plus_one ?? false}
                className="px-3 py-1 rounded-[var(--mm-radius-ctl)] text-xs font-bold cursor-pointer min-h-11 whitespace-nowrap transition-colors duration-200 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1"
                style={player?.plus_one
                  ? { background: 'var(--mm-yellow)', borderColor: 'var(--mm-black)', border: '1px solid var(--mm-black)', color: 'var(--mm-black)' }
                  : { background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }
                }
              >
                {player?.plus_one ? '+1 ON' : '+1 OFF'}
              </button>
            </div>
            {/* Delete — 지울 곳(onDeleted)을 넘긴 화면(팀 명단 편집기)에서만. 전역 카드에서는 포지션·이름 수정만 (2026-10-17) */}
            {!onDeleted ? null : !confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                className="w-full py-2 rounded-[var(--mm-radius-ctl)] text-xs font-bold uppercase tracking-[0.14em] cursor-pointer min-h-11 whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-live)] focus-visible:ring-offset-1"
                style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', color: 'var(--mm-live)' }}
              >
                선수 삭제
              </button>
            ) : (
              <div className="flex gap-8px">
                <button onClick={async () => {
                  if (!leagueHeaders) return
                  setDeleting(true)
                  await fetch(`/api/leagues/${leagueId}/players?playerId=${playerId}`, { method: 'DELETE', headers: leagueHeaders })
                  setDeleting(false); onDeleted?.(); onClose()
                }} disabled={deleting}
                  className="flex-1 py-2 rounded-[var(--mm-radius-ctl)] text-xs font-black uppercase tracking-[0.14em] text-[color:var(--mm-ink)] cursor-pointer min-h-11 whitespace-nowrap transition-colors duration-200 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-live)] focus-visible:ring-offset-1"
                  style={{ background: 'var(--mm-live-bg)', border: '1px solid var(--mm-black)' }}
                >
                  {deleting ? '삭제 중...' : '삭제 확인'}
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="flex-1 py-2 rounded-[var(--mm-radius-ctl)] text-xs font-bold cursor-pointer min-h-11 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1"
                  style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)' }}
                >취소</button>
              </div>
            )}
          </div>
          )
        })()}

        <div className="h-px w-full" style={{ background: 'var(--mm-yellow)' }} />

        {loading ? (
          <DetailSkeleton />
        ) : gated ? (
          /* 스탯 게이팅 — 프로필(이름·사진)은 공개, 상세 스탯은 승인 회원 전용 */
          <div className="flex flex-col items-center text-center px-24px py-12">
            <span
              className="inline-flex items-center justify-center w-12 h-12 rounded-full mb-16px"
              style={{ background: 'var(--mm-yellow-soft)', border: '1px solid var(--mm-rule)' }}
              aria-hidden
            >
              <Lock size={20} style={{ color: 'var(--mm-ink)' }} />
            </span>
            <p className="font-bold text-lg" style={{ color: 'var(--mm-ink)' }}>
              상세 스탯은 회원 전용
            </p>
            <p className="text-sm mt-8px leading-relaxed max-w-xs break-keep" style={{ color: 'var(--mm-muted)' }}>
              선수별 시즌 기록·차트는 승인 회원 전용.
            </p>
            <button
              type="button"
              onClick={() => { onClose(); window.dispatchEvent(new CustomEvent('mm-open-login')) }}
              className="mm-press mt-16px inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[var(--mm-radius-ctl)] font-bold text-sm cursor-pointer transition-all duration-200 hover:brightness-95 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] min-h-11"
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)' }}
            >
              <LogIn size={16} aria-hidden />
              로그인 · 가입 요청
            </button>
          </div>
        ) : (
          <div className="space-y-0">
            {/* 분기 필터 — 모든 탭에 공통 적용되므로 탭 바깥으로 분리. 분기 목록은 레이아웃이 받아 둔 것(컨텍스트) */}
            {quarters.length > 0 && (
            <div className="px-16px sm:px-24px py-8px" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
                {/* 한 줄(2026-12-03 운영진) — 시즌 고르기 먼저, 그 시즌의 전체·분기 칩 */}
                {/* 기간(2026-12-08 운영진 「드롭다운 지양 · 같은 기능은 같은 모양」) — 시즌이 둘 이상이면 시즌 판 먼저,
                    분기는 리더보드·팀 탭과 같은 맞붙은 판(QuarterChips). 시즌 하나면 시즌 고르기를 그리지 않는다. */}
                <div className="space-y-8px" role="group" aria-label="기간">
                  {seasonYears.length > 1 && (
                    <SegBoard ariaLabel="시즌" full value={season == null ? 'all' : String(season)}
                      items={[...seasonYears.map(y => ({ key: String(y), label: `${y} 시즌` })), { key: 'all', label: '통산' }]}
                      onChange={k => { setSeason(k === 'all' ? null : Number(k)); setSelectedQuarterId(null) }} />
                  )}
                  {seasonYear != null && (
                    <QuarterChips allLabel="전체" value={selectedQuarterId ?? 'all'}
                      onChange={v => setSelectedQuarterId(v === 'all' ? null : v)}
                      quarters={seasonQuarters.filter(q => q.year === seasonYear).sort((x, y) => x.quarter - y.quarter)
                        .map(q => ({ id: q.id, label: `${q.quarter}Q`, isCurrent: currentQuarter?.id === q.id, sub: quarterTeam(q.id) }))} />
                  )}
                </div>
            </div>
            )}

            {/* 미니 탭 — 요약 / 기록 / 플레이스타일 / 커리어 하이 */}
            <PlayerMiniTabs active={shownTab} onChange={changeTab} available={availableTabs} topOffset={actionBarH} />

            {/* 고른 기간을 받는 중이거나 실패 — 모든 탭 공통(요약은 아래 자기 자리에서 같은 처리) */}
            {shownTab !== 'summary' && shownTab !== 'awards' && !activeDetail && (quarterLoading ? (
              <div className="flex justify-center py-24px"><BasketballLoader size={20} /></div>
            ) : quarterFailed ? (
              <DetailRetry onRetry={retryDetail} />
            ) : null)}

            {/* ── 요약 (2026-10-26) ─────────────────────────────
                폰 첫 화면에 숫자가 보이도록: 지난 경기일 한 줄 → 하루 평균 6칸·순위 → 요즘 흐름 문장 → 슛 성공률.
                레이더·세부 능력치·승패·팀 득점 기여·누적·통산은 아래 「더 보기」로 접었다(지운 것은 없다). */}
            {shownTab === 'summary' && (quarterLoading ? (
              <div className="flex justify-center py-24px"><BasketballLoader size={20} /></div>
            ) : quarterFailed ? (
              <DetailRetry onRetry={retryDetail} />
            ) : viewDetail?.player_stats ? (
              <div className="px-16px sm:px-24px py-16px sm:py-16px">
                {viewDetail.form?.last && !periodEnded && (
                  // 지난 경기일 — 가장 최근 기록 보기용이라 끝난 분기·지난 시즌을 고르면 숨긴다(2026-12-06 운영진) = 득점·리바·어시 세 칸, 누르면 그날 박스스코어(2026-12-04 운영진 — 스틸·블록은 뺐다)
                  <Link href={`/league/${orgSlug}/${leagueId}/boxscore/${viewDetail.form.last.date}?me=1`} onClick={onClose}
                    className="block mb-16px rounded-[var(--mm-radius-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                    aria-label="지난 경기일 박스스코어 보기">
                    <PlayerLastDayCard form={viewDetail.form} record={lastLog?.date === viewDetail.form.last.date ? lastLog.record : null} />
                  </Link>
                )}
                {/* 레이더 + 나의 강점 한 묶음(2026-12-03 운영진 — 알약 줄을 따로 두지 않는다) */}
                {(() => {
                  const strengths = pickStrengths(viewDetail.percentile_bars, viewDetail.rankings)
                  if (!viewDetail.hex_radar && strengths.length === 0) return null
                  return (
                    <div className="mb-16px">
                      {viewDetail.hex_radar && <PlayerHexRadar data={viewDetail.hex_radar} accent={{ stroke: accent.stroke, fillA: accent.fillA, fillB: accent.fillB }} />}
                      {strengths.length > 0 && (
                        <div className="mt-8px flex flex-wrap items-center justify-center gap-8px" aria-label="나의 강점">
                          <span className="inline-flex items-center gap-4px text-xs font-black whitespace-nowrap" style={{ color: 'var(--mm-yellow-strong)' }}><Sparkles size={13} aria-hidden />강점</span>
                          {[...new Set(strengths.map(st => STRENGTH_TAG[st.key] ?? st.label))].map(tag => (
                            <span key={tag} className="px-8px py-4px text-sm font-black whitespace-nowrap" style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 999 }}>{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })()}


                {/* 하루 평균 — 득점·리바·어시 크게 + 누적 작게 · 스틸·블록·턴오버는 작은 한 줄(2026-12-04 운영진).
                    [기록|슛]·[평균|누적] 스위치는 없앴다 — 슛 성공률은 플레이스타일 탭, 누적은 칸 아래 작게. 남은 스위치는 순위 범위 하나 */}
                {(() => {
                  const ps = viewDetail.player_stats!
                  const total = rk?.total ?? 0
                  const big = [
                    { label: '득점', value: ps.ppg, sum: ps.pts, rank: rk?.ppg ?? 0 },
                    { label: '리바운드', value: ps.rpg, sum: ps.reb, rank: rk?.rpg ?? 0 },
                    { label: '어시스트', value: ps.apg, sum: ps.ast, rank: rk?.apg ?? 0 },
                  ]
                  const small = [
                    { label: '스틸', value: ps.spg, sum: ps.stl, rank: rk?.spg ?? 0 },
                    { label: '블록', value: ps.bpg, sum: ps.blk, rank: rk?.bpg ?? 0 },
                    { label: '턴오버', value: ps.topg, sum: ps.tov, rank: rk?.topg ?? 0 },
                  ]
                  return (
                    <>
                      {/* 출석률 | 승률 두 칸(2026-12-06 운영진 — 「얼마나 나왔고, 나오면 이겼나」 한 묶음).
                          하루 평균 칸과 같은 모양 · 같은 강조(1위 노란 칸+왕관 · 2~3위 메달). 한 줄 요약 글은 없앴다 */}
                      {(() => {
                        const den = ps.att_rounds ?? 0
                        const wl = viewDetail.win_loss
                        const hasWl = !!wl && wl.wins + wl.losses + (wl.draws ?? 0) > 0
                        const cells: { label: string; value: number; decimals: number; rank: number; total: number; sub: React.ReactNode }[] = []
                        if (den > 0) cells.push({
                          label: '출석률', value: Math.round(Math.min(1, ps.gp / den) * 100), decimals: 0,
                          rank: rk?.att?.rank ?? 0, total: rk?.att?.total ?? 0, sub: <>{ps.gp} / {den}일 출전</>,
                        })
                        if (hasWl) cells.push({
                          label: '승률', value: wl!.win_rate, decimals: Number.isInteger(wl!.win_rate) ? 0 : 1,
                          rank: rk?.win_rate_rank ?? 0, total: rk?.win_rate_total ?? 0,
                          sub: <>{wl!.wins}승 {wl!.losses}패{(wl!.draws ?? 0) > 0 && <> {wl!.draws}무</>}</>,
                        })
                        if (cells.length === 0) return null
                        return (
                          <div className={`mb-16px grid gap-8px ${cells.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                            {cells.map(c => {
                              const champ = c.rank === 1
                              const soft = champ ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)'
                              return (
                                <div key={c.label} className="rounded-sm px-8px py-8px text-center"
                                  style={champ
                                    ? { background: 'var(--mm-yellow)', border: '1px solid var(--mm-black)', color: 'var(--mm-black)' }
                                    : { background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
                                  <p className="text-xs font-bold mb-4px whitespace-nowrap" style={{ color: soft }}>{c.label}</p>
                                  <p className="font-jersey font-black leading-none tabular-nums text-4xl sm:text-5xl whitespace-nowrap" style={{ color: champ ? 'var(--mm-black)' : 'var(--mm-ink)' }}>
                                    <CountUp value={c.value} decimals={c.decimals} />%
                                  </p>
                                  {c.rank > 0 && (
                                    <p className="text-xs font-black mt-8px flex items-center justify-center gap-4px whitespace-nowrap tabular-nums"
                                      style={{ color: champ ? 'var(--mm-black)' : c.rank <= 3 ? 'var(--mm-yellow-strong)' : 'var(--mm-muted)' }}>
                                      {champ && <Crown size={14} aria-hidden strokeWidth={2.5} />}
                                      {(c.rank === 2 || c.rank === 3) && <Medal size={14} aria-hidden strokeWidth={2.5} />}
                                      {c.rank}위{c.total > 0 && <span className="opacity-60"> · {c.total}명</span>}
                                    </p>
                                  )}
                                  <p className="text-xs font-bold mt-4px whitespace-nowrap tabular-nums" style={{ color: soft }}>{c.sub}</p>
                                </div>
                              )
                            })}
                          </div>
                        )
                      })()}
                      <p className="text-xs font-bold mb-4px" style={{ color: 'var(--mm-muted)' }}>하루 평균</p>
                      {/* 칸 하나 = 이름 · 숫자 · 순위(아랫줄) · 누적. 1위 = 노란 칸 + 왕관 · 2~3위 = 메달 + 진한 노랑 글씨.
                          (2026-12-06 운영진) 스틸·블록·턴오버도 같은 모양 — 숫자 옆에 붙던 순위가 덜 읽혔다. 숫자만 한 단계 작게 */}
                      {[big, small].map((row, ri) => (
                        <div key={ri} className={`grid grid-cols-3 gap-8px ${ri ? 'mt-8px' : ''}`}>
                          {row.map(({ label, value, sum, rank }) => {
                            const isChamp = rank === 1
                            return (
                              <div key={label} className={`rounded-sm px-8px text-center ${ri ? 'py-8px' : 'py-8px'}`}
                                style={isChamp
                                  ? { background: 'var(--mm-yellow)', border: '1px solid var(--mm-black)', color: 'var(--mm-black)' }
                                  : { background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
                                <p className="text-xs font-bold mb-4px whitespace-nowrap" style={{ color: isChamp ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)' }}>{label}</p>
                                <p className={`font-jersey font-black leading-none tabular-nums ${ri ? 'text-2xl sm:text-3xl' : 'text-4xl sm:text-5xl'}`} style={{ color: isChamp ? 'var(--mm-black)' : 'var(--mm-ink)' }}>
                                  {ri ? value.toFixed(1) : <CountUp value={value} decimals={1} />}
                                </p>
                                {rank > 0 && (
                                  <p className="text-xs font-black mt-8px flex items-center justify-center gap-4px whitespace-nowrap tabular-nums"
                                    style={{ color: isChamp ? 'var(--mm-black)' : rank <= 3 ? 'var(--mm-yellow-strong)' : 'var(--mm-muted)' }}>
                                    {isChamp && <Crown size={14} aria-hidden strokeWidth={2.5} />}
                                    {(rank === 2 || rank === 3) && <Medal size={14} aria-hidden strokeWidth={2.5} />}
                                    {rank}위{total > 0 && <span className="opacity-60"> · {total}명</span>}
                                  </p>
                                )}
                                <p className="text-xs font-bold mt-4px whitespace-nowrap tabular-nums" style={{ color: isChamp ? 'color-mix(in srgb, var(--mm-black) 72%, transparent)' : 'var(--mm-muted)' }}>누적 {sum}</p>
                              </div>
                            )
                          })}
                        </div>
                      ))}
                    </>
                  )
                })()}

                {/* 순위가 비어 있는 이유를 숫자로 — 자격은 리그 공통 규칙 하나(eligibility.ts leagueMinRounds) */}
                {(() => {
                  const gp = viewDetail.player_stats.gp
                  if (!rk?.min_rounds || gp <= 0 || gp >= rk.min_rounds) return null
                  return (
                    <p className="text-xs font-bold mt-8px break-keep" style={{ color: 'var(--mm-muted)' }}>
                      순위는 {periodLabel} {rk.min_rounds}일 이상 출전하면 보여요
                    </p>
                  )
                })()}

                {/* 소식 — 요즘 흐름 · 더블더블 · 진행 중 연속 기록 중 눈에 띄는 것 두 개까지(2026-12-04 운영진) */}
                {(() => {
                  const ps = viewDetail.player_stats!
                  const news: { key: string; node: React.ReactNode }[] = []
                  if (!selectedQuarterId && meta.active_streaks?.length) {
                    const c = meta.active_streaks[0]
                    news.push({ key: 'streak', node: <>{c.label} <b className="tabular-nums" style={{ color: 'var(--mm-yellow-strong)' }}>{c.count}{c.unit}</b> 진행 중</> })
                  }
                  const dd = ps.dd2 ?? 0, td = ps.td3 ?? 0
                  if (dd + td > 0) news.push({ key: 'dd', node: <>{td > 0 && <><b style={{ color: 'var(--mm-yellow-strong)' }}>트리플더블 {td}회</b>{dd > 0 && ' · '}</>}{dd > 0 && <>더블더블 <b className="tabular-nums">{dd}회</b></>}</> })
                  if (news.length === 0) return null
                  return (
                    <ul className="mt-16px space-y-4px" aria-label="소식">
                      {news.slice(0, 2).map(n => (
                        <li key={n.key} className="flex items-start gap-8px text-sm font-bold break-keep" style={{ color: 'var(--mm-ink)' }}>
                          <Flame size={15} strokeWidth={2.5} aria-hidden className="shrink-0 mt-4px" style={{ color: 'var(--mm-yellow-strong)' }} />
                          <span>{n.node}</span>
                        </li>
                      ))}
                    </ul>
                  )
                })()}

                {/* 상대팀별 전적(2026-12-13 운영진 — 일별에서 요약으로 · 가로로 넘김) */}
                <VsTeamsStrip vs={viewDetail.vs_teams} />
              </div>
            ) : (
              <div
                className="px-16px py-24px text-center text-sm"
                style={{ color: 'var(--mm-muted)' }}
              >{selectedQuarterId ? '이 분기에는 아직 기록이 없어요' : '아직 기록된 스탯이 없습니다'}</div>
            ))}

            {/* ── 플레이스타일 (2026-10-26) ── 한눈에 태그 → 공격(아래 기존 블록) → 수비·리바운드 → 닮은 NBA 선수 */}
            {/* 슛 기록이 없을 때만 한눈에 세 칸을 따로 — 있으면 아래 공격 칸 네 칸에 합쳤다(2026-12-04 운영진) */}
            {shownTab === 'style' && viewDetail?.play_style && !((viewDetail.shot_breakdown?.total_fga ?? 0) > 0) && (
              <div className="px-16px pt-16px"><PlayStyleTags style={viewDetail.play_style} /></div>
            )}
            {/* ── 공격 ─────────────────────────── */}
            {/* 시도 비중(얼마나 자주 쏘는가) 과 성공률(그중 얼마나 넣는가) 을 별도 컬럼으로 분리.
                이전엔 두 수치가 한 줄에 섞여 있어 혼동을 유발했다 (2026-08-03 개편). */}
            {shownTab === 'style' && viewDetail?.shot_breakdown && viewDetail.shot_breakdown.total_fga > 0 && (
              <div className="px-16px py-16px">
                <div className="flex items-center justify-between mb-16px">
                  <p className="font-jersey text-xs font-bold" style={{ color: 'var(--mm-yellow-strong)' }}>공격</p>
                </div>
                {(() => {
                  const sb = viewDetail.shot_breakdown
                  // mm-brand: 존별 색은 데이터 구분 목적이라 정보시각화 관례 유지 (spec 5 data emphasis)
                  // 토큰화(2026-10-12): 골밑 검정(#0A0A0A)은 다크 패널에서 사라졌다 → --mm-ink 로 테마 반전.
                  // 미들은 노랑 계열 두 단계가 다크에서 거의 같아져 다계열 팔레트(--mm-series-2)로 갈랐다.
                  // 시도 비중이 높은 순 = 이 선수가 실제로 자주 쓰는 공격 옵션 순서
                  // zone 키를 같이 들고 다녀야 존별 평균과 비교할 수 있다 — 라벨만으로는 판정 불가
                  const rawZones = [
                    { label: '골밑',   zone: 'post'  as const, color: 'var(--mm-ink)', data: sb.post  },
                    { label: '레이업', zone: 'layup' as const, color: 'var(--mm-yellow)', data: sb.layup },
                    { label: '미들슛', zone: 'mid'   as const, color: 'var(--mm-series-2)', data: sb.mid   },
                    { label: '3점슛',  zone: 'three' as const, color: 'var(--mm-muted)', data: sb.three },
                  ]
                    .filter(z => z.data.a > 0)
                    .sort((a, b) => b.data.dist - a.data.dist)

                  // 도넛 데이터 — 비중 0 제외, 야투 시도 4종만 (자유투는 별도)
                  const donutData = rawZones
                    .filter(z => z.data.dist > 0)
                    .map(z => ({
                      name: z.label,
                      value: +z.data.dist.toFixed(1),
                      fg_pct: z.data.fg_pct,
                      m: z.data.m,
                      a: z.data.a,
                      color: z.color,
                    }))
                  const totalFGA = sb.total_fga
                  const totalFGM = sb.layup.m + sb.mid.m + sb.post.m + sb.three.m
                  const overallFGPct = totalFGA > 0 ? +(totalFGM / totalFGA * 100).toFixed(1) : 0

                  // 코트 차트용 zones 구조 (m/a/fg_pct)
                  const courtZones = {
                    post:  { m: sb.post.m,  a: sb.post.a,  fg_pct: sb.post.fg_pct  },
                    layup: { m: sb.layup.m, a: sb.layup.a, fg_pct: sb.layup.fg_pct },
                    mid:   { m: sb.mid.m,   a: sb.mid.a,   fg_pct: sb.mid.fg_pct   },
                    three: { m: sb.three.m, a: sb.three.a, fg_pct: sb.three.fg_pct },
                  }

                  const primary = rawZones[0]
                  // 성공률 1위는 "시도 3회 이상" 존 중에서만 (1/1 100% 같은 표본 노이즈 제외)
                  const bestPct = [...rawZones].filter(z => z.data.a >= 3).sort((a, b) => b.data.fg_pct - a.data.fg_pct)[0]

                  // 그리드 컬럼: 존 | 시도 비중 | 성공률
                  const ROW_COLS = 'minmax(64px, 0.9fr) 1.5fr auto'

                  return (
                    <div className="space-y-16px">
                      {/* 주 공격 옵션 요약 — "무엇을 자주 쓰는가" 와 "무엇이 잘 들어가는가" 를 분리해 제시 */}
                      {/* 주 공격 · 가장 정확한 존 · 속공 득점 = 가로 세 칸(2026-12-03 운영진 — 비중 숫자 없음) */}
                      {/* 한 줄 네 칸 = 주 공격 · 정확한 존 · 리바운드 · 수비(2026-12-04 운영진 — 「한눈에 보는 플레이스타일」 세 칸과 합침) */}
                      <div className="grid grid-cols-4 gap-8px">
                        {[
                          primary ? { k: '주 공격', v: primary.label, sub: `슛의 ${primary.data.dist.toFixed(0)}%` as string | null, hi: true } : null,
                          bestPct ? { k: '정확한 존', v: bestPct.label, sub: `성공률 ${bestPct.data.fg_pct.toFixed(0)}%`, hi: false } : null,
                          ...(['rebound', 'defense'] as const).map(side => {
                            const t = viewDetail?.play_style?.headline?.find(h => h.side === side)
                            return t ? { k: side === 'rebound' ? '리바운드' : '수비', v: t.label, sub: null, hi: false } : null
                          }),
                        ].filter((c): c is NonNullable<typeof c> => !!c).map(c => (
                          <div key={c.k} className="px-4px py-8px text-center min-w-0 flex flex-col justify-center" style={c.hi ? { background: 'var(--mm-yellow)', border: '1px solid var(--mm-black)' } : { background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
                            <p className="text-[12px] font-black whitespace-nowrap" style={{ color: c.hi ? 'var(--mm-black)' : 'var(--mm-muted)' }}>{c.k}</p>
                            <p className="font-black text-sm leading-tight break-keep mt-4px" style={{ color: c.hi ? 'var(--mm-black)' : 'var(--mm-ink)' }}>{c.v}</p>
                            {c.sub && <p className="text-[12px] font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>{c.sub}</p>}
                          </div>
                        ))}
                      </div>

                      {/* 코트 또는 도넛 (토글) */}
                      {/* 코트만(2026-12-03 운영진 — 도넛 보기 삭제) */}
                        <p className="text-sm font-black break-keep" style={{ color: 'var(--mm-ink)' }}>구역별 성공률 <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>· 던진 슛 중 넣은 비율</span></p>
                        <div className="flex justify-center">
                          <HalfCourtShotChart zones={courtZones} size={420} baseline={(viewDetail?.shot_breakdown as { zone_avg?: { post: number; layup: number; mid: number; three: number } | null } | undefined)?.zone_avg ? { ...LEAGUE_BASELINE, zone: (viewDetail!.shot_breakdown as unknown as { zone_avg: LeagueZone }).zone_avg } : undefined} />
                        </div>

                      {/* 구역별 득점왕 3위까지(2026-12-11 운영진 — 머리 수상 줄에서 옮김) */}
                      {leagueId && <ZoneAwards leagueId={leagueId} playerId={playerId} />}

                      {/* 슛 성공률 + 턴오버율 — 요약에서 옮겼다(2026-12-04 운영진) */}
                      {renderShooting()}

                      {/* 존별 표 — 코트 그림과 같은 숫자라 「표로 보기」 안으로 접었다(2026-12-04 운영진) */}
                      <details className="group">
                        <summary className="list-none cursor-pointer min-h-11 inline-flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
                          <ChevronDown size={14} aria-hidden className="transition-transform group-open:rotate-180" />존별 표로 보기
                        </summary>
                      <div>
                        <div
                          className="grid items-center gap-8px px-8px py-8px"
                          style={{ gridTemplateColumns: ROW_COLS, borderBottom: '1px solid var(--mm-rule)' }}
                        >
                          <span className="text-xs font-black uppercase" style={{ color: 'var(--mm-muted)', letterSpacing: '0.12em' }}>존</span>
                          <span className="text-xs font-black uppercase" style={{ color: 'var(--mm-muted)', letterSpacing: '0.12em' }}>시도 비중</span>
                          <span className="text-xs font-black uppercase text-right" style={{ color: 'var(--mm-muted)', letterSpacing: '0.12em' }}>성공률</span>
                        </div>
                        {rawZones.map(z => (
                          <div
                            key={z.label}
                            className="grid items-center gap-8px px-8px py-8px"
                            style={{ gridTemplateColumns: ROW_COLS, borderBottom: '1px solid var(--mm-rule)' }}
                          >
                            <div className="flex items-center gap-8px min-w-0">
                              <span className="w-1.5 h-5 shrink-0" style={{ backgroundColor: z.color }} aria-hidden />
                              <span className="text-xs font-bold uppercase truncate" style={{ color: 'var(--mm-ink)', letterSpacing: '0.06em' }}>{z.label}</span>
                            </div>
                            {/* 시도 비중 — 막대는 전체 야투 시도 대비 점유율 */}
                            <div className="flex items-center gap-8px min-w-0">
                              <div className="flex-1 h-2.5 overflow-hidden" style={{ background: 'var(--mm-rule)' }} aria-hidden>
                                <div className="h-full transition-all duration-300" style={{ width: `${Math.min(z.data.dist, 100)}%`, backgroundColor: z.color }} />
                              </div>
                              <span className="t-num text-base font-black shrink-0" style={{ color: 'var(--mm-ink)', minWidth: 44, textAlign: 'right' }}>
                                {z.data.dist.toFixed(1)}%
                              </span>
                            </div>
                            {/* 성공률 */}
                            <div className="text-right">
                              <p className={`font-jersey text-lg font-black leading-none tabular-nums ${pctColor(z.data.fg_pct, z.data.a, z.zone)}`}>{z.data.fg_pct.toFixed(1)}%</p>
                              <p className="text-xs font-mono mt-4px" style={{ color: 'var(--mm-muted)' }}>{z.data.m}/{z.data.a}</p>
                            </div>
                          </div>
                        ))}
                        {/* 자유투 — 야투 시도 비중 집계 대상이 아님을 명시 */}
                        {sb.ft.a > 0 && (
                          <div
                            className="grid items-center gap-8px px-8px py-8px"
                            style={{ gridTemplateColumns: ROW_COLS, borderBottom: '1px solid var(--mm-rule)' }}
                          >
                            <div className="flex items-center gap-8px min-w-0">
                              <span className="w-1.5 h-5 shrink-0" style={{ backgroundColor: 'var(--mm-rule)' }} aria-hidden />
                              <span className="text-xs font-bold uppercase truncate" style={{ color: 'var(--mm-ink)', letterSpacing: '0.06em' }}>자유투</span>
                            </div>
                            <span className="text-xs" style={{ color: 'var(--mm-muted)' }}>야투 비중 제외</span>
                            <div className="text-right">
                              <p className={`font-jersey text-lg font-black leading-none tabular-nums ${pctColor(sb.ft.ft_pct, sb.ft.a, 'ft')}`}>{sb.ft.ft_pct.toFixed(1)}%</p>
                              <p className="text-xs font-mono mt-4px" style={{ color: 'var(--mm-muted)' }}>{sb.ft.m}/{sb.ft.a}</p>
                            </div>
                          </div>
                        )}
                        <p className="text-xs mt-8px break-keep" style={{ color: 'var(--mm-muted)' }}>
                          시도 비중 = 전체 야투 {totalFGA}회 중 해당 존이 차지하는 비율 · 성공률 = 그 존에서 넣은 비율
                        </p>
                      </div>
                      </details>
                    </div>
                  )
                })()}
              </div>
            )}

            {shownTab === 'style' && viewDetail && (viewDetail.play_style || viewDetail.nba_base || viewDetail.nba_lock || (duoSource?.dynamic_duo?.length ?? 0) > 0) && (
              <div className="px-16px pb-16px space-y-16px">
                {viewDetail.play_style && <PlayStyleScoring style={viewDetail.play_style} />}
                {viewDetail.play_style && <PlayStyleDefense style={viewDetail.play_style} />}
                {/* 다이나믹 듀오 — 탭에서 여기로 합쳤다, 상위 3명(2026-12-04 운영진) */}
                {(duoSource?.dynamic_duo?.length ?? 0) > 0 && (
                  <div className="-mx-16px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
                    <DynamicDuoPanel duos={(duoSource!.dynamic_duo ?? []).slice(0, 3)} playerName={displayName} onSelectPartner={onOpenPlayer} />
                  </div>
                )}
                {viewDetail.nba_base && <NbaComps base={viewDetail.nba_base} position={positionGroup} />}
                {!viewDetail.nba_base && viewDetail.nba_lock && <NbaLocked lock={viewDetail.nba_lock} />}
              </div>
            )}

            {/* ── 수상 (2026-12-26 운영진) — 고른 기간과 상관없이 지금까지 받은 상 전부 ── */}
            {shownTab === 'awards' && leagueId && <PlayerAwardsTab leagueId={leagueId} playerId={playerId} history={meta.team_history ?? []} />}

            {/* ── 기록 (2026-10-26) — 일별(추세 + 하루 표) / 월별 / 분기별. 종전 「분기·월별」 + 「최근 트렌드 → 일별 기록」 ── */}
            {shownTab === 'records' && (() => {
              const log = viewDetail?.game_log ?? []
              const months = viewDetail?.monthly_stats ?? []
              const views = ([
                ['daily', '일별', log.length > 0],
                // 분기가 있는 리그만 — 표는 열 때 받는다(분기마다 집계라 무겁다)
                ['quarter', '분기별', quarters.length > 0],
              ] as const).filter(([, , ok]) => ok)
              const view = views.some(([k]) => k === recordView) ? recordView : (views[0]?.[0] ?? 'daily')
              return (
                <>
                  {/* 커리어 하이 — 요약 「더 보기」에서 옮겼다(2026-12-03 운영진) */}
                  {viewDetail?.career_high && <div className="px-16px pt-16px">{renderCareerHigh()}</div>}
                  {views.length > 1 && (
                    <div className="px-16px pt-16px -mb-2">
                      <div role="group" aria-label="기록 단위" className="inline-flex rounded-sm overflow-hidden" style={{ border: '1px solid var(--mm-rule)' }}>
                        {views.map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={view === key}
                            onClick={() => setRecordView(key)}
                            className="px-3 min-h-11 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)]"
                            style={view === key
                              ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)' }
                              : { background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)' }
                            }
                          >{label}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {view === 'daily' && (
                    <>
                      {/* 하루 기록 추세 꺾은선은 2026-12-06 운영진 결정으로 뺐다 — 일별 표만 */}
                      {/* 일별 기록 (하루 한 줄, 같은 날 여러 경기는 합산) — 최근 → 과거, 5일씩 쪽 넘김 */}
                      {log.length > 0 && <DailyByTeam rows={[...log].reverse()} hrefOf={d => `/league/${orgSlug}/${leagueId}/boxscore/${d}`} onNavigate={onClose} />}
                    </>
                  )}
                  {view === 'quarter' && (
                    quarterRows === null
                      ? <div className="flex justify-center py-24px"><BasketballLoader size={20} /></div>
                      : quarterRows.length > 0
                        ? <>
                            {/* 분기별 흐름 꺾은선 + 요약(2026-11-23 운영진 — 표 중심이라 안 읽혔다). 표는 「표로 보기」 안 */}
                            <QuarterTrend rows={quarterRows} />
                            <details className="group">
                              <summary className="px-16px py-8px text-xs font-bold cursor-pointer list-none" style={{ color: 'var(--mm-muted)' }}>
                                <span className="group-open:hidden">표로 보기 ▾</span><span className="hidden group-open:inline">표 접기 ▴</span>
                              </summary>
                              <QuarterTable rows={quarterRows} total={quarterTotal} />
                            </details>
                          </>
                        : <div className="px-16px py-24px text-center text-sm" style={{ color: 'var(--mm-muted)' }}>분기별 기록이 아직 없어요</div>
                  )}
                </>
              )
            })()}

          </div>
        )}
      </div>
    </div>

    {/* 프로필 사진 라이트박스 — 뷰 모드에서 아바타 클릭 시 크게 표시 */}
    {photoLightboxOpen && photoUrl && (
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center backdrop-blur-sm cursor-zoom-out p-16px sm:p-24px mm-fade-in"
        style={{ background: 'rgba(0,0,0,0.90)' }}
        onClick={() => setPhotoLightboxOpen(false)}
        role="dialog"
        aria-label="프로필 사진 크게 보기"
      >
        <button
          onClick={() => setPhotoLightboxOpen(false)}
          className="absolute top-4 right-4 rounded-[var(--mm-radius-ctl)] p-2 cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] focus-visible:ring-offset-1"
          style={{ background: 'rgba(0,0,0,0.60)', color: '#fff' }}
          aria-label="닫기"
        >
          <X size={20} />
        </button>
        {/* 라이트박스는 확대 원본 표시 → next/image 대신 <img> 유지, decoding 힌트 추가 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photoUrl}
          alt={player?.name ?? ''}
          className="max-w-full max-h-full object-contain rounded-none"
          style={{ maxWidth: 'min(90vw, 720px)', maxHeight: '90vh', border: '2px solid var(--mm-black)', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.6)' }}
          onClick={e => e.stopPropagation()}
          decoding="async"
        />
        {player?.name && (
          <div
            className="absolute bottom-6 left-1/2 -translate-x-1/2 backdrop-blur-sm px-16px py-8px rounded-sm text-sm font-bold"
            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}
          >
            {player.name}
            {player.number != null && <span className="ml-8px font-mono" style={{ color: 'color-mix(in srgb, var(--mm-black) 72%, transparent)' }}>#{player.number}</span>}
          </div>
        )}
      </div>
    )}

    </>
  )
}


// 리그 통산 · 대회 기록 블록 — 숫자는 묶음별 스탯 탭과 같은 정의(/career 라우트 머리 주석).
//   total 이 null 이면 합계 칸을 그리지 않는다(대회는 서로도 더하지 않는다 — 대회마다 따로 본다).