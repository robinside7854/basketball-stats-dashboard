'use client'
// 드래프트 응원(참관인, 2026-12-14 운영진)
//   세션 설정에서 「참관인 입장」을 켜면 로그인한 회원 누구나 진행 화면을 보고 응원 한마디를 보낸다.
//   보낸 글은 무대 관중석(아래쪽)에서 말풍선으로 떠올라 사라진다 — 참관인·팀장·총무 모두 같은 장면을 본다.
//   · 무대 = [data-cheer-stage] 요소(추첨 화면 "show" 먼저 · 드래프트 무대 "bench") 위에 겹친 고정 층.
//     무대가 화면 밖이면 화면 아래쪽 띠에 띄운다.
//   · 입력 칸은 참관인에게만(팀장·총무는 참가자 채팅이 따로 있다) — 화면 아래 고정.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Send } from 'lucide-react'
import { toast } from 'sonner'
import { useVisiblePolling } from '@/lib/hooks/useVisiblePolling'
import { CHEER_MAX_LEN } from '@/lib/draft/cheer'

interface CheerMsg { id: string; sender_label: string; message: string; created_at: string }
interface Bubble extends CheerMsg { seed: number; mine: boolean; join?: boolean }

const POLL_MS = 2000
const LIFE_MS = 6500
const MAX_ON_SCREEN = 12
/** 입력 칸 높이(아래 여백 계산) */
export const CHEER_BAR_H = 64

/** 말풍선이 뜰 자리 — 무대 아래쪽 55%(관중석). 무대가 화면에 충분히 안 보이면 화면 아래 띠 */
function stageRect(barH: number): { left: number; top: number; width: number; height: number } {
  const vw = window.innerWidth, vh = window.innerHeight
  const pick = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].map(e => e.getBoundingClientRect()).find(r => r.width > 0 && r.height > 0)
  const r = pick('[data-cheer-stage="show"]') ?? pick('[data-cheer-stage="bench"]')
  const bottomLimit = vh - barH
  if (r) {
    const top = Math.max(r.top + r.height * 0.45, 0)
    const bottom = Math.min(r.bottom, bottomLimit)
    const left = Math.max(r.left, 0), right = Math.min(r.right, vw)
    if (bottom - top >= 90 && right - left >= 200) return { left, top, width: right - left, height: bottom - top }
  }
  const h = Math.min(260, vh * 0.35)
  return { left: 0, top: bottomLimit - h, width: vw, height: h }
}

/** 화면에 보이는 관중 캐릭터 중 하나(없으면 null) — seed 로 고른다 */
function pickFan(seed: number): DOMRect | null {
  const vw = window.innerWidth, vh = window.innerHeight
  const fans = [...document.querySelectorAll<HTMLElement>('[data-crowd] [data-fan]')]
    .map(e => e.getBoundingClientRect())
    .filter(r => r.width > 0 && r.left + r.width / 2 > 0 && r.left + r.width / 2 < vw && r.top < vh)
  if (!fans.length) return null
  return fans[Math.min(fans.length - 1, Math.floor(seed * fans.length))]
}

function BubbleView({ b, areaW, areaH, onDone }: { b: Bubble; areaW: number; areaH: number; onDone: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState<number | null>(null)
  const [h, setH] = useState(0)
  // 관중 캐릭터가 있으면(PC 추첨 화면) 그중 한 명 머리 위에서 말풍선이 나온다(2026-12-15 운영진 「관중에서 랜덤으로」)
  const [lift, setLift] = useState(0)
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0
    const room = Math.max(0, areaW - w - 16)
    const fan = pickFan(b.seed)
    const box = ref.current?.offsetParent?.getBoundingClientRect()
    if (fan && box) {
      // 말풍선 꼬리(왼쪽 26px)가 그 관중 머리 가운데를 가리키게 · 칸 밖으로는 안 나가게
      const cx = fan.left + fan.width / 2 - box.left
      // 머리 꼭대기보다 조금 아래(머리에서 솟아오르듯) — 바로 위 팀장 이름표를 오래 가리지 않게
      const headTop = fan.top + fan.height * (40 / 128 + 0.1) - box.top
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 그린 뒤 폭을 재야 자리를 정할 수 있다
      setLeft(Math.min(Math.max(8, cx - 26), Math.max(8, areaW - w - 8)))
      setLift(Math.max(0, box.height - headTop))
    } else {
      setLeft(8 + room * b.seed)
      setLift(0)
    }
    setH(ref.current?.offsetHeight ?? 0)
  }, [areaW, b.seed])
  useEffect(() => { const id = window.setTimeout(() => onDone(b.id), LIFE_MS); return () => window.clearTimeout(id) }, [b.id, onDone])
  // 칸 위 끝에 닿기 전에 다 사라지게 — 칸 테두리에 잘려 네모나게 끊기던 것(2026-12-15 운영진 「공중에서 서서히」).
  //   칸을 자르지 않고(overflow 없음), 오르는 거리는 칸 높이 − 말풍선 높이의 75% 까지만.
  const rise = Math.max(50, (areaH - lift - h - 8) * 0.75)
  return (
    // 「OO 님이 접속했습니다」(2026-12-17 운영진) — 응원과 갈리게 어두운 알약 한 줄(초록 점)
    b.join ? (
    <div ref={ref} className="dch-rise absolute bottom-1 max-w-[calc(100%-16px)]"
      style={{ left: left ?? -9999, bottom: lift ? lift + 4 : undefined, ['--dch-rise' as string]: `-${rise}px`, filter: 'drop-shadow(0 2px 6px #00000066)' }}>
      <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold whitespace-nowrap"
        style={{ background: '#0b1220e6', color: '#e2e8f0', border: '1px solid #ffffff33', fontSize: 'clamp(12px, 1.1vw, 15px)' }}>
        <span aria-hidden className="w-2 h-2 rounded-full" style={{ background: '#22c55e' }} />
        <b style={{ color: '#fff' }}>{b.sender_label}</b> 님이 접속했습니다
      </span>
    </div>
    ) :
    // 보낸 사람 = 남색 이름표(노란 글자) · 메시지 = 그 아래 흰 말풍선(꼬리) — 둘이 한눈에 갈리게(2026-12-14 운영진 「이름과 메시지가 헷갈린다」)
    <div ref={ref} className="dch-rise absolute bottom-1 flex flex-col items-start max-w-[calc(100%-16px)]"
      style={{ left: left ?? -9999, bottom: lift ? lift + 4 : undefined, ['--dch-rise' as string]: `-${rise}px`, filter: 'drop-shadow(0 2px 6px #00000066)' }}>
      <span className="relative z-[1] -mb-1 ml-2 rounded-md px-2.5 py-0.5 font-black whitespace-nowrap"
        style={{ background: b.mine ? '#0f172a' : '#1d2738', color: '#ffd23f', fontSize: 'clamp(12px, 1.15vw, 16px)', border: '1px solid #ffd23f88' }}>
        {b.sender_label}{b.mine ? ' · 나' : ''}
      </span>
      <span className="relative rounded-2xl px-3.5 py-2 font-bold whitespace-nowrap"
        style={{ background: b.mine ? '#ffd23f' : '#ffffff', color: '#0f172a', fontSize: 'clamp(14px, 1.6vw, 20px)' }}>
        {b.message}
        <span aria-hidden className="absolute -bottom-1.5 left-5 w-3 h-3 rotate-45" style={{ background: b.mine ? '#ffd23f' : '#ffffff' }} />
      </span>
    </div>
  )
}

export default function DraftCheer({ leagueId, draftId, code, myName, canSend, polling = true, joins = [] }: {
  leagueId: string
  draftId: string
  /** 팀장·총무면 드래프트 코드(읽기 인가) — 참관인은 로그인 쿠키로 */
  code: string | null
  /** 내 글 표시용(참관인 이름) */
  myName?: string | null
  /** 참관인 — 입력 칸을 보인다 */
  canSend: boolean
  /** 응원 글 받기(참관인 입장을 켠 세션만) */
  polling?: boolean
  /** 「OO 님이 접속했습니다」 — 같은 말풍선 층에 띄운다(2026-12-17 운영진) */
  joins?: { id: string; name: string }[]
}) {
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const lastTsRef = useRef<string | null>(null)
  const seenRef = useRef<Set<string>>(new Set())
  const firstRef = useRef(true)
  const sentIdsRef = useRef<Set<string>>(new Set())

  const push = useCallback((list: CheerMsg[]) => {
    const fresh = list.filter(m => !seenRef.current.has(m.id))
    fresh.forEach(m => seenRef.current.add(m.id))
    if (!fresh.length) return
    setBubbles(prev => [...prev, ...fresh.map(m => ({ ...m, seed: Math.random(), mine: sentIdsRef.current.has(m.id) }))].slice(-MAX_ON_SCREEN))
  }, [])

  const poll = useCallback(async () => {
    const url = `/api/leagues/${leagueId}/drafts/${draftId}/chat?observer=1${lastTsRef.current ? `&after=${encodeURIComponent(lastTsRef.current)}` : ''}`
    const r = await fetch(url, { cache: 'no-store', headers: code ? { 'X-Draft-Code': code } : undefined }).catch(() => null)
    if (!r?.ok) return
    const data = await r.json().catch(() => null) as CheerMsg[] | null
    if (!Array.isArray(data)) return
    if (data.length) lastTsRef.current = data[data.length - 1].created_at
    // 처음 받은 지난 글은 날리지 않는다(들어오자마자 말풍선이 한꺼번에 쏟아지지 않게)
    if (firstRef.current) { firstRef.current = false; data.forEach(m => seenRef.current.add(m.id)); return }
    push(data)
  }, [leagueId, draftId, code, push])
  useEffect(() => { if (polling) void poll() }, [poll, polling])
  useVisiblePolling(() => { if (polling) void poll() }, POLL_MS)
  // 접속 알림 — 새로 들어온 것만(id 로 한 번씩)
  useEffect(() => {
    const fresh = joins.filter(j => !seenRef.current.has(j.id))
    if (!fresh.length) return
    fresh.forEach(j => seenRef.current.add(j.id))
    setBubbles(prev => [...prev, ...fresh.map(j => ({ id: j.id, sender_label: j.name, message: '', created_at: '', seed: Math.random(), mine: false, join: true }))].slice(-MAX_ON_SCREEN))
  }, [joins])

  const done = useCallback((id: string) => setBubbles(prev => prev.filter(b => b.id !== id)), [])

  // 말풍선 자리 — 무대 위치를 따라간다(스크롤·크기 바뀜)
  const barH = canSend ? CHEER_BAR_H : 0
  const [area, setArea] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  useEffect(() => {
    if (!bubbles.length) return
    let raf = 0
    const tick = () => { setArea(stageRect(barH)); raf = requestAnimationFrame(tick) }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [bubbles.length, barH])

  // 입력
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const send = async () => {
    const message = text.trim()
    if (!message || sending) return
    setSending(true)
    const r = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }),
    }).catch(() => null)
    setSending(false)
    const d = await r?.json().catch(() => null) as (CheerMsg & { error?: string }) | null
    if (!r?.ok || !d) { toast.error(d?.error ?? '보내지 못했어요'); return }
    setText('')
    sentIdsRef.current.add(d.id)
    push([d])
  }

  if (typeof document === 'undefined') return null
  return createPortal(
    <>
      <style>{`
        @keyframes dchRise { 0% { transform: translateY(12px) scale(.85); opacity: 0 }
          8% { transform: translateY(0) scale(1); opacity: 1 }
          55% { opacity: 1 }
          100% { transform: translateY(var(--dch-rise)) scale(1.04); opacity: 0 } }
        .dch-rise { animation: dchRise ${LIFE_MS}ms cubic-bezier(.25,.6,.35,1) forwards; will-change: transform, opacity }
        @media (prefers-reduced-motion: reduce) { .dch-rise { animation: none } }
      `}</style>
      {area && bubbles.length > 0 && (
        <div aria-live="polite" className="fixed z-[59] pointer-events-none"
          style={{ left: area.left, top: area.top, width: area.width, height: area.height }}>
          {bubbles.map(b => <BubbleView key={b.id} b={b} areaW={area.width} areaH={area.height} onDone={done} />)}
        </div>
      )}
      {canSend && (
        <form onSubmit={e => { e.preventDefault(); void send() }}
          className="fixed z-[59] inset-x-0 bottom-0 flex justify-center px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-[#05060acc] backdrop-blur-sm">
          <div className="flex w-full max-w-md items-center gap-2">
            <input value={text} maxLength={CHEER_MAX_LEN} onChange={e => setText(e.target.value)}
              aria-label="응원 한마디" placeholder={`응원 한마디 · ${CHEER_MAX_LEN}자`}
              enterKeyHint="send"
              className="min-w-0 flex-1 min-h-11 px-3 rounded-[var(--mm-radius-ctl)] border border-[#ffffff33] bg-[#ffffff] text-base text-[#0f172a] placeholder:text-[#64748b]" />
            <button type="submit" disabled={!text.trim() || sending} aria-label="보내기"
              className="mm-press shrink-0 min-h-11 px-4 inline-flex items-center gap-1.5 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-yellow)] text-[var(--mm-black)] text-sm font-black whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
              <Send size={15} aria-hidden />보내기
            </button>
          </div>
          {myName ? <span className="sr-only">{myName} 이름으로 보내요</span> : null}
        </form>
      )}
    </>,
    document.body,
  )
}
