'use client'
// 팀 탭 「분기 우승」 — 끝난 분기마다 트로피 그림 + 컵 안에 「26.1Q」 + 아래 우승 팀(2026-12-03 운영진).
//   숫자는 /champions(정본 computeQuarterStandings). 공동 1위면 이름을 함께 쓴다.
import { useEffect, useState } from 'react'
import SectionCard from '@/components/league/ui/SectionCard'
import { swatchEdge } from '@/lib/util/contrastColor'

type Champ = { quarter_id: string; label: string; teams: { name: string; color: string | null; W: number; L: number; D: number }[] }

function Trophy({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 80 92" width={72} height={83} role="img" aria-label={`${label} 우승 트로피`}>
      {/* 손잡이 */}
      <path d="M14 18 H6 Q2 18 2 24 Q2 40 20 44" fill="none" stroke="#B8860B" strokeWidth={4} strokeLinecap="round" />
      <path d="M66 18 H74 Q78 18 78 24 Q78 40 60 44" fill="none" stroke="#B8860B" strokeWidth={4} strokeLinecap="round" />
      {/* 컵 */}
      <path d="M12 8 H68 V30 Q68 56 40 58 Q12 56 12 30 Z" fill="#F2C230" stroke="#8A6508" strokeWidth={2.5} strokeLinejoin="round" />
      <path d="M18 12 V28" stroke="#FFF3BF" strokeWidth={3} strokeLinecap="round" opacity={0.8} />
      {/* 기둥 · 받침 */}
      <rect x={34} y={58} width={12} height={12} fill="#E0A91E" stroke="#8A6508" strokeWidth={2} />
      <rect x={20} y={70} width={40} height={8} rx={2} fill="#F2C230" stroke="#8A6508" strokeWidth={2} />
      <rect x={14} y={78} width={52} height={12} rx={2} fill="#3B2A10" stroke="#2A1D08" strokeWidth={2} />
      <text x={40} y={36} textAnchor="middle" fontSize={15} fontWeight={900} fill="#3B2A10" style={{ letterSpacing: '-0.02em' }}>{label}</text>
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
            <Trophy label={c.label} />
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
          </li>
        ))}
      </ul>
    </SectionCard>
  )
}
