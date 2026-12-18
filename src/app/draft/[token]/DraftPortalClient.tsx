'use client'
import { draftTeamName, DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'
// 드래프트 공유 포털 클라이언트 — 방(/draft/[token]) 풀스크린 진입.
//
// 권한별 표시:
//   - 시청자(미인증)        : 보드 + 상태 시청만
//   - 단장(manager)         : 보드 + 본인 차례에 픽 액션 + 채팅
//   - 감독관(supervisor)    : 보드 + 세션 관리 패널(풀/팀장/추첨/시작/완료/리셋/픽 시간) + 채팅
//
// 모든 사용자가 같은 URL 로 입장 → 입력한 코드에 따라 자동 역할 분기.
// 어드민 페이지를 통하지 않고 방 안에서 모든 운영이 가능.

import { useDraftSetupDirty, isDraftSetupDirty, scrollToDraftSave } from '@/lib/draft/setupDirty'
import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { toast, Toaster } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KeyRound, Trophy, Crown, ShieldCheck, CheckCircle2, Circle, Timer, Users, Dice5, Video, FlaskConical, RotateCcw, Maximize2, Minimize2 } from 'lucide-react'
import BodyPortal from '@/components/ui/BodyPortal'
import DraftLotteryShow from '@/components/league/DraftLotteryShow'
import DraftCharacterBench from '@/components/league/DraftCharacterBench'
import { ArenaBackdrop } from '@/components/league/draftShowArt'
import DraftPickReveal, { type PickRevealData, type DraftPlayerBrief, FIRST_PICK_INTRO_MS } from '@/components/league/DraftPickReveal'
import { leaderArt } from '@/components/league/draftShowArt'
import DraftPickModal from '@/components/league/DraftPickModal'
import DraftFinalResult from '@/components/league/DraftFinalResult'
import DraftEndStamp from '@/components/league/DraftEndStamp'
import { draftRounds, draftRoundsCeil } from '@/lib/draft/rounds'
import DraftNextUpChips from '@/components/league/DraftNextUpChips'
import DraftRoundSlate from '@/components/league/DraftRoundSlate'
import DraftStealBanner, { type StealBannerData } from '@/components/league/DraftStealBanner'
import DraftChat from '@/components/league/DraftChat'
import DraftCheer, { CHEER_BAR_H } from '@/components/league/DraftCheer'
import { useDraftPresence } from '@/lib/draft/useDraftPresence'
import LiveCount from '@/components/league/DraftLiveCount'
import DraftTeamSidebar from '@/components/league/DraftTeamSidebar'
import DraftDeskBoard from '@/components/league/DraftDeskBoard'
import DraftPoolBoard from '@/components/league/DraftPoolBoard'
import BgmVolumeControl from '@/components/league/BgmVolumeControl'
import { AUTOPICK_GRACE_SECONDS, PICK_SECONDS } from '@/lib/draftTimer'
import { primeAudio, playMyTurnBeep, playBeep } from '@/lib/draftSounds'
import { useVisiblePolling } from '@/lib/hooks/useVisiblePolling'
import { positionShortOf } from '@/lib/league/positionGroup'
import { prefetchVoice, say, setVoiceOn, stopVoice, teamClip, timeoutClips, onVoiceFail, primeVoice, voiceReady } from '@/lib/draftVoice'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { draftShortPath } from '@/lib/draft/shortLinkPath'
import { playBgm, playSfx, resumeBgm } from '@/lib/draftSound'
import DrawCheck from '@/components/ui/DrawCheck'

/** 드래프트 무대 강조색 — 팀 색 대신 한 가지(2026-12-04 운영진) */
const DRAFT_STAGE_ACCENT = '#f5c400'

interface Team { id: string; name: string; color: string; banner_color?: string }
interface Player { id: string; name: string; number: number | null; position: string | null; plus_one: boolean }
interface Pick {
  pick_number: number
  round_number: number
  team_id: string
  player_id: string
  player_name: string
  player_number: number | null
  player_position: string | null
  player_photo_url?: string | null
  picked_at: string
  /** 타이머 만료 자동픽 (picked_by_code_id 없음) */
  is_auto?: boolean
  /** 남은 선수 자동 붙임(고를 의미가 없어 서버가 바로 붙임) — 카드 한 화면에 함께 */
  is_sweep?: boolean
}
interface DraftState {
  draft: {
    id: string
    status: 'setup' | 'ready_check' | 'lottery_waiting' | 'lottery_done' | 'in_progress' | 'completed'
    draft_order: string[]
    current_pick_index: number
    current_round: number
    total_picks: number
    method: 'snake' | 'linear'
    started_at: string | null
    completed_at: string | null
    pick_seconds: number
    ready_state: Record<string, boolean>
    lottery_odds: Record<string, number> | null
    lottery_done: boolean
    /** 추첨 레이스 출발 시각 — null 이면 팁오프 대기 (migration 118) */
    race_started_at?: string | null
    draw_started_at?: string | null
    draw_next_at?: string[] | null
    pick_deadline: string | null
    extensions_used: Record<string, number>
    /** 리허설 세션 — 픽·팀장이 리그(분기 소속)에 반영되지 않는다 (migration 115) */
    is_test?: boolean
  } | null
  current_team_id: string | null
  picks: Pick[]
  available_players: Player[]
  pool_size?: number
  pool_player_ids?: string[]
  teams: Team[]
  leaders?: LeaderRow[]
  host?: { name: string | null; photo_url: string | null } | null
  supervisor_exists?: boolean
}

interface SessionAuth {
  codeId: string
  role: 'manager' | 'supervisor'
  teamId: string | null
  label: string
  plain: string // 헤더로 재사용
}

interface LeaderRow {
  team_id: string
  leader_player_id: string | null
  /** /current 응답에 enrich 되어 옴 — 팀장 이름이 표시될 화면용 */
  leader_player_name?: string | null
  leader_player_number?: number | null
  leader_photo_url?: string | null
}

const POLL_INTERVAL_MS = 1500

/** 늦게 들어온 사람의 첫 안내 — 지금 단계에 맞는 멘트(2026-12-17 운영진) */
/** 지명 창 위로 띄운 알림 자리 이름 */
const DRAFT_TOASTER = 'draft-raised'

function entryIntroClips(d: { status: string; race: string | null; round: number }): string[] {
  if ((d.status === 'ready_check' || d.status === 'lottery_waiting') && !d.race) return ['welcome', 'lottery_open']
  if (d.status === 'lottery_waiting') return ['welcome']           // 추첨이 돌고 있다 — 이어지는 진행 멘트를 듣는다
  if (d.status === 'lottery_done') return ['welcome', 'lottery_done']
  if (d.status === 'in_progress') return d.round >= 1 && d.round <= 5 ? ['welcome', `round_${d.round}`] : ['welcome']
  return []
}

export default function DraftPortalClient({
  leagueId,
  quarterId,
  draftId,
  leagueName,
  orgSlug,
  year,
  quarter,
  quarterName = null,
  embedded = false,
  onLogin,
  onStatus,
}: {
  leagueId: string
  quarterId: string
  draftId: string
  leagueName: string
  orgSlug: string
  year: number | null
  quarter: number | null
  /** 분기 이름(27.1Q) — 커튼 화면 「드래프트 링크 복사」용 짧은 링크 */
  quarterName?: string | null
  /** 리그 드래프트 탭 안에 그릴 때(2026-12-03) — 코드 입력 대신 로그인으로 입장 */
  embedded?: boolean
  /** 드래프트 단계가 바뀌면 알린다 — 리그 드래프트 탭이 설정 칸을 숨기고 보이는 데 쓴다 */
  onStatus?: (status: string) => void
  /** embedded 에서 로그인 창 열기 */
  onLogin?: () => void
}) {
  const [state, setState] = useState<DraftState | null>(null)
  const [realAuth, setAuth] = useState<SessionAuth | null>(null)
  // 로그인한 나(라이브 접속자 표시용, 2026-12-17)
  const [meInfo, setMeInfo] = useState<{ pid: string; name: string } | null>(null)
  // 채팅 패널 열림 — 부모가 들고 있어야 본문 컨테이너의 우측 여백(lg:pr-[360px])을 같이 움직인다.
  const [chatOpen, setChatOpen] = useState(false)
  const [poolViewOpen, setPoolViewOpen] = useState(false)
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  // 픽 감지 effect 는 1.5초마다 재실행되므로 selectedPlayerId 를 deps 에 넣으면 의존성이 흔들린다.
  // 가로채기 판정은 ref 로 읽는다 — 값 갱신은 아래 selectPlayer() 한 곳에서만.
  const selectedPlayerIdRef = useRef<string | null>(null)
  const selectPlayer = useCallback((id: string | null) => {
    selectedPlayerIdRef.current = id
    setSelectedPlayerId(id)
  }, [])
  const [picking, setPicking] = useState(false)
  const [extending, setExtending] = useState(false)
  // 선수 선택 전체화면 모달 — 내 차례가 되면 pick_deadline 당 한 번 자동으로 열린다.
  // 닫아도 페이즈 카드의 「선수 선택하기」 CTA 로 언제든 다시 연다.
  const [pickModalOpen, setPickModalOpen] = useState(false)
  // 총무 운영 패널(<details>) 열림. null = 사용자가 아직 손대지 않음 → 단계가 기본값을 정한다.
  // setup/준비 단계에서는 이 패널이 화면의 유일한 할 일이라 닫아 두면 1280 에서 빈 캔버스만 남는다.
  // 픽이 시작되면(진행/완료) 파괴적인 버튼이 빔에 노출되지 않도록 다시 접는다.
  // 1.5초 폴링 재렌더가 사용자의 열기를 되돌리지 않도록 상태로 제어한다.

  // ────────────────── 서버 시간 캘리브레이션 ──────────────────
  // 사용자 기기 시계가 어긋난 경우(±수십초) 타이머가 빗나가 잘못된 타이밍에 auto-pick 이
  // 트리거되고 서버에 의해 거절될 수 있다. /current 응답의 server_time_ms 와 로컬 시각의
  // 차이를 오프셋으로 보관하여 모든 타이머 연산에 보정값을 적용한다.
  const serverOffsetMsRef = useRef<number>(0)
  const getNow = useCallback(() => Date.now() + serverOffsetMsRef.current, [])

  // 인증 저장 키 — 분기·드래프트 단위
  const authKey = `draft_portal_auth_${draftId}`

  // 페이지 진입 시 복원.
  // localStorage 를 쓴다: sessionStorage 는 탭 단위라 iOS 백그라운드 복귀·카톡 인앱→사파리
  // 이동에서 인증이 통째로 날아가 단장이 코드를 다시 쳐야 했다(2026-09-16 점검).
  // 기존 sessionStorage 값이 남아 있으면 1회 이관한다.
  useEffect(() => {
    try {
      let raw = localStorage.getItem(authKey)
      if (!raw) {
        const legacy = sessionStorage.getItem(authKey)
        if (legacy) {
          localStorage.setItem(authKey, legacy)
          sessionStorage.removeItem(authKey)
          raw = legacy
        }
      }
      if (raw) setAuth(JSON.parse(raw) as SessionAuth)
    } catch { /* ignore */ }
  }, [authKey])

  // 로그인으로 자동 입장(2026-12-03 운영진) — 어드민 = 총무, 이 세션 팀장 = 단장.
  // 로그인 정보가 저장된 코드보다 우선한다(옛 코드는 서버가 이미 새 값으로 바꿨을 수 있다).
  const [loginState0, setLoginState] = useState<'checking' | 'login' | 'viewer' | 'matched'>('checking')
  // 테스트 세션 시점 바꾸기(2026-12-14 운영진 「혼자 테스트하면 팀장·총무·관중 시점을 다 볼 수 없다」) —
  //   테스트 세션의 총무만. 화면만 그 역할처럼 그린다(같은 총무 코드를 쓰고, 서버는 테스트 분기에서 총무 코드로 모든 팀 몫을 받는다).
  //   실전 세션에서는 늘 내 역할 그대로.
  const [viewAs, setViewAs] = useState<string>('self') // 'self' | 'viewer' | `team:<id>`
  const canSwitchView = realAuth?.role === 'supervisor' && !!state?.draft?.is_test
  const viewAsTeamId = canSwitchView && viewAs.startsWith('team:') ? viewAs.slice(5) : null
  const viewAsTeamName = viewAsTeamId ? (state?.teams.find(t => t.id === viewAsTeamId)?.name ?? null) : null
  const auth: SessionAuth | null = !canSwitchView || viewAs === 'self' ? realAuth
    : viewAs === 'viewer' ? null
    : viewAsTeamId ? { ...realAuth!, role: 'manager', teamId: viewAsTeamId, label: `${viewAsTeamName ?? ''} 팀장 시점` }
    : realAuth
  const loginState = canSwitchView && viewAs === 'viewer' ? 'viewer' : loginState0
  // 시점 바꾸기 판 — 본문 위와 추첨 무대(전체 화면 z-58) 머리 아래 두 곳에 같은 것을 그린다(2026-12-14 운영진 「추첨에서는 스위칭이 안 된다」)
  const viewSwitch = canSwitchView && state ? (
        // PC 는 이름표와 판을 한 줄로(2026-12-15 — 두 줄이면 PC 지명 중 화면이 29~59px 넘쳐 세로 스크롤이 생겼다)
        <div className="rounded-lg px-3 py-2 lg:py-1 bg-[var(--mm-panel)] border border-[var(--mm-rule)] lg:flex lg:flex-wrap lg:items-center lg:gap-x-3 lg:gap-y-1">
          <p className="mb-1.5 lg:mb-0 lg:shrink-0 text-xs font-bold text-[var(--mm-muted)] whitespace-nowrap">시점 바꾸기 · 테스트 세션만</p>
          <div className="lg:flex-[1_1_22rem] lg:min-w-0">
          <SegBoard ariaLabel="테스트 시점 바꾸기" wrap size="sm"
            cols={(state.teams.length + 2) <= 5 ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-3 sm:grid-cols-6'}
            value={viewAs.startsWith('team:') && !viewAsTeamId ? 'self' : viewAs}
            onChange={k => { setViewAs(k); setPickModalOpen(false) }}
            items={[
              { key: 'self', label: '총무' },
              ...state.teams.map(t => ({ key: `team:${t.id}`, label: <span className="inline-flex items-center gap-1"><Crown size={12} aria-hidden className="shrink-0" />{t.name}</span>, title: `${t.name} 팀장 시점` })),
              { key: 'viewer', label: '관중' },
            ]} />
          </div>
        </div>
  ) : null
  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    // 서버가 한 번 삐끗하거나(5xx) 연결이 잠깐 끊기면 저장된 입장 정보를 지우지 않고 다시 묻는다(2026-12-12 점검) —
    //   종전엔 팀장·총무가 「관전 중」으로 떨어져 새로고침해야 돌아왔다.
    const ask = (tries: number) => {
      fetch(`/api/leagues/${leagueId}/drafts/${draftId}/me`, { cache: 'no-store' })
        .then(async r => {
          if (r.status >= 500) throw new Error('server')
          return (r.ok ? r.json() : r.json().catch(() => null)) as Promise<{ matched?: { code_id: string; role: 'manager' | 'supervisor'; team_id: string | null; label: string; plain: string } | null; reason?: string; me?: { pid: string; name: string } } | null>
        })
        .then(d => {
          if (cancelled) return
          if (d?.me?.pid) setMeInfo(d.me)
          const m = d?.matched
          if (!m) {
            setLoginState(d?.reason === 'login' ? 'login' : 'viewer')
            // 탭 안에서는 로그인만이 입장 수단 — 예전에 저장된 코드 입장은 걷어낸다
            if (embedded) { setAuth(null); try { localStorage.removeItem(authKey) } catch { /* ignore */ } }
            return
          }
          const sa: SessionAuth = { codeId: m.code_id, role: m.role, teamId: m.team_id, label: m.label, plain: m.plain }
          setAuth(sa)
          setLoginState('matched')
          try { localStorage.setItem(authKey, JSON.stringify(sa)) } catch { /* ignore */ }
        })
        .catch(() => {
          if (cancelled) return
          // 저장된 입장이 있으면 그대로 쓰고(화면은 「입장」 상태 유지), 몇 번 더 묻는다
          let saved = false
          try { saved = !!localStorage.getItem(authKey) } catch { /* ignore */ }
          setLoginState(prev => (prev === 'matched' || saved ? 'matched' : 'viewer'))
          if (tries < 10) timer = window.setTimeout(() => ask(tries + 1), 3000)
        })
    }
    ask(0)
    return () => { cancelled = true; if (timer) window.clearTimeout(timer) }
  }, [leagueId, draftId, authKey, embedded])

  // 마지막으로 받은 상태의 「판 번호」 — 가벼운 확인에 실어 보내 바뀌었을 때만 전체를 받는다(2026-12-04 점검 3단계)
  const versionRef = useRef<string>('')
  const lastFullAtRef = useRef<number>(0)
  const applyState = useCallback((d: { server_time_ms?: number; v?: string } & Record<string, unknown>) => {
    // 서버 시각과 로컬 시각 오프셋 보정 — RTT 만큼의 작은 노이즈가 있지만
    // ±수십초 단위 시계 오차에 비해 무시할 수 있어 충분히 안전.
    if (typeof d?.server_time_ms === 'number') serverOffsetMsRef.current = d.server_time_ms - Date.now()
    if (typeof d?.v === 'string') versionRef.current = d.v
    lastFullAtRef.current = Date.now()
    // 팀 이름은 짧은 이름(「챗지피지기」→「챗지피」, 2026-12-12 운영진 — 무대 팀 이름 글자가 커서)
    // 팀 색 개념 폐지(2026-12-04 운영진) — 드래프트 무대의 빛·테두리는 팀마다 다른 색 대신 리그 노랑 한 가지
    if (Array.isArray(d.teams)) d = { ...d, teams: (d.teams as Array<Record<string, unknown>>).map(t => ({ ...t, name: draftTeamName(t.name as string), banner_color: t.color as string, color: DRAFT_STAGE_ACCENT })) }
    // 마지막 픽 뒤 서버 라운드가 한 칸 더 올라 있어도 실제 열리는 라운드(올림)까지만 —
    // 팀 수보다 적게 남은 마지막 라운드(16명 · 3팀의 6R)는 팀장이 직접 뽑는다(2026-12-17 자동 붙임 폐지)
    const dr = d.draft as { current_round?: number } | undefined
    if (dr && typeof dr.current_round === 'number' && typeof d.pool_size === 'number' && Array.isArray(d.teams)) {
      const cap = draftRoundsCeil(d.pool_size as number, (d.teams as unknown[]).length)
      if (dr.current_round > cap) d = { ...d, draft: { ...dr, current_round: cap } }
    }
    setState(d as unknown as DraftState)
  }, [])
  /** 전체 받기 — 첫 화면·내가 무언가를 누른 뒤 */
  const fetchState = useCallback(async () => {
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/current?quarterId=${quarterId}`, { cache: 'no-store' })
      if (!r.ok) return
      applyState(await r.json())
    } catch { /* ignore */ }
  }, [leagueId, quarterId, applyState])
  /** 가벼운 확인 — 바뀐 게 없으면 판 번호·서버 시각만 온다. 15초마다 한 번은 전체(풀·팀장 같은 칸도 맞추게). */
  const pollState = useCallback(async () => {
    const stale = Date.now() - lastFullAtRef.current > 15_000
    const v = stale ? '' : versionRef.current
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/current?quarterId=${quarterId}&light=1&v=${encodeURIComponent(v)}`, { cache: 'no-store' })
      if (!r.ok) return
      const d = await r.json()
      if (d?.same) {
        if (typeof d.server_time_ms === 'number') serverOffsetMsRef.current = d.server_time_ms - Date.now()
        return
      }
      applyState(d)
    } catch { /* ignore */ }
  }, [leagueId, quarterId, applyState])

  useEffect(() => { fetchState() }, [fetchState])
  // 탭이 숨겨지면 멈추고, 다시 보이면 즉시 1회 가져온 뒤 재개 (useVisiblePolling).
  // 완료된 드래프트는 60초 — 결과 화면을 띄워 둔 탭이 1.5초마다 서버를 부르던 것(CPU 한도 초과 원인).
  // 관전자는 2.5초 — 누를 일이 없어 조금 늦어도 된다.
  // ※ 예전 Supabase 실시간 구독은 지웠다(2026-12-04) — 드래프트 표가 실시간 배포 목록에 없고 읽기 정책도 없어
  //   한 번도 알림이 오지 않았다. 연결만 30개씩 열고 있었다.
  useVisiblePolling(pollState, state?.draft?.status === 'completed' ? 60_000 : auth ? POLL_INTERVAL_MS : 2_500)

  // ────────────────── 지난 분기 선수 요약(1라운드 드라마틱 공개용) ──────────────────
  // 드래프트가 시작되면 풀 전체의 요약을 한 번만 받아 둔다. 1픽이 들어온 뒤에 받으면
  // 연출이 이미 시작된 뒤라 "기록 없음"으로 보인다. 실패해도 UI 를 막지 않는다(1회 재시도).
  const briefsRef = useRef<string | null>(null)
  // 드래프트 참가 인원 = 지명 대상 + 팀장(2026-12-04 운영진 — 드래프트 화면의 순위는 이 안에서만)
  const participantIds = useMemo(() => [
    ...(state?.pool_player_ids ?? []),
    ...(state?.leaders ?? []).map(l => l.leader_player_id).filter((x): x is string => !!x),
  ], [state?.pool_player_ids, state?.leaders])
  const [briefsData, setBriefsData] = useState<{ prevQuarterLabel: string | null; seasonLabel: string | null; map: Record<string, DraftPlayerBrief> } | null>(null)
  const briefPool = useMemo(() => Object.values(briefsData?.map ?? {}), [briefsData])
  useEffect(() => {
    if (!draftId) return
    if (state?.draft?.status !== 'in_progress') return
    if (briefsRef.current === draftId) return
    briefsRef.current = draftId
    let cancelled = false
    const load = async (attempt: number): Promise<void> => {
      try {
        const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/briefs`, { cache: 'no-store' })
        if (!r.ok) throw new Error(String(r.status))
        const j = await r.json() as { prev_quarter: { label: string } | null; season_label?: string | null; briefs: Record<string, DraftPlayerBrief> }
        if (cancelled) return
        setBriefsData({ prevQuarterLabel: j.prev_quarter?.label ?? null, seasonLabel: j.season_label ?? null, map: j.briefs ?? {} })
      } catch {
        if (cancelled || attempt >= 1) return
        await new Promise(res => setTimeout(res, 1500))
        if (!cancelled) await load(attempt + 1)
      }
    }
    void load(0)
    return () => { cancelled = true }
  }, [draftId, leagueId, state?.draft?.status])

  // ────────────────── 추첨 결과 1회 표시 ──────────────────
  // 모든 클라이언트에게 동시 자동 연출 — 감독관의 "추첨 시작" 직후 폴링 → lottery_done=true 감지.
  // sessionStorage 가드로 새로고침/재방문 시 중복 노출 차단.
  // 상태 가드: setup/ready_check/lottery_waiting 단계에서는 절대 발화 금지.
  const [showLottery, setShowLottery] = useState(false)
  const lotteryShownRef = useRef<boolean>(false)
  const lastLotteryDoneRef = useRef<boolean | null>(null)
  useEffect(() => {
    if (!state?.draft) return
    const { lottery_done, status, draft_order } = state.draft
    // 재추첨 허용: lottery_done 이 true → false → true 로 다시 들어오면 latch ref 리셋.
    // (감독관이 reset 후 다시 추첨 시작하는 시나리오)
    if (lastLotteryDoneRef.current === true && !lottery_done) {
      lotteryShownRef.current = false
    }
    lastLotteryDoneRef.current = lottery_done
    // 발화 자격: lottery_done=true 이고 status 가 lottery_done 이거나 in_progress 이며 draft_order 가 비어있지 않음
    if (!lottery_done) {
      if (status === 'lottery_waiting' || status === 'setup' || status === 'ready_check') { try { sessionStorage.removeItem(`draft_lottery_seen_${draftId}`) } catch { /* ignore */ } }
      // 준비 체크부터 커튼 화면(2026-12-17 운영진) — 링크로 들어오면 커튼 앞에서 기다린다
      if (status === 'ready_check' || status === 'lottery_waiting') setShowLottery(true)
      return
    }
    if (status !== 'lottery_done' && status !== 'in_progress') return
    if (!draft_order || draft_order.length === 0) return
    if (lotteryShownRef.current) return
    lotteryShownRef.current = true
    // 이미 픽이 진행 중인 판을 열면(새로고침·재입장) 추첨을 다시 틀지 않는다 — 출발 단추가 없는
    // 「팁오프 대기」에 갇혀 진행이 막혔다(2026-12-03)
    if (status === 'in_progress') return
    // 지명 시작 전(lottery_done)은 늘 추첨 결과 무대에 머문다(2026-12-17 운영진 「중간 로비 없이」) — 새로고침해도 무대로
    if (status === 'lottery_done') { setShowLottery(true); return }
    // sessionStorage 키 비교: 현재 draft_order 시그니처와 일치하면 skip(중복 차단).
    // 새 추첨이면 시그니처가 달라 sessionStorage 가드를 자연스럽게 통과.
    try {
      const currentSig = draft_order.join(',')
      const seen = sessionStorage.getItem(`draft_lottery_seen_${draftId}`)
      if (seen !== currentSig) setShowLottery(true)
    } catch { setShowLottery(true) }
  }, [state?.draft, draftId])

  // ────────────────── 리셋 감지 → 연출 상태 클리어 ──────────────────
  // 감독관이 reset 호출 시 DB 의 picks 가 삭제되어도 클라이언트의 발화 latch 는 그대로 남아,
  // 새 사이클의 첫 픽·라운드 연출이 "이미 봤다"로 판정돼 통째로 사라진다.
  // 다음 조건 중 하나라도 만족하면 reset 으로 판단:
  //   1) status 가 후방 단계(setup/ready_check)로 되돌아옴
  //   2) total_picks 가 N → 0 으로 떨어짐 (in_progress 도중 reset)
  //   3) lottery_done 이 true → false 로 바뀜 (추첨 도중 reset)
  const prevStatusRef = useRef<string | null>(null)
  const prevTotalPicksRef = useRef<number | null>(null)
  const prevLotteryDoneRef = useRef<boolean | null>(null)
  useEffect(() => {
    const status = state?.draft?.status ?? null
    const totalPicks = state?.draft?.total_picks ?? null
    const lotteryDone = state?.draft?.lottery_done ?? null
    const prevStatus = prevStatusRef.current
    const prevTotal = prevTotalPicksRef.current
    const prevLottery = prevLotteryDoneRef.current
    // 초기 로드는 비교 대상 없음 — 스냅샷만 기록
    if (prevStatus !== null && status !== null) {
      const rank = (s: string) => ({ setup: 0, ready_check: 1, lottery_waiting: 2, lottery_done: 3, in_progress: 4, completed: 5 }[s] ?? -1)
      const regressed = rank(status) < rank(prevStatus)
      const picksDropped = prevTotal != null && totalPicks != null && prevTotal > 0 && totalPicks === 0
      const lotteryUndone = prevLottery === true && lotteryDone === false
      if (regressed || picksDropped || lotteryUndone) {
        // 발화 latch ref 도 리셋 — 새 사이클에서 다시 발화하도록
        initialPicksSnapshotRef.current = null
        lastPickNumberRef.current = 0
        lotteryShownRef.current = false
        lastLotteryDoneRef.current = null
        // 「봤다」 기록도 지운다 — 다시 뽑은 순서가 지난번과 같으면(3팀이면 1/6) 추첨 연출 없이
        // 곧장 「추첨 완료」 화면이 떴다(2026-12-04 운영진 신고)
        try { sessionStorage.removeItem(`draft_lottery_seen_${draftId}`) } catch { /* ignore */ }
        // 이전 사이클의 연출 잔상도 거둔다
        setStealBanner(null)
        setSlateRound(null)
        if (finalDismissedThisSession) setFinalDismissedThisSession(false)
      }
    }
    prevStatusRef.current = status
    prevTotalPicksRef.current = totalPicks
    prevLotteryDoneRef.current = lotteryDone
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.draft?.status, state?.draft?.total_picks, state?.draft?.lottery_done])

  // ────────────────── 픽 이팩트 감지 ──────────────────
  // 첫 픽도 반드시 발화시키기 위해 "초기 스냅샷 ref"를 별도로 관리한다.
  // - initialPicksSnapshotRef === null : 아직 picks 가 한 번도 들어오지 않음
  //   → 첫 picks 수신 시 현재 길이를 스냅샷하고, 마지막 픽 번호를 lastPickNumberRef 에 기록 (이팩트 발화 X)
  //   → 페이지 새로고침/중간 입장 시 과거 픽이 폭발하는 것을 방지
  // - 이후 폴링에서 새 픽이 들어오면 lastPickNumberRef 와 비교해 발화.
  //   드래프트의 "최초 1픽"도 이 경로를 타고 정상 발화한다 (이전 0 기반 가드의 함정 제거).
  //
  // 추첨 reveal 진행 중에는 픽 reveal 모달을 즉시 띄우지 않고 pendingRevealRef 에 큐잉.
  // 추첨 reveal 이 닫힌 직후 200ms 지연으로 큐된 픽 reveal 을 보여준다 (모달 stomp 방지).
  const [pickReveal, setPickReveal] = useState<PickRevealData | null>(null)
  const [showFinal, setShowFinal] = useState(false)
  const [stampPending, setStampPending] = useState(false)
  // 사용자가 명시적으로 닫기를 눌렀는지 — true 면 자동 재오픈 안 함 (페이지 다시 진입하면 false 복원)
  const [finalDismissedThisSession, setFinalDismissedThisSession] = useState(false)
  const initialPicksSnapshotRef = useRef<number | null>(null)
  const lastPickNumberRef = useRef<number>(0)
  const pendingRevealRef = useRef<PickRevealData | null>(null)
  // 가로채기 배너 — 내가 골라 둔 선수를 남이 먼저 뽑았을 때. 초기 로드에서는 절대 뜨지 않는다
  // (아래 effect 의 initialPicksSnapshotRef 가드를 그대로 탄다).
  const [stealBanner, setStealBanner] = useState<StealBannerData | null>(null)
  // 연출 컴포넌트에 넘기는 닫기 콜백은 반드시 안정적이어야 한다.
  // 이 화면은 250ms 시계 tick 으로 상시 재렌더되는데, 인라인 화살표를 넘기면 자식의
  // "N초 뒤 닫기" effect 가 tick 마다 재실행되며 타이머가 영원히 다시 걸린다(2026-09-18 실측).
  // 한 번에 두 장 이상 들어오면(5라운드 마지막 픽 + 남은 선수 자동 붙임, 2026-12-13) 차례로 연다
  const revealQueueRef = useRef<PickRevealData[]>([])
  const closePickReveal = useCallback(() => {
    setPickReveal(null)
    const next = revealQueueRef.current.shift()
    if (next) setTimeout(() => setPickReveal(next), 350)
  }, [])
  const clearStealBanner = useCallback(() => setStealBanner(null), [])
  const clearSlateRound = useCallback(() => setSlateRound(null), [])
  useEffect(() => {
    if (!state?.picks) return
    const picks = state.picks
    // 첫 진입 시 — 스냅샷만 기록 (발화 X)
    if (initialPicksSnapshotRef.current === null) {
      initialPicksSnapshotRef.current = picks.length
      lastPickNumberRef.current = picks.length > 0
        ? Math.max(...picks.map(p => p.pick_number))
        : 0
      return
    }
    // 되돌리기·다시 하기로 픽이 줄었으면 기준을 낮춘다 — 안 낮추면 같은 번호의 새 픽이 공개되지 않는다(2026-12-04)
    const maxNow = picks.length > 0 ? Math.max(...picks.map(p => p.pick_number)) : 0
    if (maxNow < lastPickNumberRef.current) { lastPickNumberRef.current = maxNow; return }
    if (picks.length === 0) return
    const sorted = [...picks].sort((a, b) => a.pick_number - b.pick_number)
    const latest = sorted[sorted.length - 1]
    if (latest.pick_number <= lastPickNumberRef.current) return
    const team = state.teams.find(t => t.id === latest.team_id)
    const toReveal = (pk: typeof latest): PickRevealData => ({
      pickNumber: pk.pick_number,
      roundNumber: pk.round_number,
      teamName: state.teams.find(t => t.id === pk.team_id)?.name ?? '?',
      teamColor: DRAFT_STAGE_ACCENT,
      playerName: pk.player_name,
      playerNumber: pk.player_number,
      playerPosition: pk.player_position,
      playerPhotoUrl: pk.player_photo_url ?? null,
      playerId: pk.player_id,
      ...(pk.round_number === 1 ? (() => {
        // 팀 첫 픽 암전 연출에 세울 팀장 — 무대(DraftCharacterBench)와 같은 그림·자리 번호
        const ld = (state.leaders ?? []).find(l => l.team_id === pk.team_id)
        const seat = Math.max(0, (state.draft?.draft_order ?? []).indexOf(pk.team_id))
        return { leaderArt: leaderArt(ld?.leader_player_id, seat, 'think'), leaderName: ld?.leader_player_name ?? null }
      })() : {}),
    })
    // 새로 들어온 픽 전부 — 첫 장을 지금 열고 나머지는 닫힐 때 차례로.
    // 자동 붙임 픽(남은 선수 한 팀으로)은 한 화면에 카드 여러 장으로 함께(2026-12-13 운영진)
    const freshPicks = sorted.filter(p => p.pick_number > lastPickNumberRef.current)
    const groups: PickRevealData[] = []
    for (const pk of freshPicks) {
      const last = groups[groups.length - 1]
      if (pk.is_sweep && last?.group && freshPicks.some(x => x.pick_number === pk.pick_number - 1 && x.is_sweep)) {
        last.group.push(toReveal(pk)); continue
      }
      const one = toReveal(pk)
      if (pk.is_sweep) one.group = [one]
      groups.push(one)
    }
    const data = groups[0]
    revealQueueRef.current = groups.slice(1)
    lastPickNumberRef.current = latest.pick_number
    // 가로채기 판정 — 내가 찍어둔 선수를 다른 팀이 가져갔다. 고른 선수는 이미 사라졌으니
    // 선택도 함께 비운다(빈 선택 상태로 두면 픽 버튼이 없는 선수를 확정하려 든다).
    if (
      !!auth?.teamId
      && selectedPlayerIdRef.current
      && selectedPlayerIdRef.current === latest.player_id
      && latest.team_id !== auth.teamId
    ) {
      selectPlayer(null)
      setStealBanner({
        pickNumber: latest.pick_number,
        playerName: latest.player_name,
        teamName: team?.name ?? '상대 팀',
        teamColor: DRAFT_STAGE_ACCENT,
      })
      toast.warning(`${latest.player_name} 선수를 ${team?.name ?? '상대 팀'}에 빼앗겼습니다 — 다시 골라 주세요`, {
        duration: 4000,
        position: 'bottom-center',
        toasterId: DRAFT_TOASTER,
      })
    }
    if (showLottery) {
      // 추첨 reveal 진행 중 — 픽 reveal 큐잉만, 마운트는 추첨 종료 후
      // 동시에 여러 픽이 들어와도 항상 가장 최신 픽만 보여준다 (overwrite OK)
      pendingRevealRef.current = data
      return
    }
    setPickReveal(data)
  }, [state?.picks, state?.teams, state?.available_players, showLottery, auth?.role, auth?.teamId, selectPlayer])

  // 드래프트 완료 감지 — 이 화면에서 「진행 중 → 완료」로 바뀌는 순간에만 결과 창을 띄운다(2026-12-03 운영진).
  // 이미 끝난 분기를 열 때는 띄우지 않는다 — 「결과 보기」를 눌러야 나온다.
  const finalPrevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const st = state?.draft ? `${state.draft.id}:${state.draft.status}` : null
    const prev = finalPrevStatusRef.current
    finalPrevStatusRef.current = st
    if (!st || !st.endsWith(':completed') || !prev || prev === st || prev.split(':')[0] !== st.split(':')[0]) return
    if (finalDismissedThisSession) return
    // 결과 창 대신 먼저 「드래프트 종료」 도장(2026-12-17 운영진) — 결과는 도장 아래 「결과 보기」로
    setStampPending(true)
  }, [state?.draft?.id, state?.draft?.status, finalDismissedThisSession])
  // 도장은 마지막 지명 카드가 닫힌 뒤(카드 위에 겹치지 않게) 잠깐 쉬었다 찍힌다
  const [stampShown, setStampShown] = useState(false)
  useEffect(() => {
    if (state?.draft?.status !== 'completed') { setStampPending(false); setStampShown(false); return }
    if (!stampPending || stampShown || pickReveal) return
    const t = window.setTimeout(() => setStampShown(true), 700)
    return () => window.clearTimeout(t)
  }, [stampPending, stampShown, pickReveal, state?.draft?.status])

  // 상태가 completed 가 아니게 되면(리셋 등) dismiss 플래그 리셋해 다음 완료 시 다시 자동 표시
  useEffect(() => {
    if (state?.draft?.status !== 'completed' && finalDismissedThisSession) {
      setFinalDismissedThisSession(false)
    }
  }, [state?.draft?.status, finalDismissedThisSession])

  // 라운드 전환 감지 — current_round 가 증가하면 라운드 슬레이트 연출
  const prevRoundRef = useRef<number | null>(null)
  // 슬레이트로 띄울 라운드. 1라운드는 드래프트 시작 연출이 이미 있으므로 제외(아래 조건).
  const [slateRound, setSlateRound] = useState<number | null>(null)
  useEffect(() => {
    const round = state?.draft?.current_round
    if (typeof round !== 'number') return
    if (state?.draft?.status !== 'in_progress') {
      prevRoundRef.current = round
      return
    }
    const prev = prevRoundRef.current
    if (prev != null && round > prev && round > 1) setSlateRound(round)
    prevRoundRef.current = round
  }, [state?.draft?.current_round, state?.draft?.status])

  // 추첨 reveal 이 닫힌 직후 — 큐된 픽 reveal 발화
  useEffect(() => {
    if (!showLottery && pendingRevealRef.current) {
      const queued = pendingRevealRef.current
      pendingRevealRef.current = null
      // 추첨 모달 unmount 트랜지션 여유
      const t = setTimeout(() => setPickReveal(queued), 200)
      return () => clearTimeout(t)
    }
  }, [showLottery])

  // ────────────────── 타이머 ──────────────────
  // getNow() 를 사용해 서버 시간 기준으로 보정된 시각을 쓴다.
  const [now, setNow] = useState<number>(() => Date.now())
  useEffect(() => {
    // 유예(grace) 단계에서는 1초 단위 카운트다운이 더 또렷하게 보이도록 250ms 폴링 — CPU 부담 없음
    const t = setInterval(() => setNow(getNow()), 250)
    return () => clearInterval(t)
  }, [getNow])

  const draftRow = state?.draft
  // 마감 전 남은 초 (0 까지). 마감을 지나도 0 으로 고정 (grace 단계)
  const remainingSeconds = useMemo(() => {
    if (!draftRow?.pick_deadline) return null
    const diff = Math.max(0, Math.floor((new Date(draftRow.pick_deadline).getTime() - now) / 1000))
    // 연출 중에는 서버가 마감을 연출 끝 + 픽 시간으로 잡는다 — 그동안은 꽉 찬 시간에 멈춰 보이게
    // 연장해도 처음 정한 픽 시간을 넘지 않는다(2026-12-13 운영진) — 막대 길이도 픽 시간 그대로
    const cap = draftRow.pick_seconds != null ? draftRow.pick_seconds : diff
    return Math.min(diff, cap)
  }, [draftRow?.pick_deadline, draftRow?.pick_seconds, now])

  // 진행 중인데 마감이 아직 없음 = 공개 연출이 끝나기를 기다리는 구간.
  // 0초/만료로 보이면 안 된다 — 시계는 아직 시작조차 안 했다.
  const clockPending = draftRow?.status === 'in_progress' && !draftRow.pick_deadline

  // ────────────────── 픽별 소요 시간 ──────────────────
  // pick_number → 걸린 초. 기준점(시계 시작)은 **직전 픽의 picked_at** 으로 잡는다.
  // 1픽만 draft.started_at 기준 — 이건 start-draft 시각이다.
  // ⚠ 알려진 오차: 픽 확정 후 시계는 공개 연출이 끝난 뒤에야 시작한다(pick/route 가 pick_deadline=null,
  //   클라이언트가 start-clock). 그래서 여기 값에는 공개 연출 시간(1라운드 약 13.5초, 이후 4.5초)이
  //   그대로 얹혀 있다 — 실제로 「고민한 시간」보다 그만큼 길게 나온다. 최속/최장 시상은 모든 픽에
  //   같은 상수가 얹히므로 순위는 유지되지만(1라운드/이후 경계는 예외), 절대 초수는 과대다.
  //   정확히 재려면 시계 시작 시각을 픽마다 저장해야 한다(미구현).
  // pick_deadline 은 현재 픽 것 하나뿐이고 +30초 연장으로 변형되기까지 해서 과거 픽의
  // 시작 시각을 되돌려 계산할 수 없다 — 그래서 직전 픽 시각을 쓴다.
  // 사람이 고르지 않은 픽 — ① 타이머 만료 자동픽(is_auto) ② 풀이 1명 남아 자동 등록된 마지막 픽.
  // 최속/최장 시상과 스코어보드 "자동" 표시에 쓴다. ②는 서버에 표시가 없어 "완료 + 풀 소진 + 마지막 픽"으로 판정.
  const autoPickNumbers = useMemo(() => {
    const picks = state?.picks ?? []
    const out = picks.filter(p => p.is_auto || p.is_sweep).map(p => p.pick_number)
    if (state?.draft?.status === 'completed' && (state?.available_players?.length ?? 0) === 0 && picks.length > 0) {
      const last = Math.max(...picks.map(p => p.pick_number))
      if (!out.includes(last)) out.push(last)
    }
    return out
  }, [state?.picks, state?.draft?.status, state?.available_players])

  const pickDurations = useMemo(() => {
    const out: Record<number, number> = {}
    const sorted = [...(state?.picks ?? [])].sort((a, b) => a.pick_number - b.pick_number)
    const startedMs = state?.draft?.started_at ? new Date(state.draft.started_at).getTime() : NaN
    let prevMs = Number.isFinite(startedMs) ? startedMs : null
    for (const p of sorted) {
      const t = new Date(p.picked_at).getTime()
      if (!Number.isFinite(t)) continue
      if (prevMs != null && t >= prevMs) out[p.pick_number] = Math.max(0, Math.round((t - prevMs) / 1000))
      prevMs = t
    }
    return out
  }, [state?.picks, state?.draft?.started_at])

  // 유예(grace) 단계 — 마감 후 ~ 마감+GRACE 사이
  const graceInfo = useMemo(() => {
    if (!draftRow?.pick_deadline) return { inGrace: false, remaining: 0 }
    const deadlineMs = new Date(draftRow.pick_deadline).getTime()
    if (Number.isNaN(deadlineMs)) return { inGrace: false, remaining: 0 }
    const elapsedAfterDeadline = now - deadlineMs
    if (elapsedAfterDeadline < 0) return { inGrace: false, remaining: 0 }
    if (elapsedAfterDeadline >= AUTOPICK_GRACE_SECONDS * 1000) return { inGrace: false, remaining: -1 }
    return { inGrace: true, remaining: Math.max(0, Math.ceil((AUTOPICK_GRACE_SECONDS * 1000 - elapsedAfterDeadline) / 1000)) }
  }, [draftRow?.pick_deadline, now])

  // 마감 초과(유예 진입) 토스트.
  // 15초·5초 예고 토스트는 없앴다 — 선수 선택 모달이 헤더에 큰 초시계를 띄우고 있어
  // 같은 정보를 덮는 토스트가 두 번 더 뜨면 선수 목록만 가린다.
  const warnedAtRef = useRef<{ deadline: string | null; warnedGrace: boolean }>({
    deadline: null, warnedGrace: false,
  })
  useEffect(() => {
    if (!draftRow?.pick_deadline || draftRow.status !== 'in_progress') return
    if (warnedAtRef.current.deadline !== draftRow.pick_deadline) {
      // 새 픽 데드라인 — reset
      warnedAtRef.current = { deadline: draftRow.pick_deadline, warnedGrace: false }
    }
    // 유예 진입 — 처음 한 번만
    if (graceInfo.inGrace && !warnedAtRef.current.warnedGrace) {
      warnedAtRef.current.warnedGrace = true
      toast.error(`⏰ 시간 초과 · ${AUTOPICK_GRACE_SECONDS}초 뒤 무작위 자동 지명`, { duration: 5000, position: 'bottom-center', toasterId: DRAFT_TOASTER })
    }
  }, [draftRow?.pick_deadline, draftRow?.status, graceInfo.inGrace])

  // ────────────────── 유예 종료 → 무작위 자동 픽 ──────────────────
  // 같은 마감건에 대해 1번만 호출. 인증 사용자만 트리거.
  // 현재 차례 팀의 단장이 우선, 감독관은 +2s 지연(현재 팀 단장이 끊겼을 때 백업).
  const autoPickFiredRef = useRef<string | null>(null)
  useEffect(() => {
    if (!auth || !draftRow || draftRow.status !== 'in_progress' || !draftRow.pick_deadline) return
    const deadlineKey = draftRow.pick_deadline
    if (autoPickFiredRef.current === deadlineKey) return
    const deadlineMs = new Date(deadlineKey).getTime()
    if (Number.isNaN(deadlineMs)) return
    const graceEndMs = deadlineMs + AUTOPICK_GRACE_SECONDS * 1000
    if (now < graceEndMs) return
    // 트리거 우선순위: 현재 팀 단장(즉시) → 그 외 단장(+1.5s) → 감독관(+2s)
    const isCurrentManager = !!auth.teamId && !!state?.current_team_id && auth.teamId === state.current_team_id
    const isOtherManager = auth.role === 'manager' && !isCurrentManager
    const isSupervisor = auth.role === 'supervisor'
    const delayMs = isCurrentManager ? 0 : isOtherManager ? 1500 : isSupervisor ? 2000 : -1
    if (delayMs < 0) return
    // 지터 윈도우 확인 — 현재 시각이 graceEnd + delay 이상 지났을 때만
    if (now < graceEndMs + delayMs) return
    autoPickFiredRef.current = deadlineKey
    fetch(`/api/leagues/${leagueId}/drafts/${draftId}/auto-pick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
      body: JSON.stringify({
        mode: 'random',
        expected_pick_number: (draftRow.total_picks ?? 0) + 1,
        expected_deadline: draftRow.pick_deadline,
      }),
    }).then(async r => {
      if (!r.ok) {
        // 409 (이미 처리/유예 남음/stale) — 다른 클라가 처리했을 가능성이 큼.
        // 빨간 토스트로 사용자를 놀라게 하지 않고 조용히 무시. 폴링이 정상 결과를 곧 가져온다.
        console.warn('[auto-pick] non-OK response', r.status)
        // 4xx 는 서버가 "이 요청은 무효"라고 답한 것 — ref 를 풀면 250ms 타이머가 매 tick
        // 재요청해 초당 4회씩 같은 거절을 반복한다(2026-09-16 점검). 5xx 만 재시도 대상.
        if (r.status >= 500 && autoPickFiredRef.current === deadlineKey) autoPickFiredRef.current = null
        return
      }
      const data = await r.json().catch(() => ({}))
      if (data?.ok && data?.picked_player_id) {
        const playerName = state?.available_players.find(p => p.id === data.picked_player_id)?.name ?? '선수'
      }
      fetchState()
    }).catch(err => {
      console.warn('[auto-pick] network error', err)
      if (autoPickFiredRef.current === deadlineKey) autoPickFiredRef.current = null
    })
  }, [now, auth, draftRow, leagueId, draftId, state?.current_team_id, state?.available_players, fetchState])

  // ────────────────── 픽 시계 시작 — 공개 연출이 닫힌 뒤 ──────────────────
  // 서버는 픽이 확정돼도 다음 시계를 걸지 않는다(pick_deadline=null). 픽 공개 연출이
  // 도는 동안(1라운드 약 13.5초, 이후 4.5초) 시계가 흐르면 다음 단장이 그만큼을 빼앗긴다.
  // 그래서 연출을 닫은 클라이언트가 start-clock 을 눌러 시계를 시작한다.
  // 라우트가 멱등(조건부 UPDATE)이라 여러 클라가 동시에 눌러도 마감은 한 번만 정해진다.
  const startClockLatchRef = useRef<number | null>(null)
  const revealOpen = pickReveal != null || showLottery
  const fireStartClock = useCallback((latchKey: number) => {
    if (!auth || !draftId) return
    if (startClockLatchRef.current === latchKey) return
    startClockLatchRef.current = latchKey
    fetch(`/api/leagues/${leagueId}/drafts/${draftId}/start-clock`, {
      method: 'POST',
      headers: { 'X-Draft-Code': auth.plain },
    }).then(() => fetchState()).catch(() => {
      // 네트워크 실패는 재시도 대상 — latch 를 풀어 다음 폴링에서 다시 쏜다
      if (startClockLatchRef.current === latchKey) startClockLatchRef.current = null
    })
  }, [auth, draftId, leagueId, fetchState])

  // 마감이 생기면 latch 해제 — 다음 픽에서 다시 발화할 수 있게
  useEffect(() => {
    if (draftRow?.pick_deadline) startClockLatchRef.current = null
  }, [draftRow?.pick_deadline])

  useEffect(() => {
    if (!auth || !draftRow || draftRow.status !== 'in_progress') return
    if (draftRow.pick_deadline) return
    if (revealOpen) return
    fireStartClock(draftRow.total_picks ?? 0)
  }, [auth, draftRow, revealOpen, fireStartClock])

  // 폴백 — 마감이 빈 채로 25초가 지나면 연출이 떠 있어도 시계를 건다.
  // 단장이 자리를 비워 공개 화면을 안 닫으면 나머지 전원이 같이 멈추기 때문.
  const pendingClockKey = draftRow?.status === 'in_progress' && !draftRow.pick_deadline
    ? (draftRow.total_picks ?? 0)
    : null
  useEffect(() => {
    if (pendingClockKey == null || !auth) return
    const t = setTimeout(() => fireStartClock(pendingClockKey), 25_000)
    return () => clearTimeout(t)
  }, [pendingClockKey, auth, fireStartClock])

  // ────────────────── lottery 흐름 (감독관 전용) ──────────────────
  const [actingLottery, setActingLottery] = useState(false)

  // 지명부터 다시(2026-12-04 운영진) — 추첨 순서는 그대로, 픽만 지우고 1라운드 1픽으로
  const [confirmRepick, setConfirmRepick] = useState(false)
  // 「다시 하기」에서 지우는 단추를 한 번 눌러 둔 상태 — 한 번 더 눌러야 지운다(2026-12-12 점검)
  const [isFullscreen, setIsFullscreen] = useState(false)
  useEffect(() => {
    const on = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggleFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen()
      else void document.documentElement.requestFullscreen?.()
    } catch { /* 막힌 브라우저는 그대로 */ }
  }, [])
  const [repickArmed, setRepickArmed] = useState<'full' | 'lottery' | 'picks' | null>(null)
  async function restartPicks(mode: 'full' | 'lottery' | 'picks') {
    setConfirmRepick(false)
    if (!auth || auth.role !== 'supervisor') return
    const r = await fetch(`/api/admin/leagues/${leagueId}/drafts/${draftId}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
      body: JSON.stringify({ mode }),
    }).catch(() => null)
    if (!r) { toast.error('연결이 끊겼어요. 다시 눌러 주세요'); return }
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { toast.error((d as { error?: string })?.error ?? '다시 시작 실패'); return }
    toast.success(mode === 'full' ? '세션 설정 단계로 돌아갔어요' : mode === 'lottery' ? '추첨 시작 전으로 돌아갔어요' : '지명을 처음부터 다시 시작해요')
  }

  // 마지막 지명 하나만 되돌리기(2026-12-04 운영진) — 잘못 누른 픽 하나 때문에 전부 지우지 않게
  async function undoLastPick(expected: number) {
    setConfirmRepick(false)
    if (!auth || auth.role !== 'supervisor') return
    const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/undo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
      body: JSON.stringify({ expected_pick_number: expected }),
    }).catch(() => null)
    if (!r) { toast.error('연결이 끊겼어요. 다시 눌러 주세요'); return }
    const d = await r.json().catch(() => ({})) as { error?: string; undone?: { pick_number: number; player_name: string } } | undefined
    if (!r.ok) { toast.error(d?.error ?? '되돌리기 실패'); fetchState(); return }
    revealQueueRef.current = []
    setPickReveal(null)
    toast.success(`${d?.undone?.pick_number ?? ''}픽 ${d?.undone?.player_name ?? ''} 지명을 되돌렸어요`)
    fetchState()
  }

  async function openLotteryScreen() {
    if (!auth || auth.role !== 'supervisor') return
    try { primeAudio() } catch { /* ignore */ }
    setActingLottery(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/lottery/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
        // 테스트 세션은 단장 준비 없이도 연다(혼자 테스트)
        body: JSON.stringify(state?.draft?.is_test ? { force: true } : {}),
      })
      const data = await r.json().catch(() => ({})) as { error?: string }
      if (!r.ok) { toast.error(data.error ?? '실패'); return }
      // 대기 화면을 따로 두지 않고 바로 순서를 뽑아 둔다 — 커튼(START)이 대기 화면을 대신한다(2026-12-04 점검 4단계).
      //   순서는 서버에만 있고 공개는 무대 위 「추첨 시작」 뒤다.
      const r2 = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/lottery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
      })
      if (!r2.ok) { const d2 = await r2.json().catch(() => ({})); toast.error((d2 as { error?: string }).error ?? '추첨 실패 · 「추첨 시작」 다시 누르기') }
      fetchState()
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      setActingLottery(false)
    }
  }

  function copyDraftLink() {
    const qn = quarterName || (year && quarter ? `${String(year).slice(2)}.${quarter}Q` : null)
    const url = qn && orgSlug
      ? `${window.location.origin}${draftShortPath(orgSlug, qn)}`
      : window.location.href
    void navigator.clipboard.writeText(url).then(() => toast.success('링크 복사됨'), () => toast.error('복사 실패 · ' + url))
  }

  /** 커튼 START(준비 체크 단계, 2026-12-17 운영진) — 추첨 대기 열기 → 순서 뽑기 → 커튼 걷기를 한 번에 */
  async function openAndStart(force: boolean) {
    if (!auth || auth.role !== 'supervisor' || !state?.draft) return
    try { primeAudio() } catch { /* ignore */ }
    const h = { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain }
    const base = `/api/leagues/${leagueId}/drafts/${draftId}`
    try {
      const st = state.draft.status
      const steps: [string, object][] = []
      if (st === 'ready_check') steps.push(['/lottery/open', force ? { force: true } : {}])
      if (!state.draft.lottery_done) steps.push(['/lottery', {}])
      steps.push(['/lottery/go', {}])
      for (const [path, body] of steps) {
        const r = await fetch(base + path, { method: 'POST', headers: h, body: JSON.stringify(body) })
        if (!r.ok) { const d = await r.json().catch(() => ({})); toast.error((d as { error?: string }).error ?? '시작 실패'); return }
      }
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      void fetchState()
    }
  }

  async function runLottery() {
    if (!auth || auth.role !== 'supervisor') return
    try { primeAudio() } catch { /* ignore */ }
    setActingLottery(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/lottery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
      })
      const data = await r.json()
      if (!r.ok) { toast.error(data.error ?? '추첨 실패'); return }
      fetchState()
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      setActingLottery(false)
    }
  }

  /** 레이스 출발 — 순서는 이미 정해져 있고, 이 버튼이 모두의 화면에서 공을 굴린다 */
  async function startDraw() {
    if (!auth || auth.role !== 'supervisor') return
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/lottery/go`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
        body: JSON.stringify({ stage: 'draw' }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) toast.error((data as { error?: string }).error ?? '시작 실패')
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      fetchState()
    }
  }

  /** 2픽부터 「N픽 추첨」(2026-12-06 운영진) — round = 1(2픽) · 2(3픽) … */
  async function startDrawNext(round: number) {
    if (!auth || auth.role !== 'supervisor') return
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/lottery/go`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
        body: JSON.stringify({ stage: 'next', round }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) toast.error((data as { error?: string }).error ?? '추첨 실패')
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      fetchState()
    }
  }

  async function startRace() {
    if (!auth || auth.role !== 'supervisor') return
    try { primeAudio() } catch { /* ignore */ }
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/lottery/go`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) { toast.error((data as { error?: string }).error ?? '출발 실패'); return }
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      fetchState()
    }
  }

  async function startDraft() {
    if (!auth || auth.role !== 'supervisor') return
    try { primeAudio() } catch { /* ignore */ }
    setActingLottery(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/start-draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
      })
      const data = await r.json().catch(() => ({})) as { error?: string }
      if (!r.ok) { toast.error(data.error ?? '시작 실패'); return }
      fetchState()
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      setActingLottery(false)
    }
  }

  // ────────────────── READY 토글 ──────────────────
  const [togglingReady, setTogglingReady] = useState(false)
  async function toggleReady() {
    if (!auth || !state?.draft) return
    // 준비는 팀장(단장)만 — 총무 준비는 없앴다(2026-12-04 점검 4단계 · 총무는 「추첨 화면 열기」가 곧 준비)
    if (!auth.teamId) return
    setTogglingReady(true)
    try {
      const ready_state = state.draft.ready_state ?? {}
      const currentlyReady = !!ready_state[auth.teamId]
      for (const b of [{ team_id: auth.teamId, ready: !currentlyReady }]) {
        const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/ready`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
          body: JSON.stringify(b),
        })
        const data = await r.json().catch(() => ({}))
        if (!r.ok) { toast.error((data as { error?: string }).error ?? '준비 변경 실패'); return }
      }
      fetchState()
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      setTogglingReady(false)
    }
  }

  // 혼자 테스트(2026-12-03 운영진) — 테스트 세션에서 총무(어드민)는 지금 차례 팀의 단장을 대신한다.
  // 서버도 테스트 세션에서만 총무 코드로 픽·연장을 받는다(verifyDraftCode).
  function actingTeamId(): string | null {
    if (!auth) return null
    if (auth.role === 'manager') return auth.teamId
    if (auth.role === 'supervisor' && state?.draft?.is_test) return state?.current_team_id ?? null
    // 운영진 겸 팀장(실전) — 자기 팀 차례에만
    if (auth.role === 'supervisor' && auth.teamId && state?.current_team_id === auth.teamId) return auth.teamId
    return null
  }

  // ────────────────── 픽 연장 ──────────────────
  // extending 락으로 스팸 클릭이 여러 번의 연장을 소비하는 것을 방지.
  async function extendPick() {
    const actTeam = actingTeamId()
    if (!auth || !actTeam) return
    if (extending) return
    setExtending(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/extend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain },
        body: JSON.stringify({ team_id: actTeam }),
      })
      const data = await r.json().catch(() => ({})) as { error?: string }
      if (!r.ok) { toast.error(data.error ?? '연장 실패'); return }
      fetchState()
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      setExtending(false)
    }
  }

  // 실제 픽 제출 — 선수 선택 모달의 확정 바에서 호출.
  // playerId 를 명시적으로 받아 모달 상태와 selectedPlayerId 의 desync 위험 차단.
  async function makePick(playerId: string) {
    const actTeam = actingTeamId()
    if (!auth || !actTeam || !playerId) return
    // 앞 지명 카드를 일찍 닫았어도 다른 기기는 아직 그 카드를 본다 — 시계가 돌기 시작한 뒤에만 지명(서버도 막는다, 2026-12-17)
    const dl = draftRow?.pick_deadline ? new Date(draftRow.pick_deadline).getTime() : null
    if (dl == null || dl - getNow() > (draftRow?.pick_seconds ?? PICK_SECONDS) * 1000 + 500) {
      toast('앞 지명 공개 중 · 시계가 돌면 지명할 수 있어요', { position: 'bottom-center', toasterId: DRAFT_TOASTER })
      return
    }
    try { primeAudio() } catch { /* ignore */ }
    setPicking(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/pick`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Draft-Code': auth.plain,
        },
        body: JSON.stringify({ team_id: actTeam, league_player_id: playerId }),
      })
      const data = await r.json().catch(() => ({})) as { error?: string }
      if (!r.ok) {
        toast.error(data.error ?? '지명 실패', { position: 'bottom-center', toasterId: DRAFT_TOASTER })
      } else {
        // 본 화면에서 폭죽 이팩트(DraftPickReveal)가 메인 피드백.
        // 단장 본인은 클릭 직후 빠른 확인용으로 작은 토스트만.
        selectPlayer(null)
        // 확정됐으면 모달을 닫는다 — 열린 채로 두면 이미 뽑힌 선수가 잠깐 남아 다시 눌린다.
        setPickModalOpen(false)
        fetchState()
      }
    } catch {
      toast.error('네트워크 오류')
    } finally {
      setPicking(false)
    }
  }


  const draft = state?.draft
  const teamsById = Object.fromEntries((state?.teams ?? []).map(t => [t.id, t]))
  // 혼자 테스트(테스트 세션의 총무)에서는 「내 팀」 = 지금 차례 팀
  const myTeamId = auth?.role === 'supervisor' && draft?.is_test ? (state?.current_team_id ?? null) : (auth?.teamId ?? null)
  const myTeam = myTeamId ? teamsById[myTeamId] : null
  const currentTeam = state?.current_team_id ? teamsById[state.current_team_id] : null
  const soloTest = auth?.role === 'supervisor' && !!draft?.is_test
  // 다시 하기·나가기 = 시험 세션, 또는 아직 시작 안 한 분기의 실전 세션만(2026-12-04 운영진 — 서버도 막는다)
  const quarterStarted = year != null && quarter != null
    && `${year}-${String((quarter - 1) * 3 + 1).padStart(2, '0')}-01` <= new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const lastPick = (draft?.status === 'in_progress' || draft?.status === 'completed') && state?.picks?.length
    ? state.picks.reduce((m, p) => (p.pick_number > m.pick_number ? p : m))
    : null
  const canRedo = auth?.role === 'supervisor' && (!!draft?.is_test || !quarterStarted)
  const isMyTurn = !!(state?.current_team_id && draft?.status === 'in_progress'
    && ((!!auth?.teamId && state.current_team_id === auth.teamId) || soloTest))

  // ────────────────── 내 차례 알림 (오디오 + 타이틀 깜빡임) ──────────────────
  // 백그라운드 탭에 있는 단장도 자기 차례 진입을 알아챌 수 있도록.
  // false→true 전환에서만 발화하고, true→false 전환에서 타이틀을 복구한다.
  const wasMyTurnRef = useRef(false)
  const originalTitleRef = useRef<string | null>(null)
  useEffect(() => {
    if (isMyTurn && !wasMyTurnRef.current) {
      wasMyTurnRef.current = true
      try { playMyTurnBeep() } catch { /* ignore */ }
      if (typeof document !== 'undefined') {
        if (originalTitleRef.current == null) originalTitleRef.current = document.title
        document.title = '🔔 내 차례! · 드래프트'
        const interval = setInterval(() => {
          if (typeof document === 'undefined') return
          document.title = document.title.startsWith('🔔') ? '⏰ 픽하세요 · 드래프트' : '🔔 내 차례! · 드래프트'
        }, 1500)
        return () => {
          clearInterval(interval)
          if (typeof document !== 'undefined' && originalTitleRef.current != null) {
            document.title = originalTitleRef.current
          }
        }
      }
    }
    if (!isMyTurn && wasMyTurnRef.current) {
      wasMyTurnRef.current = false
      if (typeof document !== 'undefined' && originalTitleRef.current != null) {
        document.title = originalTitleRef.current
      }
    }
  }, [isMyTurn])

  // ────────────────── 카운트다운 비프 + 진동 (내 차례 한정) ──────────────────
  // 관전 화면에만 있고 포털엔 없었다 — 단장이 폰을 주머니에 넣고 있으면 마감을 모른다.
  // 10초부터 1초마다 비프, 10초 진입과 만료 시점에 진동 1회씩.
  const beepStateRef = useRef<{ deadline: string | null; lastSec: number | null; vibrated10: boolean; vibratedExpiry: boolean }>({
    deadline: null, lastSec: null, vibrated10: false, vibratedExpiry: false,
  })
  useEffect(() => {
    if (!isMyTurn) return
    const dl = draftRow?.pick_deadline ?? null
    if (!dl || draftRow?.status !== 'in_progress') return
    if (beepStateRef.current.deadline !== dl) {
      beepStateRef.current = { deadline: dl, lastSec: null, vibrated10: false, vibratedExpiry: false }
    }
    const st = beepStateRef.current
    const vibrate = () => {
      try { navigator.vibrate?.([60, 40, 60]) } catch { /* 미지원 브라우저 */ }
    }
    if (remainingSeconds != null && !graceInfo.inGrace && remainingSeconds <= 10) {
      if (remainingSeconds > 0 && st.lastSec !== remainingSeconds) {
        st.lastSec = remainingSeconds
        try { playBeep(remainingSeconds <= 3) } catch { /* ignore */ }
      }
      if (!st.vibrated10) { st.vibrated10 = true; vibrate() }
    }
    if (graceInfo.inGrace && !st.vibratedExpiry) { st.vibratedExpiry = true; vibrate() }
  }, [isMyTurn, remainingSeconds, graceInfo.inGrace, draftRow?.pick_deadline, draftRow?.status])

  // 마지막 픽 자동 등록은 없앴다(2026-12-06 운영진) — 한 명만 남아도 팀장이 직접 뽑는다.

  // 내 차례 — 외곽 래퍼가 살짝 밝아졌다 돌아온다(팀 색 틴트는 2026-12-04 팀 색 폐지로 뺐다)
  const myTurnOn = isMyTurn && !!myTeam

  // ────────────────── 선수 선택 모달 자동 오픈 ──────────────────
  // 내 차례가 되면 pick_deadline 당 딱 한 번 자동으로 연다. 사용자가 닫았는데 폴링(1.5초)마다
  // 다시 열리면 스코어보드를 볼 수가 없다 → deadline 을 latch 로 써서 픽당 1회로 묶는다.
  const autoOpenedDeadlineRef = useRef<string | null>(null)
  // 시작 안내(약 9초) 동안은 첫 픽 창을 열지 않는다 — 서버도 그동안 첫 픽을 막는다(2026-12-03 운영진)
  const [introTick, setIntroTick] = useState(0)
  const introLeftMs = draftRow?.status === 'in_progress' && (draftRow.total_picks ?? 0) === 0 && draftRow.started_at
    ? new Date(draftRow.started_at).getTime() + 10_000 - getNow() : 0  // 서버(9초)보다 1초 여유 · 서버 시각 기준(2026-12-04 — 기기 시계가 틀리면 「멘트 중」이 너무 길거나 짧았다)
  useEffect(() => {
    if (introLeftMs <= 0) return
    const t = window.setTimeout(() => setIntroTick(x => x + 1), introLeftMs + 50)
    return () => window.clearTimeout(t)
  }, [introLeftMs > 0, introTick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (introLeftMs > 0) { setPickModalOpen(false); return }
    if (!isMyTurn) {
      // 내 차례가 끝나면 열려 있던 모달을 닫는다(남의 차례에 선수 목록이 떠 있으면 오조작).
      setPickModalOpen(false)
      return
    }
    // latch 키를 pick_deadline 이 아니라 total_picks 로 잡는다 — 마감은 시계 시작(null→값)과
    // 연장(+15s)으로 픽 도중에도 바뀌어서, 사용자가 닫은 모달이 그때마다 다시 열렸다.
    // 총무는 현장 화면에 늘 띄워 두므로 지명 창을 저절로 열지 않는다 — 「지명하기」를 눌렀을 때만(2026-12-18 운영진)
    if (auth?.role === 'supervisor') return
    const key = `pick:${draftRow?.total_picks ?? 0}`
    if (autoOpenedDeadlineRef.current === key) return
    autoOpenedDeadlineRef.current = key
    setPickModalOpen(true)
  }, [isMyTurn, draftRow?.total_picks, introTick, auth?.role]) // eslint-disable-line react-hooks/exhaustive-deps

  // 모달 (b) 영역용 파생값
  const myPicks = useMemo(
    () => (state?.picks ?? [])
      .filter(p => p.team_id === myTeamId)
      .sort((a, b) => a.pick_number - b.pick_number),
    [state?.picks, myTeamId],
  )
  const myCaptainPhoto = useMemo(
    () => (state?.leaders ?? []).find(l => l.team_id === myTeamId)?.leader_photo_url ?? null,
    [state?.leaders, myTeamId],
  )
  const myCaptainName = useMemo(
    () => (state?.leaders ?? []).find(l => l.team_id === myTeamId)?.leader_player_name ?? null,
    [state?.leaders, myTeamId],
  )

  const statusNow = state?.draft?.status
  useEffect(() => { if (statusNow) onStatus?.(statusNow) }, [statusNow, onStatus])

  // 준비 단계 → 준비 체크 열기(2026-12-03 — 드래프트 탭에서 시작 단추가 사라졌다)
  const [openingReady, setOpeningReady] = useState(false)
  const setupDirty = useDraftSetupDirty()
  // 세션을 열 때 테스트·실전 고르기(2026-12-17 운영진) — 처음 값은 지금 세션
  const [openAsTest, setOpenAsTest] = useState<boolean | null>(null)
  const openTest = openAsTest ?? !!state?.draft?.is_test
  async function openReadyCheck() {
    if (!auth || !state?.draft) return
    if (isDraftSetupDirty()) { toast.error('드래프트 설정이 저장 안 됐어요. 「설정 저장」을 먼저 눌러 주세요'); scrollToDraftSave(); return }
    setOpeningReady(true)
    // 통신 오류 한 번에 단추가 영영 잠기던 것(2026-12-12 점검) — 실패해도 잠금을 푼다
    const res = await fetch(`/api/leagues/${leagueId}/drafts/${state.draft.id}/open-ready`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain }, body: JSON.stringify({ is_test: openTest }) }).catch(() => null)
    setOpeningReady(false)
    if (!res) { toast.error('연결이 끊겼어요. 다시 눌러 주세요'); return }
    if (res.ok) { void fetchState() }
    else { const d = await res.json().catch(() => ({})); toast.error((d as { error?: string }).error ?? '시작 실패') }
  }

  // 테스트 세션 혼자 시험 — 준비 체크를 건너뛰고 추첨까지 바로(추첨 연출은 보임, 2026-12-03 운영진).
  // 순서는 추첨으로 정해지고, 운영진이 차례가 온 팀 대신 고른다(actingTeamId).
  async function soloQuickStart() {
    if (!auth || !state?.draft) return
    if (state.draft.status === 'setup' ? !openTest : !state.draft.is_test) return
    if (isDraftSetupDirty()) { toast.error('드래프트 설정이 저장 안 됐어요. 「설정 저장」을 먼저 눌러 주세요'); scrollToDraftSave(); return }
    try { primeAudio() } catch { /* ignore */ }
    setOpeningReady(true)
    const h = { 'Content-Type': 'application/json', 'X-Draft-Code': auth.plain }
    const base = `/api/leagues/${leagueId}/drafts/${state.draft.id}`
    try {
      for (const [path, body] of [['/open-ready', { is_test: true }], ['/lottery/open', { force: true }], ['/lottery', {}]] as const) {
        const r = await fetch(base + path, { method: 'POST', headers: h, body: JSON.stringify(body) })
        if (!r.ok) { const d = await r.json().catch(() => ({})); toast.error((d as { error?: string }).error ?? '시작 실패'); return }
      }
      // 추첨 연출은 보여 준다(2026-12-03 운영진) — 끝나면 「드래프트 시작」 단추로 1픽
    } catch {
      toast.error('연결이 끊겼어요. 다시 눌러 주세요')
    } finally {
      setOpeningReady(false)
      void fetchState()
    }
  }

  // ────────────────── 사회자 목소리 (2026-12-03) ──────────────────
  // 상태가 「바뀌는 순간」에만 말한다(첫 로드·새로고침에서는 지난 일을 다시 말하지 않는다).
  // 2026-12-03 운영진: 켜고 끄기는 세션을 만들 때 어드민이 정한다(league_drafts.voice_on) — 진행 중엔 못 바꾼다
  const voiceOn = (state?.draft as { voice_on?: boolean } | undefined)?.voice_on === true
  useEffect(() => {
    setVoiceOn(voiceOn)
    if (!voiceOn) return
    // 폰은 화면을 한 번 눌러야 소리가 난다 — 첫 터치에서 재생 권한을 연다
    const prime = () => { primeVoice(); resumeBgm() }
    window.addEventListener('pointerdown', prime, { once: true })
    return () => window.removeEventListener('pointerdown', prime)
  }, [voiceOn])
  useEffect(() => {
    // 소리 안내는 한 장으로(2026-12-17 — 첫 안내 알림과 같은 자리·같은 id 라 겹쳐 쌓이지 않는다)
    onVoiceFail(() => toast('화면을 한 번 누르면 소리가 나와요', { id: 'draft-sound-tap', position: 'top-center' }))
    return () => { onVoiceFail(null); stopVoice(); playBgm(null) }
  }, [])
  // 화면 꺼짐 막기 — 드래프트가 진행 중인 동안만(2026-12-03 운영진). 다른 앱으로 넘어가면 브라우저가 풀고, 돌아오면 다시 건다
  const liveStatus = state?.draft?.status
  useEffect(() => {
    if (liveStatus !== 'in_progress' && liveStatus !== 'ready_check' && liveStatus !== 'lottery_waiting' && liveStatus !== 'lottery_done') return
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    if (!nav.wakeLock) return
    let lock: { release: () => Promise<void> } | null = null
    let alive = true
    const grab = () => { if (document.visibilityState === 'visible') nav.wakeLock!.request('screen').then(l => { if (alive) lock = l; else l.release() }).catch(() => {}) }
    grab()
    document.addEventListener('visibilitychange', grab)
    return () => { alive = false; document.removeEventListener('visibilitychange', grab); lock?.release().catch(() => {}) }
  }, [liveStatus])
  // 집중 화면 — 진행 중엔 온볼 메뉴를 숨긴다(2026-12-03 운영진)
  //   추첨이 끝난 뒤(lottery_done)부터 — 지명 시작 전 온볼 화면이 끼지 않게(2026-12-17 운영진)
  useEffect(() => {
    if (liveStatus !== 'in_progress' && liveStatus !== 'lottery_done') return
    document.documentElement.classList.add('mm-draft-focus')
    window.scrollTo({ top: 0 })
    return () => document.documentElement.classList.remove('mm-draft-focus')
  }, [liveStatus])
  // 현장 배경 — 추첨 끝 ~ 드래프트 끝(완료 화면 포함)까지 나무 바닥 대신 무대 그림을 깐다(2026-12-17 운영진)
  const arenaOn = liveStatus === 'lottery_done' || liveStatus === 'in_progress' || liveStatus === 'completed'
  useEffect(() => {
    if (!arenaOn) return
    document.documentElement.classList.add('mm-draft-arena')
    return () => document.documentElement.classList.remove('mm-draft-arena')
  }, [arenaOn])
  // 큰 화면 글씨 키우기(2026-12-19 운영진 「대형 스크린에서 글씨가 작았다」) — 지명 중·끝난 화면만.
  //   추첨 결과 무대(lottery_done)는 그림 위 자리가 정해져 있어 글씨를 키우면 순서판이 현수막을 덮는다
  const bigText = liveStatus === 'in_progress' || liveStatus === 'completed'
  useEffect(() => {
    if (!bigText) return
    document.documentElement.classList.add('mm-draft-big')
    return () => document.documentElement.classList.remove('mm-draft-big')
  }, [bigText])
  // 채팅 안 진행 띠 — 방금 지명(2026-12-03 운영진 「채팅 중에도 진행을 알게」)
  const lastPickLine = useMemo(() => {
    const p = [...(state?.picks ?? [])].sort((a, b) => b.pick_number - a.pick_number)[0]
    if (!p) return null
    const t = state?.teams.find(x => x.id === p.team_id)
    return { team: t?.name ?? '', player: p.player_name, round: p.round_number }
  }, [state?.picks, state?.teams])
  // 목소리 미리 받기 — 진행 중 · 목소리 켠 기기만(팀·선수 사이 틈을 없앤다)
  const poolKey = (state?.available_players ?? []).map(p => p.id).join(',')
  useEffect(() => {
    if (!voiceOn || liveStatus !== 'in_progress') return
    prefetchVoice([...(state?.teams ?? []).map(t => teamClip(t.id, t.name)).filter((x): x is string => !!x), ...poolKey.split(',').filter(Boolean).map(id => `player_${id}`), 'auto_pick', 'pick_made'])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceOn, liveStatus, poolKey])
  const voicePrevRef = useRef<{ id: string; status: string; race: string | null; draw: string | null; next: number; deadline: string | null; picks: number; round: number; clockKey: string | null } | null>(null)
  useEffect(() => {
    const d = state?.draft
    if (!d) return
    const cur = { id: d.id, status: d.status, race: d.race_started_at ?? null, draw: d.draw_started_at ?? null, next: (d.draw_next_at ?? []).length, deadline: d.pick_deadline ?? null, picks: d.total_picks, round: d.current_round, clockKey: voicePrevRef.current?.clockKey ?? null }
    const prev = voicePrevRef.current
    voicePrevRef.current = cur
    // 들어온 시점에 맞는 첫 안내(2026-12-17 운영진 — 관중은 대부분 폰으로 늦게 들어와 「추첨을 시작하겠습니다」를 못 들었다).
    //   이 탭에서 한 번만(새로고침해도 다시 안 함) · 폰은 화면을 처음 누를 때 나온다(브라우저가 누르기 전 소리를 막는다).
    if ((!prev || prev.id !== cur.id) && voiceOn) {
      const clips = entryIntroClips(cur)
      let heard = false
      try { heard = sessionStorage.getItem(`draft_intro:${cur.id}`) === '1' } catch { /* ignore */ }
      if (clips.length && !heard) {
        try { sessionStorage.setItem(`draft_intro:${cur.id}`, '1') } catch { /* ignore */ }
        const id = cur.id
        const play = () => { if (voicePrevRef.current?.id === id) say(...entryIntroClips(voicePrevRef.current)) }
        if (voiceReady()) window.setTimeout(play, 300)
        else {
          // 첫 누름에서 소리 칸을 여는 것(primeVoice)이 먼저 돌고, 끝나면 이어서 말한다
          const tid = toast('화면을 한 번 누르면 안내 방송이 나와요', { id: 'draft-sound-tap', position: 'top-center', duration: 6000 })
          window.addEventListener('pointerdown', () => { toast.dismiss(tid); window.setTimeout(play, 50) }, { once: true })
        }
      }
    }
    // 다른 세션(분기)으로 바뀐 첫 순간은 「바뀜」이 아니다 — 지난 분기를 열 때 완료 안내가 울렸다(2026-12-03)
    if (!prev || prev.id !== cur.id || !voiceOn) return
    if (prev.status !== cur.status) {
      // 추첨 화면이 열리는 순간(대기 단계는 1초 안에 지나간다 — 2026-12-04 점검 4단계에서 「추첨 화면 열기」 한 번으로 합침)
      const lotteryPhase = (x: string) => x === 'ready_check' || x === 'lottery_waiting' || x === 'lottery_done'
      if (lotteryPhase(cur.status) && !lotteryPhase(prev.status) && !cur.race) { try { sessionStorage.setItem(`draft_intro:${cur.id}`, '1') } catch { /* ignore */ } window.setTimeout(() => { const v = voicePrevRef.current; if (v && lotteryPhase(v.status) && !v.race) say('lottery_open') }, 300) }
      // 남은 추첨 안내는 버리고 1라운드 안내(「1픽, 누가 지명될까요?」)를 먼저 — 「시작하세요」는 픽 시계가 도는 순간(아래, 2026-12-04 운영진)
      else if (cur.status === 'in_progress' && prev.status !== 'in_progress') { stopVoice(); say('round_1') }
      // 방금(2분 안) 끝난 경우만 — 이미 끝난 분기(4Q 탭 등)를 열 때 상태가 늦게 채워지며 울렸다(2026-12-03)
      else if (cur.status === 'completed' && d.completed_at && Date.now() - new Date(d.completed_at).getTime() < 120_000) {
        const id = cur.id
        window.setTimeout(() => { if (voicePrevRef.current?.id === id) say('draft_end') }, 4000)
      }
    }
    // 첫 픽 시계가 도는 순간 「시작하세요」(2026-12-04 운영진 — 공개 연출 대기 중에 먼저 나왔다)
    if (cur.status === 'in_progress' && cur.picks === 0 && cur.deadline && !prev.deadline) say('draft_start')
    // 커튼이 걷히고 총무가 들어선 뒤 첫 멘트(2026-12-04 운영진)
    if (!prev.race && cur.race && (cur.status === 'lottery_waiting' || cur.status === 'lottery_done')) playSfx('curtain')
    if (!prev.draw && cur.draw && (cur.status === 'lottery_waiting' || cur.status === 'lottery_done')) say('lottery_go')  // 두 번째 「추첨 시작」 — 총무가 버튼을 누르는 때
    // 2픽부터 버튼을 누른 때(2026-12-06 운영진) — 「N픽 주인공은…」(녹음 파일이 있을 때만)
    if (cur.next > prev.next && cur.status === 'lottery_done') say(`lottery_go_${cur.next + 1}`)
    // 추첨 완료 안내는 결과 목록이 화면에 뜬 순간에 한다(DraftLotteryReveal onResult, 2026-12-03 운영진)
    if (cur.picks > prev.picks) {
      const latest = [...(state?.picks ?? [])].sort((a, b) => b.pick_number - a.pick_number)[0]
      if (latest) {
        // 사람(또는 시간 초과)이 뽑은 픽만 지금 부른다 — 남은 선수 자동 붙임은 그 카드 화면이 열릴 때 함께(아래 effect).
        // 「시간이 지나」(auto_pick)는 진짜 시간 초과일 때만(2026-12-13 — 자동 붙임에서 잘못 나왔다)
        const fresh = [...(state?.picks ?? [])].filter(p => p.pick_number > prev.picks && !p.is_sweep).sort((a, b) => a.pick_number - b.pick_number)
        // 팀 첫 픽(1라운드) = 암전 연출(2026-12-15 운영진) — 북소리 + 팀 이름만 먼저, 지명 소리·선수 이름은 카드가 뒤집힐 때
        const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        const firstPick = fresh.length === 1 && fresh[0].round_number === 1 && !reduced
        if (firstPick) {
          const pk = fresh[0]
          const tm = state?.teams.find(t => t.id === pk.team_id)
          playSfx('drumroll_only', 0.55)
          say(pk.is_auto ? 'auto_pick' : null, teamClip(pk.team_id, tm?.name))
          const id = cur.id
          window.setTimeout(() => { if (voicePrevRef.current?.id === id) playSfx('pick', 0.5) }, FIRST_PICK_INTRO_MS)
          window.setTimeout(() => { if (voicePrevRef.current?.id === id) say(`player_${pk.player_id}`) }, FIRST_PICK_INTRO_MS + 1600)
        } else {
          playSfx('pick', 0.5)
          const ids: (string | null)[] = []
          for (const pk of fresh) {
            const tm = state?.teams.find(t => t.id === pk.team_id)
            ids.push(pk.is_auto ? 'auto_pick' : null, teamClip(pk.team_id, tm?.name), `player_${pk.player_id}`)
          }
          if (ids.length) say(...ids)
        }
      }
    }
  }, [state?.draft, state?.picks, state?.teams, voiceOn])
  // 자동 붙임 카드 화면(여러 장 한 번에)이 열리는 순간 — 팀 이름 한 번 + 선수 이름 차례로(2026-12-13 운영진)
  const sweepKey = pickReveal?.group ? pickReveal.pickNumber : null
  useEffect(() => {
    if (!voiceOn || sweepKey == null || !pickReveal?.group) return
    const g = pickReveal.group
    const tm = state?.teams.find(t => t.name === g[0].teamName)
    say(teamClip(tm?.id ?? '', g[0].teamName), ...g.map(x => x.playerId ? `player_${x.playerId}` : null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sweepKey, voiceOn])
  // 타임아웃(+15초) 알림(2026-12-14 운영진) — 어느 팀이든 연장하면 모든 화면에 크게 띄우고, 목소리 켠 기기는 방송한다.
  //   팀별 연장 횟수(extensions_used)가 늘어난 순간을 잡는다(누른 기기만이 아니라 보는 사람 모두).
  const extPrevRef = useRef<{ id: string; ext: Record<string, number>; deadline: string | null } | null>(null)
  const [timeoutBanner, setTimeoutBanner] = useState<{ key: number; team: string; added: number } | null>(null)
  useEffect(() => {
    const d = state?.draft
    if (!d) return
    const cur = { id: d.id, ext: d.extensions_used ?? {}, deadline: d.pick_deadline ?? null }
    const prev = extPrevRef.current
    extPrevRef.current = cur
    if (!prev || prev.id !== cur.id || d.status !== 'in_progress') return
    const tid = Object.keys(cur.ext).find(k => (cur.ext[k] ?? 0) > (prev.ext[k] ?? 0))
    if (!tid) return
    const name = state?.teams.find(t => t.id === tid)?.name ?? ''
    // 더해진 초 — 시간이 남아 있던 때는 마감 차이 그대로(픽 시간 상한에 걸리면 15초보다 적다) · 유예 중이면 15초
    let added = 15
    if (prev.deadline && cur.deadline) {
      const before = new Date(prev.deadline).getTime()
      if (before > getNow()) added = Math.max(1, Math.min(15, Math.round((new Date(cur.deadline).getTime() - before) / 1000)))
    }
    setTimeoutBanner({ key: Date.now(), team: name, added })
    say(...timeoutClips(name))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.draft?.id, state?.draft?.extensions_used, state?.draft?.status])
  useEffect(() => {
    if (!timeoutBanner) return
    const t = window.setTimeout(() => setTimeoutBanner(null), 4000)
    return () => window.clearTimeout(t)
  }, [timeoutBanner])
  // 라운드 장면이 뜨는 순간 라운드 안내(장면이 목소리 길이만큼 머문다)
  const slateShown = pickReveal ? null : slateRound
  useEffect(() => {
    if (!voiceOn || slateShown == null || slateShown < 2 || slateShown > 5) return
    say(`round_${slateShown}`)
  }, [slateShown, voiceOn])
  // 커튼 대기 멘트(lottery_wait_1·2)는 뺐다(2026-12-06 운영진 — 커튼 전 안내는 lottery_open 한 번이면 된다)
  // 배경음악(2026-12-04 운영진) — 커튼 대기 = 신나는 음악 · 추첨 중 = 긴장 음악 · 진행이 시작되면 끈다
  // 2026-12-05 운영진: 커튼 대기도 추첨 음악 하나로(커튼이 걷힐 때 음악이 바뀌지 않게)
  const bgmScene = !voiceOn ? null
    : (draftRow?.status === 'ready_check' || draftRow?.status === 'lottery_waiting' || draftRow?.status === 'lottery_done') ? 'bgm_lottery'
    : draftRow?.status === 'in_progress' ? 'bgm_draft'   // 지명 중 배경음악(2026-12-04 운영진, ElevenLabs)
    : null
  useEffect(() => { playBgm(bgmScene) }, [bgmScene])
  // 10초 남음 — 마감마다 한 번
  useEffect(() => {
    if (!voiceOn || draftRow?.status !== 'in_progress' || !draftRow.pick_deadline) return
    if (remainingSeconds !== 10) return
    const p = voicePrevRef.current
    if (!p || p.clockKey === draftRow.pick_deadline) return
    p.clockKey = draftRow.pick_deadline
    say('clock_10')
  }, [voiceOn, remainingSeconds, draftRow?.status, draftRow?.pick_deadline])
  // 총 라운드 = 팀당 슬롯 수. TeamPickRoster 의 expectedRounds 와 같은 식이라 두 화면 숫자가 어긋나지 않는다.
  const totalRounds = draftRounds(state?.pool_size ?? state?.picks?.length ?? 1, state?.teams?.length ?? 1)

  // 2026-12-03 운영진: 내 차례에 팀 색으로 배경을 칠하지 않는다(글자 색 맞추기가 어려웠다) — 고정 바탕
  const outerStyle = {} as const

  // 채팅 패널이 PC 에서 고정 사이드바로 떠 있는 동안에만 우측 360px 을 비운다.
  // 픽이 돌기 전(setup·준비·추첨)에는 채팅에 오갈 말이 없는데 340px 을 상시로 먹으면
  // 정작 봐야 할 준비 현황이 좁아진다 → 그 단계에서는 FAB 만 띄운다.
  // 채팅은 세션 설정에서 켠 때만(2026-12-13 운영진 — 실시간 드래프트라 기본은 끔). 끄면 그 자리에 팀별 픽 사이드바.
  const chatOn = (state?.draft as { chat_on?: boolean } | undefined)?.chat_on === true
  // 참관인 입장(2026-12-14 운영진) — 켜면 로그인한 회원이 보고 응원 한마디(무대 관중석 말풍선)
  const observerOn = (state?.draft as { observer_on?: boolean } | undefined)?.observer_on === true
  // 라이브 접속자(2026-12-17 운영진) — 세션이 열린 뒤(준비 체크~끝)만 센다
  const liveOpen = !!state?.draft && state.draft.status !== 'setup'
  const { count: liveCount, joins: liveJoins } = useDraftPresence(liveOpen ? state?.draft?.id : null, meInfo)
  const cheerSender = observerOn && !auth && loginState === 'viewer'
  const chatPinned = !!(auth && state?.draft
    && (state.draft.status === 'in_progress' || state.draft.status === 'completed'))
  // 진행 중에는 오른쪽 칸 지명 순서판이 같은 내용을 크게 보여 줘서 사이드바는 끝난 뒤에만(2026-12-14 운영진 — 여백 줄이기)
  const sidePinned = !!(state?.draft && state.draft.status === 'completed' && (state.teams?.length ?? 0) > 0)
  const rightPinned = chatOn ? chatPinned : sidePinned

  // PC 오른쪽 고정 칸(팀별 픽·채팅)이 있으면 본문 폭 제한·좌우 여백을 풀어 사이드바에 붙인다(2026-12-14 운영진 「간격 통일」 —
  //   끝난 화면에서 본문이 1280 칸 가운데에 떠 왼쪽만 비었다). 진행 중 집중 화면(mm-draft-focus)과 같은 모양.
  useEffect(() => {
    if (!rightPinned) return
    document.documentElement.classList.add('mm-draft-wide')
    return () => document.documentElement.classList.remove('mm-draft-wide')
  }, [rightPinned])

  // 무대(시계)가 화면에 보이는지 — 보이면 위 고정 상태 바를 숨긴다
  const [stageInView, setStageInView] = useState(true)
  const liveNow = state?.draft?.status === 'in_progress'
  useEffect(() => {
    if (!liveNow) return
    let io: IntersectionObserver | null = null
    const t = window.setTimeout(() => {
      const el = document.querySelector('[aria-label="드래프트 무대"]')
      if (!el) { setStageInView(false); return }
      io = new IntersectionObserver(([e]) => setStageInView(e.isIntersecting && e.intersectionRect.height > 80), { threshold: [0, 0.2, 0.5] })
      io.observe(el)
    }, 300)
    return () => { window.clearTimeout(t); io?.disconnect() }
  }, [liveNow])

  // iOS 안전 영역 패딩 — 인라인 style 은 미디어쿼리를 못 써서 클래스 arbitrary value 로 준다.
  // (인라인으로 주면 sm:/lg: 패딩이 통째로 죽는다)
  const safeAreaPadding = [
    'pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] lg:pt-[max(1rem,env(safe-area-inset-top))]',
    'pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pb-[max(1rem,env(safe-area-inset-bottom))]',
    // 사이드바가 붙으면 PC 좌우 여백은 본문(#mm-main, globals 의 mm-draft-wide)이 맡는다 — 위 설정 칸까지 같은 폭으로
    rightPinned
      ? 'pl-[max(0.5rem,env(safe-area-inset-left))] sm:pl-[max(0.75rem,env(safe-area-inset-left))] lg:pl-0'
      : 'pl-[max(0.5rem,env(safe-area-inset-left))] sm:pl-[max(0.75rem,env(safe-area-inset-left))] lg:pl-[max(1rem,env(safe-area-inset-left))]',
    // 사이드바(채팅·팀별 픽 340px) 옆 여백 = 왼쪽과 같은 1rem(2026-12-14 운영진 「간격 통일」 — 12-13 의 0 은 왼쪽만 비어 보였다)
    rightPinned
      ? 'pr-[max(0.5rem,env(safe-area-inset-right))] sm:pr-[max(0.75rem,env(safe-area-inset-right))] lg:pr-0'
      : 'pr-[max(0.5rem,env(safe-area-inset-right))] sm:pr-[max(0.75rem,env(safe-area-inset-right))] lg:pr-[max(1rem,env(safe-area-inset-right))]',
  ].join(' ')

  return (
    <div
      className={`mm-draft-root max-w-screen-2xl mx-auto transition-[padding] duration-200 ${safeAreaPadding} ${myTurnOn ? 'is-my-turn' : ''} ${arenaOn ? 'mm-arena-skin' : ''}`}
      style={cheerSender ? { ...outerStyle, paddingBottom: CHEER_BAR_H + 12 } : outerStyle}
    >
      {arenaOn && <BodyPortal><ArenaBackdrop /></BodyPortal>}
      {/* 지명 창 아랫줄(내 팀 · 타임아웃)을 가리지 않게 띄운 알림 자리 — 이 화면의 아래쪽 알림만 여기로 온다(2026-12-18 운영진) */}
      <BodyPortal><Toaster id={DRAFT_TOASTER} position="bottom-center" richColors closeButton swipeDirections={['top', 'left', 'right', 'bottom']} offset={{ bottom: 176 }} mobileOffset={{ bottom: 132 }} toastOptions={{ className: 'break-keep' }} icons={{ success: <DrawCheck size={20} circle /> }} /></BodyPortal>
      {/* 상단 고정 1줄 상태 바 — 스크롤해도 "지금 누구 차례, 몇 초 남았나"가 사라지지 않게.
          무대 시계가 화면에 보이는 동안에는 숨긴다(2026-12-14 운영진 「같은 시계가 두 번」 — 폰에서 무대 바로 위에 같은 팀·초가 또 있었다) */}
      {draft?.status === 'in_progress' && !stageInView && (
        <div
          className="fixed inset-x-2 z-30 rounded-lg px-3 py-2 min-h-11 flex lg:hidden flex-wrap items-center gap-x-2 gap-y-1 bg-[var(--mm-panel)] border border-[var(--mm-rule)]"
          style={{ top: 'max(0.5rem, env(safe-area-inset-top, 0px))' }}
        >
          <span className="text-base font-bold text-[var(--mm-ink)] whitespace-nowrap">{currentTeam?.name ?? '대기 중'}</span>
          {isMyTurn && (
            <span className="shrink-0 px-2 py-0.5 rounded-md bg-[var(--mm-positive-bg)] text-[var(--mm-positive-fg)] border border-[var(--mm-positive)] text-sm font-black">내 차례</span>
          )}
          {/* 다음 2팀 — 스네이크 방향을 반영해 계산 (빔에서 "다음 누구"가 항상 보이게) */}
          {draft.draft_order.length > 0 && (
            <DraftNextUpChips
              teams={state?.teams ?? []}
              draftOrder={draft.draft_order}
              method={draft.method}
              currentRound={draft.current_round}
              currentPickIndex={draft.current_pick_index}
              picksMade={draft.total_picks}
              poolSize={state?.pool_size ?? null}
            />
          )}
          {clockPending ? (
            <span className="ml-auto shrink-0 text-base font-bold text-[var(--mm-muted)] break-keep">공개 중 · 곧 시작</span>
          ) : remainingSeconds != null ? (
            <span className={`ml-auto shrink-0 text-3xl sm:text-4xl font-black tabular-nums font-mono leading-none ${
              graceInfo.inGrace ? 'text-[var(--mm-negative)]' : remainingSeconds <= 10 ? 'text-[var(--mm-negative)]' : 'text-[var(--mm-ink)]'
            }`}>
              {graceInfo.inGrace ? `+${graceInfo.remaining}초` : `${remainingSeconds}초`}
            </span>
          ) : null}
        </div>
      )}
      {/* 테스트 세션 고지 — 모든 단계에서 계속 보인다.
          리허설 중 "이거 진짜 반영되는 거 아니냐"는 질문이 한 번이라도 나오면 진행이 멈춘다. */}
      {/* 테스트 띠 + 시점 바꾸기 — PC 는 한 줄(2026-12-15 — 위아래로 쌓이면 PC 지명 중 화면이 세로로 넘쳤다) */}
      {(draft?.is_test || viewSwitch) && (
        <div className="lg:flex lg:flex-wrap lg:items-stretch lg:gap-2 lg:mb-2">
          {draft?.is_test && (
            <div className="mb-2 lg:mb-0 lg:shrink-0 rounded-lg px-3 py-2 min-h-11 flex items-center gap-2 bg-[var(--mm-yellow)] text-[var(--mm-black)]">
              <FlaskConical size={16} aria-hidden className="shrink-0" />
              <span className="text-sm sm:text-base font-bold break-keep lg:whitespace-nowrap">테스트 세션 · 리그 미반영</span>
            </div>
          )}
          {/* 테스트 시점 바꾸기(2026-12-14 운영진) — 혼자 테스트할 때 총무·팀장·관중 화면을 번갈아 본다 */}
          {viewSwitch && <div className="mb-2 lg:mb-0 lg:flex-[1_1_36rem] lg:min-w-0">{viewSwitch}</div>}
        </div>
      )}
      {/* 가로채기 배너 — 현황 바 바로 아래(z-20), 3초 후 스스로 사라진다 */}
      <DraftStealBanner data={stealBanner} onDone={clearStealBanner} />
      {timeoutBanner && (
        <BodyPortal>
          <div key={timeoutBanner.key} role="status" aria-live="assertive"
            className="mm-timeout-pop fixed inset-x-0 top-1/2 -translate-y-1/2 z-[97] pointer-events-none flex justify-center px-2">
            <div className="w-full max-w-[min(46rem,calc(100vw-16px))] rounded-2xl bg-[#1d2738]/95 border-4 border-[#ffd23f] px-4 py-5 sm:py-7 text-center text-[#fff]">
              <p className="text-[#ffd23f] font-black tracking-widest leading-none whitespace-nowrap" style={{ fontSize: 'clamp(40px, 9vw, 96px)' }}>TIME OUT</p>
              <p className="mt-3 leading-tight whitespace-nowrap" style={{ fontFamily: DRAFT_TEAM_FONT, fontSize: 'clamp(28px, 6vw, 60px)' }}>{timeoutBanner.team || '팀장'}</p>
              <p className="mt-2 font-black leading-tight break-keep" style={{ fontSize: 'clamp(18px, 3.4vw, 32px)' }}>
                <span className="whitespace-nowrap">타임아웃 신청</span> · <span className="whitespace-nowrap text-[#ffd23f]">+{timeoutBanner.added}초</span>
              </p>
            </div>
          </div>
          <style>{`
            .mm-timeout-pop > div { animation: mmTimeoutPop 4s cubic-bezier(0.22, 1, 0.36, 1) both; }
            @keyframes mmTimeoutPop { 0% { opacity: 0; transform: scale(.7); } 8% { opacity: 1; transform: scale(1.04); } 14% { transform: scale(1); } 88% { opacity: 1; } 100% { opacity: 0; } }
            @media (prefers-reduced-motion: reduce) { .mm-timeout-pop > div { animation: none; } }
          `}</style>
        </BodyPortal>
      )}
      {/* 내 차례 펄스 keyframes — 콜아웃 카드 + 외곽 래퍼에서 사용 */}
      {myTurnOn && (
        <style>{`
          @keyframes myTurnBrightPulse {
            0%, 100% { filter: brightness(1); }
            50%      { filter: brightness(1.08); }
          }
          .is-my-turn {
            animation: myTurnBrightPulse 2.4s ease-in-out infinite;
          }
          .is-my-turn h1, .is-my-turn h2, .is-my-turn h3 {
            text-shadow: 0 1px 2px rgba(0,0,0,0.45);
          }
          @media (prefers-reduced-motion: reduce) {
            .is-my-turn { animation: none !important; }
          }
        `}</style>
      )}
      {/* 상단 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 mb-3 sm:mb-5 lg:mb-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 basis-auto">
          <div className="min-w-[7rem] flex-1">
            {embedded || (draft && (draft.status === 'in_progress' || draft.status === 'completed')) ? null : (
              <p className="text-lg font-black whitespace-nowrap" style={{ whiteSpace: 'nowrap', wordBreak: 'keep-all', overflowWrap: 'normal' }}>{year ? `${String(year).slice(2)}.${quarter}Q 드래프트` : '드래프트'}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* 큰 화면(TV)용 전체화면 — 송년회 생중계(2026-12-12 점검) · PC 에서만 */}
          <button type="button" onClick={toggleFullscreen} aria-label={isFullscreen ? '전체화면 끝내기' : '전체화면'}
            className="mm-press hidden lg:inline-flex shrink-0 min-h-11 px-3 items-center gap-1.5 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap cursor-pointer">
            {isFullscreen ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}{isFullscreen ? '전체화면 끝' : '전체화면'}
          </button>
          {liveOpen && liveCount > 0 && <LiveCount count={liveCount} />}
          <BgmVolumeControl />
          {!auth ? (
            loginState === 'login' && onLogin ? (
              <Button onClick={onLogin} className="bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] text-base font-bold min-h-[44px] px-4 cursor-pointer">
                <KeyRound size={16} className="mr-1.5" /> 로그인
              </Button>
            ) : loginState === 'viewer' ? (
              <span className="min-h-11 px-3 inline-flex items-center rounded-[var(--mm-radius-ctl)] text-sm font-bold border border-[var(--mm-rule)] text-[var(--mm-muted)] whitespace-nowrap">{observerOn ? '참관 중' : '관전 중'}</span>
            ) : null
          ) : (
            <div className="flex items-center gap-2">
              <div className={`min-h-11 px-2.5 sm:px-3 rounded-[var(--mm-radius-ctl)] text-sm font-bold flex items-center gap-1.5 border min-w-0 whitespace-nowrap ${auth.role === 'supervisor' ? 'bg-[var(--mm-yellow-soft)] border-[var(--mm-yellow)] text-[var(--mm-yellow-strong)]' : 'bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]'}`}>
                {auth.role === 'supervisor' ? <ShieldCheck size={14} className="shrink-0" /> : <Crown size={14} className="shrink-0" />}
                <span className="whitespace-nowrap">{auth.label}</span>
                {myTeam && !viewAsTeamName && <span className="opacity-70 whitespace-nowrap hidden sm:inline">· {myTeam.name}</span>}
              </div>
              {canRedo && ['lottery_waiting', 'lottery_done', 'in_progress', 'completed'].includes(draft?.status ?? '') && !(draft as { applied_at?: string | null } | null)?.applied_at && (
                <button type="button" onClick={() => { setRepickArmed(null); setConfirmRepick(true) }}
                  className="mm-press shrink-0 min-h-11 px-3 inline-flex items-center gap-1.5 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap cursor-pointer">
                  <RotateCcw size={14} aria-hidden /><span className="hidden sm:inline">다시 하기</span>
                </button>
              )}
              {confirmRepick && (
                <BodyPortal>
                  <div role="dialog" aria-modal="true" aria-label="다시 하기" className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4" onClick={() => setConfirmRepick(false)}>
                    <div className="w-full max-w-sm rounded-xl bg-[var(--mm-panel)] p-4 space-y-3" onClick={e => e.stopPropagation()}>
                      <p className="text-lg font-black text-[var(--mm-ink)]">어디서부터 다시 할까요?</p>
                      {lastPick && (
                        <button type="button" onClick={() => void undoLastPick(lastPick.pick_number)}
                          className="mm-press w-full min-h-11 px-3 py-2 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-yellow)] text-[var(--mm-black)] text-left cursor-pointer">
                          <span className="block text-base font-black">방금 지명만 되돌리기</span>
                          <span className="block text-xs font-bold break-keep"><span className="whitespace-nowrap">{lastPick.pick_number}픽</span> {lastPick.player_name} → 그 팀 차례로.</span>
                        </button>
                      )}
                      {/* 전체를 지우는 셋(2026-12-12 점검) — 빨간 테두리 + 한 번 더 묻기. 종전엔 한 번 누르면 바로 지워졌다 */}
                      <p className="pt-2 text-sm font-bold text-[var(--mm-negative)] break-keep">아래는 지명한 선수가 모두 지워져요.</p>
                      {([
                        ['full', '세션 설정부터 다시 하기', '팀장·참여 선수·추첨 확률을 다시 정함. 준비 확인도 다시.'],
                        ['lottery', '추첨부터 다시 하기', '추첨 시작 전 화면으로. 지명 순서도 새로 뽑음.'],
                        ['picks', '드래프트부터 다시 하기', '추첨 순서는 그대로. 1라운드 1픽부터.'],
                      ] as const).map(([mode, title, sub]) => {
                        const off = mode === 'picks' && (!draft?.draft_order?.length || !['in_progress', 'completed'].includes(draft?.status ?? ''))
                        const armed = repickArmed === mode
                        return (
                          <div key={mode} className={`rounded-[var(--mm-radius-ctl)] border ${armed ? 'border-2 border-[var(--mm-negative)] bg-[var(--mm-negative-bg)] p-2 space-y-2' : 'border-[var(--mm-negative)]'}`}>
                            <button type="button" disabled={off} onClick={() => setRepickArmed(armed ? null : mode)}
                              className="mm-press w-full min-h-11 px-3 py-2 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-panel)] text-[var(--mm-negative)] text-left cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                              <span className="block text-base font-black">{title}</span>
                              <span className="block text-xs font-bold text-[var(--mm-ink-soft)] break-keep">{sub}</span>
                            </button>
                            {armed && (
                              <>
                                <p className="text-sm font-black text-[var(--mm-negative)] break-keep">
                                  정말 지울까요? <span className="whitespace-nowrap">지명 {state?.picks?.length ?? 0}명 삭제.</span>
                                </p>
                                <div className="mm-seg gap-2">
                                  <button type="button" onClick={() => setRepickArmed(null)}
                                    className="mm-press min-h-11 px-3 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] text-sm font-bold text-[var(--mm-ink)] cursor-pointer">아니요</button>
                                  <button type="button" onClick={() => { setRepickArmed(null); void restartPicks(mode) }}
                                    className="mm-press min-h-11 px-3 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-negative)] text-sm font-black text-[#fff] cursor-pointer whitespace-nowrap">네, 지우기</button>
                                </div>
                              </>
                            )}
                          </div>
                        )
                      })}
                      <button type="button" onClick={() => setConfirmRepick(false)} className="w-full min-h-11 text-sm font-bold text-[var(--mm-muted)] cursor-pointer">취소</button>
                    </div>
                  </div>
                </BodyPortal>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 상태 배지 */}
      {!draft ? (
        <div className="text-center py-16 sm:py-20 text-[var(--mm-ink-soft)]">
          <p className="text-lg sm:text-xl leading-relaxed">아직 드래프트 세션이 생성되지 않았습니다</p>
          <p className="text-sm text-[var(--mm-muted)] mt-2">총무가 세션을 만들면 자동으로 표시됩니다.</p>
        </div>
      ) : (
        <>
          {/* PC 진행 중 = 왼쪽 무대(화면 높이에 맞춤) · 오른쪽 칸 = 안내 카드 + 지명 순서판(2026-12-14 운영진 — 책상이 작았고 오른쪽이 비었다) */}
          <div className={draft.status === 'in_progress' ? 'lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-4 lg:items-stretch' : ''}>
          {/* 폰·태블릿 = 지명 단추를 무대 위로(2026-12-17 운영진 「스크롤해야 눌러서 불편」) · 내 차례면 「지명하기」가 깜빡인다 */}
          {draft.status === 'in_progress' && (isMyTurn || currentTeam) && (
            <div className="lg:hidden mb-2 flex gap-2">
              <button type="button" onClick={() => setPoolViewOpen(true)}
                className={`mm-press min-h-12 px-4 rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)] text-[var(--mm-ink)] text-base font-bold cursor-pointer whitespace-nowrap ${isMyTurn ? 'shrink-0' : 'flex-1'}`}>
                남은 선수 보기
              </button>
              {isMyTurn && (
                <button type="button" disabled={introLeftMs > 0} onClick={() => setPickModalOpen(true)}
                  className={`mm-press flex-1 min-h-12 px-4 rounded-xl text-lg font-black cursor-pointer whitespace-nowrap ${introLeftMs > 0 ? 'bg-[var(--mm-panel-alt)] text-[var(--mm-muted)] cursor-not-allowed' : 'mm-pick-blink bg-[var(--mm-yellow)] text-[var(--mm-black)]'}`}>
                  {introLeftMs > 0 ? `멘트 중 · ${Math.ceil(introLeftMs / 1000)}초` : graceInfo.inGrace ? '지명하기 · 시간 초과' : '지명하기'}
                </button>
              )}
            </div>
          )}
          <style>{`
            @keyframes mmPickBlink { 0%, 100% { box-shadow: 0 0 0 0 #fbbf2400; filter: brightness(1); } 50% { box-shadow: 0 0 0 4px #fbbf24aa, 0 0 22px #fbbf24; filter: brightness(1.12); } }
            .mm-pick-blink { animation: mmPickBlink 1.1s ease-in-out infinite; }
            @media (prefers-reduced-motion: reduce) { .mm-pick-blink { animation: none; box-shadow: 0 0 0 3px #fbbf24aa; } }
          `}</style>
          {/* 드래프트 무대 — 화면 맨 위 · 팀장 앞 책상에 뽑은 선수 이름표(2026-12-11 운영진) */}
          {(draft?.status === 'in_progress' || draft?.status === 'completed') && (state?.teams?.length ?? 0) > 0 && (
            <DraftCharacterBench
              teams={[...(state?.teams ?? [])].sort((a, b) => { const o = draft.draft_order; const ia = o.indexOf(a.id), ib = o.indexOf(b.id); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) })}
              leaderIds={Object.fromEntries((state?.leaders ?? []).map(l => [l.team_id, l.leader_player_id]))}
              currentTeamId={draft.status === 'in_progress' ? (state?.current_team_id ?? null) : null}
              lastPick={state?.picks?.length ? state.picks.reduce((a: Pick, b: Pick) => (b.pick_number > a.pick_number ? b : a)) : null}
              completed={draft.status === 'completed'}
              picks={state?.picks ?? []}
              poolSize={state?.pool_size ?? null}
              round={draft.current_round}
              pickNo={draft.total_picks + 1}
              secondsLeft={remainingSeconds}
              inGrace={graceInfo.inGrace}
              totalSeconds={draft.pick_seconds ?? null}
              leaderNames={Object.fromEntries((state?.leaders ?? []).map(l => [l.team_id, l.leader_player_name ?? null]))}
              snake={draft.method === 'snake'}
              hideOrder={draft.status === 'completed' && !auth}
              fitViewport={draft.status === 'in_progress'}
              myTeamId={myTeam?.id ?? null}
            />
          )}
          {/* PC 진행 중 오른쪽 칸은 무대 높이에 맞춘다(2026-12-19 — 남은 선수판이 붙어 칸이 무대보다 길어지면 화면이 넘쳤다).
              바깥 칸은 그리드 줄 높이(=무대)를 받고, 안쪽 칸을 그 안에 꽉 채운다 · 남은 선수판만 안에서 넘긴다 */}
          <div className={`min-w-0 ${draft.status === 'in_progress' ? 'lg:relative' : ''}`}>
          <div className={draft.status === 'in_progress' ? 'lg:absolute lg:inset-0 lg:flex lg:flex-col' : ''}>
          {/* ── Phase Hero — 모든 사용자에게 현재 단계와 다음 행동을 1줄로 명시 ── */}
          {(() => {
            const status = draft.status
            // 제목 = 「내 상태」, 헬퍼 1문장 = 「지금 뭘 하면 되나」, 버튼은 최대 1개.
            // 화면에 보이는 말에는 내부 단계명(ready_check…)·운영자 직함(감독관/어드민) 대신
            // 참가자가 실제로 쓰는 말(총무·단장)만 쓴다.
            const isManager = auth?.role === 'manager' && !!auth.teamId
            const isSupervisor = auth?.role === 'supervisor'
            const readyState = draft.ready_state ?? {}
            const readyTotal = state?.teams?.length ?? 0
            const readyDone = (state?.teams ?? []).filter(t => readyState[t.id]).length
            const iAmReady = auth?.teamId ? !!readyState[auth.teamId] : false
            const notYet = Math.max(0, (state?.teams?.length ?? 0) - (state?.teams ?? []).filter(t => readyState[t.id]).length)
            const myOrder = auth?.teamId ? draft.draft_order.indexOf(auth.teamId) + 1 : 0

            let title = ''
            let helper = ''
            let tint = 'border-[var(--mm-rule)] bg-[var(--mm-panel)]'
            let action: 'open' | 'ready' | 'pick' | 'view' | 'final' | null = null

            if (status === 'setup') {
              title = '곧 시작합니다'
              helper = isSupervisor
                ? '명단·팀장 확인 뒤 시작.'
                : '총무가 명단 정리 중 · 화면 켜 두기'
              // 테스트 세션도 팀장 준비 → 총무 시작 순서가 기본(2026-12-11 운영진) · 혼자 시험은 아래 작은 글자
              if (isSupervisor) action = 'open'
            } else if (status === 'ready_check') {
              if (isManager && iAmReady) {
                title = `준비 완료 — ${readyDone}/${readyTotal}명`
                helper = notYet > 0 ? `아직 안 누른 팀장 ${notYet}명` : '모두 준비 완료 · 곧 순서 추첨'
                action = 'ready'
              } else if (isManager) {
                title = '준비되셨나요?'
                helper = '아래 버튼 = 총무에게 준비 신호'
                action = 'ready'
              } else if (isSupervisor) {
                title = `준비 확인 중 — ${readyDone}/${readyTotal}명`
                helper = notYet > 0 ? `아직 안 누른 팀장 ${notYet}명` : '전원 준비 완료 · 아래에서 추첨 화면 열기'
                // 운영진 겸 팀장 — 자기 팀 준비는 직접 누른다
                if (auth?.teamId) action = 'ready'
              } else {
                title = '준비 체크 진행 중'
                helper = `팀장 ${readyDone}/${readyTotal}명 준비 완료`
              }
            } else if (status === 'lottery_waiting') {
              title = '잠시 후 순서 추첨'
              helper = isSupervisor ? '「추첨 시작」 = 모두의 화면에서 추첨' : '화면을 보고 계세요.'
            } else if (status === 'lottery_done') {
              if (isManager && myOrder > 0) {
                title = `내 순서 ${myOrder}번`
                helper = '총무가 시작하면 타이머가 돕니다.'
              } else if (isSupervisor) {
                title = '순서 확정'
                helper = '아래 「지명 시작」을 누르면 타이머가 돌아요.'
              } else {
                title = '순서 추첨 완료'
                helper = '총무가 시작하면 타이머가 돕니다.'
              }
              tint = 'border-[var(--mm-yellow)] bg-[var(--mm-yellow-soft)]'
            } else if (status === 'in_progress') {
              const pickNo = draft.total_picks + 1
              if (isMyTurn) {
                title = `내 차례 — ${draft.current_round}라운드 ${pickNo}픽`
                helper = graceInfo.inGrace ? '시간 초과 — 곧 자동 픽' : ''
                action = 'pick'
                tint = 'border-[var(--mm-positive)] bg-[var(--mm-positive-bg)]'
              } else if (currentTeam) {
                title = `${currentTeam.name} 선택 중`
                helper = `${draft.current_round}라운드 ${pickNo}픽`
                // 관중(참관인)도 남은 선수를 본다(2026-12-17 운영진)
                action = 'view'
              } else {
                title = `${draft.current_round}라운드 ${pickNo}픽 진행 중`
              }
            } else if (status === 'completed') {
              title = '드래프트 완료'
              // 역할마다 할 일 한 줄(2026-12-14 운영진 「헷갈림 정리」) — 총무는 위 설정 칸의 「리그에 반영하기」로 간다
              helper = draft.is_test ? '테스트 세션 · 리그 미반영.' : (draft as { applied_at?: string | null }).applied_at ? '리그에 반영됐어요.' : isSupervisor ? '위 「리그에 반영하기」로 소속 확정.' : '운영진 확인 뒤 소속 확정.'
              tint = 'border-[var(--mm-positive)] bg-[var(--mm-positive-bg)]'
              action = 'final'
            }
            // 폰·태블릿 진행 중엔 카드를 숨긴다 — 단추는 무대 위 줄로, 차례·시간은 무대 전광판이 보인다(2026-12-17 운영진)
            const quietMobile = status === 'in_progress' && (isMyTurn || !!currentTeam)
            // PC 도 남의 차례면 숨긴다(2026-12-19 운영진) — 차례·시간은 무대 띠, 남은 선수는 오른쪽 「남은 선수」판이 보인다
            const quietPc = status === 'in_progress' && !isMyTurn && !!currentTeam
            return (
              <div className={`mb-3 sm:mb-4 rounded-2xl border-2 px-4 py-3 sm:px-5 sm:py-4 ${tint} ${quietMobile ? 'max-lg:hidden' : ''} ${quietPc ? 'lg:hidden' : ''}`}>
                {/* 빔 프로젝터에서 멀리서 읽혀야 한다 — lg 에서 5xl
                    폰에서 남 차례일 때 「OO 선택 중 · N라운드 N픽」은 무대 전광판과 같은 말이라 숨긴다(2026-12-15 운영진 — 채팅 자리 확보) */}
                <h2 className={`text-xl sm:text-3xl ${status === 'in_progress' ? 'lg:text-2xl' : 'lg:text-5xl'} font-black text-[var(--mm-ink)] leading-tight break-keep text-balance ${quietMobile ? 'max-lg:hidden' : ''}`}>{title}</h2>
                {helper && <p className={`text-sm sm:text-base text-[var(--mm-ink-soft)] mt-2 leading-relaxed break-keep ${quietMobile ? 'max-lg:hidden' : ''}`}>{helper}</p>}
                {/* 이 카드의 유일한 주요 액션 */}
                {action === 'open' && setupDirty && (
                  <button type="button" onClick={scrollToDraftSave} className="mt-3 block text-left min-h-11 text-sm font-bold text-[var(--mm-negative)] underline underline-offset-4 cursor-pointer break-keep">
                    드래프트 설정이 저장 안 됐어요 · 저장하러 가기
                  </button>
                )}
                {/* 세션 열기 전 테스트·실전 고르기(2026-12-17 운영진) — 테스트 = 시점 바꾸기 가능 · 리그 반영 없음, 나머지는 같다 */}
                {action === 'open' && (
                  <div className="mt-3 max-w-md">
                    <SegBoard
                      value={openTest ? 'test' : 'real'}
                      onChange={v => setOpenAsTest(v === 'test')}
                      items={[{ key: 'real' as const, label: '실전' }, { key: 'test' as const, label: '테스트' }]}
                      full
                      ariaLabel="세션 종류"
                    />
                    <p className="mt-1.5 text-sm text-[var(--mm-ink-soft)] break-keep">
                      {openTest ? '시점 바꾸기 가능 · 리그 반영 없음' : '끝나면 「리그에 반영하기」로 소속 확정'}
                    </p>
                  </div>
                )}
                {action === 'open' && (
                  <button
                    type="button"
                    onClick={openReadyCheck}
                    disabled={openingReady}
                    className="mt-3 w-full sm:w-auto min-h-[56px] px-6 rounded-xl bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] text-lg font-black cursor-pointer disabled:opacity-60"
                  >
                    {openTest ? '테스트 세션 열기' : '실전 세션 열기'}
                  </button>
                )}
                {action === 'open' && openTest && (
                  <button
                    type="button"
                    onClick={soloQuickStart}
                    disabled={openingReady}
                    className="mt-2 block min-h-11 text-sm font-bold text-[var(--mm-ink-soft)] underline underline-offset-4 cursor-pointer disabled:opacity-60 break-keep"
                  >
                    {openingReady ? '시작하는 중' : '팀장 없이 혼자 시험'}
                  </button>
                )}
                {action === 'ready' && (
                  <button
                    type="button"
                    onClick={toggleReady}
                    disabled={togglingReady}
                    className={`mt-3 w-full sm:w-auto min-h-[56px] px-6 rounded-xl text-lg font-black cursor-pointer transition-colors duration-200 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)] ${
                      iAmReady
                        ? 'bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] text-[var(--mm-ink)] hover:brightness-95'
                        : 'bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)]'
                    }`}
                  >
                    {iAmReady ? '준비 해제' : '준비 완료'}
                  </button>
                )}
                {/* 준비 체크에서 되돌아갈 길(2026-12-12 운영진 — 테스트 세션을 잘못 준비 체크로 시작하면 돌아갈 방법이 없었다).
                    지명 전이라 지울 것이 없으니 한 번 묻기 없이 바로 */}
                {status === 'ready_check' && isSupervisor && (
                  <div className="mt-2 flex flex-wrap gap-x-5">
                    {draft.is_test && (
                      <button type="button" onClick={soloQuickStart} disabled={openingReady}
                        className="block min-h-11 text-sm font-bold text-[var(--mm-ink-soft)] underline underline-offset-4 cursor-pointer disabled:opacity-60 break-keep">
                        {openingReady ? '시작하는 중' : '팀장 없이 혼자 시험'}
                      </button>
                    )}
                    <button type="button" onClick={() => { void restartPicks('full').then(() => fetchState()) }}
                      className="block min-h-11 text-sm font-bold text-[var(--mm-ink-soft)] underline underline-offset-4 cursor-pointer break-keep">
                      준비 체크 취소 · 세션 설정으로
                    </button>
                  </div>
                )}
                {(action === 'view' || action === 'pick') && (
                  <button type="button" onClick={() => setPoolViewOpen(true)}
                    className="lg:hidden mt-3 w-full sm:w-auto min-h-11 px-5 rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)] text-[var(--mm-ink)] text-base font-bold cursor-pointer whitespace-nowrap">
                    남은 선수 보기
                  </button>
                )}
                {action === 'pick' && (
                  <button
                    type="button"
                    disabled={introLeftMs > 0}
                    onClick={() => setPickModalOpen(true)}
                    className={`mt-3 w-full sm:w-auto min-h-[56px] px-6 rounded-xl bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] text-lg font-black cursor-pointer disabled:bg-[var(--mm-panel-alt)] disabled:text-[var(--mm-muted)] disabled:cursor-not-allowed disabled:hover:brightness-100 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)] ${introLeftMs > 0 ? '' : 'mm-pick-blink'}`}
                  >
                    {introLeftMs > 0 ? `멘트 중 · ${Math.ceil(introLeftMs / 1000)}초 뒤 선택` : '지명하기'}
                  </button>
                )}
                {action === 'final' && (
                  <button
                    type="button"
                    onClick={() => setShowFinal(true)}
                    className="mt-3 w-full sm:w-auto min-h-11 px-5 rounded-xl bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] text-base font-bold cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
                  >
                    결과 보기
                  </button>
                )}
              </div>
            )
          })()}

          {/* PC 지명 순서판 — 무대 아래 책상을 크게 오른쪽 칸으로(2026-12-14 운영진) */}
          {draft.status === 'in_progress' && (state?.teams?.length ?? 0) > 0 && (
            <div className="hidden lg:flex lg:flex-col lg:flex-1 lg:min-h-0">
              <DraftDeskBoard
                teams={[...(state?.teams ?? [])].sort((a, b) => { const o = draft.draft_order; const ia = o.indexOf(a.id), ib = o.indexOf(b.id); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) })}
                picks={state?.picks ?? []}
                poolSize={state?.pool_size ?? null}
                currentTeamId={state?.current_team_id ?? null}
                completed={false}
                snake={draft.method === 'snake'}
                leaderNames={Object.fromEntries((state?.leaders ?? []).map(l => [l.team_id, l.leader_player_name ?? null]))}
                myTeamId={myTeam?.id ?? null}
              />
              <DraftPoolBoard players={state?.available_players ?? []} />
            </div>
          )}

          </div>
          </div>
          </div>


          {/* READY 진행 상황 패널 (ready_check 단계) — 모두 준비 시 감독관에게 '추첨 대기 화면 열기' 버튼 */}
          {draft.status === 'ready_check' && (
            <ReadyPanel
              teams={state?.teams ?? []}
              readyState={draft.ready_state ?? {}}
              onOpenLottery={auth?.role === 'supervisor' ? openLotteryScreen : undefined}
              opening={actingLottery}
            />
          )}

          {/* 추첨 대기 화면 (lottery_waiting) — 모두에게 큰 시청 카드 + 감독관 "추첨 시작" 버튼 */}
          {draft.status === 'lottery_waiting' && (
            <LotteryWaitScreen
              teams={state?.teams ?? []}
              draftOrder={draft.draft_order}
              isSupervisor={auth?.role === 'supervisor'}
              onStartLottery={runLottery}
              acting={actingLottery}
            />
          )}

          {/* 추첨 완료 (lottery_done) — 결과 표시 + 감독관 "드래프트 시작" 버튼 */}
          {draft.status === 'lottery_done' && (
            <LotteryDoneScreen
              teams={state?.teams ?? []}
              draftOrder={draft.draft_order}
              odds={draft.lottery_odds}
              isSupervisor={auth?.role === 'supervisor'}
              onStartDraft={startDraft}
              acting={actingLottery}
            />
          )}


          {/* 액션은 전부 위 페이즈 카드 하나로 모았다 — 예전의 픽 액션/차례 아님/완료/안내 카드
              4종은 같은 정보를 네 번 반복하며 스코어보드를 화면 밖으로 밀어내고 있었다. */}

        </>
      )}

      {/* 선수 선택 — 전체화면 모달. 내 차례에 픽당 1회 자동으로 열리고, 닫아도
          페이즈 카드의 「선수 선택하기」로 다시 연다. 첫 탭이 선택, 하단 바가 유일한 확정. */}
      {isMyTurn && draft && (
        <BodyPortal><DraftPickModal
          leagueId={leagueId}
          briefs={briefsData?.map ?? null}
          participantIds={participantIds}
          // 픽마다 remount — 이전 픽의 검색어가 남아 "선수가 없다"로 보이는 것을 막는다.
          // 마감이 아니라 픽 번호로 키를 잡는다: 시계 시작·연장으로 마감이 바뀔 때마다
          // remount 되면 입력 중이던 검색어가 지워진다.
          key={`pick:${draft.total_picks}`}
          open={pickModalOpen}
          onClose={() => setPickModalOpen(false)}
          players={state?.available_players ?? []}
          selectedId={selectedPlayerId}
          onSelect={selectPlayer}
          onConfirm={() => { if (selectedPlayerId) makePick(selectedPlayerId) }}
          confirming={picking}
          pickNumber={draft.total_picks + 1}
          roundNumber={draft.current_round}
          pickInRound={(draft.total_picks % Math.max(1, state?.teams?.length ?? 1)) + 1}
          remainingSeconds={remainingSeconds}
          inGrace={graceInfo.inGrace}
          graceSeconds={graceInfo.remaining}
          clockPending={clockPending}
          extensionsUsed={myTeamId ? (draft.extensions_used?.[myTeamId] ?? 0) : 0}
          pickSeconds={draft.pick_seconds ?? null}
          revealKey={pickReveal?.pickNumber ?? null}
          onExtend={extendPick}
          extending={extending}
          team={myTeam ?? null}
          captainName={myCaptainName}
          captainPhoto={myCaptainPhoto}
          myPicks={myPicks}
          totalRounds={totalRounds}
        /></BodyPortal>
      )}

      {/* 남은 선수 보기 — 내 차례가 아닌 사람도 명단을 본다(2026-12-03 운영진) */}
      {draft && poolViewOpen && (
        <BodyPortal><DraftPickModal
          leagueId={leagueId}
          briefs={briefsData?.map ?? null}
          participantIds={participantIds}
          open
          viewOnly
          onClose={() => setPoolViewOpen(false)}
          players={state?.available_players ?? []}
          selectedId={null}
          onSelect={() => {}}
          onConfirm={() => {}}
          confirming={false}
          pickNumber={draft.total_picks + 1}
          roundNumber={draft.current_round}
          pickInRound={(draft.total_picks % Math.max(1, state?.teams?.length ?? 1)) + 1}
          remainingSeconds={null}
          inGrace={false}
          graceSeconds={0}
          extensionsUsed={0}
          revealKey={pickReveal?.pickNumber ?? null}
          onExtend={() => {}}
          extending={false}
          team={myTeam ?? null}
          captainName={myCaptainName}
          captainPhoto={myCaptainPhoto}
          myPicks={myPicks}
          totalRounds={totalRounds}
        /></BodyPortal>
      )}

      {/* 응원 말풍선 — 참관인 입장을 켠 세션: 모두가 보고, 참관인은 아래 칸으로 보낸다 */}
      {/* 「OO 님이 접속했습니다」(2026-12-17 운영진)도 같은 말풍선 층에 — 참관인 입장이 꺼져 있어도 보인다 */}
      {state?.draft && (observerOn || liveJoins.length > 0) && (
        <DraftCheer key={`cheer-${state.draft.id}`} leagueId={leagueId} draftId={state.draft.id}
          code={auth?.plain ?? null} canSend={cheerSender} polling={observerOn} joins={liveJoins} />
      )}

      {/* 참가자 채팅 — 코드 인증자(단장·감독관) 전용. 사람 메시지만 오간다.
          open/setOpen 을 부모가 들고 있어 열림 시 본문 컨테이너에 lg:pr-[360px] 가 붙고,
          데스크탑에서 패널이 본문을 덮지 않는다. 모바일은 FAB → 오버레이 슬라이드인. */}
      {chatOn && auth && state?.draft && (
        <BodyPortal><DraftChat
          key={`draft-chat-${state.draft.id}`}
          leagueId={leagueId}
          draftId={state.draft.id}
          authedCode={auth.plain}
          teams={state.teams ?? []}
          authedRole={auth.role}
          authedTeamId={auth.teamId}
          authedLabel={auth.label}
          open={chatOpen}
          onOpenChange={setChatOpen}
          pinned={chatPinned || showLottery}
          overShow={showLottery}
          // 모바일에서 채팅을 열면 타이머·픽 버튼이 완전히 가려진다 → 패널 상단에 얇은 현황 띠
          currentTeamName={state.draft.status === 'in_progress' ? (currentTeam?.name ?? null) : null}
          remainingSeconds={state.draft.status === 'in_progress' ? remainingSeconds : null}
          isMyTurn={isMyTurn}
          lastPick={lastPickLine}
        /></BodyPortal>
      )}

      {/* 채팅을 끈 세션 = PC 오른쪽에 팀별 픽(2026-12-13 운영진) */}
      {!chatOn && sidePinned && state?.draft && (
        <BodyPortal><div className={arenaOn ? 'mm-arena-skin' : ''}><DraftTeamSidebar
          teams={state.teams ?? []}
          draftOrder={state.draft.draft_order}
          picks={state.picks ?? []}
          poolSize={state.pool_size ?? null}
          leaderNames={Object.fromEntries((state.leaders ?? []).map(l => [l.team_id, l.leader_player_name ?? null]))}
          currentTeamId={state.draft.status === 'in_progress' ? (state.current_team_id ?? null) : null}
        /></div></BodyPortal>
      )}

      {/* 지명 카드 공개·라운드 소개가 떠 있는 동안 뒤 화면을 아무것도 못 누르게 막는다(2026-12-13 운영진) */}
      {(pickReveal || slateShown != null) && (
        <BodyPortal><div aria-hidden className="fixed inset-0 z-[98]" onPointerDown={e => e.preventDefault()} onClick={e => e.stopPropagation()} /></BodyPortal>
      )}

      {/* 픽 이팩트 — 새 픽 들어올 때 3초간 전체화면 */}
      {/* isMyTurn: 다음 차례가 나면 「지금 내 차례」 배지만 띄운다. 시계는 이 연출이 닫힌 뒤
          start-clock 으로 시작하므로 연출을 줄일 이유가 없다(예전 1.2초 축약은 2026-09-18 에 제거). */}
      {/* 1라운드는 이름을 감춘 채 시즌 기록 8칸 → 사진 → 이름 순으로 여는 드라마틱 공개(약 17초).
          탭하면 즉시 공개·닫기, 이름이 다 보인 뒤 5초에 자동 닫힘. */}
      <BodyPortal><DraftPickReveal
        data={pickReveal}
        onClose={closePickReveal}
        isMyTurn={isMyTurn}
        brief={pickReveal?.playerId ? (briefsData?.map[pickReveal.playerId] ?? null) : null}
        prevQuarterLabel={briefsData?.prevQuarterLabel ?? null}
        seasonLabel={briefsData?.seasonLabel ?? null}
        pool={briefPool}
        briefs={briefsData?.map ?? null}
      /></BodyPortal>

      {/* 라운드 슬레이트 — 라운드가 오를 때 0.9초. 픽 공개(z-100) 아래(z-95), 탭을 막지 않는다.
          라운드는 '직전 라운드 마지막 픽'과 동시에 오르므로 픽 공개가 떠 있는 동안에는 보류한다
          (z-95 에 깔려 통째로 가려지면 연출이 버려진다). 공개가 닫히면 그때 마운트되어 재생된다. */}
      <BodyPortal><DraftRoundSlate round={pickReveal ? null : slateRound} onDone={clearSlateRound} /></BodyPortal>

      {/* 추첨 결과 애니메이션 — lottery_done 직후 한 번만 (모두에게 동시).
          waiting/ready_check 단계에서는 절대 노출되지 않도록 status 가드 포함. */}
      {state?.draft && showLottery
        && (state.draft.status === 'ready_check' || state.draft.status === 'lottery_waiting'
          || (state.draft.lottery_done && (state.draft.status === 'lottery_done' || state.draft.status === 'in_progress') && state.draft.draft_order.length > 0)) && (
        <BodyPortal><DraftLotteryShow
          liveCount={liveOpen ? liveCount : 0}
          host={state.host ?? null}
          leaders={Object.fromEntries((state.leaders ?? []).map(l => [l.team_id, { id: l.leader_player_id, name: l.leader_player_name ?? null, photo_url: l.leader_photo_url ?? null }]))}
          order={state.draft.draft_order}
          odds={state.draft.lottery_odds}
          teams={state.teams ?? []}
          raceStartedAt={state.draft.race_started_at ?? null}
          canStart={auth?.role === 'supervisor'}
          onStart={state.draft.status === 'lottery_done' ? startRace : () => openAndStart(false)}
          holdForStart={state.draft.status === 'lottery_done'}
          onBeginPicks={auth?.role === 'supervisor' ? startDraft : undefined}
          gate={(state.draft.status === 'ready_check' || state.draft.status === 'lottery_waiting') ? {
            rows: (state.teams ?? []).map(t => ({ teamId: t.id, team: t.name, leader: (state.leaders ?? []).find(l => l.team_id === t.id)?.leader_player_name ?? null, ready: state.draft?.status === 'lottery_waiting' || !!state.draft?.ready_state?.[t.id] })),
            myTeamId: auth?.teamId ?? null,
            onToggleReady: state.draft.status === 'ready_check' ? toggleReady : undefined,
            toggling: togglingReady,
            onCopyLink: auth?.role === 'supervisor' ? copyDraftLink : undefined,
            onForceStart: realAuth?.role === 'supervisor' && state.draft.is_test ? () => openAndStart(true) : undefined,
          } : null}
          drawStartedAt={state.draft.draw_started_at ?? null}
          clockOffsetMs={serverOffsetMsRef.current}
          onDraw={startDraw}
          drawNextAt={state.draft.draw_next_at ?? []}
          onDrawNext={startDrawNext}
          chatSide={chatOn && !!auth}
          topSlot={viewSwitch}
          bottomInset={cheerSender ? CHEER_BAR_H : 0}
          title={`${year ?? new Date().getFullYear()}${quarter ? ` Q${quarter}` : ''} DRAFT`}
          quarterLabel={year && quarter ? `${year}년 ${quarter}분기` : ''}
          // 같은 「다시 하기」 메뉴(z-200)를 무대 위에 띄운다 — 취소하면 무대가 그대로 남는다
          onRedo={canRedo ? () => { setRepickArmed(null); setConfirmRepick(true) } : undefined}
          onResult={() => { if (state.draft?.status === 'lottery_done') { if (voiceOn) playSfx('lottery_result', 0.3); say('lottery_done') } }}
          onClose={() => {
            setShowLottery(false)
            // 같은 추첨 결과(draft_order)는 새로고침 시 재노출 차단.
            // 새 추첨이면 시그니처가 달라져 자동으로 다시 표시됨.
            try {
              const sig = state.draft?.draft_order?.join(',') ?? '1'
              sessionStorage.setItem(`draft_lottery_seen_${draftId}`, sig)
            } catch { /* ignore */ }
          }}
        /></BodyPortal>
      )}

      {/* 드래프트 종료 도장 — 끝난 순간 한 번(2026-12-17 운영진) · 총무만 「다시하기」 */}
      {stampShown && state?.draft?.status === 'completed' && !showFinal && (
        <BodyPortal><DraftEndStamp
          title={year ? `${String(year).slice(2)}.${quarter}Q DRAFT` : 'DRAFT'}
          sound={voiceOn}
          onShowResult={() => { setStampPending(false); setStampShown(false); setShowFinal(true) }}
          onRedo={canRedo && !(state.draft as { applied_at?: string | null }).applied_at ? () => { setRepickArmed(null); setConfirmRepick(true) } : undefined}
        /></BodyPortal>
      )}

      {/* 최종 결과 화면 — completed 시 자동 표시. PNG 다운로드 가능. */}
      {state?.draft?.status === 'completed' && (() => {
        // 팀장 이름 매핑 — /current 의 leaders enrich 응답 + picks 의 player_name 합본
        const playerNames: Record<string, string> = {}
        for (const p of state.picks ?? []) playerNames[p.player_id] = p.player_name
        for (const l of state.leaders ?? []) {
          if (l.leader_player_id && l.leader_player_name) playerNames[l.leader_player_id] = l.leader_player_name
        }
        return (
          <BodyPortal><DraftFinalResult
            open={showFinal}
            onClose={() => {
              setShowFinal(false)
              // 사용자가 명시적으로 닫음 — 이번 세션에서는 자동 재오픈 안 함.
              // 다시 보려면 화면 안 「결과 보기」 단추(떠 있는 「결과 다시 보기」는 2026-12-06 운영진이 지웠다 — 두 개였다).
              setFinalDismissedThisSession(true)
            }}
            title={`${leagueName ? leagueName.toUpperCase() + ' ' : ''}DRAFT ${year ?? new Date().getFullYear()}.${quarter ?? Math.floor(new Date().getMonth() / 3) + 1}Q 완료!`}
            teams={state.teams ?? []}
            picks={state.picks ?? []}
            draftOrder={state.draft.draft_order ?? []}
            startedAt={state.draft.started_at}
            completedAt={state.draft.completed_at}
            leaders={state.leaders ?? []}
            playerNames={playerNames}
            autoPickNumbers={autoPickNumbers}
            pickDurations={pickDurations}
            // 순서 공개는 코드 인증자에게만 — 비인증 열람자에게는 잠긴 채로 둔다.
            canRevealOrder={!!auth}
          /></BodyPortal>
        )
      })()}

    </div>
  )
}



function ReadyPanel({
  teams,
  readyState,
  onOpenLottery,
  opening,
}: {
  teams: Team[]
  readyState: Record<string, boolean>
  onOpenLottery?: () => Promise<void>
  opening?: boolean
}) {
  // 준비 = 팀장(단장)만 센다 — 총무 준비는 없앴다(2026-12-04 점검 4단계)
  const total = teams.length
  const readyCount = teams.filter(t => readyState[t.id]).length
  const allReady = total > 0 && readyCount === total
  return (
    <div className={`mb-4 rounded-2xl border p-4 transition-colors ${
      allReady ? 'border-[var(--mm-positive)] bg-[var(--mm-positive-bg)]' : 'border-[var(--mm-rule)] bg-[var(--mm-panel)]'
    }`}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Users size={20} className={allReady ? 'text-[var(--mm-positive-fg)]' : 'text-[var(--mm-muted)]'} />
          <h3 className="text-base sm:text-lg font-bold tracking-wide">
            {allReady ? <span className="text-[var(--mm-positive-fg)]">전원 준비 완료 — 추첨 가능</span> : <span className="text-[var(--mm-ink)]">준비 확인</span>}
          </h3>
          <span className="text-sm text-[var(--mm-ink-soft)] font-mono tabular-nums">{readyCount}/{total}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {teams.map(t => {
          const ready = !!readyState[t.id]
          return (
            <span key={t.id} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs sm:text-sm break-keep ${
              ready ? 'bg-[var(--mm-positive-bg)] border-[var(--mm-positive)] text-[var(--mm-positive-fg)]' : 'bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink-soft)]'
            }`}>
              {ready ? <CheckCircle2 size={14} className="shrink-0" /> : <Circle size={14} className="shrink-0" />}
              <span>{t.name} 팀장</span>
            </span>
          )
        })}
      </div>
      {/* 전원 준비 시 감독관에게 노출 */}
      {allReady && onOpenLottery && (
        <div className="mt-4 pt-4 border-t border-[var(--mm-rule)] flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm sm:text-base text-[var(--mm-ink-soft)] flex items-center gap-2 leading-relaxed break-keep">
            <ShieldCheck size={16} className="text-[var(--mm-yellow-strong)] shrink-0" />
            모두의 화면에 추첨 무대가 열려요
          </p>
          <Button
            onClick={onOpenLottery}
            disabled={opening}
            className="bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] font-black text-base sm:text-lg h-12 sm:h-14 px-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
          >
            <span className="inline-flex items-center gap-2"><Video size={20} aria-hidden /> 추첨 화면 열기</span>
          </Button>
        </div>
      )}
    </div>
  )
}

function LotteryWaitScreen({ teams, draftOrder, isSupervisor, onStartLottery, acting }: {
  teams: Team[]
  draftOrder: string[]
  isSupervisor: boolean
  onStartLottery: () => Promise<void>
  acting: boolean
}) {
  return (
    <div className="mb-3 sm:mb-4 rounded-2xl border-2 border-[var(--mm-rule)] bg-[var(--mm-panel)] p-3 sm:p-8 lg:p-10 text-center overflow-hidden relative">

      <div className="relative">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] text-[var(--mm-ink)] text-sm font-bold tracking-wide mb-4">
          <span className="w-2 h-2 rounded-full bg-[var(--mm-yellow)] motion-safe:animate-pulse" /> 추첨 대기 중
        </div>
        <h2 className="text-4xl sm:text-6xl font-black text-[var(--mm-ink)] mb-3 tracking-tight" style={{ fontFamily: 'var(--font-bebas, sans-serif)' }}>
          추첨 임박
        </h2>
        <p className="text-base sm:text-lg text-[var(--mm-ink-soft)] mb-6 leading-relaxed">
          총무의 신호를 기다리고 있습니다 —<br className="sm:hidden"/> 곧 순서 추첨이 시작됩니다
        </p>

        {/* 참가 팀들 표시 */}
        <div className="grid gap-1.5 sm:gap-2 mb-6 mx-auto max-w-xl" style={{ gridTemplateColumns: `repeat(${teams.length}, minmax(0, 1fr))` }}>
          {teams.map(t => (
            <div key={t.id} className="px-1 sm:px-3 py-2 rounded-lg bg-[var(--mm-panel)] border-2 border-[var(--mm-rule)] text-[13px] sm:text-base font-bold motion-safe:animate-pulse whitespace-nowrap text-center">
              {t.name}
            </div>
          ))}
        </div>

        {isSupervisor && (
          <Button
            onClick={onStartLottery}
            disabled={acting || draftOrder.length > 0}
            className="bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] font-black text-lg sm:text-xl px-10 h-14 sm:h-16 shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
          >
            {acting ? '추첨 중...' : <span className="inline-flex items-center gap-2"><Dice5 size={20} aria-hidden /> 추첨 시작</span>}
          </Button>
        )}
        {!isSupervisor && (
          <p className="text-base text-[var(--mm-ink-soft)] mt-3 leading-relaxed">총무가 시작할 때까지 기다려주세요</p>
        )}
      </div>
    </div>
  )
}

function LotteryDoneScreen({ teams, draftOrder, odds, isSupervisor, onStartDraft, acting }: {
  teams: Team[]
  draftOrder: string[]
  /** 서버가 주지만 화면엔 안 쓴다 — 균등 추첨이라 팀별 %는 정보가 없다 */
  odds?: Record<string, number> | null
  isSupervisor: boolean
  onStartDraft: () => Promise<void>
  acting: boolean
}) {
  const teamMap = Object.fromEntries(teams.map(t => [t.id, t]))
  return (
    <div className="mb-3 sm:mb-4 rounded-2xl border-2 border-[var(--mm-yellow)] bg-[var(--mm-yellow-soft)] p-3 sm:p-7 lg:p-8 overflow-hidden relative">

      <div className="relative">
        <div className="text-center mb-4">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--mm-yellow-soft)] border border-[var(--mm-yellow)] text-[var(--mm-yellow-strong)] text-sm font-bold tracking-wide mb-3">
            🎲 추첨 완료
          </div>
          <h2 className="text-3xl sm:text-4xl font-black text-[var(--mm-ink)] tracking-tight">픽 순서 확정</h2>
        </div>

        {/* 픽 순서 큰 카드 */}
        <div className="grid gap-1.5 sm:gap-2 mb-6 mx-auto max-w-xl" style={{ gridTemplateColumns: `repeat(${draftOrder.length}, minmax(0, 1fr))` }}>
          {draftOrder.map((tid, idx) => {
            const t = teamMap[tid]
            return (
              <div
                key={`${tid}-${idx}`}
                className="flex items-center justify-center gap-1 sm:gap-2 px-1 sm:px-3 py-2 sm:py-2.5 rounded-xl min-w-0 whitespace-nowrap bg-[var(--mm-panel-alt)] text-[var(--mm-ink)] border border-[var(--mm-rule)]"
              >
                <span className="text-xl sm:text-3xl font-black tabular-nums shrink-0" style={{ fontFamily: 'var(--font-bebas, sans-serif)' }}>
                  {idx + 1}
                </span>
                <div className="text-left min-w-0">
                  <p className="text-[13px] sm:text-base lg:text-lg font-bold leading-tight whitespace-nowrap">{t?.name ?? '?'}</p>
                </div>
              </div>
            )
          })}
        </div>

        <p className="text-center text-sm text-[var(--mm-muted)] mb-4">{(() => {
          const v = draftOrder.map(t => odds?.[t] ?? 0)
          return v.length && v.every(x => Math.abs(x - v[0]) < 0.001) ? '균등 확률' : <>가중 확률<br /><span className="text-xs whitespace-nowrap">{draftOrder.map(t => `${teamMap[t]?.name ?? ''} ${Math.round((odds?.[t] ?? 0) * 1000) / 10}%`).join(' · ')}</span></>
        })()}</p>

        <div className="text-center">
          {isSupervisor ? (
            <Button
              onClick={onStartDraft}
              disabled={acting}
              className="bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] font-black text-lg sm:text-xl px-10 h-14 sm:h-16 shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
            >
              {acting ? '시작 중...' : <span className="inline-flex items-center gap-2"><Trophy size={20} aria-hidden /> 지명 시작</span>}
            </Button>
          ) : (
            <p className="text-base text-[var(--mm-ink-soft)] leading-relaxed">총무가 시작할 때까지 기다려주세요</p>
          )}
        </div>
      </div>
    </div>
  )
}

export function TeamPickRoster({ teams, picks, draftOrder, poolSize, leaders }: {
  teams: Team[]
  /** 팀장 — 팀마다 맨 위 자리에 미리 그린다(2026-12-06 운영진) */
  leaders?: LeaderRow[]
  picks: Pick[]
  draftOrder: string[]
  /** 풀 인원 — 팀당 몇 칸을 미리 그릴지(라운드 수) 계산에 쓴다 */
  poolSize?: number | null
  /** pick_number → 걸린 초 */
  pickDurations?: Record<number, number>
}) {
  // draftOrder 순서대로 정렬 + draftOrder 에 없는 팀도 뒤에 표시
  const orderedTeams = [
    ...draftOrder.map(id => teams.find(t => t.id === id)).filter(Boolean) as Team[],
    ...teams.filter(t => !draftOrder.includes(t.id)),
  ]
  const picksByTeam: Record<string, Pick[]> = {}
  for (const p of picks) (picksByTeam[p.team_id] ||= []).push(p)
  for (const tid of Object.keys(picksByTeam)) picksByTeam[tid].sort((a, b) => a.pick_number - b.pick_number)

  // 팀당 슬롯 수 = 예상 라운드 수. 빈 칸을 미리 그려두면 "몇 명 더 뽑나"가 눈에 보인다.
  const teamCount = Math.max(1, orderedTeams.length)
  const expectedRounds = draftRounds(poolSize ?? picks.length, teamCount)

  return (
    <div className="mt-4 sm:mt-6 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <Users size={16} className="text-[var(--mm-muted)]" />
        <h2 className="text-base font-bold text-[var(--mm-ink)] tracking-wide">팀별 누적 픽</h2>
        <span className="text-xs text-[var(--mm-muted)]">포지션 밸런스 확인용</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
        {orderedTeams.map(t => {
          const list = picksByTeam[t.id] ?? []
          // 포지션 카운트
          const posCount: Record<string, number> = {}
          for (const p of list) {
            const positions = positionShortOf(p.player_position).split('/').filter(Boolean)
            for (const pos of positions) posCount[pos] = (posCount[pos] ?? 0) + 1
          }
          return (
            <div
              key={t.id}
              className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-3"
            >
              <div className="flex items-center gap-2 mb-2 min-w-0">
                <p className="text-base font-bold text-[var(--mm-ink)] truncate">{t.name}</p>
                <span className="text-xs text-[var(--mm-muted)] ml-auto font-mono shrink-0 tabular-nums">{list.length}명</span>
              </div>
              {Object.keys(posCount).length > 0 && (
                <div className="flex flex-wrap gap-1 mb-2 pb-2 border-b border-[var(--mm-rule)]">
                  {Object.entries(posCount).map(([pos, n]) => (
                    <span key={pos} className="px-2 py-0.5 rounded bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] text-xs font-bold text-[var(--mm-ink)]">
                      {pos} <span className="text-[var(--mm-muted)]">×{n}</span>
                    </span>
                  ))}
                </div>
              )}
              {/* 슬롯 — 예상 라운드 수만큼 빈 칸을 먼저 그리고, 픽이 들어오면 그 자리가 채워진다.
                  채워지는 칸은 key(pick_number)가 새로 생기며 마운트되므로 CSS 애니메이션이 1회만 돈다.
                  JS 타이머 없음. */}
              <div className="space-y-1">
                {(() => {
                  const ld = leaders?.find(l => l.team_id === t.id)
                  return (
                    <div className="flex items-center gap-1.5 min-w-0 rounded bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] px-2 py-1">
                      <Crown size={14} aria-hidden className="w-9 shrink-0 text-[var(--mm-yellow-strong)]" />
                      <span className="text-[var(--mm-ink)] font-bold flex-1 truncate text-sm sm:text-base min-w-0 break-keep">{ld?.leader_player_name ?? '팀장'}</span>
                      <span className="text-sm text-[var(--mm-muted)] shrink-0 whitespace-nowrap">팀장</span>
                    </div>
                  )
                })()}
                {list.map(p => {
                  return (
                    <div key={p.pick_number} className="dp-slot-in flex items-center gap-1.5 min-w-0">
                      <span className="text-sm text-[var(--mm-muted)] font-mono w-9 shrink-0 tabular-nums">#{p.pick_number}</span>
                      {p.player_number != null && (
                        <span className="text-[var(--mm-yellow-strong)] font-mono font-bold w-8 shrink-0 text-sm tabular-nums">#{p.player_number}</span>
                      )}
                      <span className="text-[var(--mm-ink)] font-bold flex-1 truncate text-sm sm:text-base min-w-0 break-keep">{p.player_name}</span>
                      {p.player_position && (
                        <span className="text-sm text-[var(--mm-muted)] font-mono shrink-0">{positionShortOf(p.player_position)}</span>
                      )}

                    </div>
                  )
                })}
                {Array.from({ length: Math.max(0, expectedRounds - list.length) }).map((_, i) => (
                  <div
                    key={`empty-${i}`}
                    className="flex items-center gap-1.5 min-w-0 rounded border border-dashed border-[var(--mm-rule)] px-2 py-1"
                    aria-hidden
                  >
                    <span className="text-sm text-[var(--mm-muted)] font-mono w-9 shrink-0 tabular-nums">—</span>
                    <span className="text-sm text-[var(--mm-muted)] flex-1 min-w-0 truncate">빈 자리</span>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <style jsx>{`
        /* 픽이 들어와 슬롯이 채워지는 순간에만 1회 재생 — 마운트 애니메이션이라 타이머가 필요 없다 */
        .dp-slot-in {
          animation: dp-slot-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes dp-slot-in {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .dp-slot-in { animation: none; opacity: 1; transform: none; }
        }
      `}</style>
    </div>
  )
}

export function PickSecondsCard({ currentSeconds, onChange }: { currentSeconds: number; onChange: (n: number, applyNow: boolean) => Promise<void> }) {
  const [val, setVal] = useState(String(currentSeconds))
  const [applyNow, setApplyNow] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setVal(String(currentSeconds)) }, [currentSeconds])
  async function submit() {
    const n = parseInt(val, 10)
    if (!Number.isFinite(n) || n < 30 || n > 600) { toast.error('30~600초 사이의 숫자'); return }
    if (n === currentSeconds) return
    setSaving(true)
    await onChange(n, applyNow)
    setSaving(false)
  }
  return (
    <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-2xl p-4 space-y-2.5">
      <p className="text-[var(--mm-ink)] text-base font-bold flex items-center gap-2">
        <Timer size={16} /> 픽 시간 (초)
      </p>
      <p className="text-sm text-[var(--mm-ink-soft)] leading-relaxed break-keep">팀장들과 합의 후 변경.</p>
      <p className="text-sm text-[var(--mm-ink-soft)] leading-relaxed break-keep">기본은 다음 픽부터 적용.</p>
      <div className="flex gap-2">
        <Input
          type="number"
          min={30}
          max={600}
          step={5}
          value={val}
          onChange={e => setVal(e.target.value)}
          className="bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)] text-base h-10 flex-1 font-mono"
        />
        <Button onClick={submit} disabled={saving || parseInt(val, 10) === currentSeconds} className="bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] h-10 text-sm font-bold px-4">
          {saving ? '저장 중...' : '적용'}
        </Button>
      </div>
      {/* 「현재: n초」 줄은 뺐다 — 바로 위 입력칸이 같은 숫자를 이미 들고 있다 */}
      <label className="flex items-center gap-2 text-sm text-[var(--mm-ink)] cursor-pointer select-none pt-1 min-h-[32px]">
        <input
          type="checkbox"
          checked={applyNow}
          onChange={e => setApplyNow(e.target.checked)}
          className="w-4 h-4 rounded border-[var(--mm-rule)] bg-[var(--mm-panel)] cursor-pointer accent-[var(--mm-yellow-strong)]"
        />
        <span className="break-keep">지금 픽에도 바로 적용</span>
      </label>
    </div>
  )
}





/** 운영 패널 — 사회자 목소리 · 추첨 확률(2026-12-04 운영진: 세션을 만든 뒤에도 여기서 바꾼다) */
export function SessionSettingsCard({ voiceOn, chatOn = false, observerOn = false, odds, teams, oddsLocked, onSave }: {
  voiceOn: boolean
  /** 참가자 채팅(2026-12-13 운영진 — 기본 끔) */
  chatOn?: boolean
  /** 참관인 입장(2026-12-14 운영진 — 기본 끔) — 링크는 진행 설정 맨 위 「드래프트 링크 복사」 하나 */
  observerOn?: boolean
  odds: Record<string, number> | null
  teams: { id: string; name: string }[]
  oddsLocked: boolean
  onSave: (p: { voice_on?: boolean; chat_on?: boolean; observer_on?: boolean; lottery_odds?: Record<string, number> | null }) => Promise<void>
}) {
  const [mode, setMode] = useState<'equal' | 'weighted'>(odds ? 'weighted' : 'equal')
  const [w, setW] = useState<Record<string, string>>(() => Object.fromEntries(teams.map(t => [t.id, odds?.[t.id] != null ? String(Math.round(odds[t.id] * 100)) : String(Math.round(100 / Math.max(1, teams.length)))])))
  const [saving, setSaving] = useState(false)
  const sum = teams.reduce((a, t) => a + (Number(w[t.id]) || 0), 0)
  async function saveOdds() {
    if (mode === 'weighted' && sum !== 100) { toast.error('합을 100%로 맞춰 주세요'); return }
    setSaving(true)
    await onSave({ lottery_odds: mode === 'weighted' ? Object.fromEntries(teams.map(t => [t.id, (Number(w[t.id]) || 0) / 100])) : null })
    setSaving(false)
  }
  return (
    <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-2xl p-4 space-y-3">
      <label className="flex items-center gap-3 min-h-11 cursor-pointer">
        <input type="checkbox" checked={voiceOn} onChange={e => void onSave({ voice_on: e.target.checked })}
          className="w-5 h-5 shrink-0 cursor-pointer accent-[var(--mm-yellow-strong)]" />
        <span className="text-base font-bold text-[var(--mm-ink)] break-keep">AI 사회자 목소리</span>
      </label>
      <label className="flex items-center gap-3 min-h-11 cursor-pointer">
        <input type="checkbox" checked={chatOn} onChange={e => void onSave({ chat_on: e.target.checked })}
          className="w-5 h-5 shrink-0 cursor-pointer accent-[var(--mm-yellow-strong)]" />
        <span className="min-w-0">
          <span className="block text-base font-bold text-[var(--mm-ink)] break-keep">참가자 채팅</span>
          <span className="block text-sm text-[var(--mm-ink-soft)] break-keep">끄면 PC 오른쪽에 팀별 픽.</span>
        </span>
      </label>
      <label className="flex items-center gap-3 min-h-11 cursor-pointer">
        <input type="checkbox" checked={observerOn} onChange={e => void onSave({ observer_on: e.target.checked })}
          className="w-5 h-5 shrink-0 cursor-pointer accent-[var(--mm-yellow-strong)]" />
        <span className="min-w-0">
          <span className="block text-base font-bold text-[var(--mm-ink)] break-keep">참관인 입장</span>
          <span className="block text-sm text-[var(--mm-ink-soft)] break-keep">로그인한 회원 누구나 관람.</span>
          <span className="block text-sm text-[var(--mm-ink-soft)] break-keep">응원 한마디가 무대에 말풍선으로.</span>
          <span className="block text-sm text-[var(--mm-ink-soft)] break-keep">링크는 위 드래프트 링크 그대로.</span>
        </span>
      </label>
      <div className="space-y-2">
        <p className="text-base font-bold text-[var(--mm-ink)] break-keep">추첨 확률</p>
        {oddsLocked ? (
          <p className="text-sm text-[var(--mm-ink-soft)] break-keep">추첨이 끝나 바꿀 수 없어요.</p>
        ) : (
          <>
            <div className="mm-seg gap-1.5">
              {(['equal', 'weighted'] as const).map(m => (
                <button key={m} type="button" onClick={() => setMode(m)}
                  className={`min-h-11 px-3 rounded-[var(--mm-radius-ctl)] border text-sm font-bold whitespace-nowrap cursor-pointer ${mode === m ? 'bg-[var(--mm-yellow)] border-[var(--mm-yellow)] text-[var(--mm-black)]' : 'bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink-soft)]'}`}>
                  {m === 'equal' ? '균등' : '가중치'}
                </button>
              ))}
            </div>
            {mode === 'weighted' && teams.map(t => (
              <label key={t.id} className="flex items-center gap-2">
                <span className="flex-1 min-w-0 text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap">{t.name}</span>
                <input type="number" inputMode="decimal" min={0} max={100} value={w[t.id] ?? ''}
                  onChange={e => setW(x => ({ ...x, [t.id]: e.target.value }))}
                  className="w-20 min-h-11 px-2 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-right text-base" />
                <span className="text-sm text-[var(--mm-ink-soft)]">%</span>
              </label>
            ))}
            {mode === 'weighted' && <p className="text-xs text-[var(--mm-ink-soft)]">합 {sum}%</p>}
            <Button onClick={saveOdds} disabled={saving} className="w-full bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] min-h-11 text-sm font-bold">
              {saving ? '저장 중' : '추첨 확률 저장'}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
