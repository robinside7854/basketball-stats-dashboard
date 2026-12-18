'use client'
// 현재 페이지 URL 을 클립보드에 복사 → toast 알림
// 팀 카톡방/DM 공유용

import { useState } from 'react'
import { toast } from 'sonner'
import { Link2, Check } from 'lucide-react'

interface Props {
  label?: string
  /** 복사할 URL 을 명시적으로 지정 · 없으면 현재 window.location.href */
  url?: string
  /** 글자 없이 아이콘만(44×44) — 박스스코어 머리(2026-12-18 운영진) */
  iconOnly?: boolean
}

export default function ShareLinkButton({ label = '링크 복사', url, iconOnly = false }: Props) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    const href = url ?? (typeof window !== 'undefined' ? window.location.href : '')
    if (!href) {
      toast.error('복사할 링크가 없습니다')
      return
    }
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(href)
      } else {
        // fallback — 구형 브라우저 대응
        const ta = document.createElement('textarea')
        ta.value = href
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.focus()
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopied(true)
      toast.success('링크가 복사되었습니다')
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      toast.error(`복사 실패: ${msg}`)
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label="현재 페이지 링크 복사"
      // 모양은 홈 공유 단추(ShareLeagueButton)와 같게(2026-12-08 운영진 「다른 곳과 디자인이 달라 보인다」) — 크림 바탕 · 가는 테 · 둥근 모서리
      className={`shrink-0 inline-flex items-center justify-center gap-1.5 ${iconOnly ? 'min-w-11' : 'px-3'} min-h-11 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]`}
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', color: copied ? 'var(--mm-positive)' : 'var(--mm-ink-soft)' }}
    >
      {copied ? <Check size={18} aria-hidden /> : <Link2 size={18} aria-hidden />}
      {!iconOnly && <span>{copied ? '복사됨' : label}</span>}
    </button>
  )
}
