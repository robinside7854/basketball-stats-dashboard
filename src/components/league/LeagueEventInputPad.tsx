'use client'
import { useState, useEffect, useRef, useMemo } from 'react'
import { useClub } from '@/contexts/ClubContext'
import { Handshake, CircleDashed, Crosshair, UserPlus, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { useGameStore } from '@/store/gameStore'
import type { LeaguePlayer } from '@/types/league'
import { textOnBg } from '@/lib/util/contrastColor'

type RosterPlayer = LeaguePlayer & { team_id?: string; is_regular?: boolean }

interface Props {
  leagueId: string
  gameId: string
  homePlayers?: RosterPlayer[]
  awayPlayers?: RosterPlayer[]
  homeTeam?: { id: string; name: string; color: string; is_external?: boolean }
  awayTeam?: { id: string; name: string; color: string; is_external?: boolean }
  leagueHeaders: Record<string, string>
  /**
   * 기록이 저장·취소될 때 부른다. `eventType` 은 방금 바뀐 기록의 종류 —
   * 부모가 파울 수처럼 특정 종류만 다시 셀 때 쓴다(모르면 undefined).
   */
  onEventSaved: (eventType?: string) => void
  activePlusOneIds?: string[]  // per-game override; if set, only these player IDs get +1
  /**
   * 기록 중인 경기 쿼터(1~4, 연장 5~6). league_game_events.quarter 에 그대로 저장된다.
   * 미라클 리그의 짧은 슬롯 경기는 쿼터를 나누지 않아 기본값 1 로 두면 기존과 동일하게 동작한다.
   */
  currentQuarter?: number
  // 대회형 즉석 등록으로 상대 선수가 새로 생겼을 때 알림 — 부모가 전체 로스터를 다시
  // 불러와(loadRoster) 교체 화면 등 다른 화면에도 이 선수가 반영되게 한다.
  // 패드 자체 렌더링은 로컬 상태(addedOpponents)로 즉시 반영되므로 이 콜백이 없어도 동작한다.
  onOpponentRegistered?: () => void
  /**
   * 상대(외부) 선수를 즉석 등록해 **개인 기록까지 남길지**. 기본 true(기존 동작).
   *
   * 대회 기록기는 false 로 넘긴다 — 상대는 우리 동호회 사람이 아니라 명단을 알 수도 없고,
   * 그 기록이 우리 통계에 섞이면 안 된다. 대회의 상대는 **점수만** 남긴다
   * (기록 화면의 「상대 득점」 버튼 → scoring.ts 의 OPPONENT_SCORING).
   */
  opponentRecording?: boolean
}

type EventBtn = {
  type: string
  label: string
  color: string
  activeColor: string
  needsResult?: boolean
  needsRelated?: boolean
}

// 버튼 색은 하나(2026-11-03, 운영진). 색은 뜻이 있는 곳에만 쓴다 — O 초록 · X 빨강 · 선수의 팀 색.
//   종전엔 종류마다 원색 8가지였는데 색으로 알 수 있는 게 없었고, 턴오버 빨강이 X 와 같아 「실패」로 읽혔다.
//   묶음 구분은 간격과 작은 제목이 맡는다.
const NEUTRAL_BTN = 'bg-[color:var(--mm-panel-alt)] hover:bg-[color:var(--mm-rule)] border border-[color:var(--mm-rule)]'
const NEUTRAL_ACTIVE = 'bg-[color:var(--mm-rule)]'

// 순서: 슈팅 → 기타 → 자유투 → 그 외(드문 보정)
const BASE_GROUPS: { label: string; cols: number; buttons: EventBtn[]; small?: boolean }[] = [
  {
    label: '슈팅', cols: 4,
    buttons: [
      { type: 'shot_3p',       label: '3점슛',  color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE, needsResult: true, needsRelated: true },
      { type: 'shot_2p_mid',   label: '미들슛',  color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE,   needsResult: true, needsRelated: true },
      { type: 'shot_layup',    label: '레이업',  color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE,   needsResult: true, needsRelated: true },
      { type: 'shot_post',     label: '골밑슛',  color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE, needsResult: true, needsRelated: true },
    ],
  },
  {
    // 「파울」 버튼은 2026-11-03 운영진 결정으로 뺐다 — 2.2만 건 중 파울 기록 3건.
    //   미라클은 파울을 기록하지 않는다. 옛 foul 이벤트·개인 파울 표시(선수 버튼 F4/F5)는 그대로 둔다.
    label: '기타', cols: 2,
    buttons: [
      { type: 'steal',    label: '스틸', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE },
      { type: 'turnover', label: '턴오버', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE },
    ],
  },
  {
    // 자유투는 패드에 「자유투」 한 칸만(2026-11-03, 운영진). 누르면 아래 FT_CHOICES 에서 종류를 고른다 —
    //   4종이 나란히 있으면 미라클 자체 룰(1구 2점)을 모르는 새 기록원이 고를 수 없었다.
    label: '자유투', cols: 1,
    buttons: [
      { type: 'ft_menu', label: '자유투', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE },
    ],
  },
]
// 「자유투」를 누르면 보이는 종류. 실측(2.2만 건): 2점 파울 470 · 앤드원 117 · 3점 파울 21 · 정식 1점 1.
const FT_CHOICES_2PT: (EventBtn & { hint: string })[] = [
  { type: 'ft_2pt',     label: '2점슛 파울', hint: '1구 · 2점',   color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE, needsResult: true },
  { type: 'ft_3pt_1',   label: '3점슛 파울', hint: '2구 · 2+1점', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE, needsResult: true },
  { type: 'and_one',    label: '앤드원',     hint: '1점 · 바로 저장', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE },
  // 「정식 자유투(1구 1점)」는 2026-11-22 운영진 결정으로 뺐다(두 달 1번). 옛 free_throw 기록은 점수 계산이 그대로 읽는다.
]
// 드문 보정용 작은 줄(2026-11-03, 운영진 「불필요한 버튼」 검토). 실측: 리바운드 6,399건 중 96.5% 가 실패 슛 피커에서,
//   블록 352건 중 89% 가 실패 슛 짝에서 찍힌다 — 직접 누르는 건 경기당 각각 0.7건·0.1건.
//   「리바운드」는 공격/수비를 묻지 않는다: 직전 실패 슛 팀(lastMissTeamId)으로 자동 판정, 없을 때만 묻는다.
const EXTRA_GROUP: { label: string; cols: number; buttons: EventBtn[]; small: true } = {
  label: '그 외 (드문 보정)', cols: 2, small: true,
  buttons: [
    { type: 'reb_auto', label: '리바운드', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE },
    { type: 'block',    label: '블록',     color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE },
  ],
}
BASE_GROUPS.push(EXTRA_GROUP)
// 정식 자유투 동호회(2026-12-25 — 오농 등, 설정 ft_mode='standard'): 한 구씩 1점으로 기록한다.
const FT_CHOICES_STANDARD: (EventBtn & { hint: string })[] = [
  { type: 'free_throw', label: '자유투', hint: '1구 · 1점', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE, needsResult: true },
  { type: 'and_one',    label: '앤드원', hint: '1점 · 바로 저장', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE },
]
const FOUL_BTN: EventBtn = { type: 'foul', label: '파울', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE }

const SHOT_TYPES = ['shot_3p', 'shot_2p_mid', 'shot_layup', 'shot_post']

// ── PC 단축키 (2026-11-03) — 숙련 기록원이 영상에서 눈을 떼지 않게 ─────────
//   선수: 왼쪽 팀 1~5 · 오른쪽 팀 6~9,0 (코트 격자 순서). 피커(어시스트·리바운드·턴오버)에서도 같은 번호.
//   슛 종류: Q 3점 · W 미들 · E 레이업 · R 골밑 → 그 뒤 A 성공 / S 실패(기존).
//   그 외: D 리바운드(공격/수비 자동) · F 스틸 · G 턴오버 · B 블록 · T 자유투(종류 고르기) · V 방금 장면 다시 보기.
//   힌트 글자는 PC(lg↑)에서만 보인다. 입력칸에 커서가 있으면 무시.
const SHOT_HOTKEYS: Record<string, string> = { shot_3p: 'Q', shot_2p_mid: 'W', shot_layup: 'E', shot_post: 'R' }
const EVENT_HOTKEYS: Record<string, string> = { reb_auto: 'D', steal: 'F', turnover: 'G', block: 'B', ft_menu: 'T' }
const HOME_KEYS = ['1', '2', '3', '4', '5']
const AWAY_KEYS = ['6', '7', '8', '9', '0']
/** 단축키 배지 — 검은 바탕에 흰 글자로 PC(lg↑)에서만. 종전 흐린 모노 글자는 눈에 안 띄었다(운영진 2026-11-03). */
function Kbd({ k, className = '' }: { k: string; className?: string }) {
  return (
    <kbd aria-hidden className={`hidden lg:inline-flex absolute top-1 right-1 min-w-[20px] h-5 px-1 items-center justify-center rounded-md bg-black/60 text-white text-[11px] font-bold leading-none shadow-sm ${className}`}>
      {k}
    </kbd>
  )
}
/** pendingShot 이 이 묶음 것인가 — 자유투 종류(FT_CHOICES)는 「자유투」 묶음 소속으로 본다 */
function groupOwns(group: { label: string; buttons: EventBtn[] }, type: string): boolean {
  if (group.buttons.some(b => b.type === type)) return true
  return group.label === '자유투' && ['ft_2pt', 'ft_3pt_1', 'and_one', 'free_throw'].includes(type)
}
function playerHotkey(side: 'home' | 'away', index: number): string | null {
  return (side === 'home' ? HOME_KEYS : AWAY_KEYS)[index] ?? null
}
const FT_TYPES   = ['free_throw', 'ft_2pt', 'ft_3pt_1', 'ft_3pt_2', 'and_one']

const REPLAY_LEAD_SEC = 4

type LastEventDetails = {
  id: string
  type: string
  result: 'made' | 'missed'
  playerId: string
  label: string
}

export default function LeagueEventInputPad({
  leagueId, gameId,
  homePlayers = [], awayPlayers = [],
  homeTeam, awayTeam,
  leagueHeaders, onEventSaved,
  activePlusOneIds,
  onOpponentRegistered,
  opponentRecording = true,
  currentQuarter = 1,
}: Props) {
  const { getCurrentTimestamp } = useGameStore()
  // 동호회별 기록기 설정(2026-12-25) — 비어 있으면 미라클 방식 그대로
  const clubSettings = useClub().settings
  const askTovKind = clubSettings.tov_kind_prompt !== false
  const FT_CHOICES = clubSettings.ft_mode === 'standard' ? FT_CHOICES_STANDARD : FT_CHOICES_2PT
  const EVENT_GROUPS = useMemo(() => clubSettings.record_fouls
    ? BASE_GROUPS.map(g => g.label === '기타' ? { ...g, cols: 3, buttons: [...g.buttons, FOUL_BTN] } : g)
    : BASE_GROUPS, [clubSettings.record_fouls])
  const ytPlayer = useGameStore(st => st.ytPlayer)
  // ── 방금 장면 다시 보기 (2026-11-15 운영진) ─────────────────────────
  //   폰에서는 정확도 때문에 기록할 때마다 장면을 되감아 확인한다 — −5·−10 을 여러 번 눌러 찾아가던 것을
  //   한 번에. 「장면」 = 마지막으로 기록한 슛·스틸·턴오버 등의 영상 시각(첫 터치 순간). 슛에 이어 붙는
  //   리바운드·블록·어시스트는 같은 장면이라 시각을 바꾸지 않는다. 그 4초 전부터 재생한다.
  const [sceneTs, setSceneTs] = useState<number | null>(null)
  function replayScene() {
    if (sceneTs == null || !ytPlayer) return
    try {
      ytPlayer.seekTo(Math.max(0, sceneTs - REPLAY_LEAD_SEC), true)
      ytPlayer.unMute()
      ytPlayer.playVideo()
    } catch { /* 플레이어가 준비 전이면 무시 */ }
  }

  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null)
  const [possessionPlayerId, setPossessionPlayerId] = useState<string | null>(null)
  const [pendingShot, setPendingShot] = useState<EventBtn | null>(null)
  const [awaitingAssist, setAwaitingAssist] = useState(false)
  const [pendingResult, setPendingResult] = useState<'made' | 'missed' | null>(null)
  const [lastEvent, setLastEvent] = useState<LastEventDetails | null>(null)
  const [showLastMenu, setShowLastMenu] = useState(false)
  const [addingAssistForLast, setAddingAssistForLast] = useState(false)
  const [awaitingRebound, setAwaitingRebound] = useState(false)
  const [ftChooser, setFtChooser] = useState(false)   // 「자유투」 눌러 종류 고르는 중
  // 턴오버 종류 고르는 중(2026-12-09 운영진) — 스틸로 생긴 턴오버 = 패스·캐치 / 턴오버 버튼 = 바이얼레이션·공격자 파울
  const [tovKindFor, setTovKindFor] = useState<null | { mode: 'steal'; playerId: string } | { mode: 'solo' }>(null)
  const [lastMissTeamId, setLastMissTeamId] = useState<string | null>(null) // 직전 실패 슛의 팀 — 단독 「리바운드」 공격/수비 판정용
  const [rebChooser, setRebChooser] = useState(false) // 직전 실패 슛이 없어 공격/수비를 묻는 중
  // 블록 짝(2026-11-03): 야투 실패 뒤 리바운드 피커에 수비 팀 「블록」 칩을 보인다. 실측 블록 352건 중 89% 가
  //   6초 안 상대 실패 슛과 같이 있었다 — 한 장면을 두 번(7터치) 찍던 것을 4터치로. 블록 시각 = 슛 시각, related = 슈터.
  const [blockCtx, setBlockCtx] = useState<{ shooterId: string; ts: number } | null>(null)
  const [blockedById, setBlockedById] = useState<string | null>(null)   // 이 피커에서 고른 블로커(표시용)
  const [lastBlockId, setLastBlockId] = useState<string | null>(null)   // 슛 취소 때 같이 지운다
  // 스틸과 짝지은 턴오버 — 스틸을 「↩ 취소」하면 같이 지운다(2026-11-10 리뷰: 턴오버만 남았다)
  const [lastTovId, setLastTovId] = useState<string | null>(null)
  // 스틸 저장이 끝나면 실제 번호를 주는 약속 — 저장 전에 턴오버를 골라도 짝지을 수 있게
  const stlSaveRef = useRef<Promise<string | null> | null>(null)
  // 같은 버튼 연타(폰에서 손가락이 두 번 닿음)로 같은 기록이 두 번 저장되지 않게
  const lastTapRef = useRef<{ key: string; at: number } | null>(null)
  const busyRef = useRef(false)
  function isDoubleTap(key: string): boolean {
    const now = Date.now()
    const prev = lastTapRef.current
    lastTapRef.current = { key, at: now }
    return !!prev && prev.key === key && now - prev.at < 700
  }
  const [blockKeyMode, setBlockKeyMode] = useState(false)               // PC: B 누른 뒤 숫자 = 블로커
  // 영상 시각은 **첫 터치** 순간에 잡는다(2026-11-03). 어시스트·턴오버 짝을 고르는 동안 영상이 흘러
  //   저장 시각이 장면보다 몇 초 뒤로 밀리던 것을 막는다. 리바운드는 제 장면이 따로 있어 제 순간을 쓴다.
  const [pendingTs, setPendingTs] = useState<number | null>(null)   // 슛 O 누른 순간(어시스트 대기용)
  const [stealTs, setStealTs] = useState<number | null>(null)       // 스틸 누른 순간(턴오버 짝용)
  const [reboundShooterTeamId, setReboundShooterTeamId] = useState<string | null>(null)
  const [lastReboundId, setLastReboundId] = useState<string | null>(null) // 슛 직후 저장된 리바운드 ID
  const [awaitingTovPair, setAwaitingTovPair] = useState(false)    // Phase 2-G
  const [stealerTeamId, setStealerTeamId] = useState<string | null>(null)
  const [lastStlEventId, setLastStlEventId] = useState<string | null>(null)
  // Optimistic UI: 아직 서버 응답 대기 중인 저장 있음 · undo 가드용
  const [lastEventPending, setLastEventPending] = useState(false)

  // ── 대회형: 상대(외부) 선수 즉석 등록 ──────────────────────────
  // 등록 직후 부모의 roster 리로드를 기다리지 않고 바로 화면·선택 상태에 반영해야
  // "기록 중 이탈 금지" 요구를 만족한다 — 그래서 props 로 받은 명단과 별도로 로컬에 쌓는다.
  const [addedOpponents, setAddedOpponents] = useState<RosterPlayer[]>([])
  const [oppDraft, setOppDraft] = useState<Record<'home' | 'away', { number: string; name: string; showName: boolean; busy: boolean }>>({
    home: { number: '', name: '', showName: false, busy: false },
    away: { number: '', name: '', showName: false, busy: false },
  })

  // 코트 표시용 명단 = props 명단 + 이번 세션에 새로 등록한 선수(중복 방지)
  const homeDisplay: RosterPlayer[] = [...homePlayers, ...addedOpponents.filter(p => p.team_id === homeTeam?.id && !homePlayers.some(h => h.id === p.id))]
  const awayDisplay: RosterPlayer[] = [...awayPlayers, ...addedOpponents.filter(p => p.team_id === awayTeam?.id && !awayPlayers.some(h => h.id === p.id))]

  const allPlayers: RosterPlayer[] = [...homeDisplay, ...awayDisplay]
  const selectedObj   = selectedPlayer ? (allPlayers.find(p => p.id === selectedPlayer) ?? null) : null
  const selectedTeamId = selectedObj?.team_id ?? null
  const selectedTeam   = selectedObj
    ? (selectedObj.team_id === homeTeam?.id ? homeTeam : selectedObj.team_id === awayTeam?.id ? awayTeam : null)
    : null
  const isPlusOne = activePlusOneIds !== undefined
    ? activePlusOneIds.includes(selectedPlayer ?? '')
    : !!(selectedObj as LeaguePlayer | null)?.plus_one

  // 어시스트 추가 모드일 때는 마지막 이벤트 선수의 팀 동료
  const assistForLastCandidates = addingAssistForLast && lastEvent
    ? allPlayers.filter(p => p.id !== lastEvent.playerId && allPlayers.find(a => a.id === lastEvent.playerId)?.team_id && p.team_id === allPlayers.find(a => a.id === lastEvent.playerId)?.team_id)
    : []


  function selectPlayer(id: string) {
    setFtChooser(false)
    if (tovKindFor?.mode === 'solo') setTovKindFor(null)
    setRebChooser(false)
    setSelectedPlayer(id)
    setPossessionPlayerId(null)
    setPendingShot(null)
    setAwaitingAssist(false)
  }

  function patchOppDraft(side: 'home' | 'away', patch: Partial<{ number: string; name: string; showName: boolean; busy: boolean }>) {
    setOppDraft(prev => ({ ...prev, [side]: { ...prev[side], ...patch } }))
  }

  // 등번호만으로 상대 선수를 즉석 등록 — 같은 번호를 다시 등록해도(더블탭 등)
  // 서버가 기존 선수를 그대로 돌려주므로(idempotent) 여기서 중복 걱정은 안 해도 된다.
  async function registerOpponent(side: 'home' | 'away') {
    const team = side === 'home' ? homeTeam : awayTeam
    if (!team) return
    const draft = oppDraft[side]
    const num = Number(draft.number)
    if (draft.number.trim() === '' || !Number.isInteger(num) || num < 0 || num > 99) {
      toast.error('등번호는 0~99 사이 숫자로 입력하세요')
      return
    }
    patchOppDraft(side, { busy: true })
    try {
      const r = await fetch(`/api/leagues/${leagueId}/games/${gameId}/opponent-players`, {
        method: 'POST',
        headers: leagueHeaders,
        body: JSON.stringify({ team_id: team.id, number: num, name: draft.name.trim() || undefined }),
      })
      if (!r.ok) {
        const err = await r.json().catch(() => null) as { error?: string } | null
        toast.error(err?.error ?? '상대 선수 등록 실패')
        patchOppDraft(side, { busy: false })
        return
      }
      const saved = await r.json() as { id: string; name: string; number: number | null }
      const newPlayer: RosterPlayer = {
        id: saved.id, league_id: leagueId, name: saved.name, number: saved.number,
        position: null, birth_date: null, plus_one: false, is_guest: false,
        created_at: new Date().toISOString(), team_id: team.id,
        // 즉석 등록 상대 선수 — 083 신규 필드는 이 API 응답에 없어 알 수 없다. 기본값으로 채운다.
        height_cm: null, is_pro: false, is_active: true, legacy_id: null,
      }
      setAddedOpponents(prev => [...prev.filter(p => p.id !== newPlayer.id), newPlayer])
      selectPlayer(newPlayer.id)  // 등록 즉시 선택 상태로 — 바로 이어서 기록
      toast.success(`#${saved.number ?? ''} ${saved.name} 등록 — 바로 기록하세요`)
      patchOppDraft(side, { number: '', name: '', showName: false, busy: false })
      onOpponentRegistered?.()
    } catch {
      // 실패 시 입력값은 그대로 둔다 — 다시 타이핑하지 않게
      toast.error('상대 선수 등록 실패 - 네트워크를 확인하세요')
      patchOppDraft(side, { busy: false })
    }
  }

  function handleShotClick(btn: EventBtn) {
    setPendingShot(btn)
    setAwaitingAssist(false)
  }

  // ── 슛 결과 단축키 (A = 성공, S = 실패) ──────────────────
  // pendingShot 활성 · 다른 모드(리바운드/어시스트/TOV) 대기 중이 아닐 때만 반응.
  // 입력 필드/modifier 조합은 무시.
  useEffect(() => {
    if (!pendingShot) return
    if (awaitingRebound || awaitingAssist || awaitingTovPair || addingAssistForLast) return

    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const tag = t?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (t?.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return

      const k = e.key.toLowerCase()
      if (k === 'a') {
        e.preventDefault()
        handleResult('made')
      } else if (k === 's') {
        e.preventDefault()
        handleResult('missed')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingShot, awaitingRebound, awaitingAssist, awaitingTovPair, addingAssistForLast])

  // ── 어시스트 자동 타임아웃은 2026-11-03 에 뺐다 ──────────────────
  //   성공 슛의 27% 가 어시스트 없음 → 매번 3초를 기다렸다(경기당 약 35초). 이제는 피커에서
  //   상대 선수를 누르는 것이 곧 「어시스트 없음」이다(resolveAssistWithPlayer).

  // ── API ──────────────────────────────────────────────────────
  async function saveEvent(body: object): Promise<string | null> {
    const r = await fetch(`/api/leagues/${leagueId}/events`, { method: 'POST', headers: leagueHeaders, body: JSON.stringify(body) })
    if (!r.ok) { toast.error('저장 실패'); return null }
    return (await r.json()).id
  }

  // shotArg: 슛 종류 상자의 ✓/✗ 는 pendingShot 상태를 거치지 않고 종류를 직접 넘긴다(2026-11-03).
  //   상태를 먼저 set 하고 바로 읽으면 옛 값이라, 인자가 정본이고 상태는 폴백이다.
  function saveShot(result: 'made' | 'missed', assistId?: string, shotArg?: EventBtn, tsArg?: number | null) {
    const shot = shotArg ?? pendingShot
    if (!selectedPlayer || !shot) return
    if (isDoubleTap(`shot:${selectedPlayer}:${shot.type}:${result}:${assistId ?? ''}`)) return
    const ts = tsArg ?? pendingTs ?? getCurrentTimestamp()
    setPendingTs(null)
    const body = {
      league_game_id: gameId, quarter: currentQuarter, video_timestamp: ts,
      type: shot.type, league_player_id: selectedPlayer, team_id: selectedTeamId,
      result, related_player_id: assistId ?? null,
    }
    const pName = allPlayers.find(p => p.id === selectedPlayer)?.name ?? ''
    const aPName = assistId ? allPlayers.find(p => p.id === assistId)?.name : null
    const mark  = result === 'made' ? ' ✓' : ' ✗'
    const lbl   = `${pName} — ${shot.label}${mark}${aPName ? ` (A: ${aPName})` : ''}`
    const shotType = shot.type  // capture before potential clear
    const shooterTeamId = selectedTeamId
    if (result === 'missed') setLastMissTeamId(shooterTeamId)
    // ── 즉시 UI 반영 (Optimistic) ──
    const tempId = `opt-${crypto.randomUUID()}`
    setLastEvent({ id: tempId, type: shotType, result, playerId: selectedPlayer, label: lbl })
    setSceneTs(body.video_timestamp)
    setLastReboundId(null)
    setLastBlockId(null)
    setLastTovId(null)
    setLastEventPending(true)
    toast.success(`기록: ${lbl}`)
    setAwaitingAssist(false)
    setPendingResult(null)
    if (shotType === 'ft_3pt_1') {
      // 2구 자동 진입
      setPendingShot({ type: 'ft_3pt_2', label: '3점슛 파울 2구째', color: NEUTRAL_BTN, activeColor: NEUTRAL_ACTIVE, needsResult: true })
      setPendingResult(null)
    } else if (!FT_TYPES.includes(shotType) || shotType === 'ft_2pt' || shotType === 'ft_3pt_2') {
      setPendingShot(null)
    }
    // Phase 1-B: 마지막 자유투 실패 시 리바운드 피커 자동 등장 (즉시)
    // 마지막 자유투 실패에만 리바운드 피커를 띄운다. free_throw(정식 1구)는 몇 구 중 몇 번째인지
    // 알 수 없어 제외한다 — 1구째 실패에 피커가 뜨면 없는 리바운드를 기록하게 된다.
    // 마지막 구 실패 후 리바운드는 기록원이 REB 버튼으로 직접 찍는다.
    const LAST_FT = ['ft_2pt', 'ft_3pt_2', 'and_one']
    if (result === 'missed' && LAST_FT.includes(shotType)) {
      setReboundShooterTeamId(shooterTeamId)
      setAwaitingRebound(true)
    }
    // ── 백그라운드 저장 ──
    fetch(`/api/leagues/${leagueId}/events`, { method: 'POST', headers: leagueHeaders, body: JSON.stringify(body) })
      .then(r => r.ok ? r.json() : null)
      .then(saved => {
        if (saved?.id) {
          setLastEvent(prev => prev?.id === tempId ? { ...prev, id: saved.id } : prev)
          setLastEventPending(false)
          onEventSaved(shotType)
        } else {
          toast.error('저장 실패 - 되돌립니다')
          setLastEvent(prev => prev?.id === tempId ? null : prev)
          setLastEventPending(false)
        }
      })
      .catch(() => {
        toast.error('저장 실패 - 되돌립니다')
        setLastEvent(prev => prev?.id === tempId ? null : prev)
        setLastEventPending(false)
      })
  }

  // Phase 2-G: 스틸 후 TOV 페어
  async function handleTovPair(tovPlayerId: string | null, tovKind: string | null = null) {
    setTovKindFor(null)
    if (tovPlayerId) {
      const p = allPlayers.find(x => x.id === tovPlayerId)
      const id = await saveEvent({
        league_game_id: gameId, quarter: currentQuarter, video_timestamp: stealTs ?? getCurrentTimestamp(),
        type: 'turnover', league_player_id: tovPlayerId,
        team_id: p?.team_id ?? null, result: null, related_player_id: null,
        ...(tovKind ? { tov_kind: tovKind } : {}),
      })
      if (id) {
        setLastTovId(id)
        toast.success(`기록: ${p?.name ?? ''} — 턴오버 (스틸 연결)`)
        onEventSaved('turnover')
      }
      // STL 이벤트에 TOV 선수 ID 연결 (스틸-턴오버 관계 분석용)
      //   스틸이 아직 저장 중(임시 번호)이면 저장이 끝나 실제 번호가 나올 때까지 기다린다(2026-11-10 — 종전엔 조용히 404)
      let stlId = lastStlEventId
      if (stlId?.startsWith('opt-')) stlId = stlSaveRef.current ? await stlSaveRef.current : null
      if (stlId && !stlId.startsWith('opt-')) {
        const pr = await fetch(`/api/leagues/${leagueId}/events/${stlId}`, {
          method: 'PATCH',
          headers: leagueHeaders,
          body: JSON.stringify({ related_player_id: tovPlayerId }),
        }).catch(() => null)
        if (!pr?.ok) toast.error('스틸과 턴오버를 잇지 못했어요 — 기록 내역에서 확인해 주세요')
      }
    }
    setLastStlEventId(null)
    stlSaveRef.current = null
    setAwaitingTovPair(false)
    setStealerTeamId(null)
    setStealTs(null)
  }

  function saveInstant(btn: EventBtn, tovKind?: string | null) {
    if (!selectedPlayer) return
    if (btn.type === 'turnover' && tovKind === undefined && askTovKind) { setFtChooser(false); setRebChooser(false); setTovKindFor({ mode: 'solo' }); return }
    if (btn.type === 'turnover') setTovKindFor(null)
    if (btn.type === 'ft_menu') { setFtChooser(v => !v); return }
    if (btn.type === 'reb_auto') {
      if (!lastMissTeamId) { setRebChooser(v => !v); return }
      const rebType = selectedTeamId === lastMissTeamId ? 'oreb' : 'dreb'
      saveInstant({ type: rebType, label: rebType === 'oreb' ? '공격 리바' : '수비 리바', color: '', activeColor: '' })
      return
    }
    setRebChooser(false)
    if (isDoubleTap(`instant:${selectedPlayer}:${btn.type}`)) return
    const isAndOne = btn.type === 'and_one'
    const body = {
      league_game_id: gameId, quarter: currentQuarter, video_timestamp: getCurrentTimestamp(),
      type: btn.type, league_player_id: selectedPlayer, team_id: selectedTeamId,
      result: isAndOne ? 'made' : null, related_player_id: null,
      ...(btn.type === 'turnover' && tovKind ? { tov_kind: tovKind } : {}),
    }
    const pName = allPlayers.find(p => p.id === selectedPlayer)?.name ?? ''
    const lbl = isAndOne ? `${pName} — 앤드원 ✓` : `${pName} — ${btn.label}`
    // ── 즉시 UI 반영 ──
    const tempId = `opt-${crypto.randomUUID()}`
    setLastEvent({ id: tempId, type: btn.type, result: isAndOne ? 'made' : 'missed', playerId: selectedPlayer, label: lbl })
    setSceneTs(body.video_timestamp)
    setLastReboundId(null)
    setLastBlockId(null)
    setLastTovId(null)
    setLastEventPending(true)
    toast.success(`기록: ${lbl}`)
    const POSSESSION_TYPES = new Set(['oreb', 'dreb', 'steal'])
    if (POSSESSION_TYPES.has(btn.type)) setPossessionPlayerId(selectedPlayer)
    else setPossessionPlayerId(null)
    // Phase 2-G: 스틸 후 상대팀 TOV 페어 피커 (즉시)
    if (btn.type === 'steal') {
      setLastStlEventId(tempId)
      setStealerTeamId(selectedTeamId)
      setStealTs(body.video_timestamp)
      setAwaitingTovPair(true)
    }
    // ── 백그라운드 저장 ──
    const saving = fetch(`/api/leagues/${leagueId}/events`, { method: 'POST', headers: leagueHeaders, body: JSON.stringify(body) })
      .then(r => r.ok ? r.json() : null)
    if (btn.type === 'steal') stlSaveRef.current = saving.then(sv => (sv?.id as string | undefined) ?? null).catch(() => null)
    saving
      .then(saved => {
        if (saved?.id) {
          setLastEvent(prev => prev?.id === tempId ? { ...prev, id: saved.id } : prev)
          // 스틸이면 lastStlEventId 도 실 id 로 갱신 (TOV 페어 PATCH 참조)
          setLastStlEventId(prev => prev === tempId ? saved.id : prev)
          setLastEventPending(false)
          onEventSaved(btn.type)
        } else {
          toast.error('저장 실패 - 되돌립니다')
          setLastEvent(prev => prev?.id === tempId ? null : prev)
          setLastStlEventId(prev => prev === tempId ? null : prev)
          setLastEventPending(false)
        }
      })
      .catch(() => {
        toast.error('저장 실패 - 되돌립니다')
        setLastEvent(prev => prev?.id === tempId ? null : prev)
        setLastStlEventId(prev => prev === tempId ? null : prev)
        setLastEventPending(false)
      })
  }

  function handleResult(result: 'made' | 'missed', shotArg?: EventBtn) {
    const shot = shotArg ?? pendingShot
    if (!shot) return
    const ts = getCurrentTimestamp()   // 첫 터치 = O/X 누른 순간
    setFtChooser(false)
    if (result === 'missed' && SHOT_TYPES.includes(shot.type)) {
      // 필드골 실패 → saveShot 내부에서 리바운드 피커 자동 활성 (LAST_FT 로직과 별개)
      // 여기선 명시적으로 리바운드 대기 세팅 (필드골은 saveShot 의 LAST_FT 체크에 걸리지 않음)
      const shooterTeamId = selectedTeamId
      saveShot('missed', undefined, shot, ts)  // Optimistic · 즉시 반환
      setReboundShooterTeamId(shooterTeamId)
      if (selectedPlayer) setBlockCtx({ shooterId: selectedPlayer, ts })
      setBlockedById(null)
      setAwaitingRebound(true)
    } else if (result === 'missed' || !shot.needsRelated) {
      saveShot(result, undefined, shot, ts)
    } else {
      // 어시스트 피커로 — 피커는 pendingShot 상태를 읽으므로 여기서 맞춰 둔다. 시각은 지금 것.
      setPendingShot(shot)
      setPendingResult('made')
      setPendingTs(ts)
      setAwaitingAssist(true)
    }
  }

  // ── 어시스트 피커에서 「다음 터치가 곧 답」 (2026-11-03, 3초 대기 폐지) ──
  //   같은 팀 선수 = 어시스트. 상대 팀 선수 = 어시스트 없이 저장하고 그 선수를 바로 선택해
  //   다음 기록의 첫 터치로 쓴다. 득점 직후 다음 장면은 항상 상대 공격이라 다른 뜻으로 읽힐 수 없다.
  function resolveAssistWithPlayer(pid: string) {
    const p = allPlayers.find(x => x.id === pid)
    setAwaitingAssist(false)
    if (p && p.team_id === selectedTeamId && pid !== selectedPlayer) {
      saveShot(pendingResult ?? 'made', pid)
    } else {
      saveShot(pendingResult ?? 'made')
      selectPlayer(pid)
    }
  }

  // 통합 리바운드 저장 함수 (슛 실패/블록/FT 미스 공통)
  async function doRebound(rebounderId: string | null) {
    if (busyRef.current) return   // 리바운드 연타로 두 개 저장되던 것(2026-11-10)
    busyRef.current = true
    try { await doReboundInner(rebounderId) } finally { busyRef.current = false }
  }
  async function doReboundInner(rebounderId: string | null) {
    if (rebounderId) {
      const rebounder = allPlayers.find(p => p.id === rebounderId)
      const rebType = rebounder?.team_id === reboundShooterTeamId ? 'oreb' : 'dreb'
      const rebId = await saveEvent({
        league_game_id: gameId, quarter: currentQuarter, video_timestamp: getCurrentTimestamp(),
        type: rebType, league_player_id: rebounderId,
        team_id: rebounder?.team_id ?? null,
        result: null, related_player_id: null,
      })
      if (rebId) {
        setLastReboundId(rebId)  // 슛과 연계된 리바운드로 추적
        setSelectedPlayer(rebounderId)       // 리바운더가 공 소유 → 자동 선택
        setPossessionPlayerId(rebounderId)   // 포제션 인디케이터 활성화
        const rName = rebounder?.name ?? ''
        toast.success(`기록: ${rName} — ${rebType === 'oreb' ? '공격 리바' : '수비 리바'}`)
        onEventSaved(rebType)
      }
    } else {
      setLastReboundId(null)  // 아웃바운드/건너뛰기
    }
    setAwaitingRebound(false)
    setReboundShooterTeamId(null)
    setBlockCtx(null)
    setBlockedById(null)
    setBlockKeyMode(false)
  }

  // 리바운드 피커 안 「블록」 칩 — 블록을 저장하고 피커는 그대로 둔다(이어서 리바운드를 고른다)
  async function doBlock(blockerId: string) {
    if (!blockCtx || blockedById || busyRef.current) return
    const blocker = allPlayers.find(p => p.id === blockerId)
    if (!blocker) return
    setBlockedById(blockerId)
    setBlockKeyMode(false)
    const id = await saveEvent({
      league_game_id: gameId, quarter: currentQuarter, video_timestamp: blockCtx.ts,
      type: 'block', league_player_id: blockerId, team_id: blocker.team_id ?? null,
      result: null, related_player_id: blockCtx.shooterId,
    })
    if (id) {
      setLastBlockId(id)
      toast.success(`기록: ${blocker.name} — 블록`)
      onEventSaved('block')
    } else {
      setBlockedById(null)
    }
  }

  async function undoLast() {
    if (!lastEvent) return
    // Optimistic 저장이 아직 서버에서 완료 안 된 경우 취소 불가 (id 미확정)
    if (lastEventPending || lastEvent.id.startsWith('opt-')) {
      toast('저장 중 - 잠시 후 다시 시도', { icon: '⏳' })
      return
    }
    // 본 기록을 먼저 지우고, 성공했을 때만 딸린 리바운드·블록·턴오버를 지운다(2026-11-10 —
    //   종전엔 딸린 것부터 지워 본 기록 삭제가 실패하면 리바운드만 사라진 채 남았다)
    const r = await fetch(`/api/leagues/${leagueId}/events/${lastEvent.id}`, { method: 'DELETE', headers: leagueHeaders }).catch(() => null)
    if (!r?.ok) { toast.error('취소 실패'); return }
    const linked: Array<[string | null, string]> = [[lastReboundId, '리바운드'], [lastBlockId, '블록'], [lastTovId, '턴오버']]
    const done: string[] = [], failed: string[] = []
    for (const [id, name] of linked) {
      if (!id) continue
      const d = await fetch(`/api/leagues/${leagueId}/events/${id}`, { method: 'DELETE', headers: leagueHeaders }).catch(() => null)
      if (d?.ok) done.push(name); else failed.push(name)
    }
    setLastReboundId(null); setLastBlockId(null); setLastTovId(null)
    toast(`↩ 취소: ${lastEvent.label}${done.map(n => ` + ${n}`).join('')}`)
    if (failed.length) toast.error(`${failed.join('·')}는 지우지 못했어요 — 기록 내역에서 지워 주세요`)
    const undoneType = lastEvent.type
    setLastEvent(null)
    setShowLastMenu(false)
    onEventSaved(undoneType)
  }

  // 마지막 이벤트에 어시스트 추가 (삭제 후 재입력 + 어시스트 선택)
  async function startAddAssistForLast() {
    if (!lastEvent || !SHOT_TYPES.includes(lastEvent.type)) return
    setShowLastMenu(false)
    const r = await fetch(`/api/leagues/${leagueId}/events/${lastEvent.id}`, { method: 'DELETE', headers: leagueHeaders })
    if (!r.ok) { toast.error('실패'); return }
    // 해당 선수로 포커스 + 어시스트 선택 모드
    setSelectedPlayer(lastEvent.playerId)
    const btn = EVENT_GROUPS.flatMap(g => g.buttons).find(b => b.type === lastEvent.type)
    if (btn) { setPendingShot(btn); setPendingResult('made') }
    setAddingAssistForLast(true)
    setAwaitingAssist(false) // 직접 선택 (타임아웃 없이)
    onEventSaved(lastEvent.type)
  }

  async function finishAssistForLast(assistId?: string) {
    if (!lastEvent || !pendingShot) return
    const id = await saveEvent({
      // 지우고 다시 넣는 보정이라도 장면 시각은 원래 것으로(종전엔 「지금」 시각으로 밀렸다)
      league_game_id: gameId, quarter: currentQuarter, video_timestamp: sceneTs ?? getCurrentTimestamp(),
      type: lastEvent.type, league_player_id: lastEvent.playerId, team_id: allPlayers.find(p => p.id === lastEvent.playerId)?.team_id ?? null,
      result: 'made', related_player_id: assistId ?? null,
    })
    if (!id) return
    const pName = allPlayers.find(p => p.id === lastEvent.playerId)?.name ?? ''
    const aPName = assistId ? allPlayers.find(p => p.id === assistId)?.name : null
    const lbl = `${pName} — ${pendingShot.label} ✓${aPName ? ` (A: ${aPName})` : ''}`
    setLastEvent({ id, type: lastEvent.type, result: 'made', playerId: lastEvent.playerId, label: lbl })
    toast.success(`기록: ${lbl}`)
    setAddingAssistForLast(false)
    setPendingShot(null)
    setPendingResult(null)
    onEventSaved(lastEvent.type)
  }

  const canAddAssist = lastEvent && SHOT_TYPES.includes(lastEvent.type) && lastEvent.result === 'made'

  // ── PC 단축키 — 최신 상태를 ref 로 보고 한 번만 리스너를 건다 ───────────
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {})
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null
    const tag = t?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    if (e.key === 'v' || e.key === 'V') { if (sceneTs != null) { e.preventDefault(); replayScene() } return }
    const k = e.key
    // 선수 번호
    const hi = HOME_KEYS.indexOf(k), ai = AWAY_KEYS.indexOf(k)
    if (hi >= 0 || ai >= 0) {
      const p = hi >= 0 ? homeDisplay[hi] : awayDisplay[ai]
      if (!p) return
      e.preventDefault()
      if (awaitingRebound) { if (blockKeyMode && blockCtx) doBlock(p.id); else doRebound(p.id) }
      else if (awaitingAssist) resolveAssistWithPlayer(p.id)
      else if (awaitingTovPair) { if (p.team_id !== stealerTeamId) setTovKindFor({ mode: 'steal', playerId: p.id }) }
      else if (addingAssistForLast) { if (assistForLastCandidates.some(c => c.id === p.id)) finishAssistForLast(p.id) }
      else selectPlayer(p.id)
      return
    }
    if (awaitingRebound && blockCtx && !blockedById && (k === 'b' || k === 'B')) { e.preventDefault(); setBlockKeyMode(v => !v); return }
    // 종류 — 선수가 있고 다른 단계 대기 중이 아닐 때만
    if (!selectedPlayer || awaitingRebound || awaitingAssist || awaitingTovPair || addingAssistForLast) return
    const up = k.length === 1 ? k.toUpperCase() : k
    const shotType = Object.keys(SHOT_HOTKEYS).find(tp => SHOT_HOTKEYS[tp] === up)
    if (shotType && !pendingShot) {
      const btn = EVENT_GROUPS.flatMap(g => g.buttons).find(b => b.type === shotType)
      if (btn) { e.preventDefault(); handleShotClick(btn) }
      return
    }
    const evType = Object.keys(EVENT_HOTKEYS).find(tp => EVENT_HOTKEYS[tp] === up)
    if (evType && !pendingShot) {
      const btn = EVENT_GROUPS.flatMap(g => g.buttons).find(b => b.type === evType)
      if (btn) { e.preventDefault(); saveInstant(btn) }
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ── 슛 종류 상자(종류 + O|X) — PC 묶음 화면과 폰 압축 화면이 같이 쓴다 ──
  function renderShotBoxes(buttons: EventBtn[]) {
    return (
                  <div className="grid grid-cols-4 gap-1.5">
                    {buttons.map(btn => (
                      <div key={btn.type}
                        className="relative rounded-xl overflow-hidden border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel-alt)]">
                        <div className="pt-1.5 pb-1 px-1 text-center text-xs font-bold leading-tight break-keep text-[color:var(--mm-ink)]">
                          {btn.label}
                          {SHOT_HOTKEYS[btn.type] && <Kbd k={SHOT_HOTKEYS[btn.type]} />}
                        </div>
                        <div className="grid grid-cols-2 gap-px bg-black/20">
                          <button onClick={() => handleResult('made', btn)}
                            aria-label={`${btn.label} 성공`}
                            className="min-h-[44px] bg-green-600/90 hover:bg-green-500 text-[#fff] text-lg font-black cursor-pointer active:scale-95 transition-all">
                            O
                          </button>
                          <button onClick={() => handleResult('missed', btn)}
                            aria-label={`${btn.label} 실패`}
                            className="min-h-[44px] bg-red-700/90 hover:bg-red-600 text-[#fff] text-lg font-black cursor-pointer active:scale-95 transition-all">
                            X
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
    )
  }

  // ── 폰 압축 패드(2026-11-08 운영진 — 스크롤 없이 기록) ─────────────────
  //   묶음 제목을 빼고 두 줄로: ① 슛 상자 4개 ② 스틸·턴오버·자유투·리바운드·블록 한 줄.
  //   자유투·리바운드 고르기는 ② 줄 자리에서 바로 바뀐다. 결과를 묻는 중(pendingShot)에는 PC 와 같은 묶음 화면을 쓴다.
  function renderMobileCompact() {
    const shots = EVENT_GROUPS.find(g => g.label === '슈팅')?.buttons ?? []
    const others = EVENT_GROUPS.filter(g => g.label !== '슈팅').flatMap(g => g.buttons)
    const cell = 'relative min-h-11 px-0.5 rounded-xl text-xs font-bold leading-tight break-keep text-[color:var(--mm-ink)] cursor-pointer active:scale-95 transition-all'
    return (
      <div className="space-y-1.5">
        {renderShotBoxes(shots)}
        {ftChooser ? (
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${FT_CHOICES.length + 1}, minmax(0, 1fr))` }}>
            {FT_CHOICES.map(c => (
              <button key={c.type} onClick={() => { setFtChooser(false); if (c.needsResult) handleShotClick(c); else saveInstant(c) }}
                className={`${cell} ${c.color}`}>
                {c.label}<span className="block text-[10px] font-normal opacity-85">{c.hint.split(' · ')[1] ?? c.hint}</span>
              </button>
            ))}
            <button onClick={() => setFtChooser(false)} className={`${cell} ${NEUTRAL_BTN} text-[color:var(--mm-ink-soft)]`}>취소</button>
          </div>
        ) : rebChooser ? (
          <div className="grid grid-cols-5 gap-1">
            {(['oreb', 'dreb'] as const).map(t => (
              <button key={t} onClick={() => { setRebChooser(false); saveInstant({ type: t, label: t === 'oreb' ? '공격 리바' : '수비 리바', color: '', activeColor: '' }) }}
                className={`${cell} col-span-2 ${NEUTRAL_BTN}`}>
                {t === 'oreb' ? '공격 리바' : '수비 리바'}
              </button>
            ))}
            <button onClick={() => setRebChooser(false)} className={`${cell} ${NEUTRAL_BTN} text-[color:var(--mm-ink-soft)]`}>취소</button>
          </div>
        ) : (
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${others.length}, minmax(0, 1fr))` }}>
            {others.map(btn => (
              <button key={btn.type} onClick={() => { if (btn.needsResult) handleShotClick(btn); else saveInstant(btn) }}
                className={`${cell} ${btn.color}`}>
                {others.length > 5 && btn.type === 'reb_auto' ? '리바' : btn.label}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  // ── 선수 카드 렌더 ────────────────────────────────────────────
  function renderPlayerBtn(p: RosterPlayer, hotkey: string | null = null) {
    const isSelected = selectedPlayer === p.id
    const hasPossession = possessionPlayerId === p.id
    // 선택 시 배경 = 진한 잉크(또는 소유 표시 초록). 팀 색 폐지(2026-12-04) — 팀과 상관없이 같은 선택 모양.
    const selectedBg = hasPossession ? '#16a34a' : 'var(--mm-ink)'
    const selectedText = hasPossession ? textOnBg('#16a34a') : 'var(--mm-panel)'
    return (
      <button
        key={p.id}
        onClick={() => selectPlayer(p.id)}
        className={`relative py-1 lg:py-2 px-1 min-h-11 lg:min-h-[52px] rounded-xl text-center transition-all cursor-pointer border active:scale-95 ${
          isSelected
            ? `shadow-lg ${hasPossession ? 'ring-2 ring-green-300 ring-offset-1 ring-offset-[color:var(--mm-panel)]' : ''}`
            : 'bg-[color:var(--mm-panel-alt)]/80 border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-rule)] hover:border-[color:var(--mm-muted)]'
        } ${(activePlusOneIds !== undefined ? activePlusOneIds.includes(p.id) : p.plus_one) ? 'ring-1 ring-amber-400/60' : ''}`}
        // 선택 표시 = 진한 바탕 + 진한 안쪽 테
        style={isSelected ? { backgroundColor: selectedBg, borderColor: 'var(--mm-ink)', color: selectedText, boxShadow: 'inset 0 0 0 2px var(--mm-ink)' } : {}}
      >
        {p.number != null && (
          <div className="text-base font-black font-mono leading-none mb-0.5">#{p.number}</div>
        )}
        {/* 이름은 한 줄로만 — 폰 글자 크기를 키운 기기에서 「김성/현」처럼 글자 단위로 꺾였다(2026-11-22) */}
        <div className={`font-semibold leading-tight whitespace-nowrap tracking-tight ${p.number != null ? 'text-xs' : 'text-[13px] lg:text-sm'}`}>
          {p.name}
        </div>
        {(activePlusOneIds !== undefined ? activePlusOneIds.includes(p.id) : p.plus_one) ? (
          <span className="absolute top-0.5 right-1 text-[11px] font-black text-amber-500 leading-none">+1</span>
        ) : hotkey && <Kbd k={hotkey} />}
        {/* 개인 파울(F4·F5) 표시는 2026-11-09 운영진 결정으로 뺐다 — 미라클은 파울을 기록하지 않는다 */}
      </button>
    )
  }

  // 대회형 상대(외부) 팀에만 뜨는 즉석 등록 UI. 화면 전환·모달 없이 그 자리에서 처리.
  function renderOpponentRegister(side: 'home' | 'away') {
    // 대회 기록기는 상대 개인 기록을 남기지 않는다 — 점수만 별도 버튼으로 받는다.
    if (!opponentRecording) return null
    const team = side === 'home' ? homeTeam : awayTeam
    if (!team?.is_external) return null
    const draft = oppDraft[side]
    return (
      <div className="mt-1.5 p-1.5 rounded-lg space-y-1 bg-[color:var(--mm-panel-alt)]/60 border border-[color:var(--mm-rule)]">
        <div className="flex items-center gap-1">
          <input
            type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}
            value={draft.number}
            onChange={e => patchOppDraft(side, { number: e.target.value.replace(/[^0-9]/g, '') })}
            onKeyDown={e => { if (e.key === 'Enter') registerOpponent(side) }}
            placeholder="번호"
            aria-label={`${team.name} 상대 선수 등번호`}
            disabled={draft.busy}
            className="w-12 min-h-11 text-center text-sm font-bold rounded-lg bg-[color:var(--mm-panel)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] placeholder:text-[color:var(--mm-muted)] cursor-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50"
          />
          <button
            onClick={() => registerOpponent(side)}
            disabled={draft.busy || draft.number.trim() === ''}
            aria-label={`${team.name} 상대 선수 등록`}
            className="flex-1 min-h-11 rounded-lg text-xs font-bold text-[color:var(--mm-ink)] bg-[color:var(--mm-panel-alt)] hover:bg-[color:var(--mm-rule)] border border-[color:var(--mm-rule)] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 inline-flex items-center justify-center gap-1"
          >
            <UserPlus size={14} aria-hidden />
            {draft.busy ? '등록 중' : '상대 등록'}
          </button>
        </div>
        {draft.showName ? (
          <input
            type="text"
            value={draft.name}
            onChange={e => patchOppDraft(side, { name: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') registerOpponent(side) }}
            placeholder="이름 (선택, 모르면 비워두세요)"
            aria-label={`${team.name} 상대 선수 이름`}
            disabled={draft.busy}
            className="w-full min-h-11 text-xs px-2 rounded-lg bg-[color:var(--mm-panel)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] placeholder:text-[color:var(--mm-muted)] cursor-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50"
          />
        ) : (
          <button
            onClick={() => patchOppDraft(side, { showName: true })}
            className="w-full min-h-11 flex items-center text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer underline-offset-2 hover:underline"
          >
            이름도 입력 (선택)
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      {/* ── 헤더: 선택된 선수 + 마지막 이벤트 + 취소 ── */}
      <div className="flex items-center gap-2 min-h-11 relative">
        {selectedObj ? (() => {
          return (
            <span className="hidden lg:inline shrink-0 px-3 py-1 rounded-lg text-sm font-bold whitespace-nowrap"
              style={{ backgroundColor: 'var(--mm-ink)', color: 'var(--mm-panel)' }}>
              {selectedObj.name}{selectedTeam ? ` · ${selectedTeam.name}` : ''}
            </span>
          )
        })() : (
          <span className="hidden lg:inline shrink-0 px-3 py-1 rounded-lg bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)] text-sm font-bold whitespace-nowrap">
            선수를 선택하세요
          </span>
        )}
        {isPlusOne && (
          <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-black">+1</span>
        )}

        {/* 마지막 이벤트 — 클릭하면 빠른 수정 메뉴 */}
        {lastEvent && (
          <button
            onClick={() => setShowLastMenu(v => !v)}
            className="flex-1 min-w-0 min-h-11 text-xs break-keep text-[color:var(--mm-ink-soft)] text-left hover:text-[color:var(--mm-ink)] cursor-pointer transition-colors"
          >
            {lastEvent.label}
          </button>
        )}

        {/* 방금 장면 다시 보기 — 마지막 기록 4초 전부터 재생(PC 단축키 V) */}
        <button onClick={replayScene} disabled={sceneTs == null || !ytPlayer}
          aria-label="방금 장면 다시 보기"
          className="relative shrink-0 inline-flex items-center gap-1 px-3 py-1.5 min-h-11 whitespace-nowrap rounded-lg text-xs font-bold border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel-alt)] text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-rule)] cursor-pointer transition-colors disabled:opacity-20 disabled:cursor-not-allowed">
          <RotateCcw size={14} aria-hidden /><span className="hidden sm:inline">다시 보기</span><span className="sm:hidden">다시</span>
          <Kbd k="V" />
        </button>

        {/* Phase 1-D: Undo — lastEvent 있으면 오렌지로 강조 */}
        <button onClick={undoLast} disabled={!lastEvent}
          className={`shrink-0 px-3 py-1.5 min-h-11 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed ${
            lastEvent
              ? 'bg-orange-900/30 border-orange-600/60 text-orange-400 hover:bg-orange-900/50'
              : 'bg-[color:var(--mm-panel-alt)] border-[color:var(--mm-rule)] text-[color:var(--mm-muted)]'
          }`}>
          ↩ 취소
        </button>

        {/* 빠른 수정 메뉴 */}
        {showLastMenu && lastEvent && (
          <div className="absolute top-full left-0 mt-1 z-30 bg-[color:var(--mm-panel)] border border-[color:var(--mm-rule)] rounded-xl shadow-2xl overflow-hidden min-w-[180px]">
            {canAddAssist && (
              <button onClick={startAddAssistForLast}
                className="w-full text-left px-4 py-2.5 min-h-11 text-sm text-blue-300 hover:bg-[color:var(--mm-panel-alt)] cursor-pointer transition-colors flex items-center gap-2">
                <Handshake size={14} aria-hidden /> 어시스트 추가
              </button>
            )}
            <button onClick={undoLast}
              className="w-full text-left px-4 py-2.5 min-h-11 text-sm text-red-400 hover:bg-[color:var(--mm-panel-alt)] cursor-pointer transition-colors flex items-center gap-2">
              <span>↩</span> 기록 취소
            </button>
            <button onClick={() => setShowLastMenu(false)}
              className="w-full text-left px-4 py-2.5 min-h-11 text-xs text-[color:var(--mm-ink-soft)] hover:bg-[color:var(--mm-panel-alt)] cursor-pointer transition-colors">
              닫기
            </button>
          </div>
        )}
      </div>

      {/* ── 턴오버 종류(2026-12-09 운영진 · 12-12 위치·색 개편) ──
          선수 줄 위(헤더 바로 아래)에 띄우고, 그동안 선수·이벤트 버튼은 숨긴다 —
          맨 아래에 나와 「눌러도 반응 없다」로 보였다. 종류마다 색이 다르다. */}
      {tovKindFor && (() => {
        const opts: [string, string, string][] = tovKindFor.mode === 'steal'
          ? [['pass', '패스', '#2563eb'], ['catch', '캐치', '#7c3aed'], ['dribble', '드리블', '#0d9488']]
          : [['pass', '패스 미스', '#2563eb'], ['catch', '캐치 미스', '#7c3aed'], ['dribble', '드리블', '#0d9488'], ['violation', '바이얼레이션', '#d97706'], ['offensive_foul', '공격자 파울', '#dc2626']]
        const save = (k: string | null) => tovKindFor.mode === 'steal'
          ? handleTovPair(tovKindFor.playerId, k)
          : saveInstant({ type: 'turnover', label: '턴오버', color: '', activeColor: '' }, k)
        return (
          <div className="rounded-xl border-2 border-[color:var(--mm-accent,#f5c400)] bg-[color:var(--mm-panel-alt)] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-[color:var(--mm-ink)]">
                {tovKindFor.mode === 'steal'
                  ? `${allPlayers.find(p => p.id === tovKindFor.playerId)?.name ?? ''} 턴오버 · 종류`
                  : '턴오버 · 종류 고르기'}
              </p>
              <button onClick={() => setTovKindFor(null)}
                className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer min-h-11 px-2">취소</button>
            </div>
            <div className={`grid gap-1.5 ${opts.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {opts.map(([k, l, c]) => (
                <button key={k} onClick={() => save(k)} style={{ background: c, color: '#fff' }}
                  className="py-3 min-h-12 rounded-xl text-sm font-bold cursor-pointer active:scale-95 transition-all whitespace-nowrap px-1">
                  {l}
                </button>
              ))}
            </div>
            <button onClick={() => save(null)}
              className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer w-full text-center min-h-11 underline">
              종류 없이 저장
            </button>
          </div>
        )
      })()}

      {/* ── 선수 선택: 두 팀 2열 (연계 동작 중에는 숨김) ── */}
      {!pendingShot && !awaitingAssist && !awaitingRebound && !awaitingTovPair && !addingAssistForLast && !tovKindFor && (
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="flex items-center justify-between mb-1.5 px-2 py-1 rounded-lg"
            style={{ backgroundColor: 'var(--mm-panel-alt)', color: 'var(--mm-ink)' }}>
            <span className="text-xs font-bold">{homeTeam?.name ?? '홈팀'}</span>
            <span className="text-xs font-bold">코트 {homeDisplay.length}명</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {homeDisplay.map((p, i) => renderPlayerBtn(p, playerHotkey('home', i)))}
          </div>
          {renderOpponentRegister('home')}
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5 px-2 py-1 rounded-lg"
            style={{ backgroundColor: 'var(--mm-panel-alt)', color: 'var(--mm-ink)' }}>
            <span className="text-xs font-bold">{awayTeam?.name ?? '어웨이팀'}</span>
            <span className="text-xs font-bold">코트 {awayDisplay.length}명</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {awayDisplay.map((p, i) => renderPlayerBtn(p, playerHotkey('away', i)))}
          </div>
          {renderOpponentRegister('away')}
        </div>
      </div>
      )}

      {/* ── 리바운드 선택 (슛 실패 / 블록 / FT 미스 공통) ──
          2026-11-08(운영진 — 폰에서 공격 리바를 잡으려면 아래로 스크롤해야 했다): 두 팀을 **선수 고르기와 같은 좌우 배치**로 나란히 둔다.
          선수 버튼이 늘 있던 자리에 그대로 있어 눈이 덜 움직이고, 공격 리바가 화면 밖으로 밀리지 않는다.
          「아웃바운드」와 「건너뛰기」 두 줄은 머리줄의 「없음」 하나로 합쳤다(같은 동작이었다). */}
      {awaitingRebound && (
        <div className="pt-1 space-y-1.5">
          {/* 블록 칩 — 야투 실패일 때만(blockCtx). 없으면 그냥 리바운드를 고른다(터치 추가 0). */}
          {blockCtx && (() => {
            const defSide = reboundShooterTeamId === homeTeam?.id ? 'away' : 'home'
            const defenders = defSide === 'home' ? homeDisplay : awayDisplay
            if (defenders.length === 0) return null
            const blocker = blockedById ? allPlayers.find(p => p.id === blockedById) : null
            return (
              <div className={`flex flex-wrap items-center gap-1.5 rounded-xl px-2 py-1 ${blockKeyMode ? 'ring-2 ring-[color:var(--mm-yellow)]' : ''}`} style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
                <span className="text-xs font-semibold text-[color:var(--mm-ink-soft)]">블록?</span>
                {blocker ? (
                  <span className="text-sm font-bold text-[color:var(--mm-ink)]">🛡 {blocker.name} 블록 기록됨</span>
                ) : defenders.map(p => (
                  <button key={p.id} onClick={() => doBlock(p.id)}
                    className="px-2.5 min-h-9 rounded-lg text-xs font-bold cursor-pointer active:scale-95 transition-all bg-[color:var(--mm-panel)] hover:bg-[color:var(--mm-rule)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)]">
                    {p.name}
                  </button>
                ))}
                <span className="hidden lg:inline ml-auto text-[11px] text-[color:var(--mm-muted)]">B 누른 뒤 번호</span>
              </div>
            )
          })()}
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[color:var(--mm-ink-soft)]">리바운드 — 누가 잡았나요?</p>
            <button onClick={() => doRebound(null)}
              className="shrink-0 inline-flex items-center gap-1 px-3 min-h-9 rounded-lg text-xs font-bold border border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer">
              <CircleDashed size={14} aria-hidden /> 없음
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { side: 'home' as const, players: homeDisplay, team: homeTeam },
              { side: 'away' as const, players: awayDisplay, team: awayTeam },
            ].map(({ side, players: tPlayers, team }) => {
              const isShooterTeam = reboundShooterTeamId === team?.id
              return (
                <div key={team?.id ?? side}>
                  <p className="t-label mb-1 px-1">
                    {team?.name ?? '팀'} · <span className={isShooterTeam ? '' : 'font-black'}>{isShooterTeam ? '공격 리바' : '수비 리바'}</span>
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {tPlayers.map((p, i) => {
                      const hk = playerHotkey(side, i)
                      return (
                        <button key={p.id} onClick={() => doRebound(p.id)}
                          className="relative py-1 px-1 min-h-11 lg:min-h-[52px] rounded-xl text-sm font-bold cursor-pointer active:scale-95 transition-all bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-rule)]">
                          {p.name}
                          {hk && <Kbd k={hk} />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── 이벤트 버튼 ── 2026-12-05 운영진(기록기 검토): 선수를 고르기 전에도 흐리게 보인다 —
          단추가 나타났다 사라지며 화면이 위아래로 흔들렸다. 고르기 전엔 눌리지 않는다(inert). */}
      {!awaitingAssist && !addingAssistForLast && !awaitingRebound && !awaitingTovPair && !tovKindFor && (
        <div
          className={`space-y-1 pt-0.5 transition-opacity ${selectedPlayer ? '' : 'opacity-40 select-none'}`}
          inert={!selectedPlayer}
          aria-hidden={!selectedPlayer || undefined}
        >
          {/* ft_3pt_2: EVENT_GROUPS에 없는 자동 진입 2구 — 직접 O/X 표시 */}
          {pendingShot?.type === 'ft_3pt_2' ? (
            <div>
              <div className="flex items-center justify-between mb-0.5">
                <p className="text-xs font-semibold text-[color:var(--mm-ink-soft)]">3점슛 파울 2구째 (1점)</p>
                <button onClick={() => setPendingShot(null)} className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer min-h-11 px-2 inline-flex items-center">취소</button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => handleResult('made')}
                  aria-label="성공 (단축키 A)"
                  className="relative py-4 bg-green-600 hover:bg-green-500 text-[#fff] text-xl font-black rounded-2xl active:scale-95 cursor-pointer transition-all shadow-lg">
                  ✓ 성공
                  <kbd className="absolute top-1 right-2 text-xs font-mono bg-black/25 rounded px-1">A</kbd>
                </button>
                <button onClick={() => handleResult('missed')}
                  aria-label="실패 (단축키 S)"
                  className="relative py-4 bg-red-700 hover:bg-red-600 text-[#fff] text-xl font-black rounded-2xl active:scale-95 cursor-pointer transition-all shadow-lg">
                  ✗ 실패
                  <kbd className="absolute top-1 right-2 text-xs font-mono bg-black/25 rounded px-1">S</kbd>
                </button>
              </div>
            </div>
          ) : (<>
          {!pendingShot && <div className="lg:hidden">{renderMobileCompact()}</div>}
          <div className={pendingShot ? 'space-y-1' : 'hidden lg:block space-y-1'}>
          {EVENT_GROUPS
            .filter(group => !pendingShot || groupOwns(group, pendingShot.type))
            .map(group => {
            const groupHasPending = !!pendingShot && groupOwns(group, pendingShot.type)
            return (
              <div key={group.label}>
                <div className="flex items-center justify-between mb-0.5">
                  <p className="text-xs font-semibold text-[color:var(--mm-ink-soft)]">{group.label}</p>
                  {group.small && rebChooser && (
                    <button onClick={() => setRebChooser(false)}
                      className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer min-h-11 px-2 inline-flex items-center">취소</button>
                  )}
                  {group.label === '자유투' && ftChooser && !groupHasPending && (
                    <button onClick={() => setFtChooser(false)}
                      className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer min-h-11 px-2 inline-flex items-center">취소</button>
                  )}
                  {groupHasPending && (
                    <button onClick={() => { setPendingShot(null); setAwaitingAssist(false) }}
                      className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer min-h-11 px-2 inline-flex items-center">취소</button>
                  )}
                </div>
                {groupHasPending ? (
                  /* 해당 그룹을 O/X 버튼으로 덮기 · 단축키 A/S */
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => handleResult('made')}
                      aria-label="성공 (단축키 A)"
                      className="relative py-4 bg-green-600 hover:bg-green-500 text-[#fff] text-xl font-black rounded-2xl active:scale-95 cursor-pointer transition-all shadow-lg">
                      ✓ 성공
                      <kbd className="absolute top-1 right-2 text-xs font-mono bg-black/25 rounded px-1">A</kbd>
                    </button>
                    <button onClick={() => handleResult('missed')}
                      aria-label="실패 (단축키 S)"
                      className="relative py-4 bg-red-700 hover:bg-red-600 text-[#fff] text-xl font-black rounded-2xl active:scale-95 cursor-pointer transition-all shadow-lg">
                      ✗ 실패
                      <kbd className="absolute top-1 right-2 text-xs font-mono bg-black/25 rounded px-1">S</kbd>
                    </button>
                  </div>
                ) : group.small && rebChooser ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['oreb', 'dreb'] as const).map(t => (
                      <button key={t} onClick={() => { setRebChooser(false); saveInstant({ type: t, label: t === 'oreb' ? '공격 리바' : '수비 리바', color: '', activeColor: '' }) }}
                        className="py-2 min-h-[44px] rounded-xl text-sm font-bold text-[color:var(--mm-ink)] bg-[color:var(--mm-panel-alt)] hover:bg-[color:var(--mm-rule)] border border-[color:var(--mm-rule)] cursor-pointer active:scale-95 transition-all">
                        {t === 'oreb' ? '공격 리바' : '수비 리바'}
                      </button>
                    ))}
                  </div>
                ) : group.label === '자유투' && ftChooser ? (
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${FT_CHOICES.length}, minmax(0, 1fr))` }}>
                    {FT_CHOICES.map(c => (
                      <button key={c.type}
                        onClick={() => { setFtChooser(false); if (c.needsResult) handleShotClick(c); else saveInstant(c) }}
                        className={`py-2 px-1 min-h-[52px] rounded-xl text-[color:var(--mm-ink)] transition-all active:scale-95 cursor-pointer ${c.color}`}>
                        <div className="text-sm font-bold leading-tight break-keep">{c.label}</div>
                        <div className="text-[11px] opacity-85 leading-tight mt-0.5">{c.hint}</div>
                      </button>
                    ))}
                  </div>
                ) : group.label === '슈팅' ? (
                  /* 슛 종류 상자 — 종류 밑에 ✓/✗ 를 같이 둔다(2026-11-03, 운영진 결정).
                     종전엔 종류를 누른 뒤 성공/실패를 한 번 더 눌렀다(슛마다 1터치 · 경기당 35번).
                     기록원은 공이 들어가는 걸 보고 누르므로 결과를 이미 안다 — 한 번에 묻는다.
                     키보드(Q/W/E/R → A/S)는 종전 경로(pendingShot 오버레이)를 그대로 쓴다. */
                  renderShotBoxes(group.buttons)
                ) : (
                  <div className={`grid gap-1.5 ${
                    group.cols === 5 ? 'grid-cols-5'
                    : group.cols === 4 ? 'grid-cols-4'
                    : group.cols === 3 ? 'grid-cols-3'
                    : group.cols === 1 ? 'grid-cols-1'
                    : 'grid-cols-2'
                  }`}>
                    {group.buttons.map(btn => (
                      <button
                        key={btn.type}
                        onClick={() => {
                          if (btn.needsResult) handleShotClick(btn)
                          else saveInstant(btn)
                        }}
                        className={`relative px-1 rounded-xl font-bold leading-tight break-keep text-[color:var(--mm-ink)] transition-all active:scale-95 cursor-pointer ${btn.color} ${
                          group.small ? 'py-1.5 min-h-[36px] text-xs opacity-90' : 'py-3 min-h-[44px] text-sm'}`}
                      >
                        {btn.label}
                        {EVENT_HOTKEYS[btn.type] && <Kbd k={EVENT_HOTKEYS[btn.type]} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
          </div>
          </>)}
        </div>
      )}

      {/* ── 어시스트 선택 — 대기 없음. 같은 팀 = 어시스트 · 상대 팀 = 없음으로 저장 + 그 선수 선택 ── */}
      {awaitingAssist && (
        <div className="pt-1 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs break-keep text-[color:var(--mm-ink-soft)]">누가 어시스트? <span className="text-[color:var(--mm-muted)]">· 상대 선수를 누르면 어시스트 없이 넘어갑니다</span></p>
            <button onClick={() => { setAwaitingAssist(false); saveShot(pendingResult ?? 'made') }}
              className="shrink-0 px-3 min-h-11 rounded-lg text-xs font-bold border border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer">없음</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { players: homeDisplay, team: homeTeam },
              { players: awayDisplay, team: awayTeam },
            ].map(({ players: tPlayers, team }) => {
              const isShooterTeam = team?.id === selectedTeamId
              return (
                <div key={team?.id ?? 'team'}>
                  <p className="t-label mb-1.5 px-1">
                    {team?.name ?? '팀'} {isShooterTeam ? '— 어시스트' : '— 다음 공격'}
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {tPlayers.map((p, i) => {
                      const isShooter = p.id === selectedPlayer
                      return (
                        <button key={p.id} onClick={() => resolveAssistWithPlayer(p.id)} disabled={isShooter}
                          className={`relative py-2 min-h-11 rounded-xl text-sm font-bold cursor-pointer active:scale-95 transition-all truncate px-1 disabled:opacity-30 disabled:cursor-not-allowed bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-rule)] ${
                            isShooterTeam ? '' : 'opacity-70'}`}>
                          {p.name}
                          {(() => { const hk = playerHotkey(team?.id === homeTeam?.id ? 'home' : 'away', i); return hk ? <Kbd k={hk} /> : null })()}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── 어시스트 추가 모드 (마지막 이벤트 보정용) ── */}
      {addingAssistForLast && lastEvent && (
        <div className="pt-1 space-y-2">
          <p className="text-xs text-[color:var(--mm-ink-soft)]">어시스트 선수 선택 (보정 모드)</p>
          <div className="grid grid-cols-3 gap-1.5">
            <button onClick={() => finishAssistForLast()}
              className="py-3 rounded-xl text-sm font-medium bg-[color:var(--mm-rule)] text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-rule)] cursor-pointer">없음</button>
            {assistForLastCandidates.map(p => (
              <button key={p.id} onClick={() => finishAssistForLast(p.id)}
                className="py-3 rounded-xl text-sm font-bold text-[color:var(--mm-ink)] bg-[color:var(--mm-panel-alt)] hover:bg-[color:var(--mm-rule)] border border-[color:var(--mm-rule)] cursor-pointer truncate px-1">
                {p.name}
              </button>
            ))}
          </div>
          <button onClick={() => { setAddingAssistForLast(false); setPendingShot(null) }}
            className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer w-full text-center min-h-11">취소</button>
        </div>
      )}

      {/* ── Phase 2-G: 스틸→TOV 페어 피커 ── */}
      {awaitingTovPair && !tovKindFor && (
        <div className="pt-1 space-y-2">
          <p className="inline-flex items-center gap-1.5 text-xs text-[color:var(--mm-ink-soft)]"><Crosshair size={14} aria-hidden /> 스틸 → 턴오버 선수 선택</p>
          <button onClick={() => handleTovPair(null)}
            className="w-full py-2 min-h-11 rounded-xl text-sm font-bold bg-[color:var(--mm-rule)]/60 border border-[color:var(--mm-rule)]/50 text-[color:var(--mm-ink-soft)] hover:bg-[color:var(--mm-rule)] hover:text-[color:var(--mm-ink)] cursor-pointer transition-colors">
            불명 / 미기록
          </button>
          {(() => {
            const opposing = allPlayers.filter(p => p.team_id !== stealerTeamId)
            const oppTeam = opposing[0]?.team_id === homeTeam?.id ? homeTeam : awayTeam
            return opposing.length > 0 ? (
              <div>
                <p className="t-label mb-1.5 px-1">
                  {oppTeam?.name ?? '상대팀'}
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {opposing.map(p => {
                    return (
                    <button key={p.id} onClick={() => askTovKind ? setTovKindFor({ mode: 'steal', playerId: p.id }) : handleTovPair(p.id)}
                      className="py-2 min-h-11 rounded-xl text-sm font-bold cursor-pointer active:scale-95 transition-all bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-rule)]">
                      {p.name}
                    </button>
                    )
                  })}
                </div>
              </div>
            ) : null
          })()}
          <button onClick={() => handleTovPair(null)}
            className="text-xs text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)] cursor-pointer w-full text-center min-h-11">
            건너뛰기
          </button>
        </div>
      )}

    </div>
  )
}
