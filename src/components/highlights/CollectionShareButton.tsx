'use client'
// 「모음 공유」(2026-12-11 운영진) — 지금 목록(날짜·선수 등 필터 그대로)을 링크 하나로 공유한다.
// 받은 사람은 그 목록을 첫 클립부터 차례로 본다(클립 순서 = 그날 첫 장면 → 마지막, lib/highlights/order.ts).
// 「클립 공유」는 지금 클립 하나부터 재생되는 링크 — 둘은 다른 단추로 둔다.
import { useState } from 'react'
import { ListVideo } from 'lucide-react'
import { shareCollection } from './clipShare'

export default function CollectionShareButton({ title, count, source }: { title: string; count: number; source: string }) {
  const [busy, setBusy] = useState(false)
  if (count < 2) return null
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => { setBusy(true); try { await shareCollection(title, source) } finally { setBusy(false) } }}
      className="mm-press inline-flex items-center justify-center gap-1.5 min-h-11 px-4 text-sm font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
      style={{
        background: 'var(--mm-panel)',
        color: 'var(--mm-ink)',
        border: '1px solid var(--mm-ink)',
        borderRadius: 'var(--mm-radius-ctl)',
      }}
      aria-label={`${title} — 모음 링크 공유, 열면 첫 클립부터 재생`}
    >
      <ListVideo size={16} aria-hidden />
      모음 공유
    </button>
  )
}
