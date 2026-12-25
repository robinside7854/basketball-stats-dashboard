'use client'
// 파란날개 「숏폼 모음」 (2026-12-19 사용자) — 하이라이트에서 「숏폼에 담기」로 모은 장면을 이어 본다.
// 팀 PIN 편집 모드에서만(서버도 X-Team-Pin 확인). 재생·필터·목록은 대회 하이라이트와 같은 HighlightsBrowser.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ChevronLeft, Star } from 'lucide-react'
import HighlightsBrowser from '@/components/highlights/HighlightsBrowser'
import { useEditMode } from '@/contexts/EditModeContext'
import type { HighlightRoundDetail } from '@/lib/highlights/types'

type Resp = { detail: HighlightRoundDetail; total: number; missing: number }

export default function TeamShortformPage() {
  const { org, team } = useParams<{ org: string; team: string }>()
  const { isEditMode, openPinModal, teamHeaders } = useEditMode()
  const [data, setData] = useState<Resp | null>(null)
  const [failed, setFailed] = useState(false)
  const pin = teamHeaders['X-Team-Pin'] ?? ''

  useEffect(() => {
    if (!isEditMode) return
    let alive = true
    setFailed(false)
    fetch(`/api/highlights/shortform-marks?org=${encodeURIComponent(org)}&team=${encodeURIComponent(team)}&clips=1`, { headers: teamHeaders })
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(d => { if (alive) setData(d as Resp) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, org, team, pin])

  const base = `/${org}/${team}`
  const box = { background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }

  return (
    <div className="space-y-24px mm-brand break-keep">
      <div className="flex items-center gap-16px min-w-0">
        <Link href={`${base}/highlights`} aria-label="하이라이트로"
          className="inline-flex items-center justify-center min-h-11 min-w-11" style={{ ...box, color: 'var(--mm-ink-soft)' }}>
          <ChevronLeft size={20} />
        </Link>
        <div className="min-w-0">
          <div className="flex items-center gap-8px">
            <Star size={20} aria-hidden fill="currentColor" style={{ color: 'var(--mm-yellow-strong)' }} />
            <h1 className="mm-page-title font-bold" style={{ color: 'var(--mm-ink)' }}>숏폼 모음</h1>
          </div>
          {data && (
            <p className="text-xs mt-4px" style={{ color: 'var(--mm-muted)' }}>
              담은 장면 {data.total}개{data.missing > 0 ? ` · 영상 없음 ${data.missing}개` : ''} · 최근 경기부터
            </p>
          )}
        </div>
      </div>

      {!isEditMode ? (
        <div className="p-24px text-center space-y-16px" style={box}>
          <p className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>편집 모드에서만 볼 수 있어요</p>
          <button type="button" onClick={openPinModal} className="min-h-11 px-4 font-bold text-sm"
            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>
            PIN 입력
          </button>
        </div>
      ) : failed ? (
        <div className="p-24px text-center text-sm font-bold" style={{ ...box, color: 'var(--mm-ink-soft)' }}>불러오지 못했어요 · 잠시 뒤 다시</div>
      ) : !data ? (
        <div className="p-24px text-center text-sm" style={{ ...box, color: 'var(--mm-muted)' }}>불러오는 중</div>
      ) : data.detail.clips.length === 0 ? (
        <div className="p-24px text-center space-y-4px" style={box}>
          <p className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>아직 담은 장면이 없어요</p>
          <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>재생기 아래 「숏폼에 담기」로 모으기</p>
        </div>
      ) : (
        <HighlightsBrowser detail={data.detail} teamSectionLabel="상대" hideCategories={['andones', 'defense']} />
      )}
    </div>
  )
}
