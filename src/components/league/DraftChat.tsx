'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { Send, MessageCircle, ShieldCheck, X, AlertTriangle } from 'lucide-react'
import { playChatDing } from '@/lib/draftSounds'
import { createClient } from '@/lib/supabase/client'
import { useVisiblePolling } from '@/lib/hooks/useVisiblePolling'
import { textOnBg, accentOrInk, swatchEdge } from '@/lib/util/contrastColor'

interface Team { id: string; name: string; color: string }
interface ChatMsg {
  id: string
  sender_role: 'manager' | 'supervisor'
  team_id: string | null
  sender_label: string
  message: string
  created_at: string
}

interface Props {
  leagueId: string
  draftId: string
  authedCode: string
  teams: Team[]
  /** 본인 식별 (내 메시지 강조용 + ding 자기 메시지 제외) */
  authedRole: 'manager' | 'supervisor' | null
  authedTeamId: string | null
  authedLabel: string | null
  /** open/close 를 부모에서 제어 — 패널 열림 시 본문 폭을 줄여 가리지 않도록 */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /**
   * PC(lg+)에서 340px 고정 사이드바로 띄울지. false 면 어느 폭에서든 FAB → 오버레이만 쓴다.
   * 픽이 시작되기 전(준비·추첨 단계)에는 채팅에 아직 할 말이 없는데 340px 을 상시로 먹으면
   * 정작 봐야 할 준비 현황이 좁아진다. 기본 true(기존 동작).
   */
  pinned?: boolean
  /** 추첨 쇼 위에 띄울 때(2026-12-04 운영진) — 쇼보다 위 층 · 폰은 화면 아래 절반만 덮고 어둡게 깔지 않는다 */
  overShow?: boolean
  /** 모바일 상단 현황 띠 — 채팅이 화면을 덮는 동안에도 누구 차례·몇 초인지 보이게 */
  currentTeamName?: string | null
  currentTeamColor?: string | null
  remainingSeconds?: number | null
  isMyTurn?: boolean
  /** 방금 지명 — 채팅을 연 동안에도 진행을 알게 */
  lastPick?: { team: string; color: string | null; player: string; round: number } | null
}

const POLL_MS = 2500
const DING_COOLDOWN_MS = 1500

export default function DraftChat({ leagueId, draftId, authedCode, teams, authedRole, authedTeamId, authedLabel, open: openProp, onOpenChange, currentTeamName, currentTeamColor, remainingSeconds, isMyTurn, lastPick, pinned = true, overShow = false }: Props) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [openInternal, setOpenInternal] = useState(false)
  const isControlled = openProp !== undefined
  const openRaw = isControlled ? !!openProp : openInternal
  const setOpen = useCallback((next: boolean) => {
    if (!isControlled) setOpenInternal(next)
    onOpenChange?.(next)
  }, [isControlled, onOpenChange])

  // lg+ (≥1024px) 에서는 패널이 항상 떠 있는 사이드바.
  // 모바일에서만 open 토글로 슬라이드 인/아웃. PC 에서는 effectiveOpen=true 로 ding/unread/read 로직 정상 동작.
  const [isLg, setIsLg] = useState(false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(min-width: 1024px)')
    const update = () => setIsLg(mq.matches)
    update()
    mq.addEventListener?.('change', update)
    return () => mq.removeEventListener?.('change', update)
  }, [])
  const open = openRaw || (isLg && pinned)

  const [error, setError] = useState<string | null>(null)
  const lastTsRef = useRef<string | null>(null)
  const openRef = useRef(open)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const teamMap = Object.fromEntries(teams.map(t => [t.id, t]))
  openRef.current = open

  // ── 읽음 상태 ──
  // userKey: 본인 식별 키. localStorage 충돌 방지 (역할+팀+레이블).
  const userKey = `${authedRole ?? 'anon'}_${authedTeamId ?? 'na'}_${authedLabel ?? 'anon'}`
  const lastReadStorageKey = `chat_lastread_${draftId}_${userKey}`
  const lastReadIdRef = useRef<string | null>(null)
  const [, forceRerender] = useState(0) // 안읽음 개수 재계산용

  // 초기 lastReadId 복원 (페이지 새로고침 시 유지)
  useEffect(() => {
    try {
      const stored = typeof window !== 'undefined' ? localStorage.getItem(lastReadStorageKey) : null
      lastReadIdRef.current = stored
      forceRerender(x => x + 1)
    } catch { /* ignore */ }
  }, [lastReadStorageKey])

  // 마지막 ding 시각 — 1.5s 쿨다운
  const lastDingAtRef = useRef<number>(0)

  // 본인 메시지 판정 (강조 + ding 제외용)
  const isMine = useCallback((m: ChatMsg) => {
    if (m.sender_role !== authedRole || m.sender_label !== authedLabel) return false
    return m.sender_role === 'supervisor' || m.team_id === authedTeamId
  }, [authedRole, authedLabel, authedTeamId])

  const fetchMsgs = useCallback(async () => {
    const url = `/api/leagues/${leagueId}/drafts/${draftId}/chat${lastTsRef.current ? `?after=${encodeURIComponent(lastTsRef.current)}` : ''}`
    try {
      const res = await fetch(url, { headers: { 'X-Draft-Code': authedCode } })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setError(/relation|table|does not exist|schema cache/i.test(d.error ?? '')
          ? '채팅을 불러오지 못했습니다. 새로고침해 주세요.'
          : (d.error ?? '채팅을 불러오지 못했습니다'))
        return
      }
      setError(null)
      const data = await res.json() as ChatMsg[]
      if (Array.isArray(data) && data.length > 0) {
        lastTsRef.current = data[data.length - 1].created_at
        setMsgs(prev => {
          const seen = new Set(prev.map(m => m.id))
          const added = data.filter(m => !seen.has(m.id))
          if (added.length > 0) {
            // 새 메시지 도착 — 내가 보낸 게 아닌 게 하나라도 있고, 채팅 닫혀 있을 때 ding
            const hasNonSelf = added.some(m => !isMine(m))
            if (hasNonSelf && !openRef.current) {
              const now = Date.now()
              if (now - lastDingAtRef.current > DING_COOLDOWN_MS) {
                lastDingAtRef.current = now
                try { playChatDing() } catch { /* ignore */ }
              }
            }
            // 열려 있으면 즉시 읽음 처리 (가장 최신 메시지 id 를 lastRead 로)
            if (openRef.current) {
              const lastId = added[added.length - 1].id
              lastReadIdRef.current = lastId
              try { localStorage.setItem(lastReadStorageKey, lastId) } catch { /* ignore */ }
            }
          }
          return [...prev, ...added]
        })
      }
    } catch {
      setError('네트워크 오류로 채팅을 불러오지 못했습니다')
    }
  }, [leagueId, draftId, authedCode, isMine, lastReadStorageKey])

  useEffect(() => { fetchMsgs() }, [fetchMsgs])
  // 탭이 안 보이면 멈춘다 — 폴링이 곧 서버 함수 호출이라 Vercel CPU 한도를 깎는다.
  useVisiblePolling(fetchMsgs, POLL_MS)

  // Supabase Realtime — 새 메시지 INSERT 즉시 fetchMsgs() 재호출 (체감 지연 <200ms)
  // 폴링은 안전망으로 유지. RLS 정책 부재로 이벤트가 발화하지 않으면 폴링이 정상 동작.
  useEffect(() => {
    if (!draftId) return
    const supabase = createClient()
    const channel = supabase.channel(`draft_chat_realtime_${draftId}`)
    let cancelled = false
    channel
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'league_draft_chat', filter: `draft_id=eq.${draftId}` }, () => {
        if (!cancelled) fetchMsgs()
      })
      .subscribe()
    return () => {
      cancelled = true
      try { supabase.removeChannel(channel) } catch { /* ignore */ }
    }
  }, [draftId, fetchMsgs])

  useEffect(() => {
    if (open && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [msgs, open])

  // 모바일 디바이스 뒤로가기 시 채팅만 닫히게 — 페이지 이동/세션 종료 차단.
  // 패널 열림 → history entry 추가 → popstate 시 setOpen(false) 만 실행.
  // 우리가 push 한 entry 는 정확히 한 번만 되돌린다:
  //   - popstate 로 닫혔으면 브라우저가 이미 pop 했으므로 back() 금지
  //   - X/backdrop 으로 닫혔으면 cleanup 에서 back() 1회
  // lg+ (1024px+) 에서는 패널이 항상 열린 고정 사이드바라 trap 불필요 → 모바일에서만 활성화.
  useEffect(() => {
    if (!open) return
    if (typeof window === 'undefined') return
    if (window.matchMedia('(min-width: 1024px)').matches) return
    let pushed = false
    let poppedByBrowser = false
    try { window.history.pushState({ draftChatOpen: true }, ''); pushed = true } catch { /* ignore */ }
    const onPopState = () => { poppedByBrowser = true; setOpen(false) }
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
      if (!pushed || poppedByBrowser) return
      try { window.history.back() } catch { /* ignore */ }
    }
  }, [open, setOpen])

  // 모바일 backdrop 또는 Escape 키로도 닫기.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  // 열림 시 — 모든 현재 메시지를 읽음 처리. 닫혀 있을 때 모인 unread 가 0 으로.
  useEffect(() => {
    if (!open) return
    if (msgs.length === 0) return
    const lastId = msgs[msgs.length - 1].id
    lastReadIdRef.current = lastId
    try { localStorage.setItem(lastReadStorageKey, lastId) } catch { /* ignore */ }
    forceRerender(x => x + 1)
  }, [open, msgs, lastReadStorageKey])

  // 안읽음 개수 — lastReadId 이후의 메시지 중 내가 보낸 게 아닌 것
  // (chat closed 일 때만 의미. open 이면 자동 read 되어 0)
  function computeUnread(): number {
    if (open) return 0
    const lastReadId = lastReadIdRef.current
    if (!lastReadId) {
      // 첫 진입 — 모든 비-자신 메시지가 unread
      return msgs.filter(m => !isMine(m)).length
    }
    const idx = msgs.findIndex(m => m.id === lastReadId)
    if (idx === -1) return msgs.filter(m => !isMine(m)).length
    return msgs.slice(idx + 1).filter(m => !isMine(m)).length
  }
  const unread = computeUnread()

  async function send() {
    const message = input.trim()
    if (!message || sending) return
    setSending(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/drafts/${draftId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Draft-Code': authedCode },
        body: JSON.stringify({ message }),
      })
      if (res.ok) {
        setInput('')
        setError(null)
        fetchMsgs()
      } else {
        const d = await res.json().catch(() => ({}))
        setError(/relation|table|does not exist|schema cache/i.test(d.error ?? '')
          ? '채팅을 불러오지 못했습니다. 새로고침해 주세요.'
          : (d.error ?? '전송 실패'))
      }
    } catch {
      setError('네트워크 오류로 전송하지 못했습니다')
    } finally {
      setSending(false)
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // 렌더링 전략:
  //   • 모바일 (< lg):
  //       - open=false → 우하단 FAB 표시
  //       - open=true  → backdrop + 우측 슬라이드 패널 (88vw)
  //   • PC (lg+):
  //       - 패널이 우측에 항상 고정 (340px). FAB / backdrop / 닫기 버튼 모두 lg:hidden 처리.
  //       - 부모 wrapper 는 lg:pr-[360px] 적용 (본문이 채팅 폭만큼 좌측 차지)
  //
  // 사람 메시지 전용이다 — 총무(시스템) 발화는 f386289a 에서 제거됐고 되살리지 않는다.
  // ─────────────────────────────────────────────────────────────────

  // FAB (모바일 전용, 닫힌 상태에서만 표시)
  const showMobileFab = !open
  const showMobileBackdrop = open && !overShow
  const zTop = overShow ? 'z-[60]' : 'z-40'

  return (
    <>
      {/* 모바일 닫힌 상태 — FAB. lg+ 에서는 패널이 항상 떠 있으므로 표시 안 함. */}
      {showMobileFab && (
        <button onClick={() => setOpen(true)}
          aria-label={unread > 0 ? `채팅 (읽지 않은 메시지 ${unread}건)` : '채팅 열기'}
          className={`mm-press ${pinned ? 'lg:hidden ' : ''}fixed right-4 ${zTop} flex items-center justify-center gap-2 ${overShow ? 'px-3 py-2 min-h-12 min-w-12' : 'px-4 py-3 min-h-16 min-w-16'} rounded-full border-[3px] border-[var(--mm-ink)] bg-[var(--mm-yellow)] hover:brightness-95 text-[var(--mm-black)] shadow-2xl cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]`}
          // 390px 에서 bottom-4 는 운영 패널의 「팀장 지정」 select 위에 그대로 얹혔다(2026-09-18 실측).
          // 한 칸(5.5rem) 올려 폼 컨트롤과 겹치지 않게 한다.
          style={{ bottom: overShow ? 'calc(0.5rem + env(safe-area-inset-bottom))' : 'calc(5.5rem + env(safe-area-inset-bottom))' }}
        >
          <MessageCircle size={overShow ? 22 : 30} />
          <span className="text-base font-bold hidden sm:inline">채팅</span>
          {unread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-6 h-6 px-1.5 rounded-full bg-[#dc2626] text-[#fff] border-2 border-[var(--mm-ink)] text-xs font-black flex items-center justify-center">{unread > 99 ? '99+' : unread}</span>
          )}
        </button>
      )}

      {/* 모바일 열린 상태 backdrop — 탭 시 채팅 닫기. PC 에서는 미렌더 */}
      {showMobileBackdrop && (
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="채팅 닫기 — 채팅창 밖을 탭하세요"
          className={`${pinned ? 'lg:hidden ' : ''}fixed inset-0 z-30 bg-black/60 backdrop-blur-sm cursor-pointer animate-fadeIn`}
        />
      )}

      {/* 본 패널 — 모바일: open=true 일 때만 표시(슬라이드 인). lg+: 항상 표시(고정 사이드바) */}
      {/* 높이는 아래 .draft-chat-panel 에서 100vh → 100dvh 순으로 준다.
          iOS 사파리의 100vh 는 주소창 높이를 빼지 않아 입력창이 화면 밖으로 밀렸다. */}
      <div className={`draft-chat-panel ${open ? 'flex' : 'hidden'} ${pinned ? 'lg:flex' : ''} fixed top-0 right-0 ${zTop} ${overShow ? 'draft-chat-peek' : ''} w-[88vw] max-w-full sm:w-[340px] overflow-hidden flex-col bg-[var(--mm-panel)] border-l border-[var(--mm-rule)] shadow-2xl ${open ? 'animate-slideInRight' : ''}`}>
      <style jsx>{`
        .draft-chat-panel {
          height: 100vh;
          height: 100dvh;
        }
        @keyframes slideInRight {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @media (max-width: 1023px) {
          .draft-chat-peek { top: auto; bottom: 0; width: 100vw; height: 46dvh; border-radius: 16px 16px 0 0; }
        }
        .animate-slideInRight { animation: slideInRight 0.22s ease-out; }
        .animate-fadeIn { animation: fadeIn 0.18s ease-out; }
      `}</style>
      <div className="px-4 py-3 border-b border-[var(--mm-rule)] flex items-center gap-2">
        <MessageCircle size={16} className="text-[var(--mm-yellow-strong)]" />
        <p className="text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap">드래프트 채팅</p>
        <span className="hidden sm:inline text-xs text-[var(--mm-muted)]">단장·총무</span>
        {/* 닫기 버튼: PC 에서는 항상 고정이라 닫을 수 없게 숨김 */}
        <button onClick={() => setOpen(false)} aria-label="채팅 닫기" className={`mm-press ${pinned ? 'lg:hidden ' : ''}ml-auto px-2.5 py-1.5 min-w-[44px] min-h-[44px] flex items-center gap-1 rounded-lg bg-[var(--mm-panel-alt)] text-[var(--mm-ink-soft)] hover:text-[var(--mm-ink)] hover:brightness-95 cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]`}>
          <X size={16} /><span className="text-xs font-bold">닫기</span>
        </button>
      </div>

      {/* 진행 현황 띠 — 모바일에서 채팅이 화면을 덮는 동안에도 누구 차례·몇 초인지 보이게.
          PC 는 본문이 옆에 그대로 있으므로 숨긴다. */}
      {currentTeamName && (
        <div className="lg:hidden px-3 py-2 min-h-11 flex items-center gap-2 border-b border-[var(--mm-rule)] bg-[var(--mm-panel)]">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: currentTeamColor ?? 'var(--mm-muted)' }} aria-hidden />
          <span className="text-sm font-bold text-[var(--mm-ink)] whitespace-nowrap">{currentTeamName}</span>
          {isMyTurn && <span className="shrink-0 px-2 py-0.5 rounded bg-[var(--mm-positive-bg)] text-[var(--mm-positive-fg)] border border-[var(--mm-positive)] text-sm font-black">내 차례</span>}
          {remainingSeconds != null && (
            <span className={`ml-auto shrink-0 text-base font-black font-mono tabular-nums ${remainingSeconds <= 10 ? 'text-[var(--mm-negative)]' : 'text-[var(--mm-ink)]'}`}>
              {remainingSeconds}초
            </span>
          )}
        </div>
      )}

      {lastPick && (
        <div className="lg:hidden px-3 py-1.5 flex flex-wrap items-center gap-x-1.5 border-b border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-sm">
          <span className="text-[var(--mm-muted)] whitespace-nowrap">방금 지명 · {lastPick.round}라운드</span>
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: lastPick.color ?? 'var(--mm-muted)' }} aria-hidden />
          <span className="font-bold text-[var(--mm-ink)] whitespace-nowrap">{lastPick.team}</span>
          <span className="font-black text-[var(--mm-ink)] whitespace-nowrap">→ {lastPick.player}</span>
        </div>
      )}

      {error && (
        <div className="px-3 py-2.5 bg-[var(--mm-yellow-soft)] border-b border-[var(--mm-rule)] flex items-start gap-1.5">
          <AlertTriangle size={14} className="text-[var(--mm-yellow-strong)] mt-0.5 shrink-0" />
          <p className="text-sm text-[var(--mm-yellow-strong)] leading-relaxed">{error}</p>
        </div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {msgs.length === 0 && !error && (
          <p className="text-center text-base text-[var(--mm-muted)] py-8 leading-relaxed">아직 메시지가 없습니다.<br/>첫 메시지를 남겨보세요!</p>
        )}
        {msgs.map(m => {
          const team = m.team_id ? teamMap[m.team_id] : null
          const isSup = m.sender_role === 'supervisor'
          // hex 문자열이 accentOrInk·`color + '33'` 색연산에 들어가므로 CSS 변수를 못 쓴다
          const color = isSup ? '#f59e0b' : (team?.color ?? '#A8A29E')
          const mine = isMine(m)
          return (
            <div key={`chat-${m.id}`} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                {isSup ? <ShieldCheck size={14} style={{ color }} /> : <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: color, boxShadow: swatchEdge(color) }} />}
                <span className="text-xs font-bold" style={{ color: accentOrInk(color) }}>
                  {isSup ? (m.sender_label.startsWith('총무') ? m.sender_label : `총무 · ${m.sender_label}`) : `${team?.name ?? ''} · ${m.sender_label}`}
                </span>
                <span className="text-xs text-[var(--mm-muted)]">{new Date(m.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              {/* 팀 컬러가 흰색이면 하드코딩 text-[var(--mm-ink)] 가 사라진다 → textOnBg 로 대비색 결정 (2026-08-08 핫픽스) */}
              <div className={`max-w-[85%] px-3 py-2 rounded-2xl text-sm sm:text-base break-words leading-relaxed ${mine ? 'rounded-tr-sm' : 'rounded-tl-sm bg-[var(--mm-panel-alt)] text-[var(--mm-ink)]'}`}
                style={mine ? { backgroundColor: color + '33', border: `1px solid ${color}66`, color: 'var(--mm-ink)' } : undefined}>
                {m.message}
              </div>
            </div>
          )
        })}
      </div>

      <div className="p-2.5 border-t border-[var(--mm-rule)] flex gap-2" style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
          placeholder="메시지 입력..."
          maxLength={500}
          aria-label="채팅 메시지 입력"
          className="flex-1 min-w-0 bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] rounded-lg px-3 py-2 min-h-[44px] text-base text-[var(--mm-ink)] placeholder:text-[var(--mm-muted)] focus:outline-none focus:border-[var(--mm-yellow)] focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)]"
        />
        <button onClick={send} disabled={sending || !input.trim()} aria-label="메시지 전송"
          className="mm-press px-4 min-w-[44px] min-h-[44px] rounded-lg bg-[var(--mm-yellow)] hover:brightness-95 disabled:opacity-40 text-[var(--mm-black)] cursor-pointer flex items-center justify-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]">
          <Send size={16} />
        </button>
      </div>
    </div>
    </>
  )
}
