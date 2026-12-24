'use client'
// 리캡 링크 공유 창 (2026-12-24 운영진) — 회원이 아니어도 열린다는 것을 먼저 알리고, 그다음에 링크를 준다.
import { useState } from 'react'
import { Check, Copy, Link2Off, Globe, Share2, Users, X } from 'lucide-react'
import { track } from '@vercel/analytics'

const NOTES = [
  { Icon: Globe, text: '회원이 아니어도 로그인 없이 열려요' },
  { Icon: Users, text: '함께 나온 동료 이름과 사진도 보여요' },
  { Icon: Link2Off, text: '한 번 보낸 링크는 되돌릴 수 없어요' },
]

export default function RecapShare({ path, year, onClose }: { path: string; year: number; onClose: () => void }) {
  const [state, setState] = useState<'ready' | 'copied' | 'failed'>('ready')
  const [canSend] = useState(() => typeof navigator !== 'undefined' && !!navigator.share)
  const url = `${window.location.origin}${path}`
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setState('copied'); track('recap_click', { what: 'link_copy' }) }
    catch { setState('failed') }
  }
  // 공유 창을 그냥 닫은 것은 실패가 아니다
  const send = async () => {
    try { await navigator.share({ title: `${year} 농구 리캡`, url }); track('recap_click', { what: 'link_send' }) }
    catch (e) { if ((e as Error).name !== 'AbortError') void copy() }
  }
  const btn = 'mm-press w-full inline-flex items-center justify-center gap-2 min-h-12 text-base font-black cursor-pointer whitespace-nowrap'
  return (
    <div role="dialog" aria-modal="true" data-recap-leave aria-labelledby="rc-share-title" onClick={e => { if (e.target === e.currentTarget) onClose() }}
      className="absolute inset-0 z-50 flex items-center justify-center px-5" style={{ background: 'rgba(0,0,0,0.55)' }}>
      <div className="mm-sheet-in w-full max-w-sm p-5 pt-3 space-y-4" style={{ background: '#fff', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-card)' }}>
        <div className="flex items-center justify-between gap-2">
          <p id="rc-share-title" className="text-xl font-black whitespace-nowrap">누구나 볼 수 있는 링크</p>
          <button type="button" onClick={onClose} aria-label="공유 창 닫기" className="inline-flex items-center justify-center w-11 h-11 -mr-3 cursor-pointer"><X size={22} aria-hidden /></button>
        </div>
        <ul className="space-y-2.5 text-sm font-bold">
          {NOTES.map(({ Icon, text }) => (
            <li key={text} className="flex items-center gap-2.5">
              <span className="inline-flex items-center justify-center w-9 h-9 shrink-0 rounded-full" style={{ background: 'var(--mm-yellow)' }}><Icon size={18} aria-hidden /></span>
              {text}
            </li>
          ))}
        </ul>
        <div className="space-y-2">
          <button type="button" autoFocus onClick={copy} className={btn} style={{ background: 'var(--mm-yellow)', borderRadius: 'var(--mm-radius-ctl)' }}>
            {state === 'copied' ? <><Check size={20} aria-hidden />복사했어요</> : <><Copy size={18} aria-hidden />확인했어요 · 링크 복사</>}
          </button>
          {canSend && (
            <button type="button" onClick={send} className={btn} style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
              <Share2 size={18} aria-hidden />다른 앱으로 보내기
            </button>
          )}
          <p role="status" className="sr-only">{state === 'copied' ? '링크를 복사했어요' : ''}</p>
        </div>
        {state === 'failed' && (
          <div className="space-y-1">
            <p className="text-sm font-bold">아래 주소를 길게 눌러 복사해 주세요</p>
            <p className="text-xs select-text" style={{ overflowWrap: 'anywhere', color: 'var(--mm-muted)' }}>{url}</p>
          </div>
        )}
      </div>
    </div>
  )
}
