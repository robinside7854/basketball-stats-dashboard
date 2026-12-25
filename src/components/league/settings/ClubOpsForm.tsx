'use client'
// 동호회 운영 방식 — 리그 「설정」의 접힌 칸(2026-12-15 CEO: CEO 콘솔 「운영 설정」에서 옮김).
//   참가신청 요일·정원 · 하루 팀 수 · 대진 자동 배정 · 파울 기록 · 인스타그램 · 입금자명 금지어.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import type { ClubSettings } from '@/lib/club/features'

const DAYS = ['일', '월', '화', '수', '목', '금', '토']
const FIELD = 'w-full min-h-11 px-3 bg-[color:var(--mm-panel)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)]'
const seg = (on: boolean) => `min-h-11 px-2 border text-sm font-bold ${on ? 'border-[color:var(--mm-ink)] bg-[color:var(--mm-yellow-soft)] text-[color:var(--mm-ink)]' : 'border-[color:var(--mm-rule)] bg-[color:var(--mm-panel-alt)] text-[color:var(--mm-muted)]'}`

export default function ClubOpsForm({ leagueId, headers, showWallet }: { leagueId: string; headers: Record<string, string>; showWallet: boolean }) {
  const [s, setS] = useState<ClubSettings | null>(null)
  const [words, setWords] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    fetch(`/api/leagues/${leagueId}/club-settings`, { headers, cache: 'no-store' })
      .then(r => r.json()).then(j => { if (j.settings) { setS(j.settings); setWords((j.settings.bank_reserved_words ?? []).join(', ')) } })
      .catch(() => toast.error('운영 방식을 불러오지 못했어요'))
  }, [leagueId, headers])
  if (!s) return <div className="flex justify-center py-16px"><Loader2 className="animate-spin text-[color:var(--mm-muted)]" /></div>

  async function save() {
    if (!s) return
    setSaving(true)
    try {
      const body = { settings: { ...s, bank_reserved_words: words.split(',').map(w => w.trim()).filter(Boolean) } }
      const r = await fetch(`/api/leagues/${leagueId}/club-settings`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) toast.error(j.error ?? '저장하지 못했어요'); else toast.success('저장했어요')
    } catch { toast.error('연결이 끊겼어요') } finally { setSaving(false) }
  }

  return (
    <div className="space-y-16px">
      <div className="space-y-8px">
        <p className="t-label">참가신청 경기 요일</p>
        <div className="grid grid-cols-7 gap-4px">
          {DAYS.map((d, i) => <button key={d} type="button" aria-pressed={s.game_weekday === i} onClick={() => setS({ ...s, game_weekday: i })} className={seg(s.game_weekday === i)}>{d}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-16px">
        <label className="space-y-8px block"><span className="t-label">참가 정원</span>
          <input className={FIELD} inputMode="numeric" placeholder="안내 안 함" value={s.capacity ?? ''} onChange={e => setS({ ...s, capacity: e.target.value ? Number(e.target.value) : null })} /></label>
        <label className="space-y-8px block"><span className="t-label">하루 팀 수</span>
          <input className={FIELD} inputMode="numeric" value={s.team_count} onChange={e => setS({ ...s, team_count: Number(e.target.value) || 0 })} /></label>
      </div>
      <div className="space-y-8px">
        <p className="t-label">대진 자동 배정</p>
        <div className="grid grid-cols-2 gap-4px">
          <button type="button" aria-pressed={s.rotation === 'winner_stays'} onClick={() => setS({ ...s, rotation: 'winner_stays' })} className={seg(s.rotation === 'winner_stays')}>승자 잔류</button>
          <button type="button" aria-pressed={s.rotation === 'none'} onClick={() => setS({ ...s, rotation: 'none' })} className={seg(s.rotation === 'none')}>직접 정함</button>
        </div>
      </div>
      <p className="t-label">기록기</p>
      {([
        ['자유투 방식', [['one_shot_2', '2점 파울 1구 2점'], ['standard', '정식 1구 1점']], s.ft_mode, (v: string) => setS({ ...s, ft_mode: v as ClubSettings['ft_mode'] })],
        ['선발 인원', [['exact5', '팀마다 5명'], ['up_to_5', '1~5명']], s.starter_rule, (v: string) => setS({ ...s, starter_rule: v as ClubSettings['starter_rule'] })],
        ['턴오버 종류 묻기', [['on', '묻기'], ['off', '바로 저장']], s.tov_kind_prompt ? 'on' : 'off', (v: string) => setS({ ...s, tov_kind_prompt: v === 'on' })],
        ['파울 기록', [['on', '기록함'], ['off', '안 함']], s.record_fouls ? 'on' : 'off', (v: string) => setS({ ...s, record_fouls: v === 'on' })],
      ] as [string, [string, string][], string, (v: string) => void][]).map(([label, opts, cur, set]) => (
        <div key={label} className="space-y-8px">
          <p className="text-sm font-bold text-[color:var(--mm-ink)]">{label}</p>
          <div className="grid grid-cols-2 gap-4px">
            {opts.map(([v, t]) => <button key={v} type="button" aria-pressed={cur === v} onClick={() => set(v)} className={seg(cur === v)}>{t}</button>)}
          </div>
        </div>
      ))}
      <label className="space-y-8px block"><span className="t-label">인스타그램 주소</span>
        <input className={FIELD} inputMode="url" placeholder="https://www.instagram.com/아이디/" value={s.instagram_url ?? ''} onChange={e => setS({ ...s, instagram_url: e.target.value })} /></label>
      {showWallet && (
        <label className="space-y-8px block"><span className="t-label">입금자명 금지어 (쉼표로)</span>
          <input className={FIELD} value={words} onChange={e => setWords(e.target.value)} /></label>
      )}
      <button type="button" onClick={save} disabled={saving} className="w-full min-h-11 bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] font-bold disabled:opacity-50">
        {saving ? <Loader2 size={14} className="animate-spin inline" /> : '저장'}
      </button>
    </div>
  )
}
