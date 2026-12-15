'use client'
// CEO 콘솔 동호회 상세 (2026-11-10 온볼 플랫폼화 1·2단계, docs/onball-platform-design.md 4장)
//   2026-12-15 CEO 정리: 콘솔 = 기능 켜기·끄기 · 어드민 지정 · 영상 채널뿐. 세부 설정은 동호회 어드민이 리그 「설정」에서.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowLeft, ExternalLink, Loader2, Save } from 'lucide-react'
import YoutubeTitleCheck from './YoutubeTitleCheck'
import LeagueAdminRolePanel from '@/components/admin/LeagueAdminRolePanel'
import { FEATURE_KEYS, FEATURE_LABELS, type ClubFeatures } from '@/lib/club/features'

type Settings = { game_weekday: number; capacity: number | null; team_count: number; rotation: 'winner_stays' | 'none'; record_fouls: boolean; roster_mode: string[]; bank_reserved_words: string[]; instagram_url?: string | null }
type Season = { id: string; name: string; slug: string | null; org_slug: string; mode: string | null; season_year: number | null; status: string | null; games_per_round: number | null; youtube_channel: string | null }
type Detail = {
  club: { id: string; name: string; org_slug: string; sub_slug: string | null; logo_url: string | null; accent_color: string | null; is_public: boolean | null; wallet_name: string | null; wallet_bank: string | null; wallet_rules: Record<string, number> | null; settings: Settings; features: ClubFeatures; system: 'league' | 'legacy'; configurable: boolean }
  seasons: Season[]
  people: { members: number; accounts: number; pending: number; admins: Array<{ id: string; name: string }> }
  legacy_tournaments: Array<{ id: string; name: string; year: number }>
}
const TABS = [['features', '기능'], ['admins', '어드민'], ['video', '영상 채널']] as const
type Tab = typeof TABS[number][0]

const box = 'rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)] p-4 space-y-3'
const input = 'w-full min-h-11 px-3 rounded-lg border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-[var(--mm-ink)]'
const label = 'text-xs font-semibold text-[var(--mm-muted)]'

export default function ClubDetail({ teamId }: { teamId: string }) {
  const [d, setD] = useState<Detail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('features')
  const [saving, setSaving] = useState(false)
  const [ft, setFt] = useState<ClubFeatures | null>(null)

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/clubs/${teamId}`, { cache: 'no-store' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setErr(j.error ?? '불러오지 못했어요'); return }
    setD(j); setFt(j.club.features)
  }, [teamId])
  useEffect(() => { void load() }, [load])

  async function save(body: Record<string, unknown>) {
    setSaving(true)
    try {
      const r = await fetch(`/api/admin/clubs/${teamId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { toast.error(j.error ?? '저장하지 못했어요'); return }
      toast.success('저장했어요'); await load()
    } finally { setSaving(false) }
  }

  if (err) return <p role="alert" className="text-sm text-[var(--mm-negative)]">{err}</p>
  if (!d || !ft) return <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[var(--mm-muted)]" /></div>
  const c = d.club
  const mainSeason = d.seasons.find(s => s.mode !== 'tournament') ?? d.seasons[0]
  const readOnly = !c.configurable

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center gap-3">
        <Link href="/admin" aria-label="동호회 목록으로" className="p-2 -ml-2 rounded-lg min-h-11 min-w-11 flex items-center justify-center text-[var(--mm-muted)]"><ArrowLeft size={20} /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-[var(--mm-ink)] break-keep">{c.name}</h1>
          <p className="text-sm text-[var(--mm-muted)]">{c.is_public ? '공개' : '비공개'} · 회원 {d.people.members} · 어드민 {d.people.admins.length}</p>
        </div>
        {mainSeason && (
          <a href={`/league/${mainSeason.org_slug}/${mainSeason.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm min-h-11 px-3 rounded-lg border border-[var(--mm-rule)] text-[var(--mm-ink)]">
            화면 열기 <ExternalLink size={14} aria-hidden />
          </a>
        )}
      </div>
      <p className="text-xs text-[var(--mm-muted)] break-keep">이름·공개·일정 같은 세부 설정은 동호회 어드민이 자기 화면 「설정」에서 해요.</p>

      <div className="mm-seg gap-1.5" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-11 px-4 rounded-full text-sm font-semibold border ${tab === k ? 'bg-[var(--mm-ink)] text-[var(--mm-panel)] border-[var(--mm-ink)]' : 'border-[var(--mm-rule)] text-[var(--mm-ink-soft)]'}`}>{l}</button>
        ))}
      </div>

      {tab === 'features' && (
        <div className={box}>
          {readOnly && <p className="text-sm text-[var(--mm-negative)] break-keep">DB 준비 전이라 지금 상태만 보여요.</p>}
          <p className="text-xs text-[var(--mm-muted)] break-keep">켠 기능만 그 동호회 화면에 보여요.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FEATURE_KEYS.map(k => (
              <label key={k} className="flex items-start gap-2 p-3 rounded-lg border border-[var(--mm-rule)] min-h-11">
                <input type="checkbox" disabled={readOnly} checked={ft[k]} onChange={e => setFt({ ...ft, [k]: e.target.checked })} className="w-5 h-5 mt-0.5" />
                <span><span className="block text-sm font-semibold text-[var(--mm-ink)]">{FEATURE_LABELS[k].label}</span><span className="block text-xs text-[var(--mm-muted)]">{FEATURE_LABELS[k].desc}</span></span>
              </label>
            ))}
          </div>
          {!readOnly && <button disabled={saving} onClick={() => save({ features: ft })} className="inline-flex items-center gap-1 min-h-11 px-4 rounded-lg bg-[var(--mm-yellow)] text-[var(--mm-black)] font-bold disabled:opacity-50"><Save size={16} aria-hidden /> 저장</button>}
        </div>
      )}

      {tab === 'admins' && (
        mainSeason ? <LeagueAdminRolePanel leagueId={mainSeason.id} /> : <p className="text-sm text-[var(--mm-muted)]">시즌이 없어요.</p>
      )}

      {tab === 'video' && (
        <div className={box}>
          <YoutubeTitleCheck
            teamId={c.id}
            leagueIds={d.seasons.filter(s => s.mode !== 'tournament').map(s => s.id)}
            initial={d.seasons.find(s => s.youtube_channel)?.youtube_channel ?? null}
          />
        </div>
      )}
    </div>
  )
}
