'use client'
// 하이라이트 화면을 읽다 잠깐 실패했을 때 (2026-12-22 사용자 — 탭만 눌렀는데 404)
// 로더가 DB 실패를 던지므로(캐시에 안 남음) 여기서 다시 불러오기만 하면 된다.
import { useRouter } from 'next/navigation'
import { startTransition } from 'react'
import { RotateCcw } from 'lucide-react'

export default function HighlightsError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter()
  return (
    <div className="flex flex-col items-center gap-16px py-16 text-center">
      <p className="text-base font-bold break-keep" style={{ color: 'var(--mm-ink)' }}>
        하이라이트를 불러오지 못했어요
      </p>
      <p className="text-sm break-keep" style={{ color: 'var(--mm-muted)' }}>
        잠깐 연결이 끊겼어요 · 다시 눌러 주세요
      </p>
      <button
        type="button"
        onClick={() => startTransition(() => { router.refresh(); reset() })}
        className="inline-flex min-h-11 items-center gap-2 rounded-[var(--mm-radius-ctl)] px-4 text-sm font-bold"
        style={{ background: 'var(--mm-ink)', color: '#fff' }}
      >
        <RotateCcw className="h-4 w-4" />
        다시 불러오기
      </button>
    </div>
  )
}
