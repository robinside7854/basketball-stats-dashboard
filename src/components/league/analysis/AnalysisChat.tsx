'use client'
// AI 분석 채팅 (2026-11-29 운영진) — 질문 → 제미나이 답. 회원마다 최근 10개가 저장돼 다시 열면 보인다.
import { useEffect, useRef, useState } from 'react'
import { track } from '@vercel/analytics'
import AnswerView, { answerToText } from './AnswerView'
import { toast } from 'sonner'
import { Sparkles, Send, LogIn, Copy } from 'lucide-react'
import { useCurrentUser } from '@/contexts/LeagueAuthContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'

type Item = { id: string; question: string; answer: string; created_at: string; pending?: boolean }

const EXAMPLES = ['내 약점과 개선점', '우리 팀 약점 3가지', '득점 1위 선수 막는 법', '내 강점 살리는 법']

export default function AnalysisChat({ leagueId }: { leagueId: string }) {
  const { user, loading } = useCurrentUser()
  const { openLogin } = useLeagueEditMode()
  const [items, setItems] = useState<Item[]>([])
  const [ready, setReady] = useState(true)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!user) return
    fetch(`/api/leagues/${leagueId}/ai/chat`).then(r => r.ok ? r.json() : null).then(d => {
      if (!d) return
      setItems([...(d.history as Item[])].reverse())
      setReady(!!d.ready)
    }).catch(() => {})
  }, [leagueId, user])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [items.length])

  async function ask(text: string) {
    const question = text.trim()
    if (question.length < 2 || busy) return
    setBusy(true); setErr(null); setQ('')
    const tmp: Item = { id: 'tmp', question, answer: '', created_at: new Date().toISOString(), pending: true }
    setItems(prev => [...prev, tmp].slice(-10))
    const r = await fetch(`/api/leagues/${leagueId}/ai/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }),
    }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    setBusy(false)
    // 사용 측정(2026-11-29) — 질문 글은 싣지 않는다(개인 정보). 예시 단추인지·성공했는지만
    track('ai_question', { example: EXAMPLES.includes(question), ok: !!(r?.ok && d.item) })
    if (!r?.ok || !d.item) {
      setItems(prev => prev.filter(i => i.id !== 'tmp'))
      setErr(d.error ?? 'AI 응답 실패 · 잠시 뒤 다시'); setQ(question); return
    }
    setItems(prev => [...prev.filter(i => i.id !== 'tmp'), d.item as Item].slice(-10))
  }

  if (loading) return null
  if (!user) {
    return (
      <div className="max-w-2xl mx-auto mm-card p-6 text-center break-keep" style={{ background: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-card)' }}>
        <Sparkles className="mx-auto mb-2" aria-hidden />
        <p className="font-black" style={{ color: 'var(--mm-ink)' }}>AI 분석은 회원 전용.</p>
        <button type="button" onClick={openLogin} className="mt-3 inline-flex items-center gap-1.5 min-h-11 px-4 font-bold cursor-pointer"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <LogIn size={16} aria-hidden />로그인
        </button>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-3 break-keep">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <Sparkles size={20} aria-hidden style={{ color: 'var(--mm-ink)' }} />
          <h1 className="text-xl font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>AI 분석</h1>
        </div>
        <p className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>기록 기반 · 참고용 · 최근 10개 저장 · 질문은 서비스 개선에 쓰여요</p>
      </div>
      {!ready && (
        <p className="px-3 py-2 text-sm font-bold" style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-chip)' }}>
          AI 분석 준비 중. 곧 열려요.
        </p>
      )}

      <div className="flex flex-col gap-3 min-h-[40dvh]">
        {items.length === 0 && (
          <p className="text-sm py-6 text-center" style={{ color: 'var(--mm-muted)' }}>선수 공략법·팀 약점을 물어보세요.</p>
        )}
        {items.map(it => (
          <div key={it.id} className="flex flex-col gap-2">
            <div className="self-end max-w-[85%] px-3 py-2 text-sm font-bold whitespace-pre-wrap"
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: '16px 16px 4px 16px' }}>{it.question}</div>
            <div className="self-stretch px-3 py-3 text-sm leading-relaxed"
              style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: '16px 16px 16px 4px' }}>
              {it.pending ? <span className="mm-shimmer inline-block w-40 h-4 rounded" aria-label="분석 중" /> : (
                <>
                  <AnswerView raw={it.answer} />
                  <div className="flex justify-end mt-2">
                    <button type="button" onClick={() => navigator.clipboard.writeText(answerToText(it.answer, it.question)).then(() => toast.success('복사 완료'), () => toast.error('복사 실패'))}
                      aria-label="답 복사" title="복사"
                      className="inline-flex items-center justify-center w-8 h-8 cursor-pointer"
                      style={{ color: 'var(--mm-muted)', borderRadius: 'var(--mm-radius-chip)' }}>
                      <Copy size={15} aria-hidden />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {err && <p className="text-sm font-bold" role="alert" style={{ color: 'var(--mm-live-bg)' }}>{err}</p>}
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map(x => (
          <button key={x} type="button" disabled={busy || !ready} onClick={() => ask(x)}
            className="min-h-9 px-3 text-xs font-bold cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}>{x}</button>
        ))}
      </div>
      <form onSubmit={e => { e.preventDefault(); void ask(q) }}
        className="sticky bottom-[calc(64px+env(safe-area-inset-bottom,0px))] lg:bottom-4 flex gap-2 p-2"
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
