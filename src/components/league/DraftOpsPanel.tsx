'use client'
// 드래프트 운영 — 사회자 목소리 · 추첨 확률 · 픽 시간(2026-12-04 운영진: 진행 화면의 「운영 패널」을 드래프트 설정 안으로)
import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { PickSecondsCard, SessionSettingsCard } from '@/app/draft/[token]/DraftPortalClient'

interface Team { id: string; name: string }
interface DraftRow { id: string; status: string; voice_on?: boolean; chat_on?: boolean; observer_on?: boolean; lottery_odds: Record<string, number> | null; pick_seconds?: number }

export default function DraftOpsPanel({ leagueId, quarterId, teams, authHeaders }: {
  leagueId: string; quarterId: string; teams: Team[]; authHeaders: Record<string, string>
}) {
  const [draft, setDraft] = useState<DraftRow | null>(null)
  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/leagues/${leagueId}/drafts?quarterId=${quarterId}`, { headers: authHeaders, cache: 'no-store' }).catch(() => null)
    const d = r?.ok ? await r.json().catch(() => null) : null
    setDraft(d?.draft ?? null)
  // authHeaders 는 매 렌더 새 객체라 deps 에서 뺀다
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueId, quarterId])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 읽어 오는 비동기 로드
  useEffect(() => { void load() }, [load])
  if (!draft) return null
  const headers = { 'Content-Type': 'application/json', ...authHeaders }
  async function saveSettings(patch: { voice_on?: boolean; chat_on?: boolean; observer_on?: boolean; lottery_odds?: Record<string, number> | null }) {
    const r = await fetch(`/api/admin/leagues/${leagueId}/drafts/${draft!.id}`, { method: 'PATCH', headers, body: JSON.stringify({ settings_only: true, ...patch }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { toast.error((d as { error?: string }).error ?? '저장 실패'); return }
    toast.success('저장했어요'); void load()
  }
  async function savePick(n: number, applyNow: boolean) {
    const r = await fetch(`/api/admin/leagues/${leagueId}/drafts/${draft!.id}/pick-seconds`, { method: 'PATCH', headers, body: JSON.stringify({ pick_seconds: n, apply_now: applyNow }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { toast.error((d as { error?: string }).error ?? '픽 시간 변경 실패'); return }
    toast.success(`픽 시간 ${n}초`); void load()
  }
  return (
    <div className="space-y-3">
      <SessionSettingsCard key={`${draft.id}:${JSON.stringify(draft.lottery_odds)}`} voiceOn={draft.voice_on === true} chatOn={draft.chat_on === true}
        observerOn={draft.observer_on === true}
        observerLink={typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}?q=${quarterId}` : undefined}
        odds={draft.lottery_odds} teams={teams}
        oddsLocked={!['setup', 'ready_check', 'lottery_waiting'].includes(draft.status)} onSave={saveSettings} />
      {draft.status !== 'completed' && <PickSecondsCard currentSeconds={draft.pick_seconds ?? 80} onChange={savePick} />}
    </div>
  )
}
