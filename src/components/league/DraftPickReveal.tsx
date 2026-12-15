'use client'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'
import { strengthLineOf } from '@/lib/draft/strengthLine'
// 픽 이팩트 — 새 픽이 들어오면 전체화면으로 표시. 탭·Esc 로 닫거나 이름이 다 보인 뒤 5초.
// 폭죽 + 농구 카드 느낌 + 광채 + pulse 백라이트 + 스포트라이트 빔.
//
// 사용 패턴:
//   const [reveal, setReveal] = useState<PickRevealData | null>(null)
//   <DraftPickReveal data={reveal} onClose={() => setReveal(null)} />

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Trophy, Zap, User } from 'lucide-react'
import { teamInk, teamAccentOnDark, blendHex } from '@/lib/util/contrastColor'
import { Sprite, pingpong } from '@/components/league/draftShowArt'
// 타입만 가져온다(SWC 가 지운다) — 라우트 모듈이 클라이언트 번들에 섞이지 않는다.
import type { DraftPlayerBrief } from '@/app/api/leagues/[leagueId]/drafts/[draftId]/briefs/route'

export type { DraftPlayerBrief }

export interface PickRevealData {
  pickNumber: number
  roundNumber: number
  teamName: string
  teamColor: string
  playerName: string
  playerNumber: number | null
  playerPosition: string | null
  /** 선수 사진 — 없으면 팀 컬러 실루엣 카드로 폴백 */
  playerPhotoUrl?: string | null
  /** league_player_id — 드라마틱 공개에서 지난 분기 요약(briefs)을 찾는 키 */
  playerId?: string | null
  /** 남은 선수 자동 붙임 — 한 화면에 함께 보일 카드 전부(첫 장 포함, 2026-12-13 운영진) */
  group?: PickRevealData[]
  /** 팀 첫 픽(1라운드) 암전 연출에 세울 팀장 그림 이름(draftShowArt 의 leaderArt) · 팀장 이름 */
  leaderArt?: string | null
  leaderName?: string | null
}

type PhotoSize = 'md' | 'lg' | 'drama'
const PHOTO_BOX: Record<PhotoSize, string> = {
  md: 'w-36 h-36 sm:w-44 sm:h-44',
  lg: 'w-32 h-32 sm:w-60 sm:h-60',
  drama: 'w-28 h-28 sm:w-48 sm:h-48',
}

/**
 * 선수 사진 — 사진만 따로 뒤집던 연출(PickPhotoFlip)은 2026-12-06 운영진 결정으로 없앴다.
 * 이제 **카드 전체**가 뒤집힌다(아래 StandardPickReveal). 사진이 없으면 팀 컬러 실루엣.
 */
function PlayerPhoto({ photoUrl, playerName, teamColor, size = 'lg' }: {
  photoUrl: string | null | undefined
  playerName: string
  teamColor: string
  size?: PhotoSize
}) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={`pick-flip mx-auto ${PHOTO_BOX[size]} rounded-3xl overflow-hidden bg-neutral-900`}
      style={{ border: `4px solid ${teamColor}`, boxShadow: `0 0 60px ${teamColor}aa` }}>
      {photoUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt={`${playerName} 사진`} className="w-full h-full object-cover object-top" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2" style={{ background: `linear-gradient(160deg, ${teamColor}55, #111 80%)` }} role="img" aria-label={`${playerName} (사진 없음)`}>
          <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center" style={{ background: `${teamColor}33`, color: teamAccentOnDark(teamColor) }}>
            <User size={24} aria-hidden />
          </span>
        </div>
      )}
    </div>
  )
}

/**
 * 일반 공개 자동 닫기 — 이름이 다 보인 뒤(= 마운트 시점) 5초.
 *
 * 2026-09-18 리허설: 예전에는 내 차례면 1.2초로 줄였다. 그런데 다음 픽의 시계는 **연출이
 * 닫힌 뒤에야** 시작하도록 바뀌었으므로(포털의 start-clock) 축약할 이유가 사라졌고,
 * 정작 카드를 읽던 단장의 화면만 순식간에 사라졌다. 이제 두 연출 모두 같은 규칙이다 —
 * 탭(또는 Esc)으로 닫거나, 이름이 다 보인 뒤 5초에 자동으로 닫힌다.
 */
const DURATION_MS = 5000
/** 일반 공개 자동 닫기(2026-12-04 운영진) — 「그대로 보기」(멈춤) 단추는 2026-12-06 운영진 결정으로 뺐다 */
const AUTO_CLOSE_MS = 6000
const CONFETTI_PIECES = 220
/**
 * 카드 연출 순서(2026-12-06 운영진) — ① 카드가 위에서 떨어진다(뒷면 = 팀 이름 · 픽 번호)
 * ② 잠깐 머문다 ③ 카드 전체가 뒤집혀 선수 면이 나온다. 폭죽·자동 닫기 시계는 뒤집힌 뒤부터.
 */
// 2026-12-15 운영진 「끊기는 느낌」: 떨어짐을 짧은 거리·부드러운 감속으로 · 뒤집을 때 살짝 떠오름 · 폭죽은 다 뒤집힌 뒤 · 배경 흐림(무거움) 뺌 · 크기 맞춤 변화는 0.3초에 걸쳐
// ⚠ 아래 CSS(cardDrop 850ms · 뒤집기 900ms · 막대 6000ms 지연 2050ms)에 숫자를 직접 적었다 — styled-jsx 가 변수 시간을 「auto」로 바꿔 움직임이 안 돌았다. 바꾸면 둘 다 고친다.
const DROP_MS = 850
const HOLD_MS = 750
const FLIP_MS = 900
const FLIP_AT_MS = DROP_MS + HOLD_MS
/** 뒤집기가 절반쯤 지나 선수 면이 보이기 시작하는 때 */
const FACE_AT_MS = FLIP_AT_MS + FLIP_MS / 2
/**
 * 팀 첫 픽(1라운드) 암전 스포트라이트(2026-12-15 운영진 A안) — 무대가 꺼지고 북소리 속에 그 팀 팀장에게만 조명 →
 * 「FIRST PICK」 → 그다음 평소 카드. 이 시간만큼 카드·폭죽·자동 닫기가 뒤로 밀린다.
 * ⚠ 서버 start-clock 의 REVEAL_MS_ROUND1 · 화면의 목소리 지연(DraftPortalClient)도 이 숫자와 같이 고친다.
 */
export const FIRST_PICK_INTRO_MS = 3600
const prefersReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** 폭죽 1발 — 캔버스에 즉시 발사하고 정리 함수를 돌려준다. 일반 공개/드라마틱 공개가 함께 쓴다. */
function runConfetti(canvas: HTMLCanvasElement, teamColor: string, durationMs: number): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const W = canvas.width = window.innerWidth
  const H = canvas.height = window.innerHeight

  // 팀 컬러 기반 + 기본 무지개 — 농구 느낌 강조 (오렌지 메인)
  const colors = [teamColor, '#f59e0b', '#ffffff', '#fbbf24', '#fb923c', '#3b82f6', '#10b981']

  interface Piece { x: number; y: number; vx: number; vy: number; rot: number; vr: number; size: number; color: string; shape: 'rect' | 'circle' }
  const pieces: Piece[] = Array.from({ length: CONFETTI_PIECES }, () => ({
    x: W / 2 + (Math.random() - 0.5) * 300,
    y: H / 2 + (Math.random() - 0.5) * 100,
    vx: (Math.random() - 0.5) * 22,
    vy: -Math.random() * 22 - 6,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.6,
    size: 6 + Math.random() * 12,
    color: colors[Math.floor(Math.random() * colors.length)],
    shape: Math.random() > 0.4 ? 'rect' : 'circle',
  }))

  // 2차 폭죽 (0.6초 후) — 더 임팩트
  const secondBurstTimer = window.setTimeout(() => {
    for (let i = 0; i < CONFETTI_PIECES / 2; i++) {
      pieces.push({
        x: W * (0.2 + Math.random() * 0.6),
        y: H * 0.7,
        vx: (Math.random() - 0.5) * 18,
        vy: -Math.random() * 24 - 8,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.5,
        size: 4 + Math.random() * 10,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: Math.random() > 0.4 ? 'rect' : 'circle',
      })
    }
  }, 600)

  let raf: number | null = null
  const start = performance.now()
  function frame(t: number) {
    const elapsed = t - start
    ctx!.clearRect(0, 0, W, H)
    for (const p of pieces) {
      p.vy += 0.32
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vr
      ctx!.save()
      ctx!.translate(p.x, p.y)
      ctx!.rotate(p.rot)
      ctx!.fillStyle = p.color
      ctx!.globalAlpha = Math.max(0, 1 - elapsed / durationMs)
      if (p.shape === 'rect') ctx!.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6)
      else { ctx!.beginPath(); ctx!.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx!.fill() }
      ctx!.restore()
    }
    if (elapsed < durationMs) raf = requestAnimationFrame(frame)
    else ctx!.clearRect(0, 0, W, H)
  }
  raf = requestAnimationFrame(frame)
  return () => {
    clearTimeout(secondBurstTimer)
    if (raf) cancelAnimationFrame(raf)
  }
}

export default function DraftPickReveal({
  data,
  onClose,
  isMyTurn = false,
  brief = null,
  prevQuarterLabel = null,
  seasonLabel = null,
  pool = [],
  briefs = null,
}: {
  /** 참가자 전원 브리프 — 장점 한 줄의 출석 순위 */
  pool?: DraftPlayerBrief[]
  /** 선수 id → 브리프 — 카드 여러 장(자동 붙임)일 때 장마다 찾는다 */
  briefs?: Record<string, DraftPlayerBrief> | null
  data: PickRevealData | null
  onClose: () => void
  /** 이 픽 직후 화면 주인이 다음 차례인지 — 「지금 내 차례」 배지를 띄운다.
   *  연출 길이는 줄이지 않는다(축약하면 정작 읽던 단장 화면만 사라졌다, 2026-09-18 리허설). */
  isMyTurn?: boolean
  /** 읽어 줄 시즌 요약 (없으면 "시즌 기록 없음" 한 칸) */
  brief?: DraftPlayerBrief | null
  /** 직전 분기 라벨 — 소속 팀명 옆 보조 표기용(호환 유지) */
  prevQuarterLabel?: string | null
  /** 집계 범위 라벨 — 예 "2026 시즌". 기록 헤더에 그대로 쓴다 */
  seasonLabel?: string | null
}) {
  return <StandardPickReveal data={data} onClose={onClose} isMyTurn={isMyTurn} brief={brief} seasonLabel={seasonLabel} pool={pool} briefs={briefs} />
}

function StandardPickReveal({
  data,
  onClose,
  isMyTurn = false,
  brief = null,
  seasonLabel = null,
  pool = [],
  briefs = null,
}: {
  data: PickRevealData | null
  onClose: () => void
  isMyTurn?: boolean
  brief?: DraftPlayerBrief | null
  seasonLabel?: string | null
  pool?: DraftPlayerBrief[]
  briefs?: Record<string, DraftPlayerBrief> | null
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  // 카드가 화면보다 높으면 통째로 줄여 담는다(2026-12-13 운영진 「세로 스크롤 없게」) —
  // 미디어 쿼리 단계만으로는 장점 한 줄·기록 칸이 붙은 카드가 폰·노트북에서 넘쳤다.
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [fit, setFit] = useState<{ s: number; h: number }>({ s: 1, h: 0 })
  // onClose 는 부모가 인라인 화살표로 넘긴다 → 렌더마다 새 함수다. 이걸 effect deps 에 두면
  // 부모의 250ms 시계 tick 마다 effect 가 재실행되며 setTimeout 이 매번 새로 걸려
  // **자동 닫기가 영원히 오지 않았다**(2026-09-18 실측: 픽 공개가 전체화면으로 고정).
  // 최신 함수만 ref 로 들고, 타이머는 픽 번호가 바뀔 때만 다시 건다.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  const pickKey = data?.pickNumber ?? null
  // 팀 첫 픽 암전 연출 — 1라운드 한 장(자동 붙임 아님)만 · 동작 줄이기 기기는 건너뜀
  const isFirst = !!data && data.roundNumber === 1 && !data.group && !prefersReduced()
  const introMs = isFirst ? FIRST_PICK_INTRO_MS : 0
  const [introDoneKey, setIntroDoneKey] = useState<number | null>(null)
  useEffect(() => {
    if (pickKey == null || !introMs) return
    const t = window.setTimeout(() => setIntroDoneKey(pickKey), introMs)
    return () => window.clearTimeout(t)
  }, [pickKey, introMs])
  const inIntro = introMs > 0 && introDoneKey !== pickKey
  // 암전 중에 누르면 연출만 건너뛰고 카드로(닫히지 않는다)
  const skipIntro = () => setIntroDoneKey(pickKey)
  useLayoutEffect(() => {
    const ov = overlayRef.current, st = stageRef.current
    if (!ov || !st) return
    const run = () => {
      const cs = getComputedStyle(ov)
      let used = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
      for (const c of Array.from(ov.children)) {
        if (c === st.parentElement || !(c instanceof HTMLElement)) continue
        if (getComputedStyle(c).position === 'absolute') continue
        used += c.offsetHeight + parseFloat(getComputedStyle(c).marginBottom || '0')
      }
      const avail = ov.clientHeight - used - 4
      const h = st.offsetHeight
      const w = st.offsetWidth
      // 카드 여러 장이면 폭도 맞춘다(한 장은 폭이 늘 화면 안이다)
      const byW = w > 0 ? (ov.clientWidth - 8) / w : 1
      const sNext = h > 0 ? Math.min(1, byW, Math.max(0.4, avail / h)) : 1
      setFit(prev => (Math.abs(prev.s - sNext) < 0.005 && prev.h === h ? prev : { s: sNext, h }))
    }
    run()
    const ro = new ResizeObserver(run)
    ro.observe(st); ro.observe(ov)
    return () => ro.disconnect()
  }, [pickKey, data != null, inIntro])

  // 자동 닫기 — 이름은 마운트 즉시 보이므로 마운트에서 5초를 센다.
  // 카드가 열려 있는 중에 새 픽이 오면 pickKey 가 바뀌어 이 effect 가 다시 돌고,
  // 옛 타이머는 cleanup 으로 죽는다 → 새 카드가 자리를 갈아타며 5초를 새로 받는다.
  // 2026-12-03 운영진: 읽는 도중 사라졌다 → 자동 닫기를 뺐다.
  // 2026-12-04 운영진(점검 2단계): 닫는 사람이 없어 다음 픽 시계가 멈춰 있었다 → 6초 뒤 자동으로 닫되,
  //   아래 막대로 남은 시간을 보인다. 탭하면 바로 닫힌다.
  // 2026-12-06 운영진: 「그대로 보기」(자동 닫기 멈춤)는 뜻이 안 읽혀 뺐다 — 되살리지 말 것.
  // 2026-12-06 운영진: 카드가 떨어져 뒤집힌 뒤(선수 면이 보인 때)부터 6초를 센다.
  useEffect(() => {
    if (pickKey == null || inIntro) return
    const t = window.setTimeout(() => onCloseRef.current(), (prefersReduced() ? 0 : FACE_AT_MS) + AUTO_CLOSE_MS)
    return () => window.clearTimeout(t)
  }, [pickKey, inIntro])

  // 카드 뒤집기 — 픽마다 「떨어짐 → 머묾 → 뒤집힘」. 픽 번호로 기억해 새 픽이면 다시 뒷면부터.
  const [flippedKey, setFlippedKey] = useState<number | null>(null)
  useEffect(() => {
    if (pickKey == null || inIntro) return
    const t = window.setTimeout(() => setFlippedKey(pickKey), prefersReduced() ? 0 : FLIP_AT_MS)
    return () => window.clearTimeout(t)
  }, [pickKey, inIntro])
  const flipped = pickKey != null && flippedKey === pickKey

  // 어떤 오버레이든 Esc 로 닫힌다 — 탭이 먹히지 않는 상황(빔 노트북, 포인터 없는 기기)의 탈출구.
  useEffect(() => {
    if (pickKey == null) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickKey])

  // 폭죽 (캔버스) — data 변경 시 발사
  useEffect(() => {
    if (!data || inIntro) return
    const canvas = canvasRef.current
    if (!canvas) return
    // 폭죽은 선수 면이 보이는 순간에
    let stop: (() => void) | null = null
    const t = window.setTimeout(() => { stop = runConfetti(canvas, data.teamColor, DURATION_MS) }, prefersReduced() ? 0 : FLIP_AT_MS + FLIP_MS)
    return () => { window.clearTimeout(t); stop?.() }
  }, [data, inIntro])

  // brief 가 없으면 빈 배열 → 요약 카드를 통째로 렌더하지 않는다(기존 화면 그대로).
  // 장점 한 줄 — 모든 선수에게 하나는(2026-12-12 운영진) · 카드 가운데 크게
  // 큰 숫자 셋 = 참가 인원 중 순위가 가장 높은 셋(스틸·블록형 선수도 강점이 보이게, 2026-12-03 운영진)
  // 카드 여러 장(남은 선수 자동 붙임)이면 한 화면에 나란히(가로 화면) · 위아래로(세로 화면) 함께(2026-12-13 운영진)
  const cards = useMemo(() => {
    if (!data) return []
    const list = data.group && data.group.length > 0 ? data.group : [data]
    return list.map(c => {
      const b = list.length === 1 ? brief : (c.playerId ? briefs?.[c.playerId] ?? null : null)
      return { c, brief: b, strength: strengthLineOf(b, pool), topBoxes: buildStatBoxes(b).filter(x => x.key !== 'prev') }
    })
  }, [data, brief, briefs, pool])
  const multi = cards.length > 1

  if (!data) return null

  // 팀 컬러를 배경으로 쓰는 자리(알약)와 글자색으로 쓰는 자리(등번호·포지션)는 규칙이 다르다.
  const ink = teamInk(data.teamColor)
  const accent = teamAccentOnDark(data.teamColor)
  // 포지션 칩은 배경이 팀 컬러 20% 틴트라 검정 기준 액센트가 그대로는 미달한다
  const chipAccent = teamAccentOnDark(data.teamColor, blendHex(data.teamColor, '#0a0a0f', 0.2))

  return (
    // 세로 가운데 정렬이 아니라 **위에서 자란다**. 가운데 정렬은 카드가 화면보다 높아지는 순간
    // 머리와 꼬리를 동시에 잘라 먹었다(2026-09-19 실측 1506×775: top −79 · bottom 926).
    // 위 기준이면 잘리는 건 언제나 꼬리 쪽이고, 오너가 요청한 "화면 맨 위"와도 같다.
    // 넘치면 스크롤 대신 카드를 통째로 줄인다(2026-12-13 운영진 · fit) — 그래서 overflow 는 hidden.
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-start bg-[#000000]/90 cursor-pointer overflow-hidden"
      onClick={inIntro ? skipIntro : onClose}
      role="button"
      tabIndex={0}
      aria-label="탭하여 닫기"
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClose() } }}
      style={{
        animation: 'pickFadeIn 0.35s ease-out',
        background: inIntro ? '#000000' : undefined,
        transition: 'background-color 400ms ease-out',
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* 스포트라이트 회전 빔 — overflow-hidden 필수. 안쪽 빔이 300vmax × 60vh 라
          오버레이가 스크롤 가능해진 뒤로는 이 장식 하나가 152px 짜리 스크롤바를 만들었다
          (2026-09-19 실측 1506×775). 잘라 두면 스크롤 영역에 기여하지 않는다. */}
      {inIntro && <FirstPickIntro data={data} />}
      {!inIntro && <>
      <div className="absolute inset-0 pointer-events-none opacity-40 overflow-hidden">
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300vmax] h-[60vh]"
          style={{
            background: `conic-gradient(from 0deg, transparent 0deg, ${data.teamColor}55 30deg, transparent 60deg, transparent 180deg, ${data.teamColor}55 210deg, transparent 240deg)`,
            animation: 'spotlightRotate 3s linear infinite',
            transformOrigin: 'center',
          }}
        />
      </div>

      {/* 백라이트 펄스 */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(ellipse at center, ${data.teamColor}33, transparent 65%)`,
          animation: 'pulseBg 1.8s ease-in-out infinite',
        }}
      />

      {/* 폭죽 캔버스 */}
      <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none" style={{ zIndex: 1 }} />

      {/* 내 차례 배지 — 픽 공개가 덮고 있는 동안에도 "지금 내 시계가 돈다"를 즉시 알린다.
          absolute 로 띄우고 오버레이에 4rem 패딩을 주던 방식을 버렸다: 배지 실제 높이와 무관한
          고정 4rem 이 카드를 그만큼 아래로 밀어 잘림의 큰 몫이었다. 이제 흐름 안에 두고
          제 높이만큼만 차지한다(좁은 화면에서 두 줄, sm 이상 한 줄). */}
      {isMyTurn && (
        <div
          className="pr-badge shrink-0 z-10 mb-2 max-w-[92vw] px-4 py-1.5 rounded-2xl bg-emerald-500 text-[#000000] shadow-2xl text-center"
          role="status"
        >
          <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0 leading-tight">
            <span className="inline-flex items-center gap-1.5 text-base sm:text-lg font-black">
              <Zap size={20} aria-hidden /> 지금 내 차례
            </span>
            <span className="text-sm font-bold break-keep">탭하면 닫고 선수 선택으로</span>
          </span>
        </div>
      )}

      {/* 메인 카드 — 카드 전체가 위에서 떨어진 뒤 뒤집힌다(2026-12-06 운영진).
          뒷면(먼저 보임) = 팀 이름 · 픽 번호 / 앞면(뒤집힌 뒤) = 선수 카드. */}
      {multi && (
        <p className="relative z-[2] shrink-0 mb-2 px-4 text-center text-lg sm:text-2xl font-black text-[#f5c95c] break-keep" style={{ fontFamily: DRAFT_TEAM_FONT }}>
          {cards.every(x => x.c.teamName === data.teamName) ? `${data.teamName} · ` : ''}마지막 지명 {cards.length}명
        </p>
      )}
      <div className={`relative shrink-0 ${multi ? 'w-max' : 'w-[94vw] max-w-3xl'}`} style={{ zIndex: 2, transform: `scale(${fit.s})`, transformOrigin: 'top center', marginBottom: fit.s < 1 ? -(1 - fit.s) * fit.h : 0, transition: 'transform 300ms ease-out, margin-bottom 300ms ease-out' }}>
      <div ref={stageRef} className={multi ? 'flex flex-col landscape:flex-row items-start gap-6' : 'w-full'}>
      {cards.map(({ c: data, brief, strength, topBoxes }, ci) => (
      <div key={`${pickKey ?? 0}-${ci}`} className="pr-stage relative" style={multi ? { width: 'min(94vw, 48rem)', animationDelay: `${ci * 250}ms` } : { width: '100%' }}>
      <div className={`pr-flip-inner relative ${flipped ? 'is-flipped' : ''}`} style={multi ? { animationDelay: `${ci * 350}ms` } : undefined}>
        <div
          className="pr-face pr-cover absolute inset-0 rounded-3xl overflow-hidden flex flex-col items-center justify-center gap-2 sm:gap-3 text-center px-4"
          style={{
            background: `linear-gradient(160deg, ${ink.bg}, ${blendHex(ink.bg, '#000000', 0.35)})`,
            border: `4px solid ${ink.border}`,
            boxShadow: `0 0 80px ${data.teamColor}88`,
            color: ink.fg,
          }}
          aria-hidden={flipped}
        >
          <div className="absolute inset-3 sm:inset-5 rounded-2xl pointer-events-none" style={{ border: `2px solid ${ink.fg}33` }} />
          <div className="absolute inset-0 pointer-events-none opacity-[0.08]"
            style={{ background: `repeating-linear-gradient(45deg, transparent, transparent 20px, ${ink.fg} 20px, ${ink.fg} 21px)` }} />
          <p className="relative text-sm sm:text-lg font-black tracking-[0.3em] pl-[0.3em] opacity-80 whitespace-nowrap">ROUND {data.roundNumber}</p>
          <p className="relative text-lg sm:text-2xl font-black tracking-[0.25em] pl-[0.25em] opacity-90 whitespace-nowrap">PICK</p>
          <p className="relative text-[7rem] sm:text-[11rem] font-black leading-[0.85] tabular-nums whitespace-nowrap" style={{ fontFamily: 'var(--font-bebas, sans-serif)' }}>#{data.pickNumber}</p>
          <p className="relative mt-2 text-3xl sm:text-5xl break-keep" style={{ fontFamily: DRAFT_TEAM_FONT }}>{data.teamName}</p>
        </div>
      <div
        className="pr-face pr-front pick-reveal-card relative rounded-3xl p-6 sm:p-12 shadow-2xl text-center overflow-hidden"
        style={{
          border: `4px solid ${data.teamColor}`,
          background: `linear-gradient(135deg, ${data.teamColor}33, ${data.teamColor}0a, #050505 70%)`,
          boxShadow: `0 0 80px ${data.teamColor}88, 0 0 30px ${data.teamColor}cc inset`,
        }}
        aria-hidden={!flipped}
      >
        {/* 코트 라인 배경 패턴 */}
        <div className="absolute inset-0 pointer-events-none opacity-[0.06]"
          style={{ background: 'repeating-linear-gradient(45deg, transparent, transparent 20px, #fff 20px, #fff 21px)' }} />

        {/* 글로우 효과 */}
        <div
          className="absolute -inset-20 opacity-50 blur-3xl -z-10"
          style={{ background: `radial-gradient(circle at center, ${data.teamColor}, transparent 60%)` }}
        />

        {/* 라운드 + 픽 번호 */}
        <div className="pr-head mb-3 flex items-center justify-center gap-3 flex-wrap">
          <div className="text-xs sm:text-sm font-bold text-[#e5e7eb]">
            Round {data.roundNumber}
          </div>
          <div className="h-3 w-px bg-[#374151]" />
          <div
            className="inline-flex items-center gap-1.5 text-sm sm:text-base font-black px-4 py-1.5 rounded-full shadow-lg"
            style={{ background: ink.bg, color: ink.fg, border: `1px solid ${ink.border}`, boxShadow: `0 0 20px ${data.teamColor}` }}
          >
            <Trophy size={14} aria-hidden /> Pick #{data.pickNumber}
          </div>
        </div>

        {/* WITH THE PICK 문구 */}
        <p className="pr-flavor text-xs sm:text-sm font-bold text-amber-300/90 mb-2">
          ─── With The {ordinal(data.pickNumber)} Pick ───
        </p>

        {/* 팀명 + 'SELECTS' */}
        <div className="pr-team mb-3 sm:mb-5">
          <div className="flex items-center justify-center gap-3">
            <div className="w-3 h-3 rounded-full shadow-lg" style={{ background: data.teamColor, boxShadow: `0 0 12px ${data.teamColor}` }} />
            <p className="pr-teamname text-2xl sm:text-4xl text-[#ffffff]" style={{ fontFamily: DRAFT_TEAM_FONT }}>{data.teamName}</p>
            <div className="w-3 h-3 rounded-full shadow-lg" style={{ background: data.teamColor, boxShadow: `0 0 12px ${data.teamColor}` }} />
          </div>
          <p className="text-xs sm:text-base font-black text-[#e5e7eb] mt-1.5">SELECTS</p>
        </div>

        {/* 메인 — 사진 카드 플립 + 이름 + 포지션 */}
        <div className="pr-main space-y-2 sm:space-y-3">
          <div className="pick-reveal-number">
            <PlayerPhoto photoUrl={data.playerPhotoUrl} playerName={data.playerName} teamColor={data.teamColor} />
          </div>
          {data.playerNumber != null && (
            <p className="pr-num text-2xl sm:text-4xl font-black tabular-nums leading-none" style={{ color: accent, fontFamily: 'var(--font-bebas, sans-serif)' }}>
              #{data.playerNumber}
            </p>
          )}
          <p
            className="pr-name text-3xl sm:text-6xl font-black text-[#ffffff] tracking-tight drop-shadow-lg"
            style={{
              fontFamily: 'var(--font-barlow-condensed, sans-serif)',
              textShadow: '0 4px 30px rgba(0,0,0,0.8)',
            }}
          >
            {data.playerName.toUpperCase()}
          </p>
          {brief && (
            <p className="flex justify-center">
              <span className="text-xs sm:text-sm font-black px-2.5 py-0.5 rounded-full whitespace-nowrap" style={{ background: '#27272a', color: '#f4f4f5' }}>
                직전 분기 {brief.prev_pick ? `${brief.prev_pick.pick}순위` : brief.prev_team_name ?? 'NEW'}
              </span>
            </p>
          )}
          {data.playerPosition && (
            <div className="flex items-center justify-center gap-2 mt-2">
              <div className="h-px w-8 bg-[#374151]" />
              {data.playerPosition.split(',').map(s => s.trim()).filter(Boolean).map((pos, i) => (
                <span
                  key={i}
                  className="text-sm sm:text-lg font-black px-3 py-1 rounded-md"
                  style={{
                    background: `${data.teamColor}33`,
                    color: chipAccent,
                    border: `1.5px solid ${data.teamColor}66`,
                  }}
                >
                  {pos}
                </span>
              ))}
              <div className="h-px w-8 bg-[#374151]" />
            </div>
          )}
        </div>

        {strength && (
          <div className="pr-strength mt-3 sm:mt-5 text-center break-keep">
            <p className="text-3xl sm:text-6xl leading-tight" style={{ color: '#f5c95c', fontFamily: DRAFT_TEAM_FONT, textShadow: '0 4px 24px rgba(0,0,0,0.7)' }}>{strength.headline}</p>
            <p className="mt-1 sm:mt-2 text-base sm:text-2xl font-black text-[#ffffff]">{strength.detail}</p>
          </div>
        )}

        {/* 시즌 요약(2026-12-03 운영진 추천안) — 강점 한 줄 + 득점·리바·어시 큰 숫자 셋 */}
        {brief && (
          <div className="pr-stats mt-4 sm:mt-5 rounded-2xl border px-3 py-3"
            style={{ background: '#111114', borderColor: `${data.teamColor}55` }}>
            <p className="text-xs sm:text-sm font-bold text-[#e4e4e7] break-keep">
              {seasonLabel ?? '시즌'} 기록{brief.rank_total ? <span className="whitespace-nowrap"> · 순위는 참가 {brief.rank_total}명 중</span> : null}
            </p>
            {brief.gp ? (
              <>
                <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, topBoxes.length)}, minmax(0, 1fr))` }}>
                  {topBoxes.map(b => (
                    <div key={b.key} className="flex flex-col items-center">
                      <span className="text-3xl sm:text-5xl font-black tabular-nums text-[#ffffff] leading-none whitespace-nowrap" style={{ fontFamily: 'var(--font-bebas, sans-serif)' }}>{b.value}</span>
                      <span className="mt-1 text-xs sm:text-sm font-bold text-[#d4d4d8] whitespace-nowrap">{b.label}</span>
                      {b.rank != null && <span className="text-[12px] font-bold text-[#a1a1aa] whitespace-nowrap">{b.rank}위</span>}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-1 text-sm text-[#d4d4d8]">시즌 기록 없음</p>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-2">
          <div aria-hidden className="h-1 w-40 overflow-hidden rounded-full bg-[#ffffff33]">
            <div key={pickKey ?? 0} className="pr-countdown h-full rounded-full bg-[#ffffff]" />
          </div>
          <p className="text-sm text-[#e5e7eb] whitespace-nowrap">탭하여 닫기</p>
        </div>
      </div>
      </div>
      </div>
      ))}
      </div>
      </div>
      </>}

      <style jsx>{`
        .pr-countdown { width: 100%; animation: prCountdown 6000ms linear 2050ms both; }
        .pr-stage { perspective: 1800px; animation: cardDrop 850ms cubic-bezier(0.16, 1, 0.3, 1) both; will-change: transform, opacity; }
        .pr-flip-inner { transform-style: preserve-3d; will-change: transform; }
        .pr-flip-inner.is-flipped { transform: rotateY(180deg); animation: prFlip 900ms cubic-bezier(0.65, 0, 0.35, 1) both; }
        @keyframes prFlip {
          0% { transform: rotateY(0deg) scale(1); }
          50% { transform: rotateY(90deg) scale(1.06); }
          100% { transform: rotateY(180deg) scale(1); }
        }
        .pr-face { backface-visibility: hidden; -webkit-backface-visibility: hidden; }
        .pr-cover { z-index: 1; }
        .pr-front { transform: rotateY(180deg); }
        @keyframes cardDrop {
          0% { transform: translateY(-38vh) rotate(-3deg) scale(0.92); opacity: 0; }
          35% { opacity: 1; }
          100% { transform: translateY(0) rotate(0deg) scale(1); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .pr-stage { animation: none; }
          .pr-flip-inner, .pr-flip-inner.is-flipped { animation: none; }
          .pr-countdown { animation-delay: 0ms; }
        }
        @keyframes prCountdown { from { width: 100%; } to { width: 0%; } }
        @media (prefers-reduced-motion: reduce) { .pr-countdown { animation: none; width: 50%; } }
        @keyframes pickFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes pickPop {
          0% { transform: scale(0.5) rotate(-3deg); opacity: 0; }
          50% { transform: scale(1.08) rotate(1deg); opacity: 1; }
          80% { transform: scale(0.98) rotate(0deg); }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
        @keyframes numberPop {
          0% { transform: scale(0.3) translateY(40px); opacity: 0; }
          60% { transform: scale(1.15) translateY(-8px); opacity: 1; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes nameSlide {
          0% { transform: translateY(30px); opacity: 0; letter-spacing: -0.1em; }
          100% { transform: translateY(0); opacity: 1; letter-spacing: -0.01em; }
        }
        @keyframes spotlightRotate {
          from { transform: translate(-50%, -50%) rotate(0deg); }
          to { transform: translate(-50%, -50%) rotate(360deg); }
        }
        @keyframes pulseBg {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 0.8; }
        }
        /* ── 낮은 화면 두 단계 ────────────────────────────────────────────────
           왜 단계가 필요한가(2026-09-19 실측): 기록 8칸이 붙은 뒤 이 카드는 1006px 이다.
           노트북·프로젝터는 대부분 720~900px 이라 1920×1080 을 뺀 전 viewport 에서 잘렸다.
           넘치면 스크롤시키는 대신 **줄여서 담는다** — 연출은 한 화면에 다 보여야 의미가 있다.
           줄이는 순서는 장식 → 여백 → 사진 → 글자. 본문 최소 14px 은 어느 단계에서도 안 넘는다. */
        @media (max-height: 1100px) {
          .pick-reveal-card { padding: 1.5rem 1.75rem; }
          .pick-reveal-card :global(.pick-flip) { width: min(11rem, 24vh); height: min(11rem, 24vh); }
          .pr-head { margin-bottom: 0.5rem; }
          .pr-team { margin-bottom: 0.5rem; }
          .pr-teamname { font-size: 1.5rem; line-height: 1.2; }
          .pr-name { font-size: 2.75rem; line-height: 1; }
          .pr-num { font-size: 1.75rem; }
          .pr-stats { margin-top: 0.75rem; padding-top: 0.5rem; padding-bottom: 0.5rem; }
          .pr-hint { margin-top: 0.75rem; }
          .pr-strength { margin-top: 0.5rem; }
          .pr-strength p:first-child { font-size: 2.5rem; }
          .pr-strength p + p { font-size: 1.25rem; margin-top: 0.125rem; }
        }
        @media (max-height: 860px) {
          .pick-reveal-card { padding: 1rem 1.25rem; }
          .pick-reveal-card :global(.pick-flip) { width: min(9rem, 22vh); height: min(9rem, 22vh); }
          /* 장식 한 줄 — 높이가 없을 때 가장 먼저 포기한다(정보가 아니다) */
          .pr-flavor { display: none; }
          .pr-teamname { font-size: 1.25rem; }
          .pr-name { font-size: 2.25rem; }
          .pr-num { font-size: 1.5rem; }
          .pr-stats { margin-top: 0.5rem; }
          .pr-hint { margin-top: 0.5rem; }
          .pr-strength p:first-child { font-size: 2.125rem; line-height: 1.1; }
          .pr-strength p + p { font-size: 1.125rem; }
        }
        /* 1280×720 · 360×740 — 위 단계로도 각각 13px · 27px 이 모자랐다(실측). */
        @media (max-height: 800px) {
          .pick-reveal-card { padding: 0.75rem 1.25rem; }
          .pick-reveal-card :global(.pick-flip) { width: min(8rem, 20vh); height: min(8rem, 20vh); }
          .pr-main { display: flex; flex-direction: column; gap: 0.25rem; }
          .pr-main > :global(*) { margin-top: 0 !important; }
          .pr-team { margin-bottom: 0.25rem; }
          .pr-stats { margin-top: 0.375rem; padding-top: 0.375rem; padding-bottom: 0.375rem; }
          .pr-stats :global(.stat-box) { padding-top: 0.125rem; padding-bottom: 0.125rem; }
          .pr-hint { margin-top: 0.375rem; }
          .pr-strength { margin-top: 0.25rem; }
          .pr-strength p:first-child { font-size: 1.875rem; }
          .pr-strength p + p { font-size: 1rem; }
        }
        /* 가로 모드 폰 — 카드가 화면 높이를 넘지 않게(2026-09-16 실측) */
        @media (orientation: landscape) and (max-height: 500px) {
          .pick-reveal-card { padding: 0.75rem 1.25rem; }
          .pick-reveal-card :global(.pick-flip) { width: min(7rem, 30vh); height: min(7rem, 30vh); }
          .pr-name { font-size: 1.75rem; }
        }
        @media (prefers-reduced-motion: reduce) {
          .pick-reveal-card { animation: none !important; }
          .pick-reveal-number { animation: none !important; }
        }
      `}</style>
    </div>
  )
}

// ── 팀 첫 픽 암전 스포트라이트(2026-12-15 운영진 A안) ─────────────────────────────
// 0.0초 암전 → 0.5초 위에서 조명 한 줄기가 그 팀 팀장에게 떨어짐 · 팀 이름 → 1.9초 「FIRST PICK」 쾅
// → 3.6초 평소 카드. 소리(북소리)·목소리 지연은 DraftPortalClient 가 맡는다.
function FirstPickIntro({ data }: { data: PickRevealData }) {
  const [t, setT] = useState(0)
  useEffect(() => {
    const t0 = performance.now()
    const id = window.setInterval(() => setT(performance.now() - t0), 80)
    return () => window.clearInterval(id)
  }, [])
  return (
    <div className="absolute inset-0 overflow-hidden flex flex-col items-center justify-center px-4" aria-live="polite">
      {/* 조명 줄기 — 화면 위에서 팀장 쪽으로 퍼지는 빛 */}
      <div aria-hidden className="fp-beam absolute left-1/2 -translate-x-1/2 top-0 h-full w-[min(92vw,40rem)] pointer-events-none"
        style={{ clipPath: 'polygon(44% 0, 56% 0, 100% 100%, 0 100%)', background: 'linear-gradient(to bottom, rgba(255,236,190,0.55), rgba(255,236,190,0.12) 75%, rgba(255,236,190,0.02))' }} />
      {/* 바닥 빛 동그라미 */}
      <div aria-hidden className="fp-beam absolute left-1/2 -translate-x-1/2 bottom-[4%] w-[min(80vw,34rem)] h-[9vh] rounded-[50%] pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at center, rgba(255,236,190,0.45), transparent 70%)' }} />
      <div className="relative z-[1] flex flex-col items-center text-center">
        <p className="fp-team text-[#f6ecd8] text-sm sm:text-lg font-black tracking-[0.3em] pl-[0.3em] whitespace-nowrap">ROUND 1</p>
        <p className="fp-team mt-1 text-4xl sm:text-6xl whitespace-nowrap" style={{ fontFamily: DRAFT_TEAM_FONT, color: '#ffd23f' }}>{data.teamName}</p>
        <p className="fp-slam mt-2 text-6xl sm:text-8xl font-black leading-none whitespace-nowrap text-[#ffffff]"
          style={{ fontFamily: 'var(--font-bebas, sans-serif)', textShadow: '0 0 30px rgba(255,210,63,0.8)' }}>FIRST PICK</p>
      </div>
      <div className="fp-leader relative z-[1] mt-[3vh] w-[min(60vw,38vh)] aspect-square">
        {data.leaderArt && <Sprite src={data.leaderArt} pick={n => pingpong(Math.floor(t / 85), 0, n - 1)} />}
      </div>
      {data.leaderName && (
        <p className="fp-team relative z-[1] -mt-1 px-3 py-1 rounded-md bg-[#1d2738] text-[#ffd23f] text-sm sm:text-base font-black whitespace-nowrap">팀장 {data.leaderName}</p>
      )}
      <p className="fp-team relative z-[1] mt-3 text-xs sm:text-sm text-[#a1a1aa] whitespace-nowrap">누르면 바로 공개</p>
      <style jsx>{`
        .fp-beam { animation: fpBeam 700ms ease-out 450ms both; transform-origin: top center; }
        .fp-leader { animation: fpLeader 600ms ease-out 500ms both; }
        .fp-team { animation: fpFade 600ms ease-out 900ms both; }
        .fp-slam { animation: fpSlam 450ms cubic-bezier(0.2, 1.4, 0.4, 1) 1900ms both; }
        @keyframes fpBeam {
          0% { opacity: 0; } 30% { opacity: 1; } 45% { opacity: 0.35; } 60% { opacity: 1; } 100% { opacity: 1; }
        }
        @keyframes fpLeader { from { opacity: 0; filter: brightness(0.2); } to { opacity: 1; filter: brightness(1); } }
        @keyframes fpFade { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        @keyframes fpSlam {
          0% { opacity: 0; transform: scale(2.6); }
          70% { opacity: 1; transform: scale(0.94); }
          100% { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>
  )
}

// ── 시즌 기록 박스 ──────────────────────────────────────────────────────────
// 문장 세 줄이 아니라 숫자 박스로 바꾼 이유(2026-09-16 리허설): 현장에서 소리내어 읽는
// 사람이 "평균 12.4점 · 5.1리바운드 · 4.2어시스트" 한 줄을 끝까지 읽기 전에 다음 줄이 떠서
// 어느 숫자를 말하는지 따라가지 못했다. 한 번에 한 칸만 나오면 읽을 대상이 하나로 고정된다.

interface StatBox {
  key: string
  label: string
  value: string
  /** 전체 순위(1-based). null 이면 순위 알약을 렌더하지 않는다(자격 미달·참석율 칸) */
  rank: number | null
  /** 순위 대신 붙는 보조 줄(참석율의 "18 / 25 라운드"). rank 와 같은 자리를 쓴다 */
  sub?: string
  /** compact(요약 카드 8칸) 전용 축약형 — 한 칸이 ~69px 이라 원문이 칸을 넘는다 */
  subShort?: string
}

/**
 * 공개할 기록 칸 — 참석율 → 득점 → 리바운드 → 어시스트 → 스틸 → 블록 → 야투% → 3점%,
 * 항상 이 여덟 칸. 값이 0 인 칸도 뺄 수 없다: 여덟 칸이 4×2(sm 이상)·2×4(모바일) 격자로
 * 고정이라 한 칸만 빠져도 격자가 어긋나고, 단계 연출의 칸 수가 선수마다 달라진다.
 * 기록이 아예 없으면 빈 배열(호출부가 "시즌 기록 없음" 한 칸을 그린다).
 */
function buildStatBoxes(brief: DraftPlayerBrief | null | undefined): StatBox[] {
  // 2026-12-03 운영진: 숫자가 많아 읽기 힘들다 → 강점 세 개 + 직전 분기 지명만(포지션은 이름 아래에 이미 있다)
  if (!brief) return []
  const prev: StatBox = {
    key: 'prev',
    label: '직전 분기',
    value: brief.prev_pick ? `${brief.prev_pick.pick}순위` : brief.prev_team_name ?? 'NEW',
    rank: null,
  }
  if (!brief.gp) return [prev]
  const rank = brief.rank ?? {
    ppg: null, rpg: null, apg: null, spg: null, bpg: null, fg_pct: null, fg3_pct: null,
  }
  const all: StatBox[] = [
    { key: 'ppg', label: '득점', value: brief.ppg.toFixed(1), rank: rank.ppg },
    { key: 'rpg', label: '리바운드', value: brief.rpg.toFixed(1), rank: rank.rpg },
    { key: 'apg', label: '어시스트', value: brief.apg.toFixed(1), rank: rank.apg },
    { key: 'spg', label: '스틸', value: brief.spg.toFixed(1), rank: rank.spg },
    { key: 'bpg', label: '블록', value: brief.bpg.toFixed(1), rank: rank.bpg },
    // 야투율은 brief 가 이미 %(소수 1자리)로 준다 — 여기서 다시 100 을 곱하지 않는다.
    { key: 'fg', label: '야투율', value: `${(brief.fg_pct ?? 0).toFixed(1)}%`, rank: rank.fg_pct },
    { key: 'fg3', label: '3점율', value: `${(brief.fg3_pct ?? 0).toFixed(1)}%`, rank: rank.fg3_pct },
  ]
  // 강점 = 참가 인원 중 순위가 가장 높은 셋(순위가 없으면 득점·리바·어시)
  // 값이 0 인 칸은 강점이 아니다 — 0 끼리 공동 순위가 붙어 「블록 0.0 · 17위」가 나왔다(2026-12-13 운영진)
  const nonZero = all.filter(b => parseFloat(b.value) > 0)
  const ranked = nonZero.filter(b => b.rank != null).sort((a, b) => (a.rank as number) - (b.rank as number))
  const top = (ranked.length >= 3 ? ranked : [...ranked, ...nonZero.filter(b => b.rank == null)]).slice(0, 3)
  return [...top, prev]
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0])
}
