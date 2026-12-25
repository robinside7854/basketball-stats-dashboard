'use client'
// 리캡을 그림으로 — 인스타그램 스토리 크기(1080×1920) (2026-12-21 운영진)
//   · 고르기 → 「그림 만들기」 → 「공유 · 저장」 두 단계다. 폰 브라우저는 누른 직후에만 공유 창을 열어 줘서,
//     그림을 만들고(몇 초) 나서 한 번 더 눌러야 한다.
//   · 목록의 작은 그림이 곧 저장되는 그림이다(360×640 을 3배로). 단추 · 영상 · 폭죽은 넣지 않는다.
//   · 위아래 여백은 인스타그램이 자기 단추를 덮는 자리라 비워 둔다.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDownToLine, Check, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import RecapBackdrop, { courtSpot } from './RecapBackdrop'
import { StillCtx, THEME, type Brand, type Slide } from './RecapSlides'

const W = 360, H = 640, SIDE = 20, TOP = 112, BOTTOM = 44
const BODY_W = W - SIDE * 2
/** 안드로이드 크롬은 한 번에 열 개까지만 공유한다 */
const SHARE_MAX = 10

export function themeVars(t: (typeof THEME)[keyof typeof THEME]): CSSProperties {
  return {
    background: t.bg, color: t.fg, ['--rc-sub' as string]: t.sub, ['--rc-line' as string]: t.line, ['--rc-card' as string]: t.card,
    ['--rc-accent' as string]: t.accent, ['--rc-fg' as string]: t.fg, ['--rc-foe-fg' as string]: t.fg === '#fff' ? 'var(--mm-ink)' : '#fff', ['--rc-hi-bg' as string]: t.hiBg, ['--rc-hi-fg' as string]: t.hiFg,
  }
}

/** 내용이 길면 줄여서 한 장에 담는다 */
function Fit({ top, children }: { top: number; children: ReactNode }) {
  const BODY_H = H - top - BOTTOM
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const fit = () => {
      for (let s = 1; s >= 0.5; s -= 0.03) {
        el.style.width = `${BODY_W / s}px`
        const h = el.offsetHeight * s
        if (h <= BODY_H || s < 0.53) {
          el.style.transform = `scale(${s})`
          el.style.top = `${Math.max(0, (BODY_H - h) / 2)}px`
          break
        }
      }
    }
    fit()
    let alive = true
    document.fonts?.ready.then(() => { if (alive) fit() })
    return () => { alive = false }
  }, [BODY_H])
  return (
    <div className="absolute" style={{ left: SIDE, top, width: BODY_W, height: BODY_H }}>
      <div ref={ref} className="@container absolute left-0 flex flex-col gap-16px" style={{ width: BODY_W, transformOrigin: '0 0' }}>{children}</div>
    </div>
  )
}

function Frame({ slide, spot, brand, year, nodeRef }: { slide: Slide; /** 흰 장이면 코트 선 자리, 아니면 -1 */ spot: number; brand: Brand; year: number; nodeRef: (n: HTMLDivElement | null) => void }) {
  const t = THEME[slide.theme]
  return (
    <div ref={nodeRef} className="relative isolate overflow-hidden break-keep text-left" style={{ width: W, height: H, ...themeVars(t) }}>
      {spot >= 0 && <RecapBackdrop spot={spot} />}
      {/* 기념 카드(still)는 카드 안에 로고와 이름이 있다 */}
      {!slide.still && <div className="absolute flex items-center gap-8px" style={{ left: SIDE, top: 50 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 그림으로 저장할 때 같은 그림을 다시 읽는다 */}
        {brand.logo && <img src={brand.logo} alt="" className="w-9 h-9" />}
        <span className="leading-tight">
          <span className="block text-sm font-black whitespace-nowrap">{brand.club}</span>
          <span className="block text-xs font-bold whitespace-nowrap" style={{ color: t.sub }}>{year} 리캡</span>
        </span>
      </div>}
      <Fit top={slide.still ? 44 : TOP}>{slide.still ? slide.still() : slide.body()}</Fit>
    </div>
  )
}

export default function RecapExport({ slides, brand, year, onClose }: { slides: Slide[]; brand: Brand; year: number; onClose: () => void }) {
  const list = useMemo(() => slides.filter(s => s.name), [slides])
  const [picked, setPicked] = useState<Set<string>>(() => new Set(list.map(s => s.key)))
  const [made, setMade] = useState(0)
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState<File[] | null>(null)
  const [shared, setShared] = useState(0)
  const nodes = useRef(new Map<string, HTMLDivElement>())
  const grid = useRef<HTMLDivElement>(null)
  const stop = useRef(false)

  const reset = () => { setFiles(null); setShared(0) }
  const toggle = (k: string) => { if (busy) return; reset(); setPicked(p => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n }) }
  const all = picked.size === list.length

  const make = async () => {
    if (busy || !picked.size) return
    setBusy(true); setMade(0); stop.current = false
    try {
      const { toBlob, getFontEmbedCSS } = await import('html-to-image')
      const targets = list.filter(s => picked.has(s.key))
      const out: File[] = []
      // 글꼴은 한 번만 받아 모든 장이 같이 쓴다 — 첫 장만 보면 표지를 빼고 고를 때 숫자 글꼴이 빠진다
      const fontEmbedCSS = await getFontEmbedCSS(grid.current!)
      const ios = /iPhone|iPad/i.test(navigator.userAgent)
      for (const s of targets) {
        const node = nodes.current.get(s.key); if (!node || stop.current) return
        // 사진이 다 온 뒤에 찍는다(길어도 6초) — NBA 사진은 우리 서버를 거쳐 조금 늦게 온다
        const wait = [...node.querySelectorAll('img')].filter(i => !i.complete).map(i => new Promise(ok => { i.addEventListener('load', ok, { once: true }); i.addEventListener('error', ok, { once: true }) }))
        if (wait.length) await Promise.race([Promise.all(wait), new Promise(ok => setTimeout(ok, 6000))])
        await new Promise(ok => setTimeout(ok, 50))
        const opt = { width: W, height: H, pixelRatio: 3, cacheBust: true, fontEmbedCSS, backgroundColor: getComputedStyle(node).backgroundColor }
        // 아이폰 사파리는 첫 번째 그림에 사진이 빠지는 일이 있어 한 번 버린다
        if (ios) await toBlob(node, opt)
        const blob = await toBlob(node, opt)
        if (!blob) throw new Error('빈 그림')
        out.push(new File([blob], `recap-${year}-${String(out.length + 1).padStart(2, '0')}.png`, { type: 'image/png' }))
        setMade(out.length)
      }
      setFiles(out); track('recap_click', { what: 'save_make', n: out.length })
    } catch { toast.error('그림을 만들지 못했어요 · 다시 눌러 주세요') } finally { setBusy(false) }
  }

  const phone = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
  const batch = files?.slice(shared, shared + SHARE_MAX) ?? []
  const canShare = phone && batch.length > 0 && !!navigator.canShare?.({ files: batch })
  const share = async () => {
    try {
      await navigator.share({ files: batch })
      setShared(n => n + batch.length); track('recap_click', { what: 'save_shared', n: batch.length })
    } catch (e) { if ((e as Error).name !== 'AbortError') toast.error('공유 창을 열지 못했어요 · 내려받기를 눌러 주세요') }
  }
  const download = async () => {
    for (const f of files ?? []) {
      const url = URL.createObjectURL(f), a = document.createElement('a')
      a.href = url; a.download = f.name
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      // 한꺼번에 누르면 브라우저가 첫 장만 받는다
      await new Promise(r => setTimeout(r, 350))
    }
    toast.success(`그림 ${files?.length ?? 0}장을 내려받았어요`); track('recap_click', { what: 'save_downloaded', n: files?.length ?? 0 })
  }
  const close = () => { stop.current = true; onClose() }

  const main = 'mm-press flex-1 inline-flex items-center justify-center gap-2 min-h-12 px-3 text-base font-black whitespace-nowrap cursor-pointer disabled:opacity-60'
  return (
    <div className="absolute inset-0 z-40 flex flex-col" data-recap-export style={themeVars(THEME.paper)}>
      <div className="shrink-0 w-full max-w-3xl mx-auto px-16px pt-[calc(8px+env(safe-area-inset-top,0px))]">
        <div className="flex items-center justify-between gap-8px">
          <h2 className="text-xl font-black whitespace-nowrap">그림으로 저장</h2>
          <button type="button" onClick={close} aria-label="그림 저장 닫기" className="inline-flex items-center justify-center w-11 h-11 -mr-2 cursor-pointer"><X size={22} aria-hidden /></button>
        </div>
        <div className="flex items-center justify-between gap-8px">
          <p className="text-sm" style={{ color: 'var(--rc-sub)' }}>인스타 스토리 크기 · <b className="whitespace-nowrap tabular-nums" style={{ color: 'var(--rc-fg)' }}>{picked.size}장 고름</b></p>
          <button type="button" disabled={busy} onClick={() => { reset(); setPicked(all ? new Set() : new Set(list.map(s => s.key))) }}
            className="min-h-11 text-sm font-bold underline underline-offset-4 whitespace-nowrap cursor-pointer disabled:opacity-60">{all ? '모두 빼기' : '모두 고르기'}</button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div ref={grid} className="w-full max-w-3xl mx-auto px-16px py-8px grid grid-cols-3 sm:grid-cols-5 gap-8px">
          <StillCtx.Provider value={true}>
            {list.map(s => {
              const on = picked.has(s.key)
              return (
                <div key={s.key} className="relative">
                  <Thumb><Frame slide={s} spot={courtSpot(slides, s.key)} brand={brand} year={year} nodeRef={n => { if (n) nodes.current.set(s.key, n); else nodes.current.delete(s.key) }} /></Thumb>
                  <p className="mt-4px text-xs font-bold text-center whitespace-nowrap">{s.name}</p>
                  {/* 고르는 단추는 그림 위에 덮는다 — 저장되는 그림 안에는 아무것도 넣지 않는다 */}
                  <button type="button" onClick={() => toggle(s.key)} aria-pressed={on} aria-label={`${s.name} ${on ? '빼기' : '고르기'}`}
                    className="absolute inset-0 cursor-pointer" style={{ borderRadius: 12, outline: on ? '3px solid var(--mm-ink)' : '1px solid var(--mm-rule)', background: on ? 'transparent' : 'rgba(255,255,255,0.55)' }}>
                    <span className="absolute right-1.5 top-1.5 inline-flex items-center justify-center w-6 h-6 rounded-full" style={{ background: on ? 'var(--mm-yellow)' : '#fff', color: 'var(--mm-ink)', border: '2px solid var(--mm-ink)' }}>{on && <Check size={14} strokeWidth={3.4} aria-hidden />}</span>
                  </button>
                </div>
              )
            })}
          </StillCtx.Provider>
        </div>
      </div>
      <div className="shrink-0 w-full max-w-3xl mx-auto px-16px pt-8px pb-[calc(12px+env(safe-area-inset-bottom,0px))]" aria-live="polite">
        {files ? (
          <div className="flex gap-8px">
            {canShare && (
              <button type="button" onClick={share} className={main} style={{ background: 'var(--mm-yellow)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-ctl)' }}>
                <Share2 size={18} aria-hidden />{shared > 0 ? `나머지 ${batch.length}장 공유` : files.length > SHARE_MAX ? `먼저 ${batch.length}장 공유` : '공유하기'}
              </button>
            )}
            <button type="button" onClick={download} className={main} style={{ background: 'var(--mm-ink)', color: '#fff', borderRadius: 'var(--mm-radius-ctl)' }}>
              <ArrowDownToLine size={18} aria-hidden />내려받기
            </button>
          </div>
        ) : (
          <button type="button" onClick={make} disabled={busy || !picked.size} className={`${main} w-full`} style={{ background: 'var(--mm-ink)', color: '#fff', borderRadius: 'var(--mm-radius-ctl)' }}>
            {busy ? `그림 만드는 중 ${made}/${picked.size}` : picked.size ? `그림 ${picked.size}장 만들기` : '저장할 장을 골라 주세요'}
          </button>
        )}
      </div>
    </div>
  )
}

/** 360×640 을 칸 폭에 맞춰 줄여 보여 준다 */
function Thumb({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0.3)
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const ro = new ResizeObserver(() => setK(el.clientWidth / W))
    ro.observe(el); return () => ro.disconnect()
  }, [])
  return (
    <div ref={ref} aria-hidden inert className="relative w-full overflow-hidden" style={{ aspectRatio: `${W} / ${H}`, borderRadius: 12 }}>
      <div style={{ width: W, height: H, transform: `scale(${k})`, transformOrigin: '0 0' }}>{children}</div>
    </div>
  )
}
