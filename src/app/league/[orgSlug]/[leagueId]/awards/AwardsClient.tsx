'use client'
// 스탯 → 「시상식」 화면 (2026-12-11 운영진). 숫자·상은 서버(page.tsx → lib/stats/awards.ts)가 정해 넘긴다.
//   분기 고르기 = 맞붙은 판(SegBoard · 드롭다운 없음) → 주소 ?q= 로 다시 그린다.
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Trophy, Crown, CalendarCheck } from 'lucide-react'
import { track } from '@vercel/analytics'
import StatsGroupTabs from '@/components/league/StatsGroupTabs'
import SectionCard from '@/components/league/ui/SectionCard'
import Avatar from '@/components/league/ui/Avatar'
import EmptyState from '@/components/league/ui/EmptyState'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { useOpenPlayerCard } from '@/contexts/PlayerCardContext'
import type { Award, AwardEntry, AwardGroup } from '@/lib/stats/awards'

export type AwardsData = {
  quarterId: string
  title: string
  totalRounds: number
  champions: { name: string; W: number; L: number; D: number }[]
  groups: AwardGroup[]
  attendance: Award
  perfect: AwardEntry[]
}

// 1·2·3위 = 금·은·동 동그라미(리더보드 순위 표시와 같은 색)
function medal(rank: number): { bg: string; border: string } {
  if (rank === 1) return { bg: 'var(--mm-yellow)', border: '1px solid color-mix(in srgb, var(--mm-yellow) 70%, var(--mm-ink))' }
  if (rank === 2) return { bg: '#D5DAE1', border: '1px solid #AEB5BF' }
  return { bg: '#E4B48C', border: '1px solid #C48E63' }
}

function RankDot({ rank, size = 24 }: { rank: number; size?: number }) {
  const m = medal(rank)
  return (
    <span className="inline-flex items-center justify-center rounded-full font-black tabular-nums shrink-0"
      style={{ width: size, height: size, fontSize: size > 24 ? 14 : 12, background: m.bg, border: m.border, color: 'var(--mm-ink)' }}>
      {rank}
    </span>
  )
}

export default function AwardsClient({
  base, quarters, data,
}: {
  base: string
  quarters: { id: string; label: string }[]
  data: AwardsData | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const openCard = useOpenPlayerCard()
  const open = (e: AwardEntry) => {
    track('awards_click', { what: 'player' })
    openCard?.({ playerId: e.player_id, playerName: e.name, quarterId: data?.quarterId ?? null })
  }

  return (
    <div className="mm-brand space-y-3 lg:space-y-4">
      <StatsGroupTabs base={base} active="awards" />
      <SectionCard variant="standalone">
        <h2 className="mm-page-title mb-1">시상식</h2>
        <p className="text-[13px] font-semibold break-keep mb-3" style={{ color: 'var(--mm-muted)' }}>
          끝난 분기의 누적 기록 순위.
        </p>
        {quarters.length > 0 && (
          <SegBoard
            ariaLabel="분기 고르기"
            items={quarters.map(q => ({ key: q.id, label: q.label }))}
            value={data?.quarterId ?? null}
            wrap={quarters.length > 4}
            cols="grid-cols-4 sm:grid-cols-6"
            onChange={id => {
              track('awards_click', { what: 'quarter' })
              startTransition(() => router.replace(`${base}/awards?q=${id}`, { scroll: false }))
            }}
          />
        )}
      </SectionCard>

      {!data ? (
        <SectionCard variant="standalone">
          <EmptyState title="아직 끝난 분기가 없어요" description="분기가 끝나면 시상식이 열려요." />
        </SectionCard>
      ) : (
        <div className={`space-y-3 lg:space-y-4 transition-opacity ${pending ? 'opacity-50' : ''}`}>
          {data.champions.length > 0 && (
            <SectionCard variant="standalone" emphasized>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center justify-center w-12 h-12 rounded-full shrink-0" style={{ background: 'var(--mm-yellow)' }} aria-hidden>
                  <Trophy size={24} strokeWidth={2.4} style={{ color: 'var(--mm-ink)' }} />
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{data.title} 우승</p>
                  {data.champions.map(c => (
                    <p key={c.name} className="flex flex-wrap items-baseline gap-x-2 break-keep">
                      <span className="text-lg font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{c.name}</span>
                      <span className="text-[13px] font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
                        {c.W}승 {c.L}패{c.D ? ` ${c.D}무` : ''}
                      </span>
                    </p>
                  ))}
                </div>
              </div>
            </SectionCard>
          )}

          {data.groups.map(g => (
            <section key={g.key} aria-label={g.title} className="space-y-2">
              <h3 className="font-black text-base px-1" style={{ color: 'var(--mm-ink)' }}>{g.title}</h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {g.awards.map(a => <AwardCard key={a.key} award={a} onOpen={open} />)}
              </ul>
            </section>
          ))}

          <section aria-label="출석" className="space-y-2">
            <h3 className="font-black text-base px-1" style={{ color: 'var(--mm-ink)' }}>출석</h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <AwardCard award={data.attendance} onOpen={open} />
              <li className="sm:col-span-1 lg:col-span-2 p-4 min-w-0"
                style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
                <div className="flex items-center gap-2 mb-1">
                  <CalendarCheck size={18} strokeWidth={2.4} style={{ color: 'var(--mm-ink)' }} aria-hidden />
                  <h4 className="font-black text-[15px] whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>개근상</h4>
                  <span className="text-[12px] font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{data.perfect.length}명</span>
                </div>
                <p className="text-[12px] font-semibold break-keep mb-3" style={{ color: 'var(--mm-muted)' }}>
                  열린 날 {data.totalRounds}일 모두 출석.
                </p>
                {data.perfect.length === 0 ? (
                  <p className="text-[13px] font-semibold" style={{ color: 'var(--mm-ink-soft)' }}>이번 분기 개근 없음.</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {data.perfect.map(p => (
                      <li key={p.player_id}>
                        <button type="button" onClick={() => open(p)}
                          className="inline-flex items-center gap-2 min-h-11 pl-1 pr-3 font-bold text-sm whitespace-nowrap"
                          style={{ background: 'var(--mm-yellow-soft)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}>
                          <Avatar src={p.photo_url} name={p.name} size={32} decorative />
                          {p.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            </ul>
          </section>
        </div>
      )}
    </div>
  )
}

function AwardCard({ award, onOpen }: { award: Award; onOpen: (e: AwardEntry) => void }) {
  const winners = award.entries.filter(e => e.rank === 1)
  const rest = award.entries.filter(e => e.rank > 1)
  return (
    <li className="p-4 min-w-0 flex flex-col"
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
      <div className="flex items-center gap-2">
        <Crown size={18} strokeWidth={2.4} style={{ color: 'var(--mm-yellow-strong)' }} aria-hidden />
        <h4 className="font-black text-[15px] whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{award.title}</h4>
      </div>
      <p className="text-[12px] font-semibold break-keep mb-3" style={{ color: 'var(--mm-muted)' }}>{award.desc}</p>
      {award.entries.length === 0 ? (
        <p className="text-[13px] font-semibold" style={{ color: 'var(--mm-ink-soft)' }}>기록 없음.</p>
      ) : (
        <>
          <ul className="space-y-2">
            {winners.map(e => (
              <li key={e.player_id}>
                <button type="button" onClick={() => onOpen(e)} className="w-full flex items-center gap-3 min-h-11 p-2 text-left"
                  style={{ background: 'var(--mm-yellow-soft)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <Avatar src={e.photo_url} name={e.name} size={56} decorative />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <RankDot rank={1} size={22} />
                      <span className="font-black text-base break-keep" style={{ color: 'var(--mm-ink)' }}>{e.name}</span>
                    </span>
                    {e.team_name && <span className="block text-[12px] font-semibold whitespace-nowrap mt-0.5" style={{ color: 'var(--mm-muted)' }}>{e.team_name}</span>}
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                      <span className="text-2xl font-black tabular-nums">{e.value}</span>
                      <span className="text-[13px] font-bold ml-0.5">{award.unit}</span>
                    </span>
                    {e.sub && <span className="block text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{e.sub}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {rest.length > 0 && (
            <ul className="mt-2 divide-y" style={{ borderColor: 'var(--mm-rule)' }}>
              {rest.map(e => (
                <li key={e.player_id} style={{ borderColor: 'var(--mm-rule)' }}>
                  <button type="button" onClick={() => onOpen(e)} className="w-full flex items-center gap-2 min-h-11 px-2 text-left">
                    <RankDot rank={e.rank} />
                    <Avatar src={e.photo_url} name={e.name} size={32} decorative />
                    <span className="min-w-0 flex-1 font-bold text-sm break-keep" style={{ color: 'var(--mm-ink)' }}>{e.name}</span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums text-sm font-black" style={{ color: 'var(--mm-ink)' }}>
                      {e.value}<span className="text-[12px] font-bold ml-0.5">{award.unit}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  )
}
