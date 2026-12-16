'use client'
// 드래프트 운영 — 사회자 목소리 · 추첨 확률 · 픽 시간(2026-12-04 운영진: 진행 화면의 「운영 패널」을 드래프트 설정 안으로)
import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { PickSecondsCard, SessionSettingsCard } from '@/app/draft/[token]/DraftPortalClient'
import { draftShortPath } from '@/lib/draft/shortLinkPath'

interface Team { id: string; name: string }
interface DraftRow { id: string; status: string; voice_on?: boolean; chat_on?: boolean; observer_on?: boolean; lottery_odds: Record<string, number> | null; pick_seconds?: number }

export default function DraftOpsPanel({ leagueId, quarterId, teams, authHeaders, orgSlug, quarterName }: {
  leagueId: string; quarterId: string; teams: Team[]; authHeaders: Record<string, string>
  /** 짧은 초대 링크(/draft/<동호회>/<분기>, 2026-12-16 운영진) — 없으면 옛 주소 */
  orgSlug?: string; quarterName?: string | null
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
      {/* 링크는 하나(2026-12-14 운영진 「정리」) — 팀장·운영진·참관인 모두 같은 주소, 로그인하면 역할대로 들어온다 */}
      <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-2xl p-4 space-y-2">
        <p className="text-base font-bold text-[var(--mm-ink)] break-keep">드래프트 링크</p>
        <p className="text-sm text-[var(--mm-ink-soft)] break-keep">팀장·운영진은 로그인하면 자기 자리로.</p>
        <p className="text-sm text-[var(--mm-ink-soft)] break-keep">{draft.observer_on ? '참관인도 같은 링크로 관람.' : '참관인 입장은 아래에서 켜요.'}</p>
        <button type="button" onClick={() => {
          const url = orgSlug && quarterName
            ? `${window.location.origin}${draftShortPath(orgSlug, quarterName)}`
            : `${window.location.origin}${window.location.pathname}?q=${quarterId}`
          void navigator.clipboard.writeText(url).then(() => toast.success('링크 복사됨'), () => toast.error('복사 실패 · ' + url))
        }} className="w-full min-h-11 px-3 rounded-[var(--mm-radius-ctl)] text-sm font-bold bg-[var(--mm-yellow)] text-[var(--mm-black)] cursor-pointer whitespace-nowrap">드래프트 링크 복사</button>
      </div>
      <SessionSettingsCard key={`${draft.id}:${JSON.stringify(draft.lottery_odds)}`} voiceOn={draft.voice_on === true} chatOn={draft.chat_on === true}
        observerOn={draft.observer_on === true}
        odds={draft.lottery_odds} teams={teams}
        oddsLocked={!['setup', 'ready_check', 'lottery_waiting'].includes(draft.status)} onSave={saveSettings} />
      {draft.status !== 'completed' && <PickSecondsCard currentSeconds={draft.pick_seconds ?? 80} onChange={savePick} />}
    </div>
  )
}
