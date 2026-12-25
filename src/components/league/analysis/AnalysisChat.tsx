'use client'
// AI 분석 채팅 (2026-11-29 운영진) — 질문 → 제미나이 답. 회원마다 최근 10개가 저장돼 다시 열면 보인다.
import { useEffect, useRef, useState } from 'react'
import { track } from '@vercel/analytics'
import AnswerView, { answerToText } from './AnswerView'
import { toast } from 'sonner'
import { Sparkles, Send, LogIn, Copy, CornerDownRight, X, UserRound } from 'lucide-react'
import { TOPICS, ALL_TOPIC_QS, FEATURED_QS, needsPlayer, fillPlayer, incompleteQuestion } from '@/lib/ai/questionTopics'
import { useCurrentUser } from '@/contexts/LeagueAuthContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'

type Item = { id: string; question: string; answer: string; created_at: string; pending?: boolean }

/** 답에 붙은 「이어서 물어보기」(서버가 정함) */
function followOf(raw: string): string[] {
  try { const a = JSON.parse(raw) as { follow?: unknown }; return Array.isArray(a.follow) ? a.follow.filter((x): x is string => typeof x === 'string').slice(0, 3) : [] } catch { return [] }
}
const chipStyle = { background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }

export default function AnalysisChat({ leagueId }: { leagueId: string }) {
  const { user, loading } = useCurrentUser()
  const { openLogin } = useLeagueEditMode()
  const [items, setItems] = useState<Item[]>([])
  const [ready, setReady] = useState(true)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [topic, setTopic] = useState(TOPICS[0].key)
  const [players, setPlayers] = useState<string[]>([])
  const [picking, setPicking] = useState<string | null>(null) // 빈칸 질문 — 선수 고르는 중
  const [find, setFind] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  // 다른 화면에서 질문을 들고 온 경우(?q= · 선수 카드 「AI 막는 법」, 2026-12-05) — 한 번만 묻는다
  const linkedQ = useRef<{ q: string; from: string } | null>(null)
  const [historyLoaded, setHistoryLoaded] = useState(false)

  useEffect(() => {
    if (!user) return
    fetch(`/api/leagues/${leagueId}/ai/chat`).then(r => r.ok ? r.json() : null).then(d => {
      if (!d) return
      setItems([...(d.history as Item[])].reverse())
      setReady(!!d.ready)
      setPlayers(Array.isArray(d.players) ? d.players : [])
    }).catch(() => {}).finally(() => setHistoryLoaded(true))
  }, [leagueId, user])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    const lq = sp.get('q')?.trim()
    if (lq) {
      linkedQ.current = { q: lq.slice(0, 200), from: sp.get('from') ?? 'link' }
      sp.delete('q'); sp.delete('from')
      const rest = sp.toString()
      window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''))
    }
  }, [])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [items.length])

  // 들고 온 질문은 기록을 받은 뒤 한 번 묻는다(기록이 나중에 와서 방금 답을 덮지 않게)
  useEffect(() => {
    if (!historyLoaded || !ready || !linkedQ.current || busy) return
    const { q: lq } = linkedQ.current
    void ask(lq).finally(() => { linkedQ.current = null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyLoaded, ready])

  async function ask(text: string) {
    const question = text.trim()
    if (busy) return
    const short = incompleteQuestion(question)
    if (short) { setErr(short); return }
    const via = linkedQ.current?.q === question ? linkedQ.current.from : ALL_TOPIC_QS.includes(question) ? 'topic' : (followOf(items[items.length - 1]?.answer ?? '').includes(question) ? 'follow' : (picking ? 'player' : 'typed'))
    setBusy(true); setErr(null); setQ(''); setPicking(null); setFind('')
    const tmp: Item = { id: 'tmp', question, answer: '', created_at: new Date().toISOString(), pending: true }
    setItems(prev => [...prev, tmp].slice(-10))
    const r = await fetch(`/api/leagues/${leagueId}/ai/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }),
    }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    setBusy(false)
    // 사용 측정(2026-11-29) — 질문 글은 싣지 않는다(개인 정보). 예시 단추인지·성공했는지만
    //   via = 주제 단추 · 선수 고르기 · 이어서 물어보기 · 직접 입력 (2026-12-01)
    track('ai_question', { example: via !== 'typed', via, ok: !!(r?.ok && d.item) })
    if (!r?.ok || !d.item) {
      setItems(prev => prev.filter(i => i.id !== 'tmp'))
      setErr(d.error ?? 'AI 응답 실패 · 잠시 뒤 다시'); setQ(question); return
    }
    setItems(prev => [...prev.filter(i => i.id !== 'tmp'), d.item as Item].slice(-10))
  }

  if (loading) return null
  if (!user) {
    return (
      <div className="max-w-2xl mx-auto mm-card p-24px text-center break-keep" style={{ background: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-card)' }}>
        <Sparkles className="mx-auto mb-8px" aria-hidden />
        <p className="font-black" style={{ color: 'var(--mm-ink)' }}>AI 분석은 회원 전용.</p>
        <button type="button" onClick={openLogin} className="mt-16px inline-flex items-center gap-1.5 min-h-11 px-4 font-bold cursor-pointer"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <LogIn size={16} aria-hidden />로그인
        </button>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-16px break-keep">
      <div className="flex flex-col gap-4px">
        <div className="flex items-center gap-8px">
          <Sparkles size={20} aria-hidden style={{ color: 'var(--mm-ink)' }} />
          <h1 className="text-xl font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>AI 분석</h1>
        </div>
        {/* AI 분석 「핵심만」 1단계(2026-12-05 운영진): 안내 네 줄은 대화가 없을 때만 — 대화 중엔 한 줄 */}
        {items.length === 0 ? (
          <>
            <p className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>경기 기록 숫자로 답해요.</p>
            <p className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>전술 그림·영상 판단은 못 해요.</p>
            <p className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>참고용 · 최근 10개 저장 · 질문은 개선에 활용</p>
          </>
        ) : (
          <p className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>참고용 · 기록 숫자로만 답해요</p>
        )}
      </div>
      {!ready && (
        <p className="px-16px py-8px text-sm font-bold" style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-chip)' }}>
          AI 분석 준비 중. 곧 열려요.
        </p>
      )}

      <div className="flex flex-col gap-16px min-h-[40dvh]">
        {/* 첫 화면 = 가장 많이 물은 질문 셋을 큰 카드로(2026-12-05 운영진 — 7일 60개 중 18개가 이 셋). 아래 주제 단추에서는 같은 질문을 빼 겹치지 않게 */}
        {items.length === 0 && (
          <div className="grid gap-8px sm:grid-cols-3 py-8px">
            {FEATURED_QS.map(f => (
              <button key={f.q} type="button" disabled={busy || !ready}
                onClick={() => { track('ai_click', { what: 'featured' }); void ask(f.q) }}
                className="mm-press flex items-center gap-3 min-h-[64px] px-4 py-3 text-left cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)', boxShadow: 'var(--mm-shadow-sm)' }}>
                <Sparkles size={18} aria-hidden className="shrink-0" style={{ color: 'var(--mm-yellow-strong)' }} />
                <span className="min-w-0">
                  <span className="block text-base font-black" style={{ color: 'var(--mm-ink)' }}>{f.q}</span>
                  <span className="block text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>{f.hint}</span>
                </span>
              </button>
            ))}
            <p className="sm:col-span-3 pt-4px text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>다른 질문은 아래 주제에서.</p>
          </div>
        )}
        {items.map((it, idx) => (
          <div key={it.id} className="flex flex-col gap-8px">
            <div className="self-end max-w-[85%] px-16px py-8px text-sm font-bold whitespace-pre-wrap"
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: '16px 16px 4px 16px' }}>{it.question}</div>
            <div className="self-stretch px-16px py-16px text-sm leading-relaxed"
              style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: '16px 16px 16px 4px' }}>
              {it.pending ? <span className="mm-shimmer inline-block w-40 h-4 rounded" aria-label="분석 중" /> : (
                <>
                  <AnswerView raw={it.answer} />
                  <div className="flex justify-end mt-8px">
                    <button type="button" onClick={() => { track('ai_click', { what: 'copy' }); void navigator.clipboard.writeText(answerToText(it.answer, it.question)).then(() => toast.success('복사 완료'), () => toast.error('복사 실패')) }}
                      aria-label="답 복사" title="복사"
                      className="inline-flex items-center justify-center w-11 h-11 cursor-pointer"
                      style={{ color: 'var(--mm-muted)', borderRadius: 'var(--mm-radius-chip)' }}>
                      <Copy size={15} aria-hidden />
                    </button>
                  </div>
                </>
              )}
            </div>
            {idx === items.length - 1 && !it.pending && !busy && followOf(it.answer).length > 0 && (
              <div className="flex flex-col gap-8px">
                <p className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>이어서 물어보기</p>
                <div className="flex flex-wrap gap-8px">
                  {followOf(it.answer).map(x => (
                    <button key={x} type="button" disabled={!ready} onClick={() => ask(x)}
                      className="inline-flex items-center gap-1 min-h-11 px-3 text-sm font-bold cursor-pointer disabled:opacity-50 text-left"
                      style={{ ...chipStyle, background: 'var(--mm-panel)' }}>
                      <CornerDownRight size={14} aria-hidden className="shrink-0" />{x}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {err && <p className="text-sm font-bold" role="alert" style={{ color: 'var(--mm-live-bg)' }}>{err}</p>}
      {/* 주제별 질문 단추(2026-12-01) — 주제 하나에 4개 이하 · {p} 는 선수 고르기 */}
      <div className="flex flex-col gap-8px">
        <div className="mm-seg gap-4px" role="tablist" aria-label="질문 주제">
          {TOPICS.map(t => {
            const on = t.key === topic
            return (
              <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => { track('ai_click', { what: `topic_${t.key}` }); setTopic(t.key); setPicking(null) }}
                className="min-h-11 px-2 text-sm font-black cursor-pointer whitespace-nowrap"
                style={on ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)', border: '1px solid var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' } : chipStyle}>{t.label}</button>
            )
          })}
        </div>
        {picking ? (
          <div className="flex flex-col gap-8px p-8px" style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
            <div className="flex items-center gap-8px">
              <p className="flex-1 text-sm font-black" style={{ color: 'var(--mm-ink)' }}>「{fillPlayer(picking, 'OO')}」 · 선수 고르기</p>
              <button type="button" aria-label="닫기" onClick={() => { track('ai_click', { what: 'pick_close' }); setPicking(null); setFind('') }}
                className="inline-flex items-center justify-center w-9 h-9 cursor-pointer" style={{ color: 'var(--mm-muted)' }}><X size={18} aria-hidden /></button>
            </div>
            <input value={find} onChange={e => setFind(e.target.value)} placeholder="이름 찾기" aria-label="이름 찾기"
              className="min-h-10 px-3 text-base outline-none" style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }} />
            <div className="flex flex-wrap gap-8px max-h-56 overflow-y-auto">
              {players.filter(n => n.replace(/\s/g, '').includes(find.replace(/\s/g, ''))).map(n => (
                <button key={n} type="button" disabled={busy || !ready} onClick={() => ask(fillPlayer(picking, n))}
                  className="min-h-11 px-3 text-sm font-bold cursor-pointer whitespace-nowrap disabled:opacity-50" style={chipStyle}>{n}</button>
              ))}
              {players.length === 0 && <p className="text-sm" style={{ color: 'var(--mm-muted)' }}>목록 불러오기 실패 · 이름 직접 입력</p>}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-8px">
            {(TOPICS.find(t => t.key === topic)?.qs ?? []).filter(x => items.length > 0 || !FEATURED_QS.some(f => f.q === x)).map(x => (
              <button key={x} type="button" disabled={busy || !ready}
                onClick={() => (needsPlayer(x) ? (players.length ? setPicking(x) : setQ(fillPlayer(x, ''))) : ask(x))}
                className="inline-flex items-center gap-1 min-h-11 px-3 text-sm font-bold cursor-pointer disabled:opacity-50" style={chipStyle}>
                {needsPlayer(x) && <UserRound size={14} aria-hidden className="shrink-0" />}
                {needsPlayer(x) ? fillPlayer(x, 'OO') : x}
              </button>
            ))}
          </div>
        )}
      </div>
      <form onSubmit={e => { e.preventDefault(); void ask(q) }}
        className="sticky bottom-[calc(64px+env(safe-area-inset-bottom,0px))] lg:bottom-4 flex gap-8px p-8px"
        style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)', boxShadow: 'var(--mm-shadow-md)' }}>
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={500} disabled={busy || !ready}
          placeholder="예: OO 선수 막는 법" aria-label="질문"
          className="flex-1 min-w-0 min-h-11 px-3 text-base bg-transparent outline-none" style={{ color: 'var(--mm-ink)' }} />
        <button type="submit" disabled={busy || !ready || q.trim().length < 2} aria-label="보내기"
          className="shrink-0 inline-flex items-center justify-center w-11 h-11 cursor-pointer disabled:opacity-40"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <Send size={18} aria-hidden />
        </button>
      </form>
    </div>
  )
}
