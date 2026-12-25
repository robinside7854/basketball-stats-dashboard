'use client'
// 시즌 리캡 — 한 장씩 넘기는 이야기 화면 (2026-12-21 운영진)
//   · 한 장에 이야기 하나. 저절로 넘어가지 않는다(읽는 속도가 사람마다 다르다) — 누르기 · 옆으로 밀기 · 화살표 키.
//   · 장 내용은 RecapSlides.tsx, 숫자는 lib/recap/compute.ts. 여기는 넘기기 · 닫기 · 진행 막대만.
//   · z-45 — 선수 카드(z-50)가 리캡 위에 뜨게 한다.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronLeft, ChevronRight, Images, Pointer, RotateCcw, Share2, Volume2, VolumeX, X } from 'lucide-react'
import { track } from '@vercel/analytics'
import type { RecapData } from '@/lib/recap/types'
import { recapMusic, useRecapMusic } from '@/lib/recap/music'
import { buildSlides, COVER_LIFT, resetScratch, THEME, type Slide } from './RecapSlides'
import RecapBackdrop, { courtSpot } from './RecapBackdrop'
import { FX_CSS } from './RecapFx'
import { IntroCtx, introTime, loadSketch, DRUM_AT, PHOTO_AT, startIntro, type Intro } from './RecapSketch'
import RecapExport, { themeVars } from './RecapExport'
import RecapShare from './RecapShare'

const now = () => Date.now()
type Person = { id: string; name: string }

export default function RecapStory({ data, year, base, club, logo = null, roster, music = null, live = false, share = null, visitor = false }: {
  data: RecapData | null; year: number; base: string; club: string; logo?: string | null; roster: Person[]; music?: string | null
  /** 회원에게 열린 뒤 본인 리캡을 보는 중 — 완주율은 이때만 잰다(운영진 미리보기는 빼고) */
  live?: boolean
  /** 이 리캡의 공유 주소(/r/…) — 본인 리캡일 때만 있다 */
  share?: string | null
  /** 공유 링크로 들어온 사람 — 닫고 갈 곳이 없으니 닫기 · 뒤로가기 묻기 · 저장 · 공유를 두지 않는다 */
  visitor?: boolean
}) {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [idx, setIdx] = useState(0)
  const [picking, setPicking] = useState(!data && roster.length > 0)
  const [exporting, setExporting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  // 옆으로 밀기 — 손가락을 따라 장이 움직이고, 놓으면 그 방향으로 넘어간다(2026-12-22 운영진). 단추·작은 그림 위에서 시작해도 된다.
  const slideRef = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number; t: number; drag: boolean } | null>(null)
  const swiped = useRef(false)
  const leaving = useRef(false)
  const [enter, setEnter] = useState<0 | 1 | -1>(0)

  const every: Slide[] = data ? buildSlides(data, { club, logo }) : []
  const slides = every.filter(s => !s.exportOnly)
  const last = slides.length - 1
  const slide = slides[Math.min(idx, Math.max(0, last))]
  // 여는 장면 — 흰 종이에 얼굴이 그려지고(draw) 사진 · 연도가 박힌다(burst). 한 번 보면 끝난 모양(done)
  const [intro, setIntro] = useState<Intro>('done')
  const drawing = intro === 'draw' && slide?.key === 'cover' && !picking
  // 드럼이 들어올 때까지는 넘기지 않는다 — 건너뛰기는 아주 작은 글자 하나뿐(2026-12-23 운영진)
  const opening = intro !== 'done' && slide?.key === 'cover' && !picking
  const [beat, setBeat] = useState(false)
  const theme = THEME[picking || !slide ? 'navy' : drawing ? 'paper' : slide.theme]

  const go = useCallback((d: number, bySwipe = false) => {
    setEnter(bySwipe ? (d > 0 ? 1 : -1) : 0)
    setIdx(i => Math.max(0, Math.min(last, i + d)))
  }, [last])
  // 뒤로가기 안전장치(2026-12-22 운영진) — 화면을 처음 만지는 순간 방문 기록에 빈 칸을 하나 끼워 둔다.
  //   뒤로가기는 그 칸만 빼고 리캡은 그대로 남는다 → 저장 창 · 선수 고르기면 그것만 닫고, 아니면 「그만 볼까요?」를 묻는다.
  //   손대기 전에 끼우면 크롬이 그 칸을 건너뛰어 소용없다. 묻는 창에서 한 번 더 뒤로가기를 누르면 그대로 나간다.
  const guard = useRef(false)
  const [leaveAsk, setLeaveAsk] = useState(false)
  const arm = () => {
    if (guard.current || visitor) return
    if (!window.history.state?.rcGuard) window.history.pushState({ rcGuard: true }, '')
    guard.current = true
  }
  // 끼워 둔 칸은 홈으로 바꿔치기 — 나간 뒤 뒤로가기를 눌러도 빈 칸에 걸리지 않게
  const close = useCallback(() => { if (guard.current) { guard.current = false; router.replace(base) } else router.push(base) }, [router, base])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- body 포털은 브라우저에서만 그린다
  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  useEffect(() => { boxRef.current?.scrollTo({ top: 0 }) }, [idx, picking])
  useEffect(() => { if (mounted) boxRef.current?.focus({ preventScroll: true }) }, [mounted])
  // 옆으로 미는 동안 브라우저의 관성 스크롤을 끈다 — 빠르게 밀고 바로 누르면 그 누르기를 브라우저가 무시했다
  useEffect(() => {
    const el = boxRef.current; if (!el) return
    const stop = (e: TouchEvent) => { if (start.current?.drag && e.cancelable) e.preventDefault() }
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [mounted])

  // 낮은 화면에서 다 안 들어오는 장 — 「아래에 더 있어요」를 띄우고, 끝까지 내리면 없앤다(2026-12-22 폰 점검)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const el = boxRef.current; if (!el) return
    // scrollHeight 로 재지 않는다 — 나타나는 움직임 · 폭죽(fixed)이 잠깐 높이에 섞여, 다 보이는데도 단추가 남았다
    const check = () => setMore(((el.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0) - el.clientHeight - el.scrollTop > 12)
    const ro = new ResizeObserver(check)
    ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild)
    el.addEventListener('scroll', check, { passive: true })
    return () => { ro.disconnect(); el.removeEventListener('scroll', check) }
  }, [mounted, idx, picking])

  useEffect(() => {
    const onPop = () => {
      if (!guard.current) return
      guard.current = false
      // 장면을 전체화면으로 보는 중이면 그것만 닫는다(아이폰 옆으로 밀기)
      const film = document.querySelector<HTMLElement>('[data-recap-film] [aria-label="전체화면 닫기"]')
      if (film) film.click()
      else if (exporting) setExporting(false)
      else if (sharing) setSharing(false)
      else if (picking && data) setPicking(false)
      else { setLeaveAsk(true); track('recap_click', { what: 'back_ask' }) }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [exporting, sharing, picking, data])

  // 배경음악 — 처음 열면 소리를 켜고 볼지 먼저 묻는다(2026-12-22 운영진). 고른 뒤에는 위 스피커 단추로 바꾼다
  const sound = useRecapMusic()
  const hasMusic = !!music && !!data
  const asking = hasMusic && !sound.chosen && !picking
  useEffect(() => { if (!hasMusic) return; recapMusic.enter(music!); return () => recapMusic.leave() }, [hasMusic, music])
  // 완주율(2026-12-22 운영진) — recap_view = 본 장(sound = 소리 창) · recap_done = 마지막 기념 카드까지 본 사람.
  //   완주율 = recap_done 사람 수 ÷ recap_view 의 cover 사람 수. 미리보기는 recap_slide 로 따로 남긴다
  const seen = asking ? 'sound' : picking ? null : slide?.key ?? null
  const began = useRef(0)
  const done = useRef(false)
  useEffect(() => {
    if (!seen) return
    if (!live) { track(visitor ? 'recap_shared_view' : 'recap_slide', { key: seen, n: idx + 1 }); return }
    track('recap_view', { key: seen, n: seen === 'sound' ? 0 : idx + 1 })
    if (seen !== 'sound' && !began.current) began.current = now()
    if (idx === last && last > 0 && !done.current) {
      done.current = true
      track('recap_done', { slides: last + 1, sec: Math.round((now() - began.current) / 1000) })
    }
  }, [seen]) // eslint-disable-line react-hooks/exhaustive-deps
  const pid = data?.player.id
  useEffect(() => { if (pid && data?.player.photo_url) void loadSketch(pid) }, [pid, data?.player.photo_url])
  const playIntro = () => {
    if (!pid || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // 선화가 늦으면 기다리지 않고 사진부터 — 여는 장면 때문에 화면이 멈춰 보이지 않게
    let late = false
    const t = setTimeout(() => { late = true; setIntro('done') }, 1700)
    startIntro(); setBeat(false); setIntro('draw')
    loadSketch(pid).then(a => { clearTimeout(t); if (!a && !late) setIntro('done') })
  }
  // 소리를 고르는 창이 없으면 표지가 뜨는 순간 시작한다
  const introRan = useRef(false)
  useEffect(() => { if (mounted && data && !hasMusic && !introRan.current) { introRan.current = true; playIntro() } }, [mounted, data, hasMusic]) // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => {
    if (intro === 'done') return
    let raf = 0
    const tick = () => {
      const t = introTime()
      if (intro === 'draw' && t >= PHOTO_AT) { setIntro('burst'); return }
      if (intro === 'burst' && t >= DRUM_AT) { setBeat(true); setIntro('done'); return }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [intro])
  // 다른 장으로 갔다 돌아오면 끝난 모양으로
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 장이 바뀐 뒤 한 번
  useEffect(() => { if (idx > 0) { setIntro('done'); setBeat(false) } }, [idx])
  const choose = (on: boolean) => { playIntro(); recapMusic.turn(on); track('recap_click', { what: on ? 'sound_on' : 'sound_off' }) }

  // 위 스피커 단추 — 소리만 바꾸고 표지는 다시 그리지 않는다
  const toggleSound = () => { recapMusic.turn(!sound.on); track('recap_click', { what: sound.on ? 'sound_off' : 'sound_on' }) }
  const again = () => { setEnter(0); setIdx(0); recapMusic.rewind(); playIntro() }
  const skipIntro = () => { setIntro('done'); track('recap_click', { what: 'sketch_skip' }) }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return // 전체화면 재생기가 먼저 받은 키(Esc 등)
      // 선수 카드가 위에 떠 있으면 그쪽이 키를 받는다
      if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(d => !d.hasAttribute('data-recap') && !d.hasAttribute('data-recap-leave'))) return
      if (exporting) { if (e.key === 'Escape') setExporting(false); return }
      if (sharing) { if (e.key === 'Escape') setSharing(false); return }
      if (leaveAsk) { if (e.key === 'Escape') setLeaveAsk(false); return }
      if (e.key === 'Escape') { if (!visitor) close(); return }
      if (picking || asking || opening) return
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, close, picking, asking, opening, exporting, sharing, leaveAsk, visitor])

  if (!mounted) return null

  const interactive = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest('button,a,iframe,input,[data-no-tap]')

  // 전체화면 재생기 · 위에 뜬 창 안의 손짓은 넘기기로 치지 않는다(포털 안의 이벤트도 여기로 올라온다)
  const mine = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('.fixed')?.hasAttribute('data-recap')
  const settle = (x: number, ms: number, gone = false) => {
    const el = slideRef.current; if (!el) return
    el.style.transition = ms ? `transform ${ms}ms ease-out, opacity ${ms}ms ease-out` : 'none'
    // 제자리면 transform 을 비운다 — 남아 있으면 안쪽 전체화면 재생기(fixed)가 이 칸에 갇힌다
    el.style.transform = x ? `translateX(${x}px)` : ''
    el.style.opacity = gone ? '0' : ''
  }
  const swipeTo = (d: 1 | -1) => {
    if ((d > 0 && idx >= last) || (d < 0 && idx <= 0)) { settle(0, 180); return }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { go(d, true); return }
    leaving.current = true
    settle(-d * window.innerWidth * 0.7, 160, true)
    setTimeout(() => { leaving.current = false; go(d, true) }, 160)
  }

  return createPortal(
    <div role="dialog" aria-modal="true" data-recap aria-label={`${year} 리캡`} onPointerUp={arm} onKeyUp={arm}
      className="fixed inset-0 z-[45] isolate flex flex-col break-keep transition-colors duration-300"
      style={themeVars(theme)}>
      <style>{`@keyframes rcIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.rc-in>*{animation:rcIn .42s ease-out both}
.rc-in>*:nth-child(2){animation-delay:.08s}.rc-in>*:nth-child(3){animation-delay:.16s}.rc-in>*:nth-child(4){animation-delay:.24s}.rc-in>*:nth-child(n+5){animation-delay:.32s}
@keyframes rcZoom{from{opacity:0;transform:scale(1.12)}to{opacity:1;transform:none}}
@keyframes rcSlam{0%{opacity:0;transform:scale(1.7)}70%{opacity:1;transform:scale(.97)}100%{opacity:1;transform:none}}
.rc-zoom{animation:rcZoom 1.1s cubic-bezier(.2,.7,.2,1) both}.rc-slam{animation:rcSlam .5s cubic-bezier(.3,0,.2,1) .35s both}
/* 여는 장면 — burst 는 노래 6.67초 첫 「탕」(사진 · 번쩍), 연도는 0.345초 뒤 둘째 「탕」에 닿는다. 이름은 그다음 베이스 박자 */
@keyframes rcDevelop{from{opacity:0}}.rc-develop{animation:rcDevelop .3s ease-out both}
@keyframes rcInk{0%{opacity:1;filter:none}30%{opacity:.9;filter:invert(1)}100%{opacity:0;filter:invert(1)}}.rc-ink{animation:rcInk .5s ease-out both}
@keyframes rcStamp{0%{opacity:0;transform:scale(4.2)}35%{opacity:.5}100%{opacity:1;transform:none}}.rc-stamp{animation:rcStamp .24s cubic-bezier(.7,0,1,.6) .105s both}
@keyframes rcQuake{0%,100%{transform:none}12%{transform:translate(0,14px) scale(1.035)}28%{transform:translate(-7px,-6px) scale(1.02)}44%{transform:translate(6px,4px) scale(1.01)}62%{transform:translate(-3px,-2px)}80%{transform:translate(2px,1px)}}.rc-quake{animation:rcQuake .5s linear .345s both}
@keyframes rcTitle{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}.rc-title{animation:rcTitle .16s ease-out .82s both}
@keyframes rcType{0%{opacity:0}1%,99%{opacity:1;box-shadow:2px 0 0 var(--mm-yellow)}100%{opacity:1;box-shadow:none}}.rc-type{opacity:1;animation:rcType .09s linear both}
@keyframes rcFlash{0%{opacity:0}15%{opacity:.85}100%{opacity:0}}.rc-flash{opacity:0;animation:rcFlash .45s ease-out}
@keyframes rcStart{0%{transform:scale(0)}45%{transform:scale(1.1)}100%{transform:none}}
/* 드럼 박자 0.6685초 — 단추가 북소리에 튀어나와 박자마다 살짝 뛴다 */
@keyframes rcBeat{0%{transform:scale(1.045)}55%,100%{transform:none}}.rc-start{animation:rcStart .26s ease-out,rcBeat .6685s ease-out .6685s 24}
@keyframes rcFromR{from{opacity:0;transform:translateX(45%)}to{opacity:1;transform:none}}
@keyframes rcFromL{from{opacity:0;transform:translateX(-45%)}to{opacity:1;transform:none}}
.rc-from-r{animation:rcFromR .26s cubic-bezier(.2,.7,.2,1)}.rc-from-l{animation:rcFromL .26s cubic-bezier(.2,.7,.2,1)}
@keyframes rcSwipe{0%,100%{transform:translateX(12px)}55%{transform:translateX(-12px)}}
.rc-hand{animation:rcSwipe 1.6s ease-in-out infinite}
@keyframes rcPop{0%{transform:scale(0)}70%{transform:scale(1.12)}100%{transform:none}}.rc-pop{animation:rcPop .26s ease-out both}
@keyframes rcNudge{0%,100%{transform:none}30%{transform:rotateY(-16deg)}65%{transform:rotateY(7deg)}}.rc-nudge{animation:rcNudge 1.1s ease-in-out 1s 2 both}
.rc-flip{transition:transform .7s cubic-bezier(.3,.1,.2,1)}
@keyframes rcGrow{from{width:0}}.rc-grow{animation:rcGrow .95s cubic-bezier(.2,.7,.2,1) .3s both}
@keyframes rcWipe{from{clip-path:polygon(0 0,130% 0,100% 100%,0 100%)}to{clip-path:polygon(0 0,0 0,-30% 100%,0 100%)}}.rc-wipe{animation:rcWipe .5s cubic-bezier(.6,0,.2,1) both}
@media (prefers-reduced-motion:reduce){.rc-start{animation:none}.rc-wipe{display:none}.rc-flip{transition:none}.rc-nudge,.rc-pop,.rc-grow,.rc-from-r,.rc-from-l,.rc-hand,.rc-in>*,.rc-zoom,.rc-slam{animation:none}}`}</style>

      <CourtLayer slides={every} slide={slide} show={!picking && !asking && !drawing} />

      <style>{FX_CSS}</style>
      {intro === 'burst' && slide?.key === 'cover' && !picking && <div aria-hidden className="rc-flash absolute inset-0 z-20 pointer-events-none" style={{ background: '#fff' }} />}

      {/* 라이벌 장 — 앞 장(절친)의 흰 바탕이 비스듬히 걷히며 노란 띠 뒤로 남색이 드러난다(2026-12-22 운영진) */}
      {slide?.key === 'rival' && !picking && !asking && (
        <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
          <div className="rc-wipe absolute inset-0" style={{ background: 'var(--mm-yellow)', animationDelay: '.14s' }} />
          <div className="rc-wipe absolute inset-0" style={{ background: '#fff' }} />
        </div>
      )}

      {/* 위 — 진행 막대 · 닫기 */}
      <div className="relative z-30 shrink-0 w-full max-w-xl mx-auto px-16px pt-[calc(8px+env(safe-area-inset-top,0px))]">
        {!picking && !asking && slides.length > 0 && (
          <div className="flex gap-4px" aria-hidden>
            {slides.map((s, i) => (
              <span key={s.key} className="h-1 flex-1 rounded-full transition-colors duration-300" style={{ background: i <= idx ? theme.fg : theme.line }} />
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-8px">
          <span className="flex items-center gap-8px min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- 작은 로고(같은 사이트 파일) */}
            {logo && <img src={logo} alt="" className="w-8 h-8 shrink-0" />}
            <span className="leading-tight">
              <span className="block text-sm font-black whitespace-nowrap">{club}</span>
              <span className="block text-xs font-bold whitespace-nowrap tabular-nums" style={{ color: theme.sub }}>
                {visitor && data ? `${data.player.name}의 ` : ''}{year} 리캡{!picking && !asking && slides.length > 0 ? ` · ${idx + 1}/${slides.length}` : ''}
              </span>
            </span>
          </span>
          <span className="flex items-center">
            {roster.length > 0 && (
              <button type="button" onClick={() => setPicking(p => !p)} aria-pressed={picking}
                className="min-h-11 px-2 text-xs font-bold underline underline-offset-4 whitespace-nowrap cursor-pointer" style={{ color: theme.sub }}>
                {picking ? '리캡으로' : '다른 선수'}
              </button>
            )}
            {hasMusic && sound.chosen && (
              <button type="button" onClick={toggleSound} aria-label={sound.on ? '소리 끄기' : '소리 켜기'}
                className="inline-flex items-center justify-center w-11 h-11 cursor-pointer">
                {sound.on ? <Volume2 size={21} aria-hidden /> : <VolumeX size={21} aria-hidden />}
              </button>
            )}
            {!visitor && <button type="button" onClick={close} aria-label="리캡 닫기" className="inline-flex items-center justify-center w-11 h-11 -mr-2 cursor-pointer">
              <X size={22} aria-hidden />
            </button>}
          </span>
        </div>
      </div>

      {/* 첫 장에서만 — 옆으로 밀거나 눌러서 넘긴다는 안내(누르는 것은 뒤 화면이 받는다) */}
      {!picking && !asking && idx === 0 && last > 0 && intro === 'done' && (
        <div aria-hidden className="absolute right-0 z-10 flex flex-col items-center justify-center gap-8px pointer-events-none overflow-hidden px-16px"
          style={{ top: 'calc(72px + env(safe-area-inset-top,0px))', bottom: '56%' }}>
          <span className="rc-hand inline-flex items-center justify-center w-12 h-12 rounded-full" style={{ background: 'var(--rc-accent)', color: 'var(--mm-ink)' }}><Pointer size={24} /></span>
          <span className="px-8px py-4px text-xs font-black text-center leading-snug whitespace-nowrap" style={{ background: '#1D2532', borderRadius: 8 }}>옆으로 밀거나<br />눌러서 넘겨요</span>
        </div>
      )}

      {/* 가운데 — 한 장. 옆으로 밀기 · 왼쪽 1/4 을 누르면 이전, 나머지는 다음 */}
      <div ref={boxRef} tabIndex={-1} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain outline-none select-none"
        data-no-dblscroll
        style={{ touchAction: 'pan-y' }}
        onDragStart={e => e.preventDefault()}
        onPointerDown={e => {
          swiped.current = false
          start.current = picking || opening || leaving.current || !e.isPrimary || e.button !== 0 || !mine(e.target) || !!(e.target as HTMLElement).closest('[data-own-swipe]') ? null : { x: e.clientX, y: e.clientY, t: e.timeStamp, drag: false }
        }}
        onPointerMove={e => {
          const s = start.current; if (!s || !e.isPrimary) return
          const dx = e.clientX - s.x, dy = e.clientY - s.y
          if (!s.drag) {
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
            swiped.current = true
            if (Math.abs(dx) < Math.abs(dy)) { start.current = null; return }
            s.drag = true
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          // 더 넘길 장이 없는 쪽은 뻑뻑하게
          settle((dx < 0 ? idx >= last : idx <= 0) ? dx * 0.2 : dx, 0)
        }}
        onPointerUp={e => {
          const s = start.current; start.current = null
          if (!s?.drag) return
          const dx = e.clientX - s.x
          if (Math.abs(dx) > 56 || (Math.abs(dx) > 24 && Math.abs(dx) / Math.max(1, e.timeStamp - s.t) > 0.4)) swipeTo(dx < 0 ? 1 : -1)
          else settle(0, 180)
        }}
        onPointerCancel={() => { if (start.current?.drag) settle(0, 180); start.current = null; swiped.current = true }}
        // 밀다가 놓은 자리의 단추는 눌리지 않게(키보드로 누른 것은 detail 0)
        onClickCapture={e => { if (swiped.current && e.detail > 0) { e.preventDefault(); e.stopPropagation() } }}
        onClick={e => {
          if (picking || leaving.current || !mine(e.target) || interactive(e.target) || slide?.noTap) return
          if (opening) return
          go(e.clientX < window.innerWidth * 0.25 ? -1 : 1)
        }}>
        <div className={`@container min-h-full w-full ${slide?.wide && !picking ? 'max-w-xl lg:max-w-4xl' : 'max-w-xl'} mx-auto px-5 py-3 short:py-1.5 tiny:py-0.5 flex flex-col justify-center`}>
          {picking ? (
            <Picker data={data} year={year} roster={roster} onPick={id => { if (id === data?.player.id) setPicking(false); else { guard.current = false; recapMusic.restart(); resetScratch(); router.push(`${base}/recap?player=${id}`) } }} />
          ) : asking ? (
            // 소리 창에서 고르기 전에는 표지를 보이지 않는다(2026-12-22 운영진) — 사진만 미리 받아 둔다
            // eslint-disable-next-line @next/next/no-img-element -- 표지 사진 미리 받기
            data?.player.photo_url ? <img src={data.player.photo_url} alt="" hidden /> : null
          ) : slide ? (
            // 표지에는 rc-in 을 걸지 않는다 — 여는 장면이 끝나는 순간 표지 전체가 다시 나타나며 어두워졌다
            <div key={slide.key} ref={slideRef} className={`${enter > 0 ? 'rc-from-r' : enter < 0 ? 'rc-from-l' : slide.key === 'cover' ? '' : 'rc-in'} flex flex-col gap-16px short:gap-2.5 tiny:gap-2`} aria-live="polite"><IntroCtx.Provider value={intro}>{slide.body()}</IntroCtx.Provider></div>
          ) : (
            <div className="text-center space-y-8px">
              <p className="text-2xl font-black">올해 뛴 기록이 없어요</p>
              <p className="text-sm" style={{ color: theme.sub }}>내년 코트에서 만나요</p>
            </div>
          )}
        </div>
      </div>

      {/* 아래 — 이전 · 다음 */}
      {!picking && !asking && slides.length > 0 && (
        <div className="relative shrink-0 w-full max-w-xl mx-auto px-16px pt-8px tiny:pt-1 pb-[calc(12px+env(safe-area-inset-bottom,0px))] short:pb-[calc(8px+env(safe-area-inset-bottom,0px))] flex gap-8px">
          {more && (
            <button type="button" onClick={() => boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}
              className="absolute left-1/2 -translate-x-1/2 bottom-full mb-4px inline-flex items-center gap-1 min-h-11 px-3 text-xs font-black whitespace-nowrap cursor-pointer"
              style={{ background: theme.btn, color: theme.btnFg, borderRadius: 999, border: `2px solid ${theme.bg}` }}>
              아래에 더 있어요<ChevronDown size={16} aria-hidden />
            </button>
          )}
          {opening ? (
            <div className="flex-1 flex items-end justify-end" style={{ minHeight: `calc(3rem + ${COVER_LIFT})` }}>
              <button type="button" onClick={skipIntro} className="px-1 py-1 text-xs cursor-pointer whitespace-nowrap" style={{ color: theme.sub, opacity: 0.7 }}>건너뛰기</button>
            </div>
          ) : <>
          {idx > 0 && <button type="button" onClick={() => go(-1)} aria-label="이전 장"
            className="mm-press inline-flex items-center justify-center w-12 min-h-12 cursor-pointer"
            style={{ border: `1px solid ${theme.line}`, borderRadius: 'var(--mm-radius-ctl)' }}>
            <ChevronLeft size={20} aria-hidden />
          </button>}
          {idx === last && !visitor && (
            <button type="button" onClick={again} aria-label="처음부터 다시"
              className="mm-press inline-flex items-center justify-center w-12 min-h-12 cursor-pointer"
              style={{ border: `1px solid ${theme.line}`, borderRadius: 'var(--mm-radius-ctl)' }}>
              <RotateCcw size={18} aria-hidden />
            </button>
          )}
          {idx === last && share && (
            <button type="button" onClick={() => { setExporting(true); track('recap_click', { what: 'save_open' }) }}
              className="mm-press flex-1 inline-flex items-center justify-center gap-1.5 min-h-12 text-sm font-bold cursor-pointer whitespace-nowrap"
              style={{ border: `1px solid ${theme.line}`, borderRadius: 'var(--mm-radius-ctl)' }}>
              <Images size={16} aria-hidden />그림 저장
            </button>
          )}
          <button type="button" onClick={() => {
            if (idx !== last) go(1)
            else if (visitor) again()
            else if (share) { setSharing(true); track('recap_click', { what: 'share_open' }) }
            else { setExporting(true); track('recap_click', { what: 'save_open' }) }
          }}
            className={`mm-press flex-1 inline-flex items-center justify-center min-h-12 cursor-pointer whitespace-nowrap ${idx === last && share ? 'gap-1.5 text-sm font-bold' : 'gap-1 text-base font-black'} ${beat && idx === 0 ? 'rc-start' : ''}`}
            style={{ background: theme.btn, color: theme.btnFg, borderRadius: 'var(--mm-radius-ctl)', marginBottom: slide?.key === 'cover' ? COVER_LIFT : undefined }}>
            {idx !== last ? <>{slide?.cta ?? '다음'}<ChevronRight size={18} aria-hidden /></>
              : visitor ? <><RotateCcw size={18} aria-hidden />처음부터 다시</>
              : share ? <><Share2 size={16} aria-hidden />링크 공유</>
              : <><Images size={18} aria-hidden />그림으로 저장</>}
          </button>
          </>}
        </div>
      )}
      {asking && <SoundAsk onPick={choose} />}
      {leaveAsk && <LeaveAsk onStay={() => setLeaveAsk(false)} onLeave={() => router.replace(base)} />}
      {sharing && share && <RecapShare path={share} title={`${data!.player.name}의 ${year} 농구 리캡`} onClose={() => setSharing(false)} />}
      {exporting && <RecapExport slides={every} brand={{ club, logo }} year={year} onClose={() => setExporting(false)} />}
    </div>,
    document.body,
  )
}

/** 뒤로가기를 눌렀을 때 — 정말 나갈지 한 번 묻는다 */
function LeaveAsk({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const btn = 'mm-press flex-1 inline-flex items-center justify-center min-h-12 text-base font-black cursor-pointer whitespace-nowrap'
  return (
    // 「나가기」는 안전장치를 다시 걸지 않게 누르기를 위로 보내지 않는다
    <div role="dialog" aria-modal="true" data-recap-leave aria-labelledby="rc-leave-title" className="absolute inset-0 z-50 flex items-center justify-center px-24px" style={{ background: 'rgba(0,0,0,0.55)' }}>
      <div className="mm-sheet-in w-full max-w-xs p-16px text-center space-y-16px" style={{ background: '#fff', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-card)' }}>
        <p id="rc-leave-title" className="text-xl font-black">리캡을 그만 볼까요?</p>
        <div className="flex gap-8px">
          <button type="button" onPointerUp={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()} onClick={onLeave} className={btn} style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>나가기</button>
          <button type="button" autoFocus onClick={onStay} className={btn} style={{ background: 'var(--mm-yellow)', borderRadius: 'var(--mm-radius-ctl)' }}>계속 보기</button>
        </div>
      </div>
    </div>
  )
}

/** 리캡을 열면 먼저 나오는 창 — 골라야 표지로 넘어간다. 위 닫기(X)는 그대로 눌린다 */
function SoundAsk({ onPick }: { onPick: (on: boolean) => void }) {
  const btn = 'mm-press w-full inline-flex items-center justify-center gap-2 min-h-12 text-base font-black cursor-pointer whitespace-nowrap'
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="rc-sound-title" className="absolute inset-0 z-20 flex items-center justify-center px-24px">
      <div className="mm-sheet-in w-full max-w-xs p-16px text-center space-y-16px" style={{ background: '#fff', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-card)' }}>
        <div className="space-y-4px">
          <p id="rc-sound-title" className="text-xl font-black">음악이 나오는 리캡이에요</p>
          <p className="text-sm whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>보는 중에도 바꿀 수 있어요</p>
        </div>
        <div className="space-y-8px">
          <button type="button" autoFocus onClick={() => onPick(true)} className={btn}
            style={{ background: 'var(--mm-yellow)', borderRadius: 'var(--mm-radius-ctl)' }}><Volume2 size={20} aria-hidden />소리 켜고 보기</button>
          <button type="button" onClick={() => onPick(false)} className={btn}
            style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}><VolumeX size={20} aria-hidden />소리 끄고 보기</button>
        </div>
      </div>
    </div>
  )
}

/** 운영진 미리보기 — 회원에게 열리기 전에 다른 선수 화면을 확인한다 */
function Picker({ data, year, roster, onPick }: { data: RecapData | null; year: number; roster: Person[]; onPick: (id: string) => void }) {
  return (
    <div className="space-y-16px">
      <div>
        <p className="text-xl font-black">누구의 {year}년을 볼까요?</p>
        <p className="text-sm" style={{ color: 'var(--rc-sub)' }}>{data ? '운영진에게만 보이는 미리보기' : '올해 기록이 있는 선수를 골라 주세요'}</p>
      </div>
      <div className="flex flex-wrap gap-8px">
        {roster.map(p => {
          const on = p.id === data?.player.id
          return (
            <button key={p.id} type="button" onClick={() => onPick(p.id)} aria-pressed={on}
              className="min-h-11 px-3 text-sm font-bold whitespace-nowrap cursor-pointer"
              style={{ background: on ? 'var(--rc-accent)' : 'var(--rc-card)', color: on ? 'var(--mm-ink)' : 'var(--rc-fg)', borderRadius: 'var(--mm-radius-chip)' }}>
              {p.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** 흰 장이 아닌 장에서는 마지막 자리에 머문 채 숨는다 — 다시 흰 장이 오면 거기서부터 옮겨 간다 */
function CourtLayer({ slides, slide, show }: { slides: Slide[]; slide?: Slide; show: boolean }) {
  const at = slide ? slides.findIndex(s => s.key === slide.key) : -1
  const near = slides.slice(0, at + 1).reverse().find(s => s.theme === 'paper')
  return <RecapBackdrop spot={courtSpot(slides, near?.key)} show={show && slide?.theme === 'paper'} />
}
