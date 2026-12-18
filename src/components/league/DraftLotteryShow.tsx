'use client'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'
// 드래프트 추첨 연출 — 「총무 쇼」(2026-12-03 운영진, 마블 레이스 대신)
//   ① 커튼이 열리며 총무(정장)가 등장 · 앞줄 의자에 정장 차림 팀장들이 긴장한 채 앉아 있다
//   ② 총무가 단상의 버튼을 누른다 → 불이 꺼지고 조명이 팀장들을 번갈아 비춘다(두구두구)
//   ③ 조명이 멈춘 팀장 = 이번 순위, 환호 · 다시 버튼 → 다음 순위 · 마지막 남은 팀장은 좌절로 끝
//   (2026-12-13 운영진) 추첨기 대신 총무가 단상 위 추첨함에 손을 넣어 공을 꺼낸다(클로즈업) · 공이 팀장에게 닿은 뒤 조명 · 스네이크 순서는 끝난 뒤 가운데 크게
//   (2026-12-06 운영진) 1픽 뒤 2픽도 총무가 버튼을 다시 눌러야 돈다 — 누른 시각은 drawNextAt[0]·[1]…
//   나레이션이 나오는 동안은 단추를 잠근다(누르면 다음 멘트가 줄 서서 밀렸다)
// 순서는 서버가 이미 정했다(order). 화면은 「출발」 시각(raceStartedAt)부터 흐른 시간만 보고
// 그리므로 모든 기기에서 같은 장면이 같은 때 나온다.
import React, { Fragment, useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore, type MouseEvent } from 'react'
import { say, isSpeaking, subscribeSpeaking } from '@/lib/draftVoice'
import { Loader2, Play } from 'lucide-react'
import { playDrumroll, primeAudio } from '@/lib/draftSounds'
import { playSfx } from '@/lib/draftSound'
import DraftLiveCount from './DraftLiveCount'
import BgmVolumeControl from './BgmVolumeControl'
import DraftCrowd, { crowdStripFor, DraftCrowdPhone } from './DraftCrowd'
import { HostTag, Sprite, usePreload, pingpong, leaderArt, ART, PLAYER_ART, TeamBanner, PixelBall, StageFx } from './draftShowArt'

interface Team { id: string; name: string; color: string; banner_color?: string }
export interface ShowPerson { id?: string | null; name: string | null; photo_url: string | null }
/** 커튼 앞 준비 체크(2026-12-17 운영진) — 링크로 들어오면 커튼 화면에서 기다리고, 팀장 준비 → 총무 START */
export interface ShowGate {
  /** 팀마다 팀장 이름 · 준비 여부(자리 순서) */
  rows: { teamId: string; leader: string | null; team: string; ready: boolean }[]
  /** 내가 팀장이면 내 팀 */
  myTeamId?: string | null
  onToggleReady?: () => void | Promise<void>
  toggling?: boolean
  /** 총무 — 링크 복사 */
  onCopyLink?: () => void
  /** 테스트 세션 총무 — 팀장 준비 없이 시작 */
  onForceStart?: () => void | Promise<void>
}

interface Props {
  order: string[]
  odds: Record<string, number> | null
  teams: Team[]
  onClose: () => void
  onResult?: () => void
  raceStartedAt: string | null
  canStart?: boolean
  onStart?: () => void | Promise<void>
  /** 단상에 서는 총무 */
  host?: ShowPerson | null
  /** 팀 id → 팀장 */
  leaders?: Record<string, ShowPerson>
}

// ── 시간표(ms, 출발 시각 기준) ─────────────────────────────
// (2026-12-04 운영진 재구성) 커튼 → 빈 의자 3개 → 총무 입장·「착석해 주세요」 → 팀장 입장·착석 → 확률 안내 → 「버튼을 눌러 주십시오」(멈춤)
const HOST_IN_AT = 2400        // 총무 걷기 시작
const SEAT_CALL_AT = 4400      // 「…착석해 주세요」
const ARRIVE_AT = 6600         // 팀장 입장 시작(자리마다 STAGGER 늦게)
const ARRIVE_STAGGER = 1500   // 한 명씩 — 오른쪽 자리부터(2026-12-04 운영진)
const WALK_MS = 1800           // 왼쪽 밖에서 자기 의자까지 걷기
const ARRIVE_MS = 3000         // 걷기 + 앉기
const ODDS_AT = 13000          // 확률 안내
const INTRO_MS = 18000         // PAUSE_AT + 「시작합니다!」·버튼 누르기
const ROUND_MS = 11500         // 버튼 → 어둠(총무가 상자 휘젓기) → 공 꺼냄 → 팀장에게 날아감 → 조명 · 환호(2026-12-13 운영진 — 조명을 공 뒤로 미뤄 2초 늘림)
const PRESS_MS = 500           // 버튼 누르는 동안
const DRUM_MS = 4000           // 조명이 도는 시간
const END_MS = 3500            // 마지막 팀장 좌절
// 확률 안내가 끝나면 멈추고 총무의 두 번째 「추첨 시작」을 기다린다(2026-12-04 운영진)
const PAUSE_AT = 15200
// 총무 자리 — 무대(studio-core) 바닥 위, 단상 오른쪽(2026-12-04 운영진 「공중에 떠 있다」 → 원근에 맞춰 작게)
//   발 = 그림 y≈395/576 → 아래에서 30% · 키 = 단상(약 16%)의 2배쯤 → 칸 높이 33%
const HOST_H = 21                // 키(칸 높이) — 13 은 난쟁이 같았다(운영진)
const HOST_BOTTOM = 32            // 발 = 단상 받침 높이(그림이 칸 아래로 약 10% 삐져나온다)
const HOST_FROM = 8             // 무대 왼쪽에서 걸어 들어와(운영진)
const HOST_TO = 37              // 왼쪽·가운데 팀장 사이 뒤쪽(2026-12-13 운영진 — 가운데 팀장 머리 위에 추첨함이 겹쳤다)
const PRESS_SHOW_MS = 1200     // 두 번째 시작 뒤 총무가 버튼을 누르는 동작
const AUTO_CLOSE_MS = 10_000
/** 무대 그림 현수막 순서(왼쪽부터) — 그림을 바꾸면 같이 고친다 */
// 처음 자리 순서(옛 그림의 현수막 순서 — 지금은 현수막을 화면이 그리지만 자리는 그대로 둔다)
const BANNER_ORDER = ['락다운', '챗지피지기', '빅현욱']

// 팀장 자리 가로 위치(%) — 2026-12-06 운영진 「조금 좁게」(종전 20~80% → 24~76%)
const seatX = (slot: number, n: number) => n === 1 ? 50 : 24 + (52 / (n - 1)) * slot
const BALL_SHOW_MS = 5000      // 뽑힌 공 — 손에서 떠올라 가운데 「?」로 버티다 이름 공개 → 팀장에게 날아감
const FLY_AT_MS = 4100         // 이름을 보인 뒤 팀장에게 날아가기 시작
// 이름 공개(2026-12-13 운영진 「더 긴장되게」) — 공이 가운데에서 「?」로 흔들리다 이 때 번쩍 하고 이름이 뒤집혀 나온다
const REVEAL_AT_MS = 2900
const FLY_MS = 700              // 팀장 자리까지 날아가는 시간
// 조명 = 공이 팀장에게 닿은 뒤(2026-12-13 운영진 「추첨볼이 나오고 나서 조명」) — 환호·순위 확정도 이때
const LIGHT_MS = FLY_AT_MS + FLY_MS
const ROLL_MS = 700            // 총무가 상자에서 꺼낸 공을 머리 위로 드는 시간(host-draw 10~16칸)
// 1픽만 더 오래 섞는다(2026-12-04 5단계 「긴장감」) — 모든 기기가 같은 시각표를 쓰도록 상수로 둔다
const FIRST_EXTRA_MS = 2500
// 추첨함(2026-12-13 운영진 「총무가 직접 손을 넣어 뽑는다」 — 추첨기·관을 뺐다)
//   총무 그림 host-draw(PixelLab, 17칸): 0~3 손 넣기 · 3~9 휘젓기 · 10~16 공을 꺼내 머리 위로
//   상자 = 총무 허리 앞(발~허리). 들어 올린 공 = 그림 칸의 (가로 0.75 · 위에서 0.10 · 크기 0.13) — 좌우 뒤집어 그린다
// (2026-12-13 2차) 손(그림 칸 위에서 0.43~0.52 · 가로 0.38~0.55, 좌우 뒤집은 뒤)이 상자 윗면 구멍으로 들어가게 —
//   상자 윗면 = 칸 위에서 0.45 · 밑면 = 발(칸 아래 0.04) · 가운데 = 몸 가운데(칸 가로 0.465). 종전엔 허리 아래·반 칸 오른쪽이라 주머니를 뒤지는 것처럼 보였다.
const BOX_W = HOST_H * 0.75 * 0.46
const BOX_BOTTOM = HOST_BOTTOM + HOST_H * 0.04
const BOX_H = HOST_H * 0.51
const BOX_X = HOST_TO + (0.465 - 0.5) * HOST_H * 0.75
const HAND = { x: HOST_TO + (0.75 - 0.5) * HOST_H * 0.75, y: 100 - (HOST_BOTTOM + HOST_H * 0.9), size: HOST_H * 0.13 }

type Phase = 'wait' | 'show' | 'list'

const WIDE_Q = '(min-width: 1024px) and (min-aspect-ratio: 3/2)'
function subscribeWide(cb: () => void) { const m = window.matchMedia(WIDE_Q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) }
function readWide() { return window.matchMedia(WIDE_Q).matches }
function subscribeSize(cb: () => void) { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb) }
function readSize() { return `${window.innerWidth}x${window.innerHeight}` }

export default function DraftLotteryShow({
  order, odds, teams, onClose, onResult, raceStartedAt, canStart = false, onStart, leaders = {}, onRedo, title, chatSide = false, bottomInset = 0, drawStartedAt = null, onDraw, quarterLabel = '', clockOffsetMs = 0,
  drawNextAt = [], onDrawNext, topSlot, gate = null, holdForStart = false, onBeginPicks, liveCount = 0,
}: Props & {
  /** 추첨 끝 ~ 지명 시작 전(lottery_done) — 결과 화면을 닫지 않고 현장에 머문다(2026-12-17 운영진 「중간 로비 없이」) */
  holdForStart?: boolean
  /** 총무 — 결과 화면 안 「지명 시작」 */
  onBeginPicks?: () => void | Promise<void>
  gate?: ShowGate | null; topSlot?: React.ReactNode; liveCount?: number; clockOffsetMs?: number; quarterLabel?: string; onRedo?: () => void; title?: string; chatSide?: boolean; bottomInset?: number; drawStartedAt?: string | null;  onDraw?: () => void | Promise<void>
  /** 2픽부터 총무가 누른 시각(라운드 1 = [0]) */
  drawNextAt?: string[] | null
  /** 다음 픽 추첨 누르기 — round = 1(2픽) · 2(3픽) … */
  onDrawNext?: (round: number) => void | Promise<void> }) {
  const teamMap = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])
  // 자리 순서 = 팀 목록 순서(추첨 순서로 앉히면 결과가 미리 보인다)
  // 처음 자리 = 무대 현수막 순서(그림 public/draft-show/studio.png 왼쪽부터, 2026-12-04 운영진) — 팀장이 자기 현수막 아래 앉는다.
  //   현수막에 없는 팀은 뒤로. 순서가 정해지면 팀장만 자리를 옮긴다(현수막은 배경이라 그대로).
  const seats = useMemo(() => {
    const at = (name: string) => { const i = BANNER_ORDER.findIndex(b => name.replace(/\s/g, '').includes(b)); return i < 0 ? 99 : i }
    return teams.filter(t => order.includes(t.id)).sort((a, b) => at(a.name) - at(b.name))
  }, [teams, order])
  const rounds = Math.max(0, order.length - 1)
  // 라운드 시각표 — 1픽(라운드 0)만 FIRST_EXTRA_MS 길다
  const extra = rounds > 0 ? FIRST_EXTRA_MS : 0
  const roundStart = (i: number) => INTRO_MS + i * ROUND_MS + (i > 0 ? extra : 0)
  const drumOf = (i: number) => DRUM_MS + (i === 0 ? extra : 0)
  const total = roundStart(rounds) + END_MS
  const [reduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [now, setNow] = useState(() => Date.now())
  const [phase, setPhase] = useState<Phase>('wait')
  const [starting, setStarting] = useState(false)
  const doneRef = useRef(false)
  const soundRef = useRef<string>('')
  const startMs = raceStartedAt ? Date.parse(raceStartedAt) : null
  const drawMs = drawStartedAt ? Date.parse(drawStartedAt) : null
  // 서버 시계에 맞춘 지금(기기마다 시계가 달라 장면이 어긋나지 않게)
  const sNow = now + (clockOffsetMs ?? 0)
  // 멈춤 자리(문) — ① 안내 끝(PAUSE_AT)에서 첫 「추첨 시작」 ② 라운드 i(2픽~) 시작 직전에서 「i+1픽 추첨」
  //   문에 닿았는데 아직 안 눌렸으면 그 자리에 멈춘다. 눌렸으면 누른 순간부터 다시 흐른다.
  const nextKey = (drawNextAt ?? []).join('|')
  const gates = useMemo(() => {
    const nextMs = nextKey ? nextKey.split('|').map(x => Date.parse(x)) : []
    return [{ at: PAUSE_AT, press: drawMs },
      ...Array.from({ length: Math.max(0, rounds - 1) }, (_, j) => ({ at: roundStart(j + 1) - 1, press: Number.isFinite(nextMs[j]) ? nextMs[j] : null }))]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawMs, nextKey, rounds, extra])
  let t = -1
  let pauseGate = -1
  let pausedFor = 0
  if (startMs != null) {
    let base = startMs
    t = sNow - base
    for (let g = 0; g < gates.length; g++) {
      const G = gates[g]
      if (t < G.at) break
      if (G.press == null) { pauseGate = g; pausedFor = t - G.at; t = G.at; break }
      base = Math.max(G.press, base + G.at) - G.at
      t = sNow - base
    }
  }
  // 멈춘 동안에도 사람들의 반복 동작은 계속 움직이게 쓰는 시각
  const animT = t + pausedFor
  const paused = pauseGate === 0
  const roundPaused = pauseGate >= 1
  const [drawing, setDrawing] = useState(false)
  const speaking = useSyncExternalStore(subscribeSpeaking, isSpeaking, () => false)

  // 최신 함수를 부른다(처음 그린 때의 함수에 굳지 않게)
  const onResultRef = useRef(onResult)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onResultRef.current = onResult; onCloseRef.current = onClose })
  // 이미 끝난 판을 늦게 연 기기 — 효과음·결과 알림 없이 목록만
  const lateRef = useRef<boolean | null>(null)
  const closeTimerRef = useRef<number | null>(null)
  const holdRef = useRef(holdForStart)
  // 지명이 시작되면(hold 풀림) 결과 화면이 서서히 사라지며 같은 현장 배경의 지명 화면으로 이어진다
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const was = holdRef.current
    holdRef.current = holdForStart
    if (!was || holdForStart) return
    setLeaving(true)
    if (closeTimerRef.current != null) window.clearTimeout(closeTimerRef.current)
    closeTimerRef.current = window.setTimeout(() => onCloseRef.current(), 700)
  }, [holdForStart])
  const [beginning, setBeginning] = useState(false)
  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    setPhase('list')
    if (!lateRef.current) {
      // 끝 팡파레(horn)는 뺐다(2026-12-05 운영진 — 엔딩음 하나만, onResult 쪽 lottery_result)
      try { onResultRef.current?.() } catch { /* ignore */ }
    }
    // 화면이 먼저 닫히면 이 시계도 끈다(2026-12-04 점검 — 옛 추첨 화면의 시계가 새로 연 추첨 화면을 닫았다)
    // 지명 시작 전이면 닫지 않는다 — 총무가 「지명 시작」을 누를 때까지 현장에 머문다(2026-12-17 운영진)
    if (!holdRef.current) closeTimerRef.current = window.setTimeout(() => onCloseRef.current(), AUTO_CLOSE_MS)
  }, [])
  useEffect(() => () => { if (closeTimerRef.current != null) window.clearTimeout(closeTimerRef.current) }, [])
  // 추첨 화면이 떠 있는 동안 뒤 페이지 세로 스크롤 잠금(2026-12-15 운영진 — 스크롤바가 생겼다, 화면은 안 바뀜)
  useEffect(() => {
    const els = [document.documentElement, document.body]
    const prev = els.map(el => el.style.overflow)
    els.forEach(el => { el.style.overflow = 'hidden' })
    return () => { els.forEach((el, i) => { el.style.overflow = prev[i] }) }
  }, [])

  // 시계 — 출발 뒤에만 돈다
  useEffect(() => {
    if (startMs == null) return
    // 함수형으로 — 이미 결과(list)로 넘어간 뒤 옛 값으로 되돌리지 않게(개발 모드 이중 실행에서 결과 화면이 안 떴다)
    setPhase(p => (p === 'wait' ? 'show' : p))
    // 화면 주사율에 맞춰 돈다(종전 50ms = 초당 20장이라 커튼이 뚝뚝 끊겨 보였다)
    let raf = 0
    const tick = () => { setNow(Date.now()); raf = window.requestAnimationFrame(tick) }
    raf = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(raf)
  }, [startMs, phase])

  useEffect(() => {
    if (startMs == null) return
    if (lateRef.current === null && t >= 0) lateRef.current = t >= total
    // 동작 줄이기 기기도 총무가 「추첨 시작」을 누른 뒤에만 결과를 보인다
    if (reduced) { if (gates.some(g => g.press == null)) return; const id = setTimeout(finish, 800); return () => clearTimeout(id) }
    if (t >= total) finish()
  }, [t, total, startMs, gates, reduced, finish])

  // ── 지금 장면 계산 ──
  const intro = t < INTRO_MS
  // 지금 라운드(rounds = 끝 장면)
  const k = intro ? -1 : rounds === 0 || t < roundStart(1) ? 0 : Math.min(rounds, 1 + Math.floor((t - roundStart(1)) / ROUND_MS))
  const inRound = k >= 0 && k < rounds
  const rt = inRound ? t - roundStart(k) : 0
  const drum = inRound ? drumOf(k) : DRUM_MS
  const decided = k < 0 ? 0 : inRound ? k + (rt >= PRESS_MS + drum + LIGHT_MS ? 1 : 0) : order.length
  const dark = inRound && rt >= PRESS_MS && rt < PRESS_MS + drum
  const landed = inRound && rt >= PRESS_MS + drum
  // 팀장 입장 내내 관중 환호(2026-12-18 운영진) — 첫 사람이 걸어 들어올 때 일어나 마지막 사람이 앉으면 같이 앉는다
  const crowdEnterEnd = ARRIVE_AT + Math.max(0, seats.length - 1) * ARRIVE_STAGGER + ARRIVE_MS
  const crowdEntering = phase === 'show' && !reduced && t >= ARRIVE_AT - 200 && t < crowdEnterEnd + 1200 && !(inRound && rt >= PRESS_MS)
  const crowdEnterHold = crowdEnterEnd - ARRIVE_AT
  // 1픽 마지막 2초 — 화면이 살짝 흔들린다(동작 줄이기 기기는 안 흔든다)
  const shakeAmt = !reduced && k === 0 && dark ? Math.max(0, Math.min(1, (rt - PRESS_MS - drum + 2000) / 2000)) : 0

  // 조명이 비추는 팀장 — 아직 안 뽑힌 팀장 사이를 돈다. 마지막 칸이 이번 당첨자에 떨어지게 맞춘다.
  // 추첨기(2026-12-04 운영진 「NBA 처럼 추첨볼」) — 두구두구 동안 공이 섞이고, 공이 나오면 크게 보인 뒤 그 팀장에게 조명
  const lightOn = landed && rt - PRESS_MS - drum >= LIGHT_MS
  const litId: string | null = lightOn ? order[k] : null
  const ballT = landed ? rt - PRESS_MS - drum : -1
  const ballTeam = landed ? teamMap[order[k]] : null
  // 총무 클로즈업(2026-12-13 운영진) — 버튼을 누르면 총무·추첨함 쪽으로 당겼다가, 꺼낸 공이 손을 떠나면 무대 전체로
  const ez = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c) }
  const zoom = reduced || !inRound ? 1 : 1 + 1.4 * (ez(rt / 700) - (landed ? ez((ballT - ROLL_MS) / 600) : 0))

  // 소리 — 장면마다 한 번
  useEffect(() => {
    if (phase !== 'show') return
    // 1픽은 두구두구가 길다 — 끝나기 4초 전에 한 번 더 울려 착지와 맞춘다
    const revealed = landed && rt - PRESS_MS - drum >= REVEAL_AT_MS
    const key = dark ? (k === 0 && extra > 0 && rt >= PRESS_MS + extra ? 'drum0b' : `drum${k}`) : revealed ? `rev${k}` : landed ? `land${k}` : !inRound && k === rounds ? 'end' : ''
    if (!key || soundRef.current === key) return
    soundRef.current = key
    try {
      if (key.startsWith('drum')) playDrumroll()
      // 추첨 공이 나올 때 「또르르 · 띠링」(ElevenLabs, 2026-12-06 운영진)
      // 「띠링」은 이름이 공개되는 순간(2026-12-13 — 종전엔 공이 나올 때)
      else if (key.startsWith('rev')) playSfx('lottery_ball', 0.6)
      // 공이 떨어질 때 「쨍」 팡파레는 뺐다(2026-12-05 운영진 — 추첨은 두구두구만)
      // 공이 떨어질 때·끝 째깍도 없음 — 끝 소리는 결과 목록이 뜰 때 한 번(2026-12-06 운영진, onResult 쪽 lottery_result)
    } catch { /* ignore */ }
  }, [phase, dark, landed, inRound, k, rounds, rt, extra])

  useEffect(() => {
    if (phase !== 'list' || holdForStart) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, onClose, holdForStart])

  function handleStart(e: MouseEvent, force = false) {
    e.stopPropagation()
    const run = force ? gate?.onForceStart : onStart
    if (!run || starting || speaking) return
    setStarting(true)
    try { primeAudio() } catch { /* ignore */ }
    // 서버가 거절하거나 연결이 끊기면 단추를 다시 살린다(2026-12-04 점검 — 도는 표시만 남아 새로고침해야 했다)
    void Promise.resolve(run()).finally(() => setStarting(false))
  }
  const gateReady = gate ? gate.rows.filter(r => r.ready).length : 0
  const gateAll = !!gate && gate.rows.length > 0 && gateReady === gate.rows.length
  const myGateRow = gate?.myTeamId ? gate.rows.find(r => r.teamId === gate.myTeamId) : undefined

  // 커튼 — 천천히 출발해 가속했다 천천히 멈춘다(2026-12-04 운영진 「더 부드럽게」, 1.5초 직선 → 2.6초 easeInOut)
  const cRaw = phase === 'wait' ? 0 : Math.min(1, Math.max(0, t / 2600))
  const curtainOpen = cRaw < 0.5 ? 4 * cRaw ** 3 : 1 - (-2 * cRaw + 2) ** 3 / 2
  const hostIn = phase === 'list' ? 1 : phase === 'show' ? Math.min(1, Math.max(0, (t - HOST_IN_AT) / 1800)) : 0
  // 총무 동작(17칸) — 걷기: 0~3칸은 돌아서기, 4~16칸 반복 · 버튼: 라운드 첫 1.2초 · 끝: 발표(박수)
  const walking = phase === 'show' && hostIn > 0 && hostIn < 1
  const endT = t - roundStart(rounds)
  // 총무 동작 — 입장(가만히) → 인사(말하기) → 라운드마다 버튼 → 두구두구 동안 말하기 → 당첨 발표 → 끝: 박수 → 결과 소개
  const hostT = Math.max(0, animT)
  const pressT = drawMs == null ? -1 : t - PAUSE_AT
  const pressing = intro && pressT >= 0 && pressT < PRESS_SHOW_MS
  const hostSrc = walking || phase === 'wait' ? 'host-idle'
    : paused || roundPaused ? 'host-present'
    : pressing ? 'host-press'
    : intro ? 'host-talk'
    : inRound ? (!landed || rt - PRESS_MS - drum < ROLL_MS ? 'host-draw' : 'host-announce')
    : endT < 2400 ? 'host-clap' : 'host-present'
  const hostPick = (n: number) => {
    if (walking || phase === 'wait') return 0
    if (roundPaused) return pingpong(Math.floor(hostT / 70), 0, n - 1)
    if (pressing) return pressT / PRESS_SHOW_MS * n
    // 추첨함 — 손 넣기(0~3) → 휘젓기(3~9 왕복, 1픽 마지막 2초는 빠르게) → 꺼내 들기(10~16)
    if (inRound && !landed) return rt < PRESS_MS ? rt / PRESS_MS * 3 : pingpong(Math.floor((rt - PRESS_MS) / (shakeAmt > 0 ? 55 : 90)), 3, 9)
    if (inRound && landed && rt - PRESS_MS - drum < ROLL_MS) return 10 + (rt - PRESS_MS - drum) / ROLL_MS * (n - 10)
    if (inRound && landed) { const i = Math.floor((rt - PRESS_MS - drum - ROLL_MS) / 60); return i < n ? i : pingpong(i - n, Math.floor(n * 0.6), n - 1) }
    if (!intro && !inRound && endT >= 2400) { const i = Math.floor((endT - 2400) / 60); return i < n ? i : pingpong(i - n, Math.floor(n / 2), n - 1) }
    return pingpong(Math.floor(hostT / 70), 0, n - 1)
  }
  const rankOf = (id: string) => { const i = order.indexOf(id); return i >= 0 && i < decided ? i + 1 : null }
  // 총무 목소리(녹음 파일이 있을 때만 — 없으면 조용히 건너뜀): 「착석해 주세요」 · 「버튼을 눌러 주십시오」
  const voiced = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (phase !== 'show') return
    const once = (id: string, at: number, until: number) => { if (t >= at && t < until && !voiced.current.has(id)) { voiced.current.add(id); say(id) } }
    // 「착석해 주세요」(lottery_seat)는 뺐다(2026-12-06 운영진 — 커튼이 걷힌 뒤라 늦다)
    if (paused) once('lottery_ready', PAUSE_AT, Infinity)
    // 2픽부터 — 「이어서 N픽 추첨…버튼을 눌러 주십시오」(파일이 없으면 조용히 건너뜀)
    if (roundPaused && !voiced.current.has(`gate${pauseGate}`)) { voiced.current.add(`gate${pauseGate}`); say(`lottery_pick_${pauseGate + 1}`) }
  }, [t, paused, roundPaused, pauseGate, phase])
  usePreload(['studio-core-clean', 'spotlight', 'chair', ...seats.flatMap(s => { const id = leaders[s.id]?.id; return id && PLAYER_ART.has(id) ? [`p-${id}-arrive`, `p-${id}-walk`] : [] }), 'host-idle', 'host-talk', 'host-press', 'host-announce', 'host-clap', 'host-present', 'host-draw',
    ...seats.flatMap((s, i) => ['nervous', 'think', 'fold', 'cheer', 'clap', 'slump', 'clutch'].map(m => leaderArt(leaders[s.id]?.id, i, m)))])
  const lastId = order[order.length - 1]
  const endAt = roundStart(rounds)
  const cheerAt = (rank: number) => roundStart(rank - 1) + PRESS_MS + drumOf(rank - 1) + LIGHT_MS

  // 총무 말풍선 — 추첨 확률은 세션에 정한 값 그대로(균등이면 한 줄)
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`
  const oddsVals = seats.map(s => odds?.[s.id] ?? (seats.length ? 1 / seats.length : 0))
  const equalOdds = oddsVals.every(v => Math.abs(v - oddsVals[0]) < 0.001)
  const oddsLines: string[] = equalOdds
    ? ['추첨 확률은 모든 팀 같아요', `팀마다 ${pct(oddsVals[0] ?? 0)}`]
    : ['추첨 확률 안내', ...seats.map((s, i) => `${s.name} ${pct(oddsVals[i])}`)]
  // 총무 말풍선 순서(2026-12-04 운영진): 커튼 → 입장 → 확률 안내 → 시작 → 라운드마다 → 결과 → 스네이크 설명
  // 결과 화면의 스네이크 설명은 위 도식(SnakeBoard)이 맡는다(2026-12-06 운영진)
  const hostLines: string[] | null = phase !== 'show' ? null
    : roundPaused ? [`이어서 ${pauseGate + 1}픽 추첨`, '버튼을 눌러 주십시오.']
    : intro ? (t < SEAT_CALL_AT ? null
      : paused ? ['준비되었다면 시작하겠습니다.', '모두 준비되셨다면', '추첨 시작 버튼을 눌러주십시오.']
      // 「착석해주세요」 말풍선·목소리는 뺐다(2026-12-06 운영진)
      : t < ODDS_AT ? null
      : t < PAUSE_AT ? oddsLines : ['드래프트 순서 추첨, 시작합니다!'])
    : inRound && !landed ? [`${k + 1}픽 주인공은?`]
    // 팀 공개 멘트는 뺐다(2026-12-13 운영진 — 공에 이름이 나오기 전에 말해 긴장이 풀렸다)
    : landed ? null
    : ['추첨 끝! 순서 확정']

  // 무대 아래 남길 높이 — 추첨 단추가 나오는 동안(첫 시작 대기부터 끝까지) 같은 크기로 둔다(라운드마다 무대가 들썩이지 않게)
  // 머리 글을 뺀 만큼(약 76px) 줄였다(2026-12-15 운영진 「위쪽 검은 여백」) — 폰은 위 단추 자리(h-14)만 남긴다
  const stageGap0 = phase === 'list' ? 160 : paused || (phase === 'show' && drawMs != null) ? 150 : 80
  // PC 가로 화면은 무대를 가로 꽉(2026-12-14 운영진 「라이브 방송은 PC」) — 양옆을 이어 그린 2.4:1 배경(studio-ultra-clean, 1382×576),
  //   인물·현수막 좌표는 가운데 4:3 칸(768×576) 그대로. 폰·세로 화면은 종전 4:3.
  const wide = useSyncExternalStore(subscribeWide, readWide, () => false)
  // 넓은 화면은 위아래 남는 여백을 조금 줄여 무대 폭을 지킨다(아래 관중 띠만큼 장면이 높아졌다)
  // 넓은 화면은 단추·남은 시간 막대를 관중 위에 띄운다(2026-12-15 운영진 6차 — 아래 검은 띠를 없애고 관중을 더 보이게) → 위 여백만 남김
  const stageGap = wide ? 16 : stageGap0
  // 넓은 화면 = 무대 그림(1382×576)을 위로 올리고 아래에 관중 띠를 덧댄다(2026-12-15 운영진 — 가운데 관중 자리)
  // 관중 띠 높이 = 화면 높이에 맞춤(2026-12-15 운영진 5차 — 위로 붙이니 아래가 검게 남았다) · 6차부터 단추는 관중 위에 띄우므로 위 여백(16px)만 뺀다
  const size = useSyncExternalStore(subscribeSize, readSize, () => '0x0')
  const [vw, vh] = size.split('x').map(Number)
  const strip = crowdStripFor(vw - (chatSide ? 340 : 0), vh - 16)
  const ratio = wide ? `1382 / ${576 + strip}` : '4 / 3'
  const artFrac = wide ? 576 / (576 + strip) : 1
  const INNER = { top: 0, height: `${artFrac * 100}%`, left: `${(307 / 1382) * 100}%`, width: `${(768 / 1382) * 100}%` } as const
  const EXT = { left: `${(-307 / 768) * 100}%`, width: `${(1382 / 768) * 100}%`, top: 0, bottom: 0 } as const
  let headline = '추첨 대기'
  if (phase === 'show') {
    if (intro) headline = t < ARRIVE_AT ? '총무 입장' : t < ODDS_AT ? '팀장 입장' : '추첨 준비'
    else if (roundPaused) headline = `${pauseGate + 1}픽 추첨 대기`
    else if (inRound && !landed) headline = `${k + 1}픽 추첨 중`
    else if (landed) headline = rt - PRESS_MS - drum >= REVEAL_AT_MS ? `${k + 1}픽 · ${teamMap[order[k]]?.name ?? ''}` : `${k + 1}픽 추첨 중`
    else headline = `${order.length}픽 · ${teamMap[lastId]?.name ?? ''}`
  }

  return (
    <div
      className={`fixed inset-0 ${chatSide ? 'lg:right-[340px]' : ''} z-[58] flex flex-col bg-[#05060a] overflow-hidden ${phase === 'list' && !holdForStart ? 'cursor-pointer' : ''}`}
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: `calc(env(safe-area-inset-bottom) + ${bottomInset}px)`, opacity: leaving ? 0 : 1, transition: 'opacity .7s ease', pointerEvents: leaving ? 'none' : undefined }}
      onClick={() => { if (phase === 'list' && !holdForStart) onClose() }}
      role="dialog"
      aria-label="드래프트 추첨"
    >
      <style>{`
        @keyframes dlsShake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-1.5px)} 75%{transform:translateX(1.5px)} }
        @keyframes dlsJump { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-14%)} }
        @keyframes dlsDrain { from{transform:scaleX(1)} to{transform:scaleX(0)} }
        @keyframes dlsPop { from{transform:scale(.6);opacity:0} to{transform:scale(1);opacity:1} }
        @keyframes dlsGlow { 0%,100%{box-shadow:0 0 0 0 #ef444499} 50%{box-shadow:0 0 18px 6px #ef4444cc} }
        .dls-nervous{animation:dlsShake .35s linear infinite}
        .dls-cheer{animation:dlsJump .55s ease-in-out infinite}
        .dls-pop{animation:dlsPop .35s cubic-bezier(.2,.8,.2,1) both}
        @media (prefers-reduced-motion: reduce){.dls-nervous,.dls-cheer,.dls-pop{animation:none!important}}
      `}</style>

      {/* 다시 하기 — 총무만 · 진행 화면 머리의 「다시 하기」와 같은 메뉴를 연다(2026-12-04 점검 4단계 — 다시 하기를 한 곳으로) */}
      {onRedo && (phase !== 'list' || holdForStart) && (
        <div className="absolute top-2 left-2 z-[57]" style={{ marginTop: 'env(safe-area-inset-top)' }}>
          <button type="button" onClick={e => { e.stopPropagation(); onRedo() }}
            className="min-h-11 min-w-11 px-3 rounded-[var(--mm-radius-ctl)] text-sm font-bold whitespace-nowrap cursor-pointer border bg-[#000000b3] border-[#ffffff55] text-[#fff]">
            ↺<span className="hidden sm:inline"> 다시 하기</span>
          </button>
        </div>
      )}
      {/* 배경음악 크기 — 사람마다(2026-12-04 운영진) */}
      {/* 시점 바꾸기 상자(z 56)보다 위 — 폰에서 상자에 가려 소리 단추가 안 보였다(2026-12-17 운영진) */}
      {/* 라이브 접속자 수(2026-12-17 운영진) — 소리 단추 왼쪽 */}
      <div className="absolute top-2 right-2 z-[57] flex items-center gap-2" style={{ marginTop: 'env(safe-area-inset-top)' }}>
        {liveCount > 0 && <DraftLiveCount count={liveCount} dark />}
        <BgmVolumeControl dark />
      </div>
      {/* 머리 글(「DRAFT LOTTERY」·「3픽 · 팀」)은 화면에서 뺐다(2026-12-15 운영진 「안내 문구 필요 없다」) — 화면 낭독용으로만 남김 */}
      <h2 aria-live="polite" className="sr-only">{phase === 'list' ? '추첨 결과' : headline}</h2>
      <div className="shrink-0 h-14 sm:h-2" />
      {/* 테스트 세션 시점 바꾸기(2026-12-14 운영진) — 무대가 화면을 덮어 본문 판이 안 보인다. 누름이 「결과 닫기」로 번지지 않게 막는다 */}
      {/* 넓은 화면(sm↑)에서는 위 칸이 맨 위에 붙으므로 양 옆 단추 자리(각 64px)를 비운다 — 단추와 겹치지 않게(2026-12-17) */}
      {topSlot && <div className="shrink-0 relative z-[56] w-full max-w-xl sm:max-w-[min(36rem,calc(100%-8rem))] mx-auto px-2 pb-2" onClick={e => e.stopPropagation()}>{topSlot}</div>}

      {(
        <div data-cheer-stage="show" className="relative flex-1 min-h-0 flex flex-col justify-start mx-auto w-full max-w-4xl lg:max-w-none overflow-hidden">
          {/* 폰은 장면을 1.3배로 키워 가운데(팀장·총무)를 크게 — 양 끝 관중만 조금 잘린다 */}
          <div className="relative w-[130%] -ml-[15%] sm:w-full sm:ml-0">
          {/* ── 한 장면 — 드래프트 스튜디오 배경 위에 총무 · 팀장 · 관중 ──
              배경 384×288(4:3) 기준 좌표: 무대 바닥 y≈0.66 · 단상 x≈0.50 · 앞쪽 빈 바닥 y≈0.95 */}
          <div className={`relative w-full mx-auto overflow-hidden ${wide ? '' : 'rounded-2xl'}`}
            style={{ aspectRatio: ratio, transform: shakeAmt > 0 ? `translate(${(Math.sin(t / 27) * 0.5 * shakeAmt).toFixed(3)}%, ${(Math.cos(t / 21) * 0.4 * shakeAmt).toFixed(3)}%)` : undefined, maxWidth: `calc((100dvh - ${stageGap}px) * ${ratio})` }}>
            <div className="absolute" style={{ ...(wide ? INNER : { inset: 0 }), transform: zoom !== 1 ? `scale(${zoom.toFixed(4)})` : undefined, transformOrigin: `${HOST_TO}% ${100 - HOST_BOTTOM - HOST_H * 0.55}%` }}>
            {/* 배경 — 살짝 흐리고 어둡게(인물 4명이 앞으로 나오게) */}
            {/* 그림 양옆의 흐린 띠는 잘라 냈다(studio-core = 가운데 4:3, 2026-12-04 운영진 「경계선이 불편」) · 가장자리는 검정으로 부드럽게 */}
            <div aria-hidden className="absolute"
              style={{ ...(wide ? EXT : { inset: 0 }), backgroundImage: `url(${ART}/${wide ? 'studio-ultra-clean' : 'studio-core-clean'}.png)`, backgroundSize: '100% 100%' }} />
            {/* 무대 배경 움직임 — 전광판 고리 · 조명 반짝 · 관중석 카메라 플래시(2026-12-17 운영진) */}
            <StageFx />
            <div aria-hidden className="absolute pointer-events-none" style={{ ...(wide ? EXT : { inset: 0 }), boxShadow: 'inset 0 0 40px 18px #05060a' }} />
            {/* 팀 현수막(2026-12-12 운영진) — 그림에서 지우고 화면이 그린다: 팀 이름을 바꾸면 그대로 바뀌고, 추첨이 끝나 팀장이 자리를 옮기면 현수막도 따라간다 */}
            {seats.map((s, seatIdx) => {
              const slot = phase === 'list' ? Math.max(0, order.indexOf(s.id)) : seatIdx
              return (
                <div key={`banner-${s.id}`} aria-hidden className="absolute top-[1%] w-[20%] h-[17%] pointer-events-none"
                  style={{ left: `${seatX(slot, seats.length)}%`, transform: 'translateX(-50%)', transition: 'left 1.2s ease-in-out', zIndex: 5 }}>
                  <TeamBanner name={s.name} color={s.banner_color ?? s.color} />
                </div>
              )
            })}
            {/* 스네이크 순서 도식(2026-12-06 운영진) — 팀장 옆 「N픽」 표 대신 무대 위쪽에 2라운드까지 · 반투명이라 뒤 무대가 살짝 비친다 */}
            {/* 스네이크 순서는 추첨이 다 끝난 뒤에만 — 가운데에 크게(2026-12-13 운영진 · 추첨 중엔 숨김) */}
            {phase === 'list' && order.length > 1 && (
              <SnakeBoard order={order} names={teamMap} />
            )}
            {/* 총무 — 무대 왼쪽에서 걸어 들어와(제자리 걷기 + 이동) 단상 옆에 선다 · 끝나면 결과 발표 */}
            <div className="absolute aspect-square"
              style={{ zIndex: inRound ? 22 : undefined, height: `${HOST_H}%`, bottom: `${HOST_BOTTOM}%`, left: `${HOST_FROM + hostIn * (HOST_TO - HOST_FROM)}%`, transform: `translateX(-50%) translateY(${walking ? -Math.abs(Math.sin(t / 140)) * 3 : 0}%)`, opacity: hostIn > 0 ? 1 : 0, transition: 'opacity .3s' }}>
              <div className="w-full h-full" style={{ transform: 'scaleX(-1)' }}><Sprite src={hostSrc} pick={hostPick} /></div>
              {t < SEAT_CALL_AT && <HostTag side />}
            </div>
            {/* 말풍선은 총무 그림 위치에서 계산한다(2026-12-04) — 총무 칸(아래 24% · 높이 45%)의 머리 위. 따로 % 를 정하면 머리를 덮었다 */}
            {hostLines && hostIn >= 1 && phase !== 'list' && (
              <div key={hostLines.join('|')} className="dls-pop absolute z-30 rounded-xl bg-[#ffffff] text-[#111827] px-3 py-1.5 shadow"
                style={{ bottom: `${HOST_BOTTOM + HOST_H * 0.97}%`, left: `${HOST_FROM + hostIn * (HOST_TO - HOST_FROM) - 6}%`, width: 'max-content', maxWidth: '64%' }}>
                {hostLines.map((l, i) => (
                  <p key={i} className={`break-keep text-center ${i === 0 ? 'text-sm sm:text-base font-black' : 'text-xs sm:text-sm font-bold'}`}>{l}</p>
                ))}
                <span aria-hidden className="absolute left-[12%] -bottom-1.5 w-3 h-3 rotate-45 bg-[#ffffff]" />
              </div>
            )}
            {/* 가운데 맞춤은 바깥 칸(flex)이 한다 — 말풍선의 튀어나오기 애니메이션(dlsPop)이 transform 을 덮어써
                translateX(-50%) 가 사라져 오른쪽 밖으로 밀려났다(2026-12-04 반복 원인) */}
            {hostLines && hostIn >= 1 && phase === 'list' && (
              <div className="absolute inset-x-0 z-30 flex justify-center px-2" style={{ bottom: `${HOST_BOTTOM + HOST_H * 0.97}%` }}>
                <div key={hostLines.join('|')} className="dls-pop rounded-xl bg-[#ffffff] text-[#111827] px-3 py-1.5 shadow max-w-full">
                  {hostLines.map((l, i) => (
                    <p key={i} className={`break-keep text-center ${i === 0 ? 'text-sm sm:text-base font-black' : 'text-xs sm:text-sm font-bold'}`}>{l}</p>
                  ))}
                </div>
              </div>
            )}
            {/* 불 꺼짐 */}
            <div aria-hidden className="pointer-events-none absolute z-20 transition-opacity duration-500"
              style={{ ...(wide ? EXT : { inset: 0 }), background: '#000', opacity: dark ? 0.72 : landed ? 0.5 : 0 }} />
            {/* 추첨함 — 총무 허리 앞 · 휘젓는 동안 살짝 흔들린다 · 어둠보다 위 */}
            {/* 처음엔 총무만 안내하고, 「추첨 시작」을 누르는 순간 상자가 나타난다(2026-12-13 운영진) */}
            {drawMs != null && (phase === 'list' || t >= PAUSE_AT) && (
              // 가운데 맞춤(translate)은 바깥 칸 · 튀어나오기(dls-pop)는 안쪽 — 한 칸에 같이 두면 애니메이션이 translate 를 덮어써 반 칸 오른쪽으로 밀렸다
              <div aria-hidden className="absolute pointer-events-none"
                style={{ zIndex: 23, width: `${BOX_W}%`, height: `${BOX_H}%`, bottom: `${BOX_BOTTOM}%`, left: `${BOX_X}%`, transform: 'translateX(-50%)' }}>
                <div className="dls-pop w-full h-full">
                  <div className="w-full h-full" style={{ transform: `rotate(${dark ? (Math.sin(rt / (shakeAmt > 0 ? 40 : 70)) * 2).toFixed(2) : 0}deg)`, transformOrigin: '50% 100%' }}>
                    <LotteryBox />
                  </div>
                </div>
              </div>
            )}
            {/* 뽑힌 공 — 총무가 들어 올린 손에서 떠올라 가운데 크게 → 그 팀장에게 날아간다 */}
            {ballTeam && ballT >= 0 && ballT < BALL_SHOW_MS && (() => {
              // ① 그동안은 총무 그림이 공을 든다(host-draw 10~16칸) — 화면 공은 그 뒤 손에서 떠오른다
              if (ballT < ROLL_MS) return null
              // ② 손에서 떠올라 가운데 크게
              const g = Math.min(1, (ballT - ROLL_MS) / 600)
              const e = 1 - (1 - g) ** 3
              const sx = HAND.x, sy = HAND.y
              // ③ 잠깐 보인 뒤 그 팀장 품으로 날아가 작아진다(2026-12-06 운영진)
              const seatIdx = seats.findIndex(x => x.id === order[k])
              const tx = seatIdx >= 0 ? seatX(seatIdx, seats.length) : 50
              const f = Math.max(0, Math.min(1, (ballT - FLY_AT_MS) / FLY_MS))
              const fe = f * f * (3 - 2 * f)
              const fade = ballT > BALL_SHOW_MS - 200 ? (BALL_SHOW_MS - ballT) / 200 : 1
              const cx = sx + (50 - sx) * e, cy = sy + (40 - sy) * e, size = HAND.size + (52 - HAND.size) * e
              const left = cx + (tx - cx) * fe, top = cy + (78 - cy) * fe
              const sz = size + (5 - size) * fe
              // 버티기 — 가운데에서 「?」 공이 점점 세게 흔들리고 빛이 맥박 친다 · 공개 순간 번쩍 + 튀어 오름
              const hold = ballT >= ROLL_MS + 600 && ballT < REVEAL_AT_MS ? (ballT - ROLL_MS - 600) / (REVEAL_AT_MS - ROLL_MS - 600) : 0
              const revealed = ballT >= REVEAL_AT_MS
              const rv = revealed ? Math.min(1, (ballT - REVEAL_AT_MS) / 350) : 0
              const wob = reduced ? 0 : hold * (2 + 7 * hold) * Math.sin(ballT / (60 - 30 * hold))
              const pop = revealed && !reduced ? 1 + 0.18 * Math.sin(Math.PI * rv) : 1
              const glow = revealed ? 30 : 14 + 14 * hold * (0.5 + 0.5 * Math.sin(ballT / 90))
              const flip = revealed ? Math.max(0, 90 - rv * 180) : hold > 0.85 && !reduced ? (hold - 0.85) / 0.15 * 90 : 0
              return (
                <>
                {revealed && rv < 1 && (
                  <div aria-hidden className="absolute inset-0 z-[43] pointer-events-none bg-[#ffffff]" style={{ opacity: (1 - rv) * 0.75 }} />
                )}
                <div aria-live="polite" className="absolute z-[42] pointer-events-none flex items-center justify-center aspect-square"
                  style={{ left: `${left}%`, top: `${top}%`, height: `${sz}%`, transform: `translate(-50%,-50%) rotate(${wob.toFixed(2)}deg) scale(${pop.toFixed(3)})`, opacity: fade, filter: `drop-shadow(0 0 ${glow.toFixed(0)}px #fde68a${revealed ? 'ff' : 'bb'})` }}>
                  <PixelBall className="absolute inset-0 w-full h-full" />
                  {/* 팀 이름표 — 공개 전엔 「?」, 공개 순간 카드처럼 뒤집혀 팀 이름 */}
                  <span className="relative text-center leading-tight whitespace-nowrap px-2 py-0.5 rounded-md bg-[#fff7e6] border-2 border-[#3a1606]"
                    style={{ color: '#1d2738', fontSize: `${(0.6 + 1.6 * e) * (1 - fe * 0.9)}rem`, opacity: 1 - fe, transform: `rotateY(${flip.toFixed(1)}deg)`, boxShadow: revealed ? '0 0 0 3px #fbbf24' : undefined }}>
                    <span className="block font-black" style={{ fontSize: '0.6em' }}>{k + 1}픽</span>
                    {revealed
                      ? <span style={{ fontFamily: DRAFT_TEAM_FONT }}>{ballTeam.name}</span>
                      : <span className="font-black inline-block min-w-[2.5em]">?</span>}
                  </span>
                </div>
                </>
              )
            })()}
            {/* 팀장 — 앞줄 의자 */}
            {seats.map((s, seatIdx) => {
              const slot = phase === 'list' ? Math.max(0, order.indexOf(s.id)) : seatIdx
              const x = seatX(slot, seats.length)
              const lit = litId === s.id
              const rank = rankOf(s.id)
              const winner = rank != null && !(rank === order.length && order.length > 1)
              const loser = rank === order.length && order.length > 1
              const cheering = winner && (lightOn && order[k] === s.id || (!inRound && k >= 0 && rank != null && rank < order.length))
              // 동작 고르기 — 사람마다 다른 기다림(긴장·생각·팔짱) · 당첨 = 환호 → 박수 · 마지막 = 좌절 → 머리 감싸기
              const idleMood = (['nervous', 'think', 'fold'] as const)[seatIdx % 3]
              const mood: string = loser ? (t - endAt < 1600 ? 'slump' : 'clutch')
                : cheering ? 'cheer'
                : rank != null ? 'clap'
                : dark ? 'nervous' : idleMood
              // 사람마다 빠르기·시작점을 조금씩 달리 — 셋이 똑같이 움직이지 않게
              const pace = [1, 1.18, 0.86][seatIdx % 3]
              const step = 60 * pace
              const pick = (n: number) => {
                if (mood === 'slump') return Math.floor((t - endAt) / (1600 / n))
                if (mood === 'cheer') { const i = Math.floor((animT - cheerAt(rank ?? 1)) / step); return i < n ? Math.max(0, i) : pingpong(i - n, Math.floor(n / 2), n - 1) }
                // 반복 동작 — 끊김 없이 앞뒤로 오간다
                return pingpong(Math.floor((Math.max(0, animT) + seatIdx * 900) / (step * (mood === 'nervous' ? 1.6 : 1.3))), 0, n - 1)
              }
              // 입장(2026-12-04 운영진) — 빈 의자 → 걸어 들어와 앉기. 본인 그림이 없는 팀장은 앉은 채로 나타난다.
              // 왼쪽 밖에서 걸어 들어와 자기 의자에 앉는다 — 오른쪽 자리 사람이 먼저(2026-12-04 운영진)
              const aStart = ARRIVE_AT + (seats.length - 1 - seatIdx) * ARRIVE_STAGGER
              const arriving = phase === 'show' && !reduced && t < aStart + ARRIVE_MS
              const walking = arriving && t < aStart + WALK_MS
              const pid = leaders[s.id]?.id
              const hasArrive = !!pid && PLAYER_ART.has(pid)
              const baseArt = leaderArt(pid, seatIdx, mood)
              const art = !arriving ? baseArt
                : walking || !hasArrive && t < aStart + WALK_MS ? 'chair'
                : hasArrive ? `p-${pid}-arrive` : baseArt
              // 앉기 = 의자 앞에 선 장면(10번 그림)부터 끝까지
              const drawPick = arriving && hasArrive && !walking
                ? (n: number) => Math.min(n - 1, 10 + ((t - aStart - WALK_MS) / (ARRIVE_MS - WALK_MS)) * (n - 10))
                : pick
              const wp = walking ? Math.max(0, (t - aStart) / WALK_MS) : 0
              const walkX = -8 + (x + 8) * wp
              return (
                <Fragment key={s.id}>
                {/* 걷는·일어선 동안은 추첨기(z 25)보다 앞 — 뒤에 있으면 서 있는 머리가 추첨기 밑단에 가려 잘려 보였다(2026-12-06 운영진) */}
                {walking && hasArrive && t >= aStart && (
                  <div className="absolute bottom-[2%] h-[35%] aspect-square" style={{ left: `${walkX}%`, transform: 'translateX(-50%)', zIndex: 26 }}>
                    <Sprite pick={n => Math.floor((t - aStart) / 150) % n} src={`p-${pid}-walk`} />
                  </div>
                )}
                <div className="absolute bottom-[2%] h-[35%] aspect-square" style={{ left: `${x}%`, transform: 'translateX(-50%)', zIndex: lit ? 30 : arriving ? 26 : 10, transition: 'left 1.2s ease-in-out' }}>
                  {lit && (
                    // 픽셀 조명 그림(PixelLab) — 검정 바탕을 밝기 기준 투명으로 바꿔 둠
                    // eslint-disable-next-line @next/next/no-img-element
                    <img aria-hidden src={`${ART}/spotlight.png`} alt=""
                      className="pointer-events-none absolute -bottom-[6%] left-[-25%] w-[150%] h-[300%] max-w-none"
                      style={{ imageRendering: 'pixelated', opacity: 0.6 }} />
                  )}
                  <div className="relative w-full h-full"><Sprite pick={drawPick} src={art} /></div>
                </div>
                </Fragment>
              )
            })}
            </div>
            {/* 카메라 앞 관중(2026-12-15 운영진) — 넓은 화면에만 · 이름이 뜨면 환호 · 끝나면 계속 환호 */}
            {/* 총무 쪽으로 당길 때 관중도 같은 카메라로 같이 당긴다(2026-12-15 운영진 「원근법 — 관중도 같이 줌」) — 확대 층과 같은 중심을 장면 좌표로 옮김 */}
            {wide && (
              <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ zIndex: 40,
                transform: zoom !== 1 ? `scale(${zoom.toFixed(4)})` : undefined,
                transformOrigin: `${((307 + (768 * HOST_TO) / 100) / 1382) * 100}% ${artFrac * (100 - HOST_BOTTOM - HOST_H * 0.55)}%` }}>
              <DraftCrowd t={animT} reduced={reduced} strip={strip}
                cheerFrom={crowdEntering ? ARRIVE_AT + (animT - t)
                  : phase === 'list' || (phase === 'show' && !inRound && k === rounds && rounds > 0) ? endAt
                  : inRound && landed ? roundStart(k) + PRESS_MS + drum + REVEAL_AT_MS : null}
                hold={crowdEntering ? crowdEnterHold : undefined}
                loop={!crowdEntering && (phase === 'list' || (!inRound && k === rounds && rounds > 0))} />
              </div>
            )}
            {/* 팀장 이름표 — 팀장 바로 발밑(2026-12-15 운영진 「이름이 팀장과 떨어져 있다 · 팀 이름은 빼고 팀장 이름만」)
                관중보다 위 · 확대 층 밖이라 총무 쪽으로 당기는 동안은 숨긴다 */}
            {seats.map((s, seatIdx) => {
              const slot = phase === 'list' ? Math.max(0, order.indexOf(s.id)) : seatIdx
              const x = seatX(slot, seats.length)
              const left = wide ? (307 + (768 * x) / 100) / 1382 * 100 : x
              return (
                <div key={`name-${s.id}`} aria-hidden={zoom !== 1}
                  className="absolute -translate-x-1/2 pointer-events-none rounded-md bg-[#0b1220e6] px-2 py-0.5 sm:px-3 sm:py-1 text-xs sm:text-base font-bold text-[#fff] whitespace-nowrap"
                  style={{ left: `${left}%`, bottom: `${(1 - artFrac) * 100 + artFrac * 0.6}%`, zIndex: 45, boxShadow: '0 0 0 1px #ffffff33', opacity: zoom !== 1 ? 0 : 1, transition: 'left 1.2s ease-in-out, opacity .25s' }}>
                  {leaders[s.id]?.name ?? '팀장'}
                </div>
              )
            })}
          </div>
          {/* 「추첨 시작」(안내 끝) · 「N픽 추첨」(2픽부터, 2026-12-06 운영진) — 총무만 누른다 · 다른 사람은 기다림 안내
              나레이션이 나오는 동안은 잠근다(누르면 다음 멘트가 줄 서서 밀렸다) */}
          {(paused || roundPaused) && (
            <div className={`${wide ? `fixed left-0 right-0 ${chatSide ? 'lg:right-[340px]' : ''} bottom-[max(4.5rem,9vh)]` : 'relative mt-1'} z-50 flex justify-center px-4 pointer-events-none`}
              style={wide && bottomInset ? { bottom: `calc(max(4.5rem, 9vh) + ${bottomInset}px)` } : undefined}>
              {canStart && (paused ? onDraw : onDrawNext) ? (
                <button type="button" disabled={drawing || speaking}
                  onClick={e => {
                    e.stopPropagation()
                    if (drawing || speaking) return
                    setDrawing(true)
                    try { primeAudio() } catch { /* ignore */ }
                    const run = paused ? onDraw?.() : onDrawNext?.(pauseGate)
                    void Promise.resolve(run).finally(() => setDrawing(false))
                  }}
                  className={`dls-pop pointer-events-auto h-14 min-w-[200px] px-8 rounded-full text-lg font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${speaking ? 'bg-[#9ca3af] text-[#374151]' : 'bg-[#fbbf24] text-[#111827] disabled:opacity-60'}`}
                  // 사회자 멘트 중엔 못 누른다 — 회색으로(2026-12-06 운영진)
                  style={{ boxShadow: speaking ? '0 4px 0 #4b5563' : '0 4px 0 #92400e, 0 0 24px #fbbf2499' }}>
                  {drawing || speaking ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <Play size={20} aria-hidden />}
                  {speaking ? '안내 중' : paused ? '추첨 시작' : `${pauseGate + 1}픽 추첨`}
                </button>
              ) : (
                <p className="dls-pop rounded-full bg-[#000000b3] px-4 py-2 text-sm sm:text-base font-bold text-[#fef3c7] whitespace-nowrap">{paused ? '총무가 곧 추첨을 시작해요' : `총무가 곧 ${pauseGate + 1}픽을 추첨해요`}</p>
              )}
            </div>
          )}
          </div>

          {phase === 'list' && (
            <div className={`dls-pop mx-auto w-full max-w-xl px-3 ${wide ? `fixed left-0 right-0 ${chatSide ? 'lg:right-[340px]' : ''} bottom-[max(1rem,3vh)] z-50` : 'mt-1'}`}
              style={wide && bottomInset ? { bottom: `calc(max(1rem, 3vh) + ${bottomInset}px)` } : undefined}>
              {holdForStart || leaving ? (
                // 지명 시작 전 — 현장에 머문 채 총무가 바로 시작한다(2026-12-17 운영진 「중간 로비 없이」)
                <div className="flex justify-center" onClick={e => e.stopPropagation()}>
                  {canStart && onBeginPicks ? (
                    <button type="button" disabled={beginning || speaking || leaving}
                      onClick={() => {
                        if (beginning || speaking) return
                        setBeginning(true)
                        try { primeAudio() } catch { /* ignore */ }
                        void Promise.resolve(onBeginPicks()).finally(() => setBeginning(false))
                      }}
                      className={`h-14 min-w-[200px] px-8 rounded-full text-lg font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${speaking ? 'bg-[#9ca3af] text-[#374151]' : 'bg-[#fbbf24] text-[#111827] disabled:opacity-60'}`}
                      style={{ boxShadow: speaking ? '0 4px 0 #4b5563' : '0 4px 0 #92400e, 0 0 24px #fbbf2499' }}>
                      {beginning || speaking ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <Play size={20} aria-hidden />}
                      {speaking ? '안내 중' : '지명 시작'}
                    </button>
                  ) : (
                    <p className="rounded-full bg-[#000000b3] px-4 py-2 text-sm sm:text-base font-bold text-[#fef3c7] whitespace-nowrap">총무가 곧 지명을 시작해요</p>
                  )}
                </div>
              ) : (
                <>
                  {/* 남은 시간 막대 — 다 줄면 지명 화면으로 저절로 넘어간다 · 추첨 끝난 뒤 「다시 하기」는 뺐다(2026-12-06 운영진 — 헷갈린다) */}
                  <div className="mt-2 h-2 rounded-full bg-[#ffffff26] overflow-hidden" aria-hidden>
                    <div className="h-full w-full rounded-full bg-[#fbbf24] origin-left" style={{ animation: `dlsDrain ${AUTO_CLOSE_MS}ms linear forwards` }} />
                  </div>
                  <p className="text-center text-sm text-[#d1d5db] mt-1 break-keep">잠시 뒤 자동으로 넘어가요 · 탭하면 바로</p>
                </>
              )}
            </div>
          )}
          {/* 폰·세로 화면도 무대를 위로 붙이고 남는 아래 자리에 관중(2026-12-17 운영진 「위 여백이 많다」) */}
          {!wide && (
            <div className="relative flex-1 min-h-[88px] mt-2">
              <DraftCrowdPhone t={animT} reduced={reduced}
                cheerFrom={crowdEntering ? ARRIVE_AT + (animT - t)
                  : phase === 'list' || (phase === 'show' && !inRound && k === rounds && rounds > 0) ? endAt
                  : inRound && landed ? roundStart(k) + PRESS_MS + drum + REVEAL_AT_MS : null}
                hold={crowdEntering ? crowdEnterHold : undefined}
                loop={!crowdEntering && (phase === 'list' || (!inRound && k === rounds && rounds > 0))} />
            </div>
          )}
        </div>
      )}
      {/* 커튼 — 화면 전체를 덮는다(2026-12-04 운영진: 걷히기 전엔 팀장 이름도 안 보이게) · 열리며 제목도 사라진다 */}
      {curtainOpen < 1 && (
        <div className="absolute inset-0 z-[45] pointer-events-none overflow-hidden">
          <div className="absolute inset-y-0 left-0 w-1/2" style={{ background: 'repeating-linear-gradient(90deg,#8b0f1a 0 14px,#a3141f 14px 28px)', transform: `translateX(${-curtainOpen * 96}%) scaleX(${1 - curtainOpen * 0.4})`, transformOrigin: 'left center', boxShadow: 'inset -18px 0 24px -8px #00000099', willChange: 'transform' }} />
          <div className="absolute inset-y-0 right-0 w-1/2" style={{ background: 'repeating-linear-gradient(90deg,#a3141f 0 14px,#8b0f1a 14px 28px)', transform: `translateX(${curtainOpen * 96}%) scaleX(${1 - curtainOpen * 0.4})`, transformOrigin: 'right center', boxShadow: 'inset 18px 0 24px -8px #00000099', willChange: 'transform' }} />
          <div className="absolute inset-x-0 top-[22%] flex flex-col items-center text-center px-4" style={{ opacity: Math.max(0, 1 - curtainOpen * 2.5) }}>
            <p className="text-[#fbbf24] text-sm sm:text-lg font-black tracking-[0.5em] pl-[0.5em]">THE</p>
            <p className="text-[#ffffff] font-black italic leading-none tracking-[0.08em] text-6xl sm:text-8xl" style={{ fontFamily: 'Georgia, \'Times New Roman\', serif', textShadow: '0 4px 0 #5b0a12, 0 0 24px #000000aa' }}>MIRACLE</p>
            <div className="mt-3 flex items-center gap-3 whitespace-nowrap">
              <span className="h-px w-10 sm:w-16 bg-[#fbbf24]" />
              <p className="text-[#fbbf24] text-xl sm:text-3xl font-black tracking-[0.3em] pl-[0.3em]">{title ?? 'DRAFT'}</p>
              <span className="h-px w-10 sm:w-16 bg-[#fbbf24]" />
            </div>
            {/* 시작 — 제목 바로 아래(2026-12-04 운영진: 아래 검은 띠가 커튼을 흐렸다) */}
            {/* 준비 체크(2026-12-17 운영진) — 팀장 준비 표시 · 내 준비 단추 · 총무 START(전원 준비 뒤) · 링크 복사 */}
            {phase === 'wait' && gate && (
              <div className="pointer-events-auto mt-6 flex flex-col items-center gap-3 w-full max-w-md" onClick={e => e.stopPropagation()}>
                <div className="flex flex-wrap justify-center gap-2">
                  {gate.rows.map(r => (
                    <span key={r.teamId} className={`inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full text-sm font-bold whitespace-nowrap border ${r.ready ? 'bg-[#14532d] border-[#4ade80] text-[#dcfce7]' : 'bg-[#000000b3] border-[#ffffff40] text-[#fef3c7cc]'}`}>
                      <span aria-hidden>{r.ready ? '✓' : '○'}</span>{r.leader ?? r.team}
                      <span className="sr-only">{r.ready ? '준비 완료' : '준비 전'}</span>
                    </span>
                  ))}
                </div>
                {myGateRow && gate.onToggleReady && (
                  <button type="button" onClick={() => void gate.onToggleReady?.()} disabled={gate.toggling}
                    className={`h-14 min-w-[200px] px-8 rounded-full text-xl font-black cursor-pointer disabled:opacity-60 ${myGateRow.ready ? 'bg-[#374151] text-[#fef3c7] border border-[#ffffff55]' : 'bg-[#fbbf24] text-[#111827]'}`}
                    style={{ boxShadow: myGateRow.ready ? 'none' : '0 4px 0 #92400e, 0 0 24px #00000080' }}>
                    {myGateRow.ready ? '준비 해제' : '준비 완료'}
                  </button>
                )}
                {canStart ? (
                  <>
                    <button type="button" onClick={handleStart} disabled={!gateAll || starting || speaking}
                      className={`h-14 min-w-[200px] px-8 rounded-full text-xl font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed ${gateAll && !speaking ? 'bg-[#fbbf24] text-[#111827] tracking-[0.25em] disabled:opacity-60' : 'bg-[#9ca3af] text-[#374151]'}`}
                      style={{ boxShadow: gateAll && !speaking ? '0 4px 0 #92400e, 0 0 24px #00000080' : '0 4px 0 #4b5563' }}>
                      {starting || speaking ? <Loader2 size={20} className="animate-spin" aria-hidden /> : gateAll ? <Play size={20} aria-hidden /> : null}
                      {starting ? 'STARTING' : speaking ? '안내 중' : gateAll ? 'START' : `팀장 준비 ${gateReady}/${gate.rows.length}`}
                    </button>
                    <div className="flex flex-wrap justify-center gap-x-4">
                      {gate.onCopyLink && (
                        <button type="button" onClick={gate.onCopyLink} className="min-h-11 px-2 text-sm font-bold text-[#fef3c7] underline underline-offset-4 cursor-pointer whitespace-nowrap">드래프트 링크 복사</button>
                      )}
                      {gate.onForceStart && !gateAll && (
                        <button type="button" onClick={e => handleStart(e, true)} disabled={starting || speaking} className="min-h-11 px-2 text-sm font-bold text-[#fef3c7cc] underline underline-offset-4 cursor-pointer whitespace-nowrap disabled:opacity-60">팀장 없이 시작</button>
                      )}
                    </div>
                  </>
                ) : !myGateRow && (
                  <p className="text-base font-bold text-[#fef3c7] whitespace-nowrap" style={{ textShadow: '0 2px 6px #000000' }}>
                    {gateAll ? '전원 준비 · 곧 시작합니다' : `팀장 준비 ${gateReady}/${gate.rows.length}`}
                  </p>
                )}
              </div>
            )}
            {phase === 'wait' && !gate && (canStart ? (
              <button type="button" onClick={handleStart} disabled={starting || speaking}
                className={`pointer-events-auto mt-8 h-14 min-w-[180px] px-10 rounded-full text-xl font-black tracking-[0.25em] inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed ${speaking ? 'bg-[#9ca3af] text-[#374151] tracking-normal' : 'bg-[#fbbf24] text-[#111827] disabled:opacity-60'}`}
                style={{ boxShadow: speaking ? '0 4px 0 #4b5563, 0 0 24px #00000080' : '0 4px 0 #92400e, 0 0 24px #00000080' }}>
                {starting || speaking ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <Play size={20} aria-hidden />}
                {starting ? 'STARTING' : speaking ? '안내 중' : 'START'}
              </button>
            ) : (
              <p className="mt-8 text-base sm:text-lg font-bold text-[#fef3c7] break-keep" style={{ textShadow: '0 2px 6px #000000' }}>
                <span className="whitespace-nowrap">총무가 추첨 시작 버튼을 누르면</span><br /><span className="whitespace-nowrap">곧 시작합니다. 행운을 빕니다.</span>
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** 추첨함(픽셀 그림, 2026-12-13) — 남색 상자 · 노란 테 · 위에 손 넣는 구멍 · 앞에 농구공 표 */
function LotteryBox() {
  return (
    <svg viewBox="0 0 32 34" className="w-full h-full" shapeRendering="crispEdges" preserveAspectRatio="none">
      {/* 뚜껑 */}
      <rect x="0" y="0" width="32" height="5" fill="#fbbf24" />
      <rect x="0" y="4" width="32" height="1" fill="#b45309" />
      <rect x="8" y="1" width="16" height="2" fill="#111827" />
      {/* 몸통 */}
      <rect x="1" y="5" width="30" height="29" fill="#1d2738" />
      <rect x="1" y="5" width="2" height="29" fill="#2b3d66" />
      <rect x="29" y="5" width="2" height="29" fill="#111827" />
      <rect x="1" y="32" width="30" height="2" fill="#0b0f17" />
      {/* 앞 표 — 노란 테 안 농구공 */}
      <rect x="8" y="11" width="16" height="16" fill="#fbbf24" />
      <rect x="9" y="12" width="14" height="14" fill="#1d2738" />
      <rect x="12" y="14" width="8" height="10" fill="#ea7a1f" />
      <rect x="11" y="15" width="10" height="8" fill="#ea7a1f" />
      <rect x="11" y="18" width="10" height="1" fill="#3a1606" />
      <rect x="15" y="14" width="1" height="10" fill="#3a1606" />
      <rect x="13" y="15" width="1" height="1" fill="#f6a65a" />
    </svg>
  )
}

/** 스네이크 순서 도식 — 추첨이 다 끝난 뒤 무대 가운데에 크게(2026-12-13 운영진).
 *  1라운드는 왼쪽→오른쪽, 2라운드는 꺾여 오른쪽→왼쪽(같은 칸 = 같은 팀). */
function SnakeBoard({ order, names }: { order: string[]; names: Record<string, Team> }) {
  const n = order.length
  // 3라운드까지 보이고 그 뒤는 「⋮」로 줄인다(2026-12-13 운영진 — 지그재그가 한 번 더 꺾여야 스네이크로 읽힌다)
  const rows = [
    { label: '1라운드', pickOf: (col: number) => col + 1 },
    { label: '2라운드', pickOf: (col: number) => 2 * n - col },
    { label: '3라운드', pickOf: (col: number) => 2 * n + col + 1 },
  ]
  const lbl = 'text-[12px] sm:text-base lg:text-lg font-bold text-[#d1d5db] whitespace-nowrap pr-0.5'
  const turn = (side: 'right' | 'left', row: number) => (
    <svg aria-hidden viewBox="0 0 12 40" preserveAspectRatio="none" className="w-3 sm:w-4 h-full self-stretch"
      style={{ gridColumn: side === 'right' ? n + 3 : 2, gridRow: `${row} / span 2` }}>
      {side === 'right' ? (<>
        <path d="M1 10 H6 Q10 10 10 14 V26 Q10 30 6 30 H2" fill="none" stroke="#fcd34d" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d="M4.5 27.5 L1.5 30 L4.5 32.5" fill="none" stroke="#fcd34d" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </>) : (<>
        <path d="M11 10 H6 Q2 10 2 14 V26 Q2 30 6 30 H10" fill="none" stroke="#fcd34d" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d="M7.5 27.5 L10.5 30 L7.5 32.5" fill="none" stroke="#fcd34d" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </>)}
    </svg>
  )
  return (
    <div className="dls-pop absolute z-[41] top-[14%] left-1/2 -translate-x-1/2 w-[76%] sm:w-[80%] lg:w-[72%] rounded-2xl p-2 sm:p-3 lg:p-4 pointer-events-none"
      style={{ background: 'rgba(5,6,10,0.78)', border: '2px solid rgba(251,191,36,0.7)' }}>
      <p className="text-center text-sm sm:text-xl lg:text-2xl font-black text-[#fcd34d] whitespace-nowrap mb-1.5 sm:mb-2">스네이크 지명 순서</p>
      <div className="grid gap-x-1 sm:gap-x-1.5 gap-y-1 sm:gap-y-1.5 items-center"
        style={{ gridTemplateColumns: `auto auto repeat(${n}, minmax(0, 1fr)) auto` }}>
        {rows.map((r, ri) => (
          <Fragment key={r.label}>
            <p className={lbl} style={{ gridColumn: 1, gridRow: ri + 1 }}>{r.label}</p>
            {order.map((_, col) => {
              const pick = r.pickOf(col)
              return (
                <div key={pick} className="dls-pop rounded-lg px-1 py-0.5 sm:py-1 text-center leading-tight"
                  style={{ gridColumn: col + 3, gridRow: ri + 1, background: 'rgba(255,255,255,0.92)', color: '#111827',
                    boxShadow: pick === 1 ? 'inset 0 0 0 3px #fbbf24' : undefined, opacity: ri === 2 ? 0.8 : 1, animationDelay: `${(pick - 1) * 90}ms` }}>
                  <p className="text-[12px] sm:text-sm lg:text-base font-black whitespace-nowrap text-[#6b7280]">{pick}픽</p>
                  <p className="text-sm sm:text-xl lg:text-2xl whitespace-nowrap" style={{ fontFamily: DRAFT_TEAM_FONT }}>{names[order[col]]?.name ?? ''}</p>
                </div>
              )
            })}
          </Fragment>
        ))}
        {turn('right', 1)}
        {turn('left', 2)}
        {/* 그 뒤 라운드는 생략 — 흐려지는 점 세로줄 */}
        <p className={`${lbl} text-[#9ca3af]`} style={{ gridColumn: 1, gridRow: 4 }}>4라운드~</p>
        {order.map((_, col) => (
          <p key={col} aria-hidden className="text-center text-lg sm:text-2xl font-black leading-none text-[#fcd34d] opacity-60" style={{ gridColumn: col + 3, gridRow: 4 }}>⋮</p>
        ))}
      </div>
    </div>
  )
}
