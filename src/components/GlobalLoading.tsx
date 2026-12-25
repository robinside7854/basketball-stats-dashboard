'use client'

// 사이트 전체 「불러오는 중」 표시 (2026-12-17 운영진 — 하이라이트에서 선수를 바꿔도 반응이 없어 「눌린 게 맞나」 싶었다)
//
// 무엇을 잡나: 사람이 누르거나 키를 친 뒤 1.5초 안에 시작된 같은 사이트 요청만
//   ① 화면 이동(Next 의 RSC 요청 — router.push/replace·링크·refresh, 미리 받기 prefetch 는 뺌)
//   ② /api 요청(저장·불러오기 버튼)
//   → 화면 맨 위 노란 진행 막대(0.15초 넘게 걸릴 때) · 0.7초 넘으면 위 가운데 「불러오는 중」 알약
//   · 누른 단추는 끝날 때까지 살짝 깜빡인다(data-mm-busy).
// 뒤에서 도는 요청(드래프트 2초 폴링·알림 확인·방문 측정)은 사람 손이 없어서 잡히지 않는다.
// fetch 를 감싸기만 하고 결과는 그대로 돌려준다 — 요청 동작은 바뀌지 않는다.

import { useEffect, useRef, useState } from 'react'

const USER_WINDOW_MS = 1500
const BAR_DELAY_MS = 150
const PILL_DELAY_MS = 700

function headerOf(init: RequestInit | undefined, req: Request | null, name: string): string | null {
  const h = init?.headers ?? req?.headers
  if (!h) return null
  if (h instanceof Headers) return h.get(name)
  if (Array.isArray(h)) {
    const hit = h.find(([k]) => k.toLowerCase() === name)
    return hit ? hit[1] : null
  }
  const rec = h as Record<string, string>
  for (const k of Object.keys(rec)) if (k.toLowerCase() === name) return rec[k]
  return null
}

function shouldTrack(input: RequestInfo | URL, init?: RequestInit): boolean {
  try {
    const req = typeof Request !== 'undefined' && input instanceof Request ? input : null
    const raw = req ? req.url : input instanceof URL ? input.href : String(input)
    const url = new URL(raw, window.location.href)
    if (url.origin !== window.location.origin) return false
    if (url.pathname.startsWith('/_vercel') || url.pathname.startsWith('/_next/static')) return false
    if (init?.keepalive) return false
    if (headerOf(init, req, 'next-router-prefetch')) return false
    if (headerOf(init, req, 'rsc')) return true
    return url.pathname.startsWith('/api/')
  } catch {
    return false
  }
}

const BUSY_SEL = 'button, a[href], [role="button"], [role="tab"], summary'

export default function GlobalLoading() {
  const [phase, setPhase] = useState<'idle' | 'run' | 'done'>('idle')
  const [width, setWidth] = useState(0)
  const [pill, setPill] = useState(false)
  const [quietPill, setQuietPill] = useState(false)
  const state = useRef({ pending: 0, lastInput: 0, target: null as Element | null, busyEl: null as Element | null })

  useEffect(() => {
    const s = state.current
    let barTimer: ReturnType<typeof setTimeout> | null = null
    let pillTimer: ReturnType<typeof setTimeout> | null = null
    let trickle: ReturnType<typeof setInterval> | null = null
    let doneTimer: ReturnType<typeof setTimeout> | null = null
    let running = false

    const onInput = (e: Event) => {
      s.lastInput = Date.now()
      const t = e.target
      s.target = t instanceof Element ? t.closest(BUSY_SEL) : null
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') onInput(e)
    }

    const clearTimers = () => {
      if (barTimer) clearTimeout(barTimer)
      if (pillTimer) clearTimeout(pillTimer)
      if (trickle) clearInterval(trickle)
      barTimer = pillTimer = trickle = null
    }

    const start = () => {
      if (s.pending > 1) return
      if (doneTimer) { clearTimeout(doneTimer); doneTimer = null }
      if (s.target && s.target.isConnected) {
        s.busyEl = s.target
        s.busyEl.setAttribute('data-mm-busy', '')
      }
      barTimer = setTimeout(() => {
        running = true
        setPhase('run')
        setWidth(25)
        trickle = setInterval(() => {
          setWidth(w => (w < 90 ? w + (90 - w) * 0.08 : w))
        }, 200)
      }, BAR_DELAY_MS)
      pillTimer = setTimeout(() => {
        const html = document.documentElement
        // 기록·드래프트 집중 화면은 막대만(알약이 영상·무대를 가린다)
        setQuietPill(html.classList.contains('mm-rec-focus') || html.classList.contains('mm-draft-focus'))
        setPill(true)
      }, PILL_DELAY_MS)
    }

    const finish = () => {
      if (s.pending > 0) return
      clearTimers()
      setPill(false)
      if (s.busyEl) { s.busyEl.removeAttribute('data-mm-busy'); s.busyEl = null }
      if (!running) { setPhase('idle'); setWidth(0); return }
      running = false
      setWidth(100)
      setPhase('done')
      doneTimer = setTimeout(() => { setPhase('idle'); setWidth(0) }, 350)
    }

    const orig = window.fetch
    const wrapped: typeof window.fetch = (input, init) => {
      const p = orig.call(window, input, init)
      if (Date.now() - s.lastInput > USER_WINDOW_MS || !shouldTrack(input, init)) return p
      s.pending += 1
      start()
      let ended = false
      const end = () => { if (ended) return; ended = true; s.pending = Math.max(0, s.pending - 1); finish() }
      // 화면 이동(RSC)은 첫 조각만 오고 나머지를 흘려 보낸다(loading.tsx 가 있는 화면 — 하이라이트 등).
      //   응답 머리가 왔다고 끝내면 막대가 안 보인다(2026-12-17 운영진) → 본문을 끝까지 받을 때까지 기다린다.
      //   복사본(clone)을 읽을 뿐 원래 응답은 그대로 · 30초 안전망.
      const rsc = (() => {
        const req = typeof Request !== 'undefined' && input instanceof Request ? input : null
        return !!headerOf(init, req, 'rsc')
      })()
      p.then(res => {
        if (!rsc || !res.body) { end(); return }
        let reader: ReadableStreamDefaultReader<Uint8Array>
        try { reader = res.clone().body!.getReader() } catch { end(); return }
        const guard = setTimeout(end, 30000)
        const pump = (): void => {
          reader.read().then(r => { if (r.done) { clearTimeout(guard); end() } else pump() }, () => { clearTimeout(guard); end() })
        }
        pump()
      }, end)
      return p
    }
    window.fetch = wrapped

    window.addEventListener('pointerdown', onInput, true)
    window.addEventListener('click', onInput, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      if (window.fetch === wrapped) window.fetch = orig
      window.removeEventListener('pointerdown', onInput, true)
      window.removeEventListener('click', onInput, true)
      window.removeEventListener('keydown', onKey, true)
      clearTimers()
      if (doneTimer) clearTimeout(doneTimer)
    }
  }, [])

  return (
    <>
      <div
        aria-hidden
        className="mm-loading-bar pointer-events-none fixed inset-x-0 top-0 z-[10000] h-[3px]"
        style={{ opacity: phase === 'idle' ? 0 : phase === 'done' ? 0 : 1, transition: 'opacity 300ms ease 150ms' }}
      >
        <div
          className="h-full"
          style={{
            width: '100%',
            transformOrigin: 'left center',
            transform: `scaleX(${width / 100})`,
            background: '#F2C230',
            borderBottom: '1px solid #1B2A4A',
            transition: phase === 'idle' ? 'none' : 'transform 200ms ease-out',
          }}
        />
      </div>
      {pill && !quietPill && (
        <div
          role="status"
          aria-live="polite"
          className="mm-loading-pill pointer-events-none fixed left-1/2 z-[10000] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-bold"
          style={{
            top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
            background: '#1B2A4A',
            color: '#fff',
          }}
        >
          <svg viewBox="0 0 24 24" className="mm-loading-spin h-4 w-4" aria-hidden>
            <circle cx="12" cy="12" r="10.5" fill="#F08A24" stroke="#7A3B0C" strokeWidth="1.4" />
            <g fill="none" stroke="#7A3B0C" strokeWidth="1.4">
              <path d="M1.5 12h21M12 1.5v21" />
              <path d="M5 4.5c3 2.2 3 12.8 0 15M19 4.5c-3 2.2-3 12.8 0 15" />
            </g>
          </svg>
          불러오는 중
        </div>
      )}
    </>
  )
}
