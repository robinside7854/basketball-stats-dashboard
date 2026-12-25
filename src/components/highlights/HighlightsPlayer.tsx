'use client'
// HighlightsPlayer — YouTube IFrame API 기반 자동 연속재생 플레이어
// 자동재생 구현: setInterval (500ms) 로 currentTime 감시 → clip_end 도달 시 advance
//   + onStateChange 로 ENDED 감지 (예외 상황 백업)
// 다음 클립이 다른 video_id 면 loadVideoById, 같으면 seekTo — 로딩 최소화
//
// Props:
//   clips: 재생할 클립 목록 (부모가 필터 적용 후 전달)
//   startIdx: 초기 재생 인덱스 (URL clip=)
//   onIndexChange: 부모에서 현재 인덱스 추적 (플레이리스트 강조 + URL 반영)
//   (2026-07-15) 자동재생(autoAdvance) 기능 제거 — 사용자 요구
//     · 클립 종료 시 다음 클립으로 자동 이동하지 않음
//     · 다음 이동은 SkipForward 버튼 or 플레이리스트 클릭
//   (2026-10-13) 「전체화면 연속 재생」(몰입 모드) — 리그 하이라이트 피드만 연다(ref 의 open()).
//     · 같은 iframe 을 CSS 로 화면에 꽉 채운다 — 새 플레이어를 띄우거나 DOM 을 옮기면 iframe 이
//       다시 로드돼 재생이 끊기고, iPhone 은 사용자 탭 없이 다시 재생을 못 한다.
//     · 몰입 모드에서만 clip_end 도달 시 다음 클립으로 넘어간다(위 7/15 결정은 일반 화면에 그대로).
//     · Fullscreen API(+ Android 가로 고정)는 되는 기기에서만 — iPhone 은 요소 전체화면이 없어
//       오버레이가 화면을 채우고 「가로로 돌리면」 안내를 한 번 띄운다.
//   (2026-10-14) `immersiveOnly` — 박스스코어 「하이라이트 보기」처럼 화면에 재생기를 두지 않고
//     버튼 한 번으로 바로 몰입 모드를 여는 곳 전용. 평소엔 화면 밖에 숨어(inert) 영상만 미리 준비하고,
//     열리기 전에는 재생·키보드 조작을 하지 않는다. 안 넘기면 종전 그대로(파란날개 포함).
//   (2026-10-26) 포스터 먼저(facade) — 몰입 전용이 아닌 재생기는 처음에 YouTube 를 부르지 않고
//     썸네일 + ▶ 만 그린다. 누르는 순간(사용자 제스처) 재생기를 만들어 그 클립 위치에서 튼다.
//     iPhone Safari 는 제스처 없는 playVideo() 를 무시해 화면이 열리자마자 만든 재생기가 검은 상자로
//     남았다. 한 번 살아난 뒤에는 클립을 바꾸면 종전처럼 바로 시크·재생한다. 파란날개·팝업도 같다.
//     iframe_api 는 포스터에 손가락·마우스가 닿는 순간 미리 받아 둔다(누른 뒤 대기 줄이기).
//   (2026-10-26) 클립 끝에서 한 번 멈춤 — 일반 화면에서 clip_end 를 「자연스럽게 지나는 순간」 한 번만
//     pauseVideo() 하고 「다음 클립 ▶」 를 띄운다. 7/16 에 걷어낸 감시는 끝 지점 뒤에서 500ms 마다
//     계속 멈춰서 다시 재생이 안 되던 것이었다 — 여기서는 클립당 한 번뿐이라 ▶ 를 누르면 그대로 이어진다.
//     자동으로 다음 클립으로 넘어가지는 않는다(7/15 결정 유지). ±5초 등으로 끝 지점을 건너뛰면 멈추지 않는다.
//   (2026-11-05) `autoAdvance` — 게임 로그 플레이 뷰어의 「자동 넘김」 스위치 전용(기본 false = 위 동작 그대로).
//     켜져 있으면 위 「한 번 멈춤」 자리에서 멈추는 대신 다음 클립으로 넘어간다. 같은 감시라 끝 지점을
//     재생으로 자연스럽게 지날 때 클립당 한 번뿐 — 중간에 ▶ 를 눌러도 다시 멈추거나 튕기지 않는다(7/15 문제 없음).
import type { ShortformMarks } from './ShortformMarkButton'
import { whenYouTubeReady, preloadYouTubeIframeApi } from '@/lib/youtube/iframeApi'
import { useEffect, useRef, useCallback, useImperativeHandle, useState, type Ref } from 'react'
import { track } from '@vercel/analytics'
import { preconnect } from 'react-dom'
import { Play, Pause, SkipBack, SkipForward, RotateCcw, VolumeX } from 'lucide-react'
import ImmersiveControls from './ImmersiveControls'
import SpeedPicker from './SpeedPicker'
import ScoreBug from './ScoreBug'
import PlayerName from '@/components/league/ui/PlayerName'
import { extractYouTubeId, formatTimestamp, seekBy } from '@/lib/youtube/utils'
import { SHOT_TYPE_LABEL } from '@/lib/highlights/clip'
import type { HighlightClip } from '@/lib/highlights/types'

declare global {
  interface Window {
    YT: typeof YT
    onYouTubeIframeAPIReady: () => void
  }
}

interface Props {
  clips: HighlightClip[]
  currentIdx: number
  onIndexChange: (idx: number) => void
  // 코치 핀처럼 선수/슛유형이 없는 클립용 — 하단 캡션을 통째로 대체
  captionOverride?: { primary: string; secondary?: string }
  // 스코어보드 숨김 (핀은 점수 맥락이 없음)
  hideScoreboard?: boolean
  /** 몰입 모드(전체화면 연속 재생)를 여는 손잡이 — 리그 피드만 넘긴다. 안 넘기면 종전 그대로 */
  ref?: Ref<HighlightsPlayerHandle>
  /** 몰입 모드가 열리고 닫힐 때 — 부모가 고정(sticky) 칸의 z-index 를 올리는 데 쓴다 */
  onImmersiveChange?: (open: boolean) => void
  /** 몰입 모드 전용 재생기 — 평소엔 화면 밖에 숨고(준비만), 열리기 전엔 재생·키보드 조작을 하지 않는다.
   *  ⚠ 숨은 위치가 fixed 라 조상에 transform 이 있으면 어긋난다 — 부르는 쪽이 body 포털로 띄울 것 */
  immersiveOnly?: boolean
  /** 클립 끝을 재생으로 지나면 멈추지 않고 다음 클립으로 — 플레이 뷰어 「자동 넘김」 전용. 기본 false */
  autoAdvance?: boolean
  /** 공유 링크로 들어왔을 때 — 화면이 열리자마자 소리 끈 채로 바로 재생한다(브라우저는 손대기 전 소리 재생을 막는다).
   *  영상 위 「소리 켜기」 단추로 소리를 켠다(2026-12-10 운영진). 안 넘기면 종전처럼 포스터 먼저 */
  autoStart?: boolean
  /** 운영진 「숏폼에 담기」 — 넘기면 전체화면 띠에 ★ 아이콘(2026-12-12 운영진) */
  shortform?: ShortformMarks | null
  /** 영상이 돌기 시작하고 멈출 때 — 리캡이 배경음악을 멈추는 데 쓴다 */
  onPlayingChange?: (playing: boolean) => void
  /** 전체화면에서 마지막 클립까지 다 보면 저절로 닫는다(시즌 리캡) — 안 넘기면 「처음부터」 단추를 보인다 */
  closeOnEnd?: boolean
  /** 점수판 아랫줄 · 조작 줄을 늘 한 줄로 — 클립을 바꿔도 높이가 그대로(시즌 리캡) */
  oneLine?: boolean
}

export type HighlightsPlayerHandle = {
  /** ⚠ 클릭 핸들러 안에서 동기로 부를 것 — Fullscreen API 는 사용자 제스처 안에서만 열린다 */
  openImmersive: () => void
  /** 포스터 상태면 재생기를 만들며 튼다 — 목록에서 장면을 고르는 클릭 안에서 부를 것(제스처 필요) */
  activate: () => void
}

// ── 전체화면 API (webkit 접두 포함) ────────────────────────────────
type FsDoc = Document & {
  webkitFullscreenElement?: Element | null
  webkitFullscreenEnabled?: boolean
  webkitExitFullscreen?: () => Promise<void> | void
}
type FsEl = HTMLElement & { webkitRequestFullscreen?: (opts?: unknown) => Promise<void> | void }
type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void }

function fullscreenElement(): Element | null {
  const d = document as FsDoc
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null
}
function canElementFullscreen(el: HTMLElement): boolean {
  const d = document as FsDoc
  const enabled = d.fullscreenEnabled || d.webkitFullscreenEnabled
  return !!enabled && (typeof el.requestFullscreen === 'function' || typeof (el as FsEl).webkitRequestFullscreen === 'function')
}
// 재생 속도 차례 — 보통 → 느리게(슬로모션) → 아주 느리게 → 빠르게
const ROTATE_HINT_KEY = 'highlights:immersiveRotateHint'
const YT_API_SRC = 'https://www.youtube.com/iframe_api'

/** iframe_api 스크립트를 한 번만 붙인다 — 포스터에 손이 닿을 때 미리 부르고, 재생기를 만들 때 다시 불러도 안전 */
const preloadYouTubeApi = preloadYouTubeIframeApi

export default function HighlightsPlayer({ clips, currentIdx, onIndexChange, captionOverride, hideScoreboard, ref, onImmersiveChange, immersiveOnly = false, autoAdvance = false, autoStart = false, shortform = null, onPlayingChange, closeOnEnd = false, oneLine = false }: Props) {
  // 재생기가 있는 화면에서만 유튜브 서버에 미리 연결해 둔다(첫 ▶ 가 덜 기다리게) — 같은 주소는 React 가 한 번만 넣는다
  preconnect('https://www.youtube.com')
  preconnect('https://i.ytimg.com')
  preconnect('https://www.google.com')
  // 플레이어 콜백은 1회 생성이라 ref 로 읽는다 (마운트 동안 바뀌지 않는 값이지만 규칙을 맞춘다)
  const immersiveOnlyRef = useRef(immersiveOnly)
  useEffect(() => { immersiveOnlyRef.current = immersiveOnly }, [immersiveOnly])
  const autoAdvanceRef = useRef(autoAdvance)
  useEffect(() => { autoAdvanceRef.current = autoAdvance }, [autoAdvance])
  const containerRef = useRef<HTMLDivElement>(null)
  // 키보드 모달 판정용 — containerRef 의 div 는 YT.Player 가 iframe 으로 갈아끼워 DOM 에서 떨어지므로 못 쓴다
  const rootRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<YT.Player | null>(null)
  const readyRef = useRef(false)
  const currentVideoIdRef = useRef<string | null>(null)
  const clipsRef = useRef<HighlightClip[]>(clips)
  const currentIdxRef = useRef(currentIdx)
  const onIndexChangeRef = useRef(onIndexChange)
  // 영상 교체(loadVideoById) 중 목표 시작 초 — 로딩 완료(PLAYING) 때 실제 위치 검증·보정
  // loadVideoById 직후 getCurrentTime() 은 이전 영상 시각을 반환(stale) → 감시 인터벌 오발동 방지용
  const pendingStartRef = useRef<number | null>(null)
  // pendingStartRef 안전 타임아웃 — onStateChange 가 예외적으로 안 오면 perma-block 방지
  const pendingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // seekTo 직후에도 currentTime 반영이 비동기 → 짧은 grace 동안 clip_end 판정 중지 (ms epoch)
  const seekGraceUntilRef = useRef(0)
  const trackedClipRef = useRef<string | null>(null)
  // 다른 경기 영상으로 넘어가는 동안(loadVideoById ~ PLAYING) 검은 화면 대신 그 장면 썸네일을 덮어 둔다
  const [switching, setSwitching] = useState(false)
  // 재생 창 다시 만들기 (2026-11-09) — PC 에서 클립 몇 개를 넘기면 YouTube 재생 창이 검은 화면으로 굳고
  //   새로고침해야 풀렸다. 새로고침이 하는 일(재생 창 새로 만들기)을 앱이 스스로 한다.
  //   · 영상을 바꿔 불러온 뒤 8초 안에 재생이 안 되거나 · 오류가 오면 → 한 번 새로 만든다
  //   · 같은 클립에서 두 번은 하지 않는다(진짜로 막힌 영상이면 무한 반복이 된다)
  const [rebuildKey, setRebuildKey] = useState(0)
  // 클립 번호가 아니라 기록 번호로 기억한다(2026-11-10 리뷰 — 필터를 바꾸면 같은 번호가 다른 클립이라 다시 만들기를 못 받았다)
  const rebuiltForIdxRef = useRef<string | null>(null)
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rebuildPlayer = useCallback(() => {
    const c = clipsRef.current[currentIdxRef.current]
    const key = c ? String(c.event_id) : `idx:${currentIdxRef.current}`
    if (rebuiltForIdxRef.current === key) return
    rebuiltForIdxRef.current = key
    autoplayOnCreateRef.current = true
    setRebuildKey(k => k + 1)
  }, [])
  const armWatchdog = useCallback(() => {
    if (watchdogRef.current) clearTimeout(watchdogRef.current)
    watchdogRef.current = setTimeout(() => {
      watchdogRef.current = null
      const p = playerRef.current
      let st: number | null = null
      try { st = p?.getPlayerState() ?? null } catch { st = null }
      // 재생(1)·멈춤(2)·끝(0)·준비됨(5) 은 살아 있는 상태 — 그 밖(시작 안 함 -1 · 계속 버퍼링 3 · 응답 없음)은 굳은 것
      if (st === 1 || st === 2 || st === 0 || st === 5) return
      rebuildPlayer()
    }, 8000)
  }, [rebuildPlayer])

  // ── 몰입 모드 상태 ──
  const stageRef = useRef<HTMLDivElement>(null)
  const [immersive, setImmersive] = useState(false)
  const immersiveRef = useRef(false)
  const enteredFullscreenRef = useRef(false)   // 우리가 Fullscreen API 로 들어갔는가 (나갈 때 되돌림)
  const [playing, setPlaying] = useState(false)
  // 재생 속도(2026-11-10 운영진 「재생 환경 개선」) — 느리게 보면 슛 폼·패스가 보인다. 클립이 바뀌어도 유지한다
  const [rate, setRate] = useState(1)
  const rateRef = useRef(1)
  const pickRate = useCallback((next: number) => {
    rateRef.current = next
    setRate(next)
    try { playerRef.current?.setPlaybackRate(next) } catch { /* ignore */ }
  }, [])
  const [controlsVisible, setControlsVisible] = useState(true)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [finished, setFinished] = useState(false)  // 마지막 클립 끝까지 봄
  const [rotateHint, setRotateHint] = useState(false)
  const onImmersiveChangeRef = useRef(onImmersiveChange)
  useEffect(() => { onImmersiveChangeRef.current = onImmersiveChange }, [onImmersiveChange])
  // 몰입 모드에서 클립 끝 → 다음 클립 (플레이어 콜백은 1회 생성이라 ref 로 최신 동작을 잡는다)
  const advanceRef = useRef<() => void>(() => {})

  // ── 포스터(facade) ── 몰입 전용 재생기는 처음부터 만든다(화면 밖에서 미리 준비해야 하므로).
  // 유튜브 조작 막대 숨김(2026-12-25 운영진 「요소가 너무 많아 화면이 안 보인다」) — 우리 전체화면이 있는 화면만.
  //   없는 화면(파란날개 · 창 재생기)은 유튜브 전체화면 단추가 유일한 길이라 그대로 둔다
  const bare = immersiveOnly || !!onImmersiveChange
  const [activated, setActivated] = useState(immersiveOnly || autoStart)
  const activatedRef = useRef(immersiveOnly || autoStart)
  // 포스터의 ▶ 로 만든 재생기 — playerVars.autoplay 를 켠다(누른 직후라 자동재생이 허용된다)
  const autoplayOnCreateRef = useRef(autoStart)
  // 공유 링크 바로 재생 — 처음 만드는 재생기만 소리를 끄고 시작한다(소리 끈 자동 재생은 폰에서도 허용된다)
  const mutedStartRef = useRef(autoStart && !immersiveOnly)
  const [muted, setMuted] = useState(autoStart && !immersiveOnly)
  const unmute = useCallback(() => {
    mutedStartRef.current = false
    setMuted(false)
    try { playerRef.current?.unMute(); playerRef.current?.setVolume(100); playerRef.current?.playVideo() } catch { /* ignore */ }
  }, [])
  const activate = useCallback(() => {
    if (activatedRef.current) return
    activatedRef.current = true
    autoplayOnCreateRef.current = true
    preloadYouTubeApi()
    setActivated(true)
  }, [])

  // ── 일반 화면 클립 끝 한 번 멈춤 ──
  const [endedAtClip, setEndedAtClip] = useState(false)
  const endHandledRef = useRef(false)          // 이 클립에서 이미 한 번 멈췄다 — 다시 멈추지 않는다
  const lastTimeRef = useRef<number | null>(null)

  // pendingStartRef setter with auto-clear (프리즈 방지)
  const setPendingStart = useCallback((v: number | null) => {
    pendingStartRef.current = v
    if (pendingTimeoutRef.current) { clearTimeout(pendingTimeoutRef.current); pendingTimeoutRef.current = null }
    if (v !== null) {
      pendingTimeoutRef.current = setTimeout(() => {
        pendingStartRef.current = null
        pendingTimeoutRef.current = null
      }, 5000)
    }
  }, [])

  useEffect(() => { clipsRef.current = clips }, [clips])
  useEffect(() => { currentIdxRef.current = currentIdx }, [currentIdx])
  useEffect(() => { onIndexChangeRef.current = onIndexChange }, [onIndexChange])

  advanceRef.current = () => {
    if (!immersiveRef.current) return
    const list = clipsRef.current
    let next = currentIdxRef.current + 1
    while (next < list.length && !list[next].video_id) next++   // 영상 ID 없는 클립은 건너뛴다
    if (next < list.length) {
      seekGraceUntilRef.current = Date.now() + 1500   // 다음 클립 seek 가 반영되기 전 재판정 방지
      onIndexChangeRef.current(next)
    } else {
      try { playerRef.current?.pauseVideo() } catch { /* ignore */ }
      if (closeOnEnd) closeImmersive()
      else setFinished(true)
    }
  }

  const clip = clips[currentIdx] ?? null
  // 클립이 0개가 되면 재생 칸이 화면에서 빠졌다가, 다시 생길 때 새 칸에 재생기를 새로 만들어야 한다(2026-11-10 리뷰)
  const hasClip = !!clip

  // 플레이어 인스턴스 생성 (1회 — 포스터면 ▶ 를 누른 뒤)
  useEffect(() => {
    if (!activated || !hasClip) return
    if (!containerRef.current) return
    // 다시 만들 때는 지금 보고 있는 클립으로 (처음엔 같은 값)
    const startClip = clipsRef.current[currentIdxRef.current] ?? clip
    if (!startClip) return

    const firstVideoId = extractYouTubeId(startClip.video_url)
    if (!firstVideoId) return

    function initPlayer() {
      if (!containerRef.current) return
      playerRef.current = new window.YT.Player(containerRef.current, {
        videoId: firstVideoId as string,
        playerVars: {
          start: Math.floor(startClip!.clip_start),
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          ...(bare ? { controls: 0, fs: 0, disablekb: 1 } : { fs: 1 }),
          // 포스터 ▶ 로 만든 재생기만 자동 시작 — 몰입 전용(화면 밖 준비)은 절대 켜지 않는다
          ...(autoplayOnCreateRef.current ? { autoplay: 1 } : {}),
          ...(mutedStartRef.current ? { mute: 1 } : {}),
        },
        events: {
          onReady: (e) => {
            readyRef.current = true
            currentVideoIdRef.current = firstVideoId as string
            // ⚠ Race fix: onReady 가 뜨기 전에 사용자가 필터/클립 바꿨을 수 있음
            //    → 현재(최신) clip 을 다시 계산해서 그것을 로드
            //    이전엔 firstVideoId 로 seekTo/play 만 해서 이후 clip 변경이 반영 안 됨 (검은 화면)
            const cur = clipsRef.current[currentIdxRef.current]
            if (!cur) return
            // 몰입 전용 재생기는 열리기 전엔 준비만 한다 — 화면 밖에서 소리가 나면 안 된다.
            //   (열린 뒤에 준비가 끝났으면 아래로 내려가 바로 재생한다)
            if (immersiveOnlyRef.current && !immersiveRef.current) return
            const targetVid = extractYouTubeId(cur.video_url)
            const targetStart = Math.floor(cur.clip_start)
            if (mutedStartRef.current) { try { e.target.mute() } catch { /* ignore */ } }
            try {
              if (targetVid && targetVid !== firstVideoId) {
                // 다른 비디오로 교체 필요
                setPendingStart(targetStart)
                e.target.loadVideoById({ videoId: targetVid, startSeconds: targetStart })
                currentVideoIdRef.current = targetVid
                armWatchdog()
              } else {
                e.target.seekTo(targetStart, true)
                e.target.playVideo()
              }
            } catch { /* ignore */ }
          },
          onStateChange: (e) => {
            if (e.data === 1 || e.data === 2 || e.data === 5) {
              if (watchdogRef.current) { clearTimeout(watchdogRef.current); watchdogRef.current = null }
            }
            if (e.data === 1) {
              setPlaying(true)
              setSwitching(false)
              // 영상이 바뀌면 YouTube 가 속도를 1로 되돌린다 — 고른 속도를 다시 건다
              try { if (rateRef.current !== 1 && e.target.getPlaybackRate() !== rateRef.current) e.target.setPlaybackRate(rateRef.current) } catch { /* ignore */ }
              // 재생 측정 — 한 클립을 처음 틀 때 한 번만 센다(멈췄다 다시 틀면 안 셈)
              const ev = clipsRef.current[currentIdxRef.current]?.event_id
              if (ev && trackedClipRef.current !== ev) {
                trackedClipRef.current = ev
                try { track('highlight_clip_play', { fullscreen: immersiveRef.current ? 1 : 0 }) } catch { /* ignore */ }
              }
            }
            else if (e.data === 2 || e.data === 0) setPlaying(false)
            // 몰입 모드 — 영상 자체가 clip_end 전에 끝나면 다음 클립으로
            if (e.data === 0 && immersiveRef.current) advanceRef.current()
            // ENDED (0) — 자동 다음 클립 이동 없음 (사용자 요구로 자동재생 제거)
            //   → 영상은 그 자리에서 정지 · 다음 클립은 SkipForward 또는 플레이리스트 클릭으로만
            // 영상 교체 로딩 완료 처리
            if (pendingStartRef.current !== null) {
              const target = pendingStartRef.current
              if (e.data === 1) {
                // PLAYING — loadVideoById 의 startSeconds 가 무시되고 0초부터 시작하는 경우 보정
                setPendingStart(null)
                try {
                  const t = e.target.getCurrentTime()
                  if (typeof t === 'number' && Math.abs(t - target) > 2) {
                    e.target.seekTo(target, true)
                    seekGraceUntilRef.current = Date.now() + 1500
                  }
                } catch { /* ignore */ }
              } else if (e.data === 5) {
                // CUED — 자동재생 차단 등으로 재생 시작 실패 → 목표 지점으로 이동 후 재생 시도
                try {
                  e.target.seekTo(target, true)
                  e.target.playVideo()
                } catch { /* ignore */ }
              }
            }
          },
          onError: () => { /* 광고 · 삭제 · 지역제한 등 — 조용히 건너뛰기 */
            setPendingStart(null)  // 프리즈 방지
            // 일반 화면 — 재생 창이 꼬였을 수 있다 → 한 번 새로 만든다(같은 클립 두 번째면 그대로 둔다)
            if (!immersiveRef.current) rebuildPlayer()
            // 몰입 모드는 연속 재생이 목적이라 막힌 영상은 잠깐 뒤 건너뛴다
            if (immersiveRef.current) setTimeout(() => advanceRef.current(), 800)
            // (자동재생 제거 이후) 에러 시에도 자동 다음 이동 없음 · 유저가 SkipForward 로 이동
          },
        },
      })
    }

    // 준비 기다리기는 공용(lib/youtube/iframeApi.ts) — 다른 재생기의 기다림을 덮어쓰지 않는다
    const cancelWait = whenYouTubeReady(initPlayer)

    return () => {
      cancelWait()
      if (watchdogRef.current) { clearTimeout(watchdogRef.current); watchdogRef.current = null }
      readyRef.current = false
      currentVideoIdRef.current = null
      if (pendingTimeoutRef.current) { clearTimeout(pendingTimeoutRef.current); pendingTimeoutRef.current = null }
      pendingStartRef.current = null
      try { playerRef.current?.destroy() } catch { /* ignore */ }
      playerRef.current = null
      if (containerRef.current) containerRef.current.innerHTML = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activated, rebuildKey, hasClip])

  // 클립 변경 → loadVideoById 또는 seekTo
  // ⚠ 플레이어 미준비 상태면 아무 것도 안 함 (검은 화면 원인)
  //    onReady 콜백이 currentIdxRef 를 다시 읽어서 그때의 최신 clip 을 로드하도록 함 (race fix)
  useEffect(() => {
    if (!clip) return
    const player = playerRef.current
    if (!player || !readyRef.current) return  // 미준비 → onReady 가 대신 처리 (Race fix)
    // 몰입 전용 재생기가 닫혀 있으면 재생하지 않는다 — 여는 순간 openImmersive 가 지금 클립을 튼다
    if (immersiveOnlyRef.current && !immersiveRef.current) return
    const start = Math.floor(clip.clip_start)
    try {
      if (currentVideoIdRef.current !== clip.video_id) {
        setPendingStart(start)
        setSwitching(true)
        player.loadVideoById({ videoId: clip.video_id, startSeconds: start })
        currentVideoIdRef.current = clip.video_id
        armWatchdog()
      } else if (pendingStartRef.current !== null) {
        // 같은 영상이지만 아직 loadVideoById 로딩 중 — seekTo 는 무시되고 0초 재생됨
        // 목표만 갱신하면 PLAYING 콜백이 보정해준다
        setPendingStart(start)
      } else {
        player.seekTo(start, true)
        player.playVideo()
        seekGraceUntilRef.current = Date.now() + 1200
      }
    } catch { /* ignore */ }
  }, [clip, setPendingStart, armWatchdog])

  // clip_end 감시 로직 완전 제거 (2026-07-16 버그 수정)
  //   이전에는 clip_end 도달 시 pauseVideo() 를 매 500ms 호출 → 사용자가 play 눌러도 즉시 다시 pause 되던 버그
  //   자동재생도 없어졌으니 클립 종료 후 계속 재생되도록 방치.
  //   다음 클립은 SkipForward 버튼 or 플레이리스트 클릭으로만 이동.
  //   clip_end 는 여전히 참조용 (히스토리 · 하이라이트 릴 구간 표시) 이지만 재생 제어 로직 없음.
  // (2026-10-26) 위 버그를 되살리지 않는 범위에서 「한 번만」 멈춘다:
  //   · 직전 표본 < clip_end ≤ 지금 이고 넘어선 폭이 2초 안 = 재생으로 자연스럽게 지남 → pause 1회
  //   · 멈춘 뒤엔 endHandledRef 로 이 클립 감시를 끈다 — ▶ 를 누르면 경기 영상이 그대로 이어진다
  //   · ±5초 · 탐색바로 끝 지점을 건너뛰면(폭 > 2초) 멈추지 않는다
  //   · 몰입 모드는 자기 감시(다음 클립으로 넘김)가 따로 있어 여기서는 쉰다
  useEffect(() => {
    endHandledRef.current = false
    lastTimeRef.current = null
    setEndedAtClip(false)
  }, [currentIdx, clips])

  useEffect(() => {
    if (!activated || immersiveOnly || immersive) return
    const tick = setInterval(() => {
      const p = playerRef.current
      if (!p || !readyRef.current) return
      if (endHandledRef.current) return
      if (pendingStartRef.current !== null || Date.now() < seekGraceUntilRef.current) { lastTimeRef.current = null; return }
      const c = clipsRef.current[currentIdxRef.current]
      if (!c) return
      try {
        if (p.getPlayerState() !== 1) { lastTimeRef.current = null; return }
        const t = p.getCurrentTime()
        if (typeof t !== 'number') return
        const prev = lastTimeRef.current
        lastTimeRef.current = t
        if (prev != null && prev < c.clip_end && t >= c.clip_end && t - c.clip_end < 2) {
          endHandledRef.current = true
          const list = clipsRef.current
          let next = currentIdxRef.current + 1
          while (next < list.length && !list[next].video_id) next++
          if (autoAdvanceRef.current && next < list.length) {
            seekGraceUntilRef.current = Date.now() + 1500   // 다음 클립 seek 반영 전 재판정 방지
            onIndexChangeRef.current(next)
          } else {
            p.pauseVideo()
            setEndedAtClip(true)
          }
        }
      } catch { /* ignore */ }
    }, 400)
    return () => clearInterval(tick)
  }, [activated, immersiveOnly, immersive])

  // 다음 클립 미리 준비(2026-11-10 운영진) — 다음 장면이 다른 경기 영상이면 그 썸네일을 미리 받아 두고
  //   (넘어가는 동안 덮개로 바로 뜬다) 유튜브 서버 연결을 데워 둔다. 같은 영상이면 시각만 옮기므로 할 일이 없다.
  useEffect(() => {
    const next = clips[currentIdx + 1]
    if (!next?.video_id || next.video_id === clip?.video_id) return
    try { const img = new Image(); img.src = `https://i.ytimg.com/vi/${next.video_id}/hqdefault.jpg` } catch { /* ignore */ }
  }, [clips, currentIdx, clip?.video_id])
  useEffect(() => { if (!switching) return; const t = setTimeout(() => setSwitching(false), 6000); return () => clearTimeout(t) }, [switching])

  // 다시 재생되면 「다음 클립」 안내를 걷는다
  useEffect(() => { if (playing) setEndedAtClip(false) }, [playing])
  useEffect(() => { onPlayingChange?.(playing) }, [playing, onPlayingChange])

  // ── 몰입 모드 ────────────────────────────────────────────────
  // 클립이 바뀌면 「끝까지 봄」 해제
  useEffect(() => { setFinished(false) }, [currentIdx])

  const revealControls = useCallback(() => {
    setControlsVisible(true)
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), 3000)
  }, [])

  // 멈춰 있으면 조작부를 띄워 둔다 · 재생이 시작되면 3초 뒤 숨김
  useEffect(() => {
    if (!immersive) return
    if (!playing) {
      if (hideTimerRef.current) { clearTimeout(hideTimerRef.current); hideTimerRef.current = null }
      setControlsVisible(true)
    } else {
      revealControls()
    }
  }, [immersive, playing, revealControls])

  const closeImmersive = useCallback(() => {
    if (!immersiveRef.current) return
    immersiveRef.current = false
    setImmersive(false)
    setRotateHint(false)
    setFinished(false)
    if (hideTimerRef.current) { clearTimeout(hideTimerRef.current); hideTimerRef.current = null }
    try { (screen.orientation as LockableOrientation | undefined)?.unlock?.() } catch { /* ignore */ }
    if (enteredFullscreenRef.current) {
      enteredFullscreenRef.current = false
      if (fullscreenElement()) {
        const d = document as FsDoc
        try {
          const r = d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.()
          if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => {})
        } catch { /* ignore */ }
      }
    }
    onImmersiveChangeRef.current?.(false)
  }, [])

  const openImmersive = useCallback(() => {
    if (immersiveRef.current) return
    const el = stageRef.current
    const cur = clipsRef.current[currentIdxRef.current]
    if (!el || !cur) return
    immersiveRef.current = true
    // 재생 측정(2026-11-10 운영진) — 「전체화면 시작」 몇 번인지. 이름·선수 같은 개인 정보는 싣지 않는다
    try { track('highlight_fullscreen', { clips: clipsRef.current.length }) } catch { /* ignore */ }
    setImmersive(true)
    setFinished(false)
    setControlsVisible(true)
    onImmersiveChangeRef.current?.(true)
    // 포스터 상태에서 바로 전체화면을 눌렀다 — 재생기를 지금 만든다(준비되면 onReady 가 지금 클립을 튼다.
    //   폰이 자동 시작을 막으면 멈춘 채로 조작부가 떠 있어 ▶ 한 번이면 된다)
    if (!activatedRef.current) activate()
    // 공유 링크로 소리 끈 채 시작했다면 — 전체화면을 누른 손길로 소리도 켠다
    if (mutedStartRef.current) unmute()

    // ① 요소 전체화면 — 제스처 안에서 동기로 요청해야 한다 (Android Chrome · PC · iPad)
    if (canElementFullscreen(el)) {
      try {
        const fe = el as FsEl
        const r = fe.requestFullscreen ? fe.requestFullscreen({ navigationUI: 'hide' }) : fe.webkitRequestFullscreen?.()
        enteredFullscreenRef.current = true
        Promise.resolve(r).then(() => {
          // ② 가로 고정 — 전체화면 상태에서만 허용된다(Android Chrome). PC·iPad 는 거절 → 무시
          const o = screen.orientation as LockableOrientation | undefined
          o?.lock?.('landscape')?.catch?.(() => {})
        }).catch(() => { enteredFullscreenRef.current = false })
      } catch { enteredFullscreenRef.current = false }
    } else {
      // iPhone Safari — 요소 전체화면이 없다. 세로로 들고 있으면 한 번만 가로 안내
      try {
        const portrait = window.matchMedia?.('(orientation: portrait)').matches
        if (portrait && !localStorage.getItem(ROTATE_HINT_KEY)) {
          localStorage.setItem(ROTATE_HINT_KEY, '1')
          setRotateHint(true)
        }
      } catch { /* 저장소 막힘 — 안내 생략 */ }
    }

    // ③ 지금 클립 처음부터 재생 (탭 제스처 안이라 iPhone 도 재생이 허용될 가능성이 가장 높다)
    const player = playerRef.current
    if (player && readyRef.current && pendingStartRef.current === null) {
      const start = Math.floor(cur.clip_start)
      try {
        if (cur.video_id && currentVideoIdRef.current !== cur.video_id) {
          // 닫혀 있는 동안 다른 경기 클립을 골랐다 — 그 영상으로 바꿔 튼다
          setPendingStart(start)
          setSwitching(true)
          player.loadVideoById({ videoId: cur.video_id, startSeconds: start })
          currentVideoIdRef.current = cur.video_id
          armWatchdog()
        } else {
          player.seekTo(start, true)
          player.playVideo()
          seekGraceUntilRef.current = Date.now() + 1200
        }
      } catch { /* ignore */ }
    }
  }, [activate, unmute, setPendingStart, armWatchdog])

  useImperativeHandle(ref, () => ({ openImmersive, activate }), [openImmersive, activate])

  // 몰입 모드 동안: 클립 끝 감시 · 페이지 스크롤 잠금 · 시스템 전체화면 해제(Esc·뒤로가기) 추적
  useEffect(() => {
    if (!immersive) return
    const tick = setInterval(() => {
      const p = playerRef.current
      if (!p || !readyRef.current) return
      if (pendingStartRef.current !== null) return
      if (Date.now() < seekGraceUntilRef.current) return
      const c = clipsRef.current[currentIdxRef.current]
      if (!c) return
      try {
        if (p.getPlayerState() !== 1) return
        if (p.getCurrentTime() >= c.clip_end) advanceRef.current()
      } catch { /* ignore */ }
    }, 400)

    const html = document.documentElement
    const prevOverflow = html.style.overflow
    html.style.overflow = 'hidden'

    // 전체화면을 사용자가 시스템으로 빠져나오면(PC Esc · Android 뒤로가기) 오버레이도 닫는다
    const onFsChange = () => {
      if (enteredFullscreenRef.current && !fullscreenElement()) {
        enteredFullscreenRef.current = false
        closeImmersive()
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    document.addEventListener('webkitfullscreenchange', onFsChange)
    return () => {
      clearInterval(tick)
      html.style.overflow = prevOverflow
      document.removeEventListener('fullscreenchange', onFsChange)
      document.removeEventListener('webkitfullscreenchange', onFsChange)
    }
  }, [immersive, closeImmersive])

  // 안내는 4초 뒤 스스로 걷힌다
  useEffect(() => {
    if (!rotateHint) return
    const t = setTimeout(() => setRotateHint(false), 4000)
    return () => clearTimeout(t)
  }, [rotateHint])

  // 언마운트(필터 칩으로 피드가 바뀜 등) 때 잠금·전체화면을 남기지 않는다
  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    if (immersiveRef.current) closeImmersive()
  }, [closeImmersive])

  // 「한 번 더」(2026-11-10 운영진) — 지금 클립을 처음부터. 클립 끝 자동 멈춤도 다시 켠다
  const replay = () => {
    const p = playerRef.current
    if (!activatedRef.current) { activate(); return }
    if (!p) return
    endHandledRef.current = false
    lastTimeRef.current = null
    setEndedAtClip(false)
    setFinished(false)
    seekGraceUntilRef.current = Date.now() + 1200
    try { p.seekTo(Math.floor(clip.clip_start), true); p.playVideo() } catch { /* ignore */ }
  }
  const goPrev = () => { if (currentIdx > 0) onIndexChange(currentIdx - 1) }
  const goNext = () => { if (currentIdx + 1 < clips.length) onIndexChange(currentIdx + 1) }
  const togglePlay = () => {
    if (!activatedRef.current) { activate(); return }   // 포스터 상태 — 재생기를 만들며 시작
    const player = playerRef.current
    if (!player) return
    try {
      const state = player.getPlayerState()
      if (state === 1) player.pauseVideo()
      else player.playVideo()
    } catch { /* ignore */ }
  }
  const seek = (delta: number) => {
    const player = playerRef.current
    if (!player || !readyRef.current) return
    try { seekBy(player, delta) } catch { /* ignore */ }
  }

  // 키보드 조작 — 기록 화면과 같은 키(Space·←/→ ±5초) + 클립 이동(, / .)
  // iframe 안에 포커스가 있으면 이 리스너에 안 오고 YouTube 자체 단축키가 처리한다.
  // 매 렌더 새 핸들러를 쓰도록 ref 로 최신 클로저를 잡아 리스너는 1회만 등록.
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {})
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return  // 브라우저 단축키 방해 금지
    const t = e.target as HTMLElement | null
    if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
    // 이 플레이어를 담지 않은 모달이 열려 있으면 뒤 페이지 영상이 움직이면 안 된다.
    // (모달 안의 HighlightsPlayer 는 자기 모달이 rootRef 를 포함하므로 계속 동작)
    const el = rootRef.current
    // 몰입 전용 재생기는 닫혀 있는 동안 키를 받지 않는다(숨은 영상이 Space 로 재생되면 안 된다)
    if (immersiveOnlyRef.current && !immersiveRef.current) return
    if (immersiveRef.current && e.key === 'Escape') { e.preventDefault(); closeImmersive(); return }
    // (몰입 모드의 오버레이는 이 플레이어 안쪽 dialog 라 제외)
    const dialogs = document.querySelectorAll('[aria-modal="true"], [role="dialog"]')
    if (!el || Array.from(dialogs).some(d => !d.contains(el) && !el.contains(d))) return
    if (immersiveRef.current) revealControls()
    if (e.code === 'Space') {
      // 포커스된 버튼·링크는 Space 로 스스로 눌리게 둔다 — 여기서 또 토글하면 두 번 눌림
      if (t && t.closest('button, a, [role="button"]')) return
      e.preventDefault(); togglePlay()
    }
    else if (e.code === 'ArrowLeft')  { e.preventDefault(); seek(-5) }
    else if (e.code === 'ArrowRight') { e.preventDefault(); seek(5) }
    else if (e.key === ',') { e.preventDefault(); goPrev() }
    else if (e.key === '.') { e.preventDefault(); goNext() }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // ── Empty / Fallback ────────────────────────────────────────
  if (!clip) {
    return (
      <div
        data-film-stage
        className="rounded-xl aspect-video flex items-center justify-center"
        style={{ background: 'var(--mm-panel-alt)', border: '1px dashed var(--mm-rule)' }}
      >
        <p className="text-sm" style={{ color: 'var(--mm-muted)' }}>
          재생할 하이라이트가 없습니다
        </p>
      </div>
    )
  }
  if (!clip.video_id) {
    return (
      <div
        data-film-stage
        className="rounded-xl aspect-video flex flex-col items-center justify-center gap-8px p-24px text-center"
        style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)' }}
      >
        <p className="text-sm" style={{ color: 'var(--mm-muted)' }}>YouTube 영상 ID 를 인식하지 못했습니다</p>
        <a href={clip.video_url} target="_blank" rel="noopener noreferrer" className="text-xs underline" style={{ color: 'var(--mm-yellow-strong)' }}>
          ▶ 원본 링크 열기
        </a>
      </div>
    )
  }

  // 스코어보드 데이터 (option A — 재생기 상단 오버레이)
  const scoreHome = clip.score_home_after ?? 0
  const scoreAway = clip.score_away_after ?? 0
  const hasScore = (clip.score_home_after != null) || (clip.score_away_after != null)
  const homeScored = clip.team_name === clip.home_team_name
  const awayScored = clip.team_name === clip.away_team_name
  const showBug = !hideScoreboard && hasScore && !!(clip.home_team_name || clip.away_team_name)
  const bug = () => (
    <ScoreBug
      key={clip.event_id}
      {...(() => {
        const home = { name: clip.home_team_name || '홈', score: scoreHome, color: clip.home_team_color ?? (homeScored ? clip.team_color : null), scored: homeScored }
        const away = { name: clip.away_team_name || '원정', score: scoreAway, color: clip.away_team_color ?? (awayScored ? clip.team_color : null), scored: awayScored }
        // 기록 화면과 같은 좌우 — 홈 = 왼쪽, 그 쿼터에 좌우를 바꿔 기록했으면 반대
        return clip.sides_flipped ? { left: away, right: home } : { left: home, right: away }
      })()}
      points={clip.points}
      label={SHOT_TYPE_LABEL[clip.shot_type] ?? null}
      scorer={`${!oneLine && clip.player_number != null ? `#${clip.player_number} ` : ''}${clip.player_name}`}
      assist={clip.assist_player_name ?? null}
      clutch={!!clip.is_clutch}
      day={clip.game_day ?? clip.game_date ?? null}
      slot={clip.game_slot ?? null}
      oneLine={oneLine}
    />
  )

  return (
    <div
      ref={rootRef}
      className="space-y-8px"
      // 몰입 전용: 닫혀 있는 동안 화면 밖(포커스·보조기기에서도 빠짐). 크기는 남겨야 YouTube 가 영상을 준비한다.
      //   열리면 무대가 fixed inset-0 으로 뷰포트를 채우므로 이 자리는 그대로 둬도 된다.
      style={immersiveOnly ? { position: 'fixed', left: '-10000px', top: 0, width: '480px' } : undefined}
      inert={immersiveOnly && !immersive ? true : undefined}
      aria-hidden={immersiveOnly && !immersive ? true : undefined}
    >
      {/* 몰입 모드 무대 — 평소엔 아무 스타일 없는 껍데기. ⚠ 요소 구조를 모드마다 바꾸지 말 것:
          iframe 이 다시 마운트되면 재생이 끊긴다(클래스만 바꾼다). */}
      <div
        ref={stageRef}
        className={immersive ? 'fixed inset-0 z-[1000] flex flex-col items-center justify-center overflow-hidden landscape:grid landscape:grid-cols-[auto_164px] landscape:gap-x-16px landscape:content-center landscape:justify-center' : undefined}
        style={immersive ? { background: '#000', width: '100dvw', height: '100dvh' } : undefined}
        role={immersive ? 'dialog' : undefined}
        aria-modal={immersive ? true : undefined}
        aria-label={immersive ? '하이라이트 전체화면 연속 재생' : undefined}
        onPointerMove={immersive ? (e) => { if (e.pointerType === 'mouse') revealControls() } : undefined}
      >
      <div
        data-film-stage
        className={immersive
          // 조작부 띠(세로 아래 ~200px · 가로 오른쪽 148px)를 뺀 자리에 영상을 맞춘다 — 버튼이 영상 위에 겹치지 않게
          ? 'relative shrink-0 aspect-video bg-black [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:w-full [&_iframe]:h-full w-[min(100dvw,calc((100dvh-340px)*16/9))] landscape:w-[min(calc(100dvw-180px),calc((100dvh-104px)*16/9))] landscape:col-start-1 landscape:row-start-1'
          : 'relative rounded-xl overflow-hidden aspect-video bg-black'}
        aria-live="polite"
        aria-label={captionOverride
          ? `${captionOverride.primary}, ${currentIdx + 1}/${clips.length}`
          : `${clip.player_name} — ${SHOT_TYPE_LABEL[clip.shot_type] ?? clip.shot_type}${clip.assist_player_name ? `, ${clip.assist_player_name} 어시스트` : ''}, ${currentIdx + 1}/${clips.length}`}
      >
        <div ref={containerRef} className="w-full h-full" />
        {/* 재생 중 터치·마우스는 우리가 받는다 — 유튜브 제목·추천이 떠올라 화면을 가렸다. 누르면 멈춤.
            재생 전 · 멈춤 · 광고 때는 치워 둔다(유튜브 단추를 직접 눌러야 할 수 있다) */}
        {bare && activated && playing && !switching && (
          <button type="button" tabIndex={-1} aria-hidden data-no-press onClick={() => { togglePlay(); revealControls() }} className="absolute inset-0 z-[3] w-full h-full cursor-pointer" />
        )}
        {activated && switching && clip.video_id && (
          <div className="absolute inset-0 z-[4] pointer-events-none flex items-center justify-center" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element -- YouTube 썸네일(외부 호스트) */}
            <img src={`https://i.ytimg.com/vi/${clip.video_id}/hqdefault.jpg`} alt="" className="absolute inset-0 w-full h-full object-cover" />
            <span className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.35)' }} />
            <span className="relative w-9 h-9 rounded-full border-[3px] animate-spin" style={{ borderColor: 'rgba(255,255,255,0.35)', borderTopColor: '#fff' }} />
          </div>
        )}
        {!activated && clip.video_id && (
          <button
            type="button"
            onClick={activate}
            onPointerEnter={preloadYouTubeApi}
            onPointerDown={preloadYouTubeApi}
            onFocus={preloadYouTubeApi}
            className="group absolute inset-0 z-[5] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow)]"
            aria-label={`재생 — ${captionOverride ? captionOverride.primary : `${clip.player_name} ${SHOT_TYPE_LABEL[clip.shot_type] ?? clip.shot_type}`}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- YouTube 썸네일(외부 호스트) · 목록과 같은 주소라 캐시를 같이 쓴다 */}
            <img
              src={`https://i.ytimg.com/vi/${clip.video_id}/mqdefault.jpg`}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
            />
            <span className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.28)' }} aria-hidden />
            <span
              className="relative inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 transition-transform duration-200 group-hover:scale-105 group-active:scale-95"
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: '9999px', boxShadow: 'var(--mm-shadow-lg)' }}
              aria-hidden
            >
              <Play size={30} fill="currentColor" className="ml-4px" />
            </span>
          </button>
        )}
        {activated && muted && !immersive && clip.video_id && (
          <button
            type="button"
            onClick={unmute}
            className="absolute left-2 top-2 z-[6] inline-flex items-center gap-1.5 min-h-11 px-3 text-sm font-bold cursor-pointer"
            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: '9999px', boxShadow: 'var(--mm-shadow-md)' }}
          >
            <VolumeX size={16} aria-hidden />
            소리 켜기
          </button>
        )}
        {activated && !immersive && endedAtClip && (
          <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-center gap-8px p-16px pointer-events-none"
            style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.7), rgba(0,0,0,0))' }}>
            <button
              type="button"
              onClick={() => {
                setEndedAtClip(false)
                endHandledRef.current = false
                lastTimeRef.current = null
                try {
                  playerRef.current?.seekTo(Math.floor(clip.clip_start), true)
                  playerRef.current?.playVideo()
                  seekGraceUntilRef.current = Date.now() + 1200
                } catch { /* ignore */ }
              }}
              className="mm-press pointer-events-auto inline-flex items-center gap-1.5 min-h-11 px-3 text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
              style={{ background: 'rgba(0,0,0,0.55)', color: '#fff', border: '1px solid rgba(255,255,255,0.35)', borderRadius: 'var(--mm-radius-ctl)' }}
            >
              <RotateCcw size={16} aria-hidden /> 다시 보기
            </button>
            {currentIdx + 1 < clips.length && (
              <button
                type="button"
                onClick={() => { setEndedAtClip(false); onIndexChange(currentIdx + 1) }}
                className="mm-press pointer-events-auto inline-flex items-center gap-1.5 min-h-11 px-4 text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-black)]"
                style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)', borderRadius: 'var(--mm-radius-ctl)', boxShadow: 'var(--mm-shadow-sm)' }}
              >
                다음 클립 <Play size={16} fill="currentColor" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>
      {/* 스코어보드 — 영상 밖 띠(2026-11-10). 전체화면 가로에서는 조작부 안 세로형으로 옮긴다 */}
      {showBug && (
        <div
          className={immersive
            ? 'shrink-0 w-[min(100dvw,calc((100dvh-340px)*16/9))] landscape:w-[min(calc(100dvw-180px),calc((100dvh-104px)*16/9))] landscape:col-start-1 landscape:row-start-2'
            : 'w-full'}
        >
          {bug()}
        </div>
      )}
      {immersive && (
        <ImmersiveControls
          visible={controlsVisible}
          playing={playing}
          finished={finished}
          title={captionOverride
            ? captionOverride.primary
            : `${clip.player_number ? `#${clip.player_number} ` : ''}${clip.player_name} · ${SHOT_TYPE_LABEL[clip.shot_type] ?? clip.shot_type}`}
          // 어시스트는 둘째 줄 맨 앞 — 첫 줄은 폰에서 잘리기 쉬워 「내 기록」의 어시스트 클립이 왜 내 것인지 안 보였다
          subtitle={captionOverride?.secondary
            ?? ([clip.assist_player_name ? `${clip.assist_player_name} 어시스트` : null, opponentLabel(clip)].filter(Boolean).join(' · ') || undefined)}
          index={currentIdx}
          total={clips.length}
          showRotateHint={rotateHint}
          onReveal={revealControls}
          onClose={closeImmersive}
          onPrev={() => { goPrev(); revealControls() }}
          onNext={() => { goNext(); revealControls() }}
          onTogglePlay={() => { togglePlay(); revealControls() }}
          onRestart={() => { setFinished(false); if (currentIdx === 0) { try { playerRef.current?.seekTo(Math.floor(clip.clip_start), true); playerRef.current?.playVideo() } catch { /* ignore */ } } else onIndexChange(0) }}
          onDismissHint={() => setRotateHint(false)}
          rate={rate}
          onRate={pickRate}
          onReplay={replay}
          shortformOn={shortform ? shortform.isOn(clip) : undefined}
          shortformCount={shortform ? shortform.dayCount(clip) : undefined}
          onShortform={shortform && !shortform.busy ? () => shortform.toggle(clip) : undefined}
        />
      )}
      </div>
      {/* 몰입 모드 동안 페이지 자리 유지 — 무대가 흐름에서 빠져 뒤 화면이 출렁이지 않게 */}
      {immersive && <div className="rounded-xl aspect-video bg-black" aria-hidden />}

      {/* 컨트롤 바 */}
      <div
        className={oneLine ? 'p-8px flex items-center gap-4px' : 'p-8px lg:p-16px flex items-center gap-8px flex-wrap'}
        style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: '4px' }}
      >
        <button
          type="button"
          onClick={goPrev}
          disabled={currentIdx === 0}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 cursor-pointer disabled:opacity-40 transition-[transform,filter] duration-200 hover:brightness-95 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-rule)] focus-visible:ring-offset-1"
          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)', borderRadius: '4px' }}
          aria-label="이전 클립"
        >
          <SkipBack size={20} />
        </button>
        {/* ±5초 버튼은 2026-11-10 뺐다(운영진 「버튼이 많다」) — PC 는 ← → 키 */}
        
        {/* 주 재생/정지 CTA — 브랜드 노랑 · 채워진 삼각형 · hover 밝기 · active 눌림 · focus 링 */}
        <button
          type="button"
          onClick={togglePlay}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[52px] px-3 cursor-pointer transition-[transform,filter] duration-200 hover:brightness-95 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-black)] focus-visible:ring-offset-1"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)', borderRadius: '4px', boxShadow: 'var(--mm-shadow-sm)' }}
          aria-label={playing ? '일시정지' : '재생'}
        >
          {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
        </button>
        <button
          type="button"
          onClick={replay}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 cursor-pointer transition-[transform,filter] duration-150 hover:brightness-95 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-rule)] focus-visible:ring-offset-1"
          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)', borderRadius: '4px' }}
          aria-label="이 장면 한 번 더"
          title="한 번 더"
        >
          <RotateCcw size={18} />
        </button>
        
        <button
          type="button"
          onClick={goNext}
          disabled={currentIdx + 1 >= clips.length}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 cursor-pointer disabled:opacity-40 transition-[transform,filter] duration-200 hover:brightness-95 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-rule)] focus-visible:ring-offset-1"
          style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink)', borderRadius: '4px' }}
          aria-label="다음 클립"
        >
          <SkipForward size={20} />
        </button>
        <SpeedPicker rate={rate} onRate={pickRate}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[52px] px-2 text-sm font-black tabular-nums cursor-pointer transition-[transform,filter] duration-150 hover:brightness-95 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-rule)] focus-visible:ring-offset-1"
          style={{ background: rate === 1 ? 'var(--mm-panel-alt)' : 'var(--mm-ink)', color: rate === 1 ? 'var(--mm-ink)' : 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: '4px' }} />

        {/* 진행 표시 */}
        <div className={oneLine ? 'ml-auto pr-4px whitespace-nowrap' : 'flex-1 min-w-[120px] flex items-center gap-8px px-8px flex-wrap'}>
          <span className="text-xs font-mono" style={{ color: 'var(--mm-ink)' }}>
            {currentIdx + 1} / {clips.length}
          </span>
          {!oneLine && <span className="text-xs truncate" style={{ color: 'var(--mm-muted)' }}>
            {captionOverride ? (
              <>
                <span style={{ color: 'var(--mm-ink)', fontWeight: 700 }}>{captionOverride.primary}</span>
                {captionOverride.secondary && (
                  <>
                    <span className="mx-8px" aria-hidden>·</span>
                    {captionOverride.secondary}
                  </>
                )}
              </>
            ) : (
              <>
                {clip.player_number ? `#${clip.player_number} ` : ''}
                <PlayerName id={clip.player_id} name={clip.player_name} hitArea={false} />
                <span className="mx-8px" aria-hidden>·</span>
                {SHOT_TYPE_LABEL[clip.shot_type] ?? clip.shot_type}
                {/* 어시스트한 선수 — 「내 기록」에 어시스트 클립이 섞여 있어도 왜 내 클립인지 보이게 (2026-10-18) */}
                {clip.assist_player_name && (
                  <>
                    <span className="mx-8px" aria-hidden>·</span>
                    <PlayerName id={clip.assist_player_id ?? null} name={clip.assist_player_name} hitArea={false} /> 어시스트
                  </>
                )}
              </>
            )}
            <span className="mx-8px" aria-hidden>·</span>
            {formatTimestamp(clip.video_timestamp)}
          </span>}
        </div>

        {/* 자동재생 토글 제거 (2026-07-15 사용자 요구) — 다음 클립은 SkipForward 로만 이동 */}
      </div>
      {/* 키보드 안내 — 물리 키보드 전제라 데스크톱만 */}
      <p className="hidden md:block text-sm px-4px" style={{ color: 'var(--mm-muted)' }}>
        ← → 5초 · Space 재생/정지 · 쉼표(,) 마침표(.) 이전/다음 클립
      </p>
    </div>
  )
}

// 둘째 줄의 상대 표시 — 「vs 상대팀」만(2026-12-11 운영진 · 종전 「소속팀 vs 상대팀」은 길었다).
// 장면을 만든 팀(team_name)이 홈·원정 어느 쪽인지 모르면 종전처럼 두 팀을 다 적는다.
function opponentLabel(clip: HighlightClip): string | null {
  const home = clip.home_team_name, away = clip.away_team_name
  if (clip.team_name && home && clip.team_name === home && away) return `vs ${away}`
  if (clip.team_name && away && clip.team_name === away && home) return `vs ${home}`
  return [home, away].filter(Boolean).join(' vs ') || null
}
