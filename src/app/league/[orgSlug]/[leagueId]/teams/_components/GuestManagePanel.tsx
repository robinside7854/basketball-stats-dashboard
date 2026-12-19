'use client'
// 게스트 관리(2026-12-19 운영진) — 명단 편집(?edit=1) 안, 운영진에게만.
//   이름 있는 게스트만 보인다(「…게스트」·「0131게스트A」 같은 기록용 이름은 뺀다).
//   게스트마다 통산 기록(출전일 · 하루 평균 득점·리바·어시 · 야투율)과 「팀원 등록」 —
//   누르면 한 번 더 묻고 is_guest 를 끈 뒤 지금·다음 분기에 비정규로 넣는다(기록은 그대로 이어진다).
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { UserPlus } from 'lucide-react'
import type { LeaguePlayer, PlayerStat, Quarter } from '@/types/league'

/** 기록용 게스트 이름(「강경호게스트」·「0131게스트A」)인지 — 이름 있는 게스트만 관리 칸에 보인다 */
export const isPlaceholderGuestName = (name: string) => name.replace(/\s+/g, '').includes('게스트')

const one = (n: number | null | undefined) => (n == null ? '0.0' : n.toFixed(1))
const pct = (m: number, a: number) => (a > 0 ? `${Math.round((m / a) * 100)}%` : '—')

function profileLine(p: LeaguePlayer) {
  const bits: string[] = []
  if (p.position) bits.push(p.position.split(',').map(s => s.trim()).filter(Boolean).join('/'))
  const h = (p as LeaguePlayer & { height_cm?: number | null }).height_cm
  if (h) bits.push(`${h}cm`)
  if (p.birth_date) {
    const age = new Date().getFullYear() - Number(p.birth_date.slice(0, 4))
    if (age > 0 && age < 100) bits.push(`${age}세`)
  }
  return bits.join(' · ')
}

export default function GuestManagePanel({ leagueId, guests, quarters, headers, onOpen, onChanged }: {
  leagueId: string
  guests: LeaguePlayer[]
  quarters: Quarter[]
  headers: Record<string, string>
  onOpen: (p: LeaguePlayer) => void
  onChanged: () => void
}) {
  const [stats, setStats] = useState<Record<string, PlayerStat>>({})
  const [asking, setAsking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    fetch(`/api/leagues/${leagueId}/stats`)
      .then(r => (r.ok ? r.json() : null))
      .then((j: { players?: PlayerStat[]; guests?: PlayerStat[] } | null) => {
        if (!alive || !j) return
        const map: Record<string, PlayerStat> = {}
        for (const s of [...(j.players ?? []), ...(j.guests ?? [])]) map[s.player_id] = s
        setStats(map)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [leagueId])

  async function promote(p: LeaguePlayer) {
    setBusy(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/players?playerId=${p.id}`, {
        method: 'PATCH', headers, body: JSON.stringify({ is_guest: false }),
      })
      if (!res.ok) { toast.error(res.status === 401 ? '운영진만 등록할 수 있어요' : '등록하지 못했어요'); return }
      // 지금·다음 분기에 비정규로 — 지난 분기는 건드리지 않는다
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
      const qs = quarters.filter(q => q.kind !== 'tournament' && (!q.end_date || q.end_date >= today))
      await Promise.all(qs.map(q => fetch(`/api/leagues/${leagueId}/quarters/${q.id}/players`, {
        method: 'PATCH', headers, body: JSON.stringify({ league_player_id: p.id, team_id: null, is_regular: false }),
      }).catch(() => null)))
      toast.success(`${p.name} 팀원 등록 · 비정규`)
      setAsking(null)
      onChanged()
    } catch {
      toast.error('연결이 끊겼어요. 잠시 뒤 다시 해 주세요')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-[var(--mm-radius-card)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] p-3 sm:p-4 space-y-3 break-keep">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h3 className="text-base font-black text-[var(--mm-ink)]">게스트 관리 <span className="text-sm font-bold text-[var(--mm-muted)] t-num">{guests.length}명</span></h3>
        <span className="text-xs font-bold text-[var(--mm-muted)]">운영진만 · 통산 기록</span>
      </div>
      {guests.length === 0 ? (
        <p className="text-sm text-[var(--mm-muted)]">이름 있는 게스트 없음</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {guests.map(p => {
            const s = stats[p.id]
            const line = profileLine(p)
            return (
              <li key={p.id} className="rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => onOpen(p)} className="min-w-0 text-left min-h-11">
                    <span className="block text-base font-black text-[var(--mm-ink)] whitespace-nowrap">{p.name}</span>
                    {line && <span className="block text-xs font-bold text-[var(--mm-muted)] whitespace-nowrap">{line}</span>}
                  </button>
                  <span className="shrink-0 text-sm font-bold text-[var(--mm-ink-soft)] whitespace-nowrap t-num">출전 {s?.gp ?? 0}일</span>
                </div>
                <div className="grid grid-cols-4 gap-1 text-center">
                  {[
                    ['득점', one(s?.ppg)], ['리바', one(s?.rpg)], ['어시', one(s?.apg)], ['야투율', s ? pct(s.fgm, s.fga) : '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-[var(--mm-radius-ctl)] bg-[var(--mm-panel)] py-1">
                      <div className="text-xs font-bold text-[var(--mm-muted)] whitespace-nowrap">{k}</div>
                      <div className="text-sm font-black text-[var(--mm-ink)] t-num whitespace-nowrap">{v}</div>
                    </div>
                  ))}
                </div>
                {asking === p.id ? (
                  <div className="space-y-1.5">
                    <p className="text-sm font-bold text-[var(--mm-ink)]">팀원(비정규)으로 등록할까요?</p>
                    <div className="mm-seg mm-seg-full gap-2">
                      <button type="button" disabled={busy} onClick={() => promote(p)}
                        className="mm-press min-h-11 text-sm font-black rounded-[var(--mm-radius-ctl)] bg-[var(--mm-yellow)] text-[var(--mm-black)] border border-[var(--mm-black)] disabled:opacity-60">
                        {busy ? '등록 중' : '등록'}
                      </button>
                      <button type="button" disabled={busy} onClick={() => setAsking(null)}
                        className="mm-press min-h-11 text-sm font-bold rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] text-[var(--mm-ink-soft)]">
                        취소
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setAsking(p.id)}
                    className="mm-press w-full inline-flex items-center justify-center gap-1.5 min-h-11 text-sm font-bold rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel)] text-[var(--mm-ink)]">
                    <UserPlus size={16} aria-hidden />팀원으로 등록
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
