'use client'
// 대회 경기 영상 붙이기 (2026-12-26) — 주소 직접 넣기 + 시작 시각.
//   대회 영상은 출처가 제각각이다: 코트 하나를 하루 통째로 찍은 생중계(한 영상 + 시작 시각) ·
//   쿼터마다 쪼개 올린 영상(1Q~4Q). 그래서 자동 연동 대신 경기마다 손으로 붙인다.
//   저장 = PUT /games/[gameId]/videos (쿼터 1~4) — 대표 영상은 서버가 가장 이른 쿼터로 맞춘다.
//   한 영상에 경기 전체가 들어 있으면 1쿼터 칸에만 넣는다(다른 쿼터 기록도 그 영상을 쓴다).
import { useEffect, useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import Sheet from '@/components/league/ui/Sheet'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'

type Row = { url: string; start: string; saved: boolean }
const EMPTY: Row = { url: '', start: '', saved: false }

/** 「1:23:45」·「83:45」·「5025」 → 초. 못 읽으면 null */
export function parseClock(raw: string): number | null {
  const v = raw.trim()
  if (v === '') return 0
  if (!/^\d+(:\d{1,2}){0,2}$/.test(v)) return null
  const parts = v.split(':').map(Number)
  if (parts.slice(1).some(n => n > 59)) return null
  return parts.reduce((acc, n) => acc * 60 + n, 0)
}
export function fmtClock(sec: number): string {
  if (!sec) return ''
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}
/** 주소에 붙은 시작 시각(t=5025 · t=1h23m45s)을 읽는다 */
function startFromUrl(url: string): number | null {
  const m = url.match(/[?&#]t=([0-9hms]+)/i)
  if (!m) return null
  if (/^\d+$/.test(m[1])) return Number(m[1])
  const p = m[1].match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i)
  return p ? (Number(p[1] ?? 0) * 3600 + Number(p[2] ?? 0) * 60 + Number(p[3] ?? 0)) : null
}

export default function TournamentGameVideoSheet({
  leagueId, gameId, title, onClose, onSaved,
}: { leagueId: string; gameId: string; title: string; onClose: () => void; onSaved: () => void }) {
  const { leagueHeaders } = useLeagueEditMode()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let off = false
    fetch(`/api/leagues/${leagueId}/games/${gameId}/videos`, { headers: leagueHeaders, cache: 'no-store' })
      .then(r => r.ok ? r.json() : [])
      .then((list: Array<{ quarter: number; youtube_url: string; start_offset: number | null }>) => {
        if (off) return
        const next = [1, 2, 3, 4].map(q => {
          const v = list.find(x => x.quarter === q)
          return v ? { url: v.youtube_url, start: fmtClock(v.start_offset ?? 0), saved: true } : { ...EMPTY }
        })
        setRows(next)
      })
      .catch(() => { if (!off) setRows([1, 2, 3, 4].map(() => ({ ...EMPTY }))) })
    return () => { off = true }
    // leagueHeaders 는 매 렌더 새 객체
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueId, gameId])

  const set = (i: number, patch: Partial<Row>) => setRows(rs => (rs ?? []).map((r, j) => j === i ? { ...r, ...patch } : r))

  async function save() {
    if (!rows) return
    for (const [i, r] of rows.entries()) {
      if (r.url.trim() && parseClock(r.start) === null) { toast.error(`${i + 1}쿼터 시작 시각을 읽지 못했어요 · 예 1:23:45`); return }
    }
    setBusy(true)
    try {
      for (const [i, r] of rows.entries()) {
        const q = i + 1
        if (r.url.trim()) {
          const res = await fetch(`/api/leagues/${leagueId}/games/${gameId}/videos`, {
            method: 'PUT', headers: leagueHeaders,
            body: JSON.stringify({ quarter: q, youtube_url: r.url.trim(), start_offset: parseClock(r.start) ?? 0 }),
          })
          if (!res.ok) { const b = await res.json().catch(() => ({})); throw new Error(`${q}쿼터 — ${b?.error ?? '저장 실패'}`) }
        } else if (r.saved) {
          const res = await fetch(`/api/leagues/${leagueId}/games/${gameId}/videos?quarter=${q}`, { method: 'DELETE', headers: leagueHeaders })
          if (!res.ok && res.status !== 404) throw new Error(`${q}쿼터 영상을 떼지 못했어요`)
        }
      }
      toast.success('영상 저장 완료')
      onSaved()
      onClose()
    } catch (e) { toast.error(e instanceof Error ? e.message : '저장 실패') }
    finally { setBusy(false) }
  }

  const field = 'w-full min-h-11 px-3 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-[var(--mm-ink)] text-sm'
  return (
    <Sheet open onClose={onClose} title={<span className="break-keep">영상 붙이기 · <span className="whitespace-nowrap">{title}</span></span>} width="lg">
      {!rows ? (
        <div className="flex justify-center py-24px"><Loader2 className="animate-spin text-[var(--mm-muted)]" /></div>
      ) : (
        <div className="space-y-16px">
          <div className="text-xs text-[var(--mm-muted)] break-keep space-y-4px">
            <p>한 영상에 경기 전체 = 1쿼터 칸에만.</p>
            <p>생중계 영상 = 경기 시작 시각 입력(예 1:23:45).</p>
          </div>
          {rows.map((r, i) => (
            <div key={i} className="space-y-8px">
              <p className="text-sm font-bold text-[var(--mm-ink)]">{i + 1}쿼터</p>
              <div className="flex gap-8px items-center">
                <input
                  aria-label={`${i + 1}쿼터 유튜브 주소`} className={field} value={r.url} placeholder="유튜브 주소"
                  onChange={e => {
                    const url = e.target.value
                    const t = startFromUrl(url)
                    set(i, { url, ...(t !== null && !r.start ? { start: fmtClock(t) } : {}) })
                  }}
                />
                <input
                  aria-label={`${i + 1}쿼터 시작 시각`} className={`${field} !w-28 shrink-0 tabular-nums`} value={r.start} placeholder="시작 0:00"
                  inputMode="numeric" onChange={e => set(i, { start: e.target.value.replace(/[^0-9:]/g, '') })}
                />
                {(r.url || r.saved) && (
                  <button type="button" aria-label={`${i + 1}쿼터 영상 비우기`} onClick={() => set(i, { url: '', start: '' })}
                    className="mm-press shrink-0 size-11 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] text-[var(--mm-muted)]">
                    <Trash2 size={16} aria-hidden />
                  </button>
                )}
              </div>
            </div>
          ))}
          <button type="button" disabled={busy} onClick={save}
            className="mm-press w-full min-h-11 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-yellow)] text-[var(--mm-black)] text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-4px">
            {busy && <Loader2 size={14} className="animate-spin" />}저장
          </button>
        </div>
      )}
    </Sheet>
  )
}
