'use client'
// 「클립 공유」 — 재생기 아래 줄의 단추(2026-12-10 운영진). 지금 클립을 온볼 링크로 공유한다(clipShare.ts).
import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { shareClip } from './clipShare'
import type { HighlightClip } from '@/lib/highlights/types'

export default function ClipShareButton({ clip, source }: { clip: HighlightClip | null | undefined; source: string }) {
  const [busy, setBusy] = useState(false)
  if (!clip?.event_id) return null
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => { setBusy(true); try { await shareClip(clip, source) } finally { setBusy(false) } }}
      className="mm-press inline-flex items-center justify-center gap-1.5 min-h-11 px-4 text-sm font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
      style={{
        background: 'var(--mm-ink)',
        color: 'var(--mm-panel)',
        border: 'none',
        borderRadius: 'var(--mm-radius-ctl)',
      }}
      aria-label="지금 클립 공유 — 링크를 열면 이 클립이 바로 재생돼요"
    >
      <Share2 size={16} aria-hidden />
      클립 공유
    </button>
  )
}
