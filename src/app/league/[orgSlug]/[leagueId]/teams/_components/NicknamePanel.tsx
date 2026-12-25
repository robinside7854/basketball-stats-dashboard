'use client'
// 선수 별명 한꺼번에 적기(2026-12-03 운영진) — 칸에 적고 Enter 면 저장 + 다음 선수로.
// 드래프트 픽 카드의 강점 줄 별명으로 쓴다(비어 있으면 기록으로 자동 별명).
// (2026-12-08 운영진) 명단 편집에서 드래프트 설정 안으로 옮겼다 — 선수 목록은 스스로 받는다.
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'
import { toast } from 'sonner'

type P = { id: string; name: string; nickname?: string | null; is_guest?: boolean | null }

export default function NicknamePanel({ leagueId }: { leagueId: string }) {
  const [players, setPlayers] = useState<P[]>([])
  useEffect(() => {
    let alive = true
    fetch(`/api/leagues/${leagueId}/players?activeOnly=1`).then(r => (r.ok ? r.json() : [])).then(d => { if (alive && Array.isArray(d)) setPlayers(d) }).catch(() => null)
    return () => { alive = false }
  }, [leagueId])
  const list = players.filter(p => !p.is_guest).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  const [vals, setVals] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<Record<string, string>>({})
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const orig = (p: P) => saved[p.id] ?? p.nickname ?? ''
  const filled = list.filter(p => (vals[p.id] ?? orig(p)).trim()).length

  async function save(p: P) {
    const v = (vals[p.id] ?? orig(p)).trim()
    if (v === orig(p).trim()) return
    const r = await fetch(`/api/leagues/${leagueId}/players?playerId=${p.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nickname: v }),
    }).catch(() => null)
    if (!r?.ok) { toast.error(`${p.name} 별명 저장 실패`); return }
    setSaved(s => ({ ...s, [p.id]: v }))
  }

  return (
    <details className="group/nick min-w-0 rounded-md border border-[var(--mm-rule)] bg-[var(--mm-panel)] px-16px">
      <summary className="flex items-center gap-2 min-h-11 cursor-pointer list-none select-none font-bold text-[var(--mm-ink-soft)] hover:text-[var(--mm-ink)]">
        <ChevronDown size={16} aria-hidden className="shrink-0 transition-transform group-open/nick:rotate-180" />
        선수 별명 <span className="text-sm font-medium text-[var(--mm-muted)]">{filled}/{list.length}명</span>
      </summary>
      <p className="pb-8px text-sm text-[var(--mm-muted)] break-keep">적고 Enter. 저장 후 다음 선수로.</p>
      <div className="grid grid-cols-1 gap-8px pb-16px sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p, i) => {
          const cur = vals[p.id] ?? orig(p)
          const done = !!orig(p).trim() && cur.trim() === orig(p).trim()
          return (
            <label key={p.id} className="min-w-0 flex items-center gap-2 min-h-11">
              <span className="min-w-16 shrink-0 font-bold text-[var(--mm-ink)] whitespace-nowrap">{p.name}</span>
              <input
                ref={el => { refs.current[i] = el }}
                value={cur}
                maxLength={20}
                size={1}
                enterKeyHint="next"
                placeholder="별명"
                onChange={e => setVals(v => ({ ...v, [p.id]: e.target.value }))}
                onBlur={() => void save(p)}
                onKeyDown={e => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  const next = refs.current[i + 1]
                  if (next) next.focus(); else (e.target as HTMLInputElement).blur()
                }}
                className="min-w-0 flex-1 min-h-10 rounded-md border border-[var(--mm-rule)] bg-[var(--mm-ground)] px-2 text-[var(--mm-ink)]"
              />
              <Check size={16} aria-label={done ? '저장됨' : undefined} className={done ? 'text-green-600 shrink-0' : 'opacity-0 shrink-0'} />
            </label>
          )
        })}
      </div>
    </details>
  )
}
