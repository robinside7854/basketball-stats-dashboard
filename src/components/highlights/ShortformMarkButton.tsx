'use client'
// 「숏폼에 담기」 (2026-11-24 운영진) — 하이라이트에서 지금 클립을 숏폼 후보로 켜고 끈다. 운영진에게만 보인다.
// 기록 화면의 ★ 버튼(되돌릴 수 없었다)을 대신한다 — 다시 누르면 빠진다.
// (2026-12-12 운영진) 전체화면 연속 재생 띠에도 ★ 아이콘 — 담긴 목록은 `useShortformMarks` 한 벌을
//   재생기 아래 단추와 전체화면 단추가 같이 쓴다(따로 받으면 한쪽에서 담은 게 다른 쪽에 안 보인다).
// (2026-12-19 사용자) 파란날개(팀 트리)도 같은 단추 — 주소에 leagueId 가 없으면 팀 PIN 편집 모드로
//   `/api/highlights/shortform-marks?org=&team=` 에 쓴다(표 team_game_marks).
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { Star, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { useEditMode } from '@/contexts/EditModeContext'
import { youtubeWatchUrl } from './YouTubeOpenLink'
import type { HighlightClip } from '@/lib/highlights/types'

export interface ShortformMarks {
  isOn: (clip: HighlightClip) => boolean
  dayCount: (clip: HighlightClip) => number
  toggle: (clip: HighlightClip) => void
  busy: boolean
}

/** 운영진이 아니면(또는 아직 못 읽었으면) null */
export function useShortformMarks(): ShortformMarks | null {
  const { leagueId, org, team } = useParams<{ leagueId?: string; org?: string; team?: string }>()
  const { isEditMode: leagueEdit } = useLeagueEditMode()
  const { isEditMode: teamEdit, teamHeaders } = useEditMode()
  const isEditMode = leagueId ? leagueEdit : teamEdit
  // 리그 = 리그 API · 파란날개 = 팀 API(PIN 헤더). 둘 다 없으면 쓰지 않는다.
  const api = leagueId ? `/api/leagues/${leagueId}/shortform-marks`
    : org && team ? `/api/highlights/shortform-marks?org=${encodeURIComponent(org)}&team=${encodeURIComponent(team)}` : null
  const join = (q: string) => api ? `${api}${api.includes('?') ? '&' : '?'}${q}` : ''
  const pinKey = teamHeaders['X-Team-Pin'] ?? ''
  // 담긴 장면 → 경기 날짜. 개수는 지금 클립 날짜 것만 센다(날짜가 바뀌면 처음부터, 2026-11-28 운영진)
  const [saved, setSaved] = useState<Map<string, string | null> | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!isEditMode || !api) return
    let alive = true
    fetch(api, { headers: leagueId ? {} : teamHeaders }).then(r => r.ok ? r.json() : null).then(d => {
      if (alive && d) setSaved(new Map(((d.marks ?? []) as Array<{ event_id: string; date: string | null }>).map(m => [m.event_id, m.date])))
    }).catch(() => {})
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, api, pinKey])

  const toggle = useCallback(async (clip: HighlightClip) => {
    if (!saved || busy) return
    setBusy(true)
    const id = clip.event_id
    const on = saved.has(id)
    const r = on
      ? await fetch(join(`eventId=${id}`), { method: 'DELETE', headers: leagueId ? {} : teamHeaders }).catch(() => null)
      : await fetch(api!, {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...(leagueId ? {} : teamHeaders) },
          body: JSON.stringify({ event_id: id, youtube_url: clip.video_id ? youtubeWatchUrl(clip) : null }),
        }).catch(() => null)
    setBusy(false)
    if (!r?.ok) { toast.error('숏폼 저장 실패'); return }
    setSaved(prev => { const n = new Map(prev); if (on) n.delete(id); else n.set(id, clip.game_date ?? null); return n })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, busy, api, pinKey])

  if (!isEditMode || !saved) return null
  return {
    isOn: clip => saved.has(clip.event_id),
    dayCount: clip => { const day = clip.game_date ?? null; return [...saved.values()].filter(d => d === day).length },
    toggle,
    busy,
  }
}

export default function ShortformMarkButton({ clip, marks }: { clip: HighlightClip | null | undefined; marks: ShortformMarks | null }) {
  const { leagueId, org, team } = useParams<{ leagueId?: string; org?: string; team?: string }>()
  const { isEditMode: teamEdit, openPinModal } = useEditMode()
  // 파란날개는 잠긴 상태에도 단추를 보인다 — 누르면 편집 PIN 창(2026-12-20 사용자 「릴스 저장 버튼이 안 보인다」)
  if (!marks && clip && !leagueId && org && team && !teamEdit) {
    return (
      <button type="button" onClick={openPinModal}
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-sm font-bold whitespace-nowrap cursor-pointer"
        style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}
        aria-label="숏폼에 담기 — 편집 PIN 필요">
        <Star size={16} aria-hidden />
        숏폼에 담기
        <Lock size={14} aria-hidden className="opacity-60" />
      </button>
    )
  }
  if (!marks || !clip) return null
  const on = marks.isOn(clip)
  return (
    <button type="button" onClick={() => marks.toggle(clip)} disabled={marks.busy} aria-pressed={on}
      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-sm font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
      style={{
        background: on ? 'var(--mm-yellow)' : 'var(--mm-panel)', color: on ? 'var(--mm-black)' : 'var(--mm-ink)',
        border: `1px solid ${on ? 'var(--mm-yellow)' : 'var(--mm-rule)'}`, borderRadius: 'var(--mm-radius-chip)',
      }}>
      <Star size={16} aria-hidden fill={on ? 'currentColor' : 'none'} />
      {on ? `숏폼 담김 · ${marks.dayCount(clip)}` : '숏폼에 담기'}
    </button>
  )
}
