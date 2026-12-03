'use client'
// 팀 탭 「분기 우승」 — 끝난 분기마다 트로피 그림 + 컵 안에 「26.1Q」 + 아래 우승 팀(2026-12-03 운영진).
//   숫자는 /champions(정본 computeQuarterStandings). 공동 1위면 이름을 함께 쓴다.
import { useEffect, useState } from 'react'
import SectionCard from '@/components/league/ui/SectionCard'
import { swatchEdge } from '@/lib/util/contrastColor'

type Champ = { quarter_id: string; label: string; pending?: boolean; teams: { name: string; color: string | null; W: number; L: number; D: number }[] }

function Trophy({ label, pending = false }: { label: string; pending?: boolean }) {
  // 진행 중 분기 = 점선 외곽 · 옅은 바탕(아직 주인 없음)
  const dash = pending ? '4 3' : undefined
  const gold = pending ? 'transparent' : '#F2C230'
  const gold2 = pending ? 'transparent' : '#E0A91E'
  const edge = pending ? 'var(--mm-ink-soft)' : '#8A6508'
  const handle = pending ? 'var(--mm-ink-soft)' : '#B8860B'
  const base = pending ? 'transparent' : '#3B2A10'
  return (
    <svg viewBox="0 0 80 92" width={72} height={83} role="img" aria-label={pending ? `${label} 진행 중` : `${label} 우승 트로피`}>
      {/* 손잡이 */}
      <path d="M14 18 H6 Q2 18 2 24 Q2 40 20 44" fill="none" stroke={handle} strokeWidth={pending ? 2.5 : 4} strokeDasharray={dash} strokeLinecap="round" />
      <path d="M66 18 H74 Q78 18 78 24 Q78 40 60 44" fill="none" stroke={handle} strokeWidth={pending ? 2.5 : 4} strokeDasharray={dash} strokeLinecap="round" />
      {/* 컵 */}
      <path d="M12 8 H68 V30 Q68 56 40 58 Q12 56 12 30 Z" fill={gold} stroke={edge} strokeWidth={2.5} strokeDasharray={dash} strokeLinejoin="round" />
      {!pending && <path d="M18 12 V28" stroke="#FFF3BF" strokeWidth={3} strokeLinecap="round" opacity={0.8} />}
      {/* 기둥 · 받침 */}
      <rect x={34} y={58} width={12} height={12} fill={gold2} stroke={edge} strokeWidth={2} strokeDasharray={dash} />
      <rect x={20} y={70} width={40} height={8} rx={2} fill={gold} stroke={edge} strokeWidth={2} strokeDasharray={dash} />
      <rect x={14} y={78} width={52} height={12} rx={2} fill={base} stroke={pending ? edge : '#2A1D08'} strokeWidth={2} strokeDasharray={dash} />
      <text x={40} y={36} textAnchor="middle" fontSize={15} fontWeight={900} fill={pending ? 'var(--mm-ink-soft)' : '#3B2A10'} style={{ letterSpacing: '-0.02em' }}>{label}</text>
    </svg>
  )
}

export default function QuarterTrophies({ leagueId }: { leagueId: string }) {
  const [champs, setChamps] = useState<Champ[] | null>(null)
  useEffect(() => {
    let alive = true
    fetch(`/api/leagues/${leagueId}/champions`).then(r => (r.ok ? r.json() : null)).then(j => { if (alive) setChamps(j?.champions ?? []) }).catch(() => { if (alive) setChamps([]) })
    return () => { alive = false }
  }, [leagueId])
  if (!champs || champs.length === 0) return null
  return (
    <SectionCard variant="standalone">
      <h3 className="font-black text-base mb-3" style={{ color: 'var(--mm-ink)' }}>분기 우승</h3>
      <ul className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-x-2 gap-y-4">
        {champs.map(c => (
          <li key={c.quarter_id} className="flex flex-col items-center text-center min-w-0">
            <Trophy label={c.label} pending={c.pending} />
            {c.pending && <span className="mt-1 text-[16px] font-black" style={{ color: 'var(--mm-ink-soft)' }} aria-label="진행 중 — 우승 팀 미정">?</span>}
            {c.teams.map(t => (
              <span key={t.name} className="mt-1 inline-flex items-center gap-1 text-[13px] font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                {t.color && <span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: t.color, boxShadow: swatchEdge(t.color) }} />}
                {t.name}
              </span>
            ))}
            {c.teams[0] && (
              <span className="text-[12px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
                {c.teams[0].W}승 {c.teams[0].L}패{c.teams[0].D ? ` ${c.teams[0].D}무` : ''}
              </span>
            )}
            {c.teams[0] && (() => {
              // 승률 = 승 ÷ (승+패+무) — 순위 계산(quarterStandings)과 같은 식
              const t = c.teams[0], n = t.W + t.L + t.D
              return n > 0 ? <span className="text-[12px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>승률 {(t.W / n * 100).toFixed(1)}%</span> : null
            })()}
          </li>
        ))}
      </ul>
    </SectionCard>
  )
}
