'use client'
// 시즌 리캡 — 한 장씩 넘기는 이야기 화면 (2026-12-21 운영진)
//   · 한 장에 이야기 하나. 저절로 넘어가지 않는다(읽는 속도가 사람마다 다르다) — 누르기 · 옆으로 밀기 · 화살표 키.
//   · 장 내용은 RecapSlides.tsx, 숫자는 lib/recap/compute.ts. 여기는 넘기기 · 닫기 · 진행 막대만.
//   · z-45 — 선수 카드(z-50)가 리캡 위에 뜨게 한다.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Pointer, X } from 'lucide-react'
import { track } from '@vercel/analytics'
import type { RecapData } from '@/lib/recap/types'
import { buildSlides, THEME, type Slide } from './RecapSlides'
import RecapExport, { themeVars } from './RecapExport'

type Person = { id: string; name: string }

export default function RecapStory({ data, year, base, club, logo = null, roster }: {
  data: RecapData | null; year: number; base: string; club: string; logo?: string | null; roster: Person[]
}) {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [idx, setIdx] = useState(0)
  const [picking, setPicking] = useState(!data && roster.length > 0)
  const [exporting, setExporting] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)

  const slides: Slide[] = data ? buildSlides(data, { club, logo }) : []
  const last = slides.length - 1
  const slide = slides[Math.min(idx, Math.max(0, last))]
  const theme = THEME[picking || !slide ? 'navy' : slide.theme]

  const go = useCallback((d: number) => {
    setIdx(i => Math.max(0, Math.min(last, i + d)))
  }, [last])
  const close = useCallback(() => router.push(base), [router, base])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- body 포털은 브라우저에서만 그린다
  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  useEffect(() => { boxRef.current?.scrollTo({ top: 0 }) }, [idx, picking])
  useEffect(() => { if (mounted) boxRef.current?.focus({ preventScroll: true }) }, [mounted])
  useEffect(() => { if (slide && !picking) track('recap_slide', { key: slide.key, n: idx + 1 }) }, [slide?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const isClips = slide?.key === 'clips' && !picking
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 선수 카드가 위에 떠 있으면 그쪽이 키를 받는다
      if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(d => !d.hasAttribute('data-recap'))) return
      if (exporting) { if (e.key === 'Escape') setExporting(false); return }
      if (e.key === 'Escape') { close(); return }
      // 장면 재생 장에서는 화살표가 영상 5초 이동이다(재생기 단축키)
      if (picking || isClips) return
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, close, picking, isClips, exporting])

  if (!mounted) return null

  const interactive = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest('button,a,iframe,input,[data-no-tap]')

  return createPortal(
    <div role="dialog" aria-modal="true" data-recap aria-label={`${year} 리캡`}
      className="fixed inset-0 z-[45] flex flex-col break-keep transition-colors duration-300"
      style={themeVars(theme)}>
      <style>{`@keyframes rcIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.rc-in>*{animation:rcIn .42s ease-out both}
.rc-in>*:nth-child(2){animation-delay:.08s}.rc-in>*:nth-child(3){animation-delay:.16s}.rc-in>*:nth-child(4){animation-delay:.24s}.rc-in>*:nth-child(n+5){animation-delay:.32s}
@keyframes rcTap{0%,100%{transform:scale(1)}50%{transform:scale(.86)}}
@keyframes rcRing{0%{transform:scale(.7);opacity:.9}100%{transform:scale(1.5);opacity:0}}
.rc-tap{animation:rcTap 1.4s ease-in-out infinite}.rc-ring{animation:rcRing 1.4s ease-out infinite}
@keyframes rcZoom{from{opacity:0;transform:scale(1.12)}to{opacity:1;transform:none}}
@keyframes rcSlam{0%{opacity:0;transform:scale(1.7)}70%{opacity:1;transform:scale(.97)}100%{opacity:1;transform:none}}
.rc-zoom{animation:rcZoom 1.1s cubic-bezier(.2,.7,.2,1) both}.rc-slam{animation:rcSlam .5s cubic-bezier(.3,0,.2,1) .35s both}
@media (prefers-reduced-motion:reduce){.rc-in>*,.rc-tap,.rc-ring,.rc-zoom,.rc-slam{animation:none}}`}</style>

      {/* 위 — 진행 막대 · 닫기 */}
      <div className="shrink-0 w-full max-w-xl mx-auto px-4 pt-[calc(8px+env(safe-area-inset-top,0px))]">
        {!picking && slides.length > 0 && (
          <div className="flex gap-1" aria-hidden>
            {slides.map((s, i) => (
              <span key={s.key} className="h-1 flex-1 rounded-full transition-colors duration-300" style={{ background: i <= idx ? theme.fg : theme.line }} />
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- 작은 로고(같은 사이트 파일) */}
            {logo && <img src={logo} alt="" className="w-8 h-8 shrink-0" />}
            <span className="leading-tight">
              <span className="block text-sm font-black whitespace-nowrap">{club}</span>
              <span className="block text-xs font-bold whitespace-nowrap tabular-nums" style={{ color: theme.sub }}>
                {year} 리캡{!picking && slides.length > 0 ? ` · ${idx + 1}/${slides.length}` : ''}
              </span>
            </span>
          </span>
          <span className="flex items-center">
            {roster.length > 0 && (
              <button type="button" onClick={() => setPicking(p => !p)} aria-pressed={picking}
                className="min-h-11 px-2 text-xs font-bold underline underline-offset-4 whitespace-nowrap cursor-pointer" style={{ color: theme.sub }}>
                {picking ? '리캡으로' : '다른 선수 보기'}
              </button>
            )}
            <button type="button" onClick={close} aria-label="리캡 닫기" className="inline-flex items-center justify-center w-11 h-11 -mr-2 cursor-pointer">
              <X size={22} aria-hidden />
            </button>
          </span>
        </div>
      </div>

      {/* 첫 장에서만 — 화면 오른쪽을 눌러도 넘어간다는 안내(누르는 것은 뒤 화면이 받는다) */}
      {!picking && idx === 0 && last > 0 && (
        <div aria-hidden className="absolute right-0 z-10 flex flex-col items-center justify-center gap-2 pointer-events-none overflow-hidden px-3"
          style={{ top: 'calc(72px + env(safe-area-inset-top,0px))', bottom: '56%' }}>
          <span className="relative inline-flex items-center justify-center w-14 h-14">
            <span className="rc-ring absolute inset-0 rounded-full" style={{ border: '2px solid var(--rc-accent)' }} />
            <span className="rc-tap inline-flex items-center justify-center w-12 h-12 rounded-full" style={{ background: 'var(--rc-accent)', color: 'var(--mm-ink)' }}><Pointer size={24} /></span>
          </span>
          <span className="px-2 py-1 text-xs font-black text-center leading-snug whitespace-nowrap" style={{ background: '#1D2532', borderRadius: 8 }}>여기를 눌러도<br />넘어가요</span>
        </div>
      )}

      {/* 영상 장(폰) — 오른쪽 끝 세로 단추. 영상이 폭을 다 써서 누를 빈 곳이 없었다(2026-12-22 운영진) */}
      {!picking && slide?.rail && idx < last && (
        <button type="button" onClick={() => go(1)} aria-label="다음 장"
          className="sm:hidden absolute right-0 z-10 w-12 inline-flex items-center justify-center cursor-pointer"
          style={{ top: 'calc(72px + env(safe-area-inset-top,0px))', bottom: 'calc(80px + env(safe-area-inset-bottom,0px))', background: 'var(--rc-card)', borderRadius: '16px 0 0 16px' }}>
          <ChevronRight size={26} strokeWidth={2.6} aria-hidden />
        </button>
      )}

      {/* 가운데 — 한 장. 왼쪽 1/4 을 누르면 이전, 나머지는 다음 */}
      <div ref={boxRef} tabIndex={-1} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain outline-none"
        data-no-dblscroll
        style={{ touchAction: 'pan-y' }}
        onPointerDown={e => { start.current = { x: e.clientX, y: e.clientY }; swiped.current = false }}
        onPointerUp={e => {
          const s = start.current; start.current = null
          if (!s || picking || interactive(e.target)) return
          const dx = e.clientX - s.x, dy = e.clientY - s.y
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) { swiped.current = true; go(dx < 0 ? 1 : -1) }
          else if (Math.abs(dx) > 10 || Math.abs(dy) > 10) swiped.current = true
        }}
        onPointerCancel={() => { start.current = null; swiped.current = true }}
        onClick={e => {
          if (picking || swiped.current || interactive(e.target) || slide?.noTap) return
          go(e.clientX < window.innerWidth * 0.25 ? -1 : 1)
        }}>
        <div className="min-h-full w-full max-w-xl mx-auto px-5 py-3 flex flex-col justify-center">
          {picking ? (
            <Picker data={data} year={year} roster={roster} onPick={id => { if (id === data?.player.id) setPicking(false); else router.push(`${base}/recap?player=${id}`) }} />
          ) : slide ? (
            <div key={slide.key} className="rc-in flex flex-col gap-4" aria-live="polite">{slide.body({ first: () => setIdx(0), save: () => { setExporting(true); track('recap_click', { what: 'save_open' }) } })}</div>
          ) : (
            <div className="text-center space-y-2">
              <p className="text-2xl font-black">올해 뛴 기록이 없어요</p>
              <p className="text-sm" style={{ color: theme.sub }}>내년 코트에서 만나요</p>
            </div>
          )}
        </div>
      </div>

      {/* 아래 — 이전 · 다음 */}
      {!picking && slides.length > 0 && (
        <div className="shrink-0 w-full max-w-xl mx-auto px-4 pt-2 pb-[calc(12px+env(safe-area-inset-bottom,0px))] flex gap-2">
          <button type="button" onClick={() => go(-1)} disabled={idx === 0} aria-label="이전 장"
            className="mm-press inline-flex items-center justify-center w-12 min-h-12 cursor-pointer disabled:opacity-30"
            style={{ border: `1px solid ${theme.line}`, borderRadius: 'var(--mm-radius-ctl)' }}>
            <ChevronLeft size={20} aria-hidden />
          </button>
          <button type="button" onClick={() => (idx === last ? close() : go(1))}
            className="mm-press flex-1 inline-flex items-center justify-center gap-1 min-h-12 text-base font-black cursor-pointer whitespace-nowrap"
            style={{ background: theme.btn, color: theme.btnFg, borderRadius: 'var(--mm-radius-ctl)' }}>
            {idx === last ? '홈으로' : slide?.cta ?? '다음'}{idx !== last && <ChevronRight size={18} aria-hidden />}
          </button>
        </div>
      )}
      {exporting && <RecapExport slides={slides} brand={{ club, logo }} year={year} onClose={() => setExporting(false)} />}
    </div>,
    document.body,
  )
}

/** 운영진 미리보기 — 회원에게 열리기 전에 다른 선수 화면을 확인한다 */
function Picker({ data, year, roster, onPick }: { data: RecapData | null; year: number; roster: Person[]; onPick: (id: string) => void }) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xl font-black">누구의 {year}년을 볼까요?</p>
        <p className="text-sm" style={{ color: 'var(--rc-sub)' }}>{data ? '운영진에게만 보이는 미리보기' : '올해 기록이 있는 선수를 골라 주세요'}</p>
      </div>
      <div className="flex flex-wrap gap-2">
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
