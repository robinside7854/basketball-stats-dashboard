'use client'
// 스탯 → 「어워즈」 화면 (2026-12-11 운영진 · 2026-12-12 이름 시상식→어워즈, 시즌 칩 + 하루 최다 기록). 숫자·상은 서버(page.tsx → lib/stats/awards.ts)가 정해 넘긴다.
//   분기 고르기 = 맞붙은 판(SegBoard · 드롭다운 없음) → 주소 ?q= 로 다시 그린다.
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Trophy, Crown, CalendarCheck, Flame, ChevronRight } from 'lucide-react'
import { positionShortOf } from '@/lib/league/positionGroup'
import { track } from '@vercel/analytics'
import StatsGroupTabs from '@/components/league/StatsGroupTabs'
import SectionCard from '@/components/league/ui/SectionCard'
import Avatar from '@/components/league/ui/Avatar'
import EmptyState from '@/components/league/ui/EmptyState'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { Ring } from '@/components/league/player/ChampionRings'
import { useOpenPlayerCard } from '@/contexts/PlayerCardContext'
import type { Award, AwardEntry, AwardGroup } from '@/lib/stats/awards'
import type { DayBest, DayBestEntry } from '@/lib/stats/dayBests'

const fmtAvg = (n: number) => n.toFixed(1)

export type DayBestRow = Omit<DayBest, 'entries'> & { entries: Array<DayBestEntry & { name: string; photo_url: string | null }> }

export type AwardsData = {
  /** 분기면 그 분기 id · 통산·그 해 전체면 null */
  quarterId: string | null
  /** 설명 글의 기간 이름 — 분기 · 시즌 · 통산 */
  scope: string
  /** 그 분기 안 하루 최다 기록(2026-12-18 운영진 — 분기 아래로) */
  dayBests: DayBestRow[]
  live: boolean
  title: string
  totalRounds: number
  champions: { name: string; W: number; L: number; D: number; members: { player_id: string; name: string; photo_url: string | null; position: string | null }[] }[]
  groups: AwardGroup[]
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

type HonorRow = { key: string; title: string; desc: string; players: { player_id: string; name: string; photo_url: string | null; position: string | null }[] }
export type HonorsView = { teams: HonorRow[]; specials: HonorRow[] } | null
type Mvp = { player_id: string; name: string; photo_url: string | null } | null

export default function AwardsClient({
  base, year, quarterN, yearTabs, quarterTabs, mvp, honors, data,
}: {
  base: string
  /** 해 · 'all' = 통산(2026-12-19 운영진) */
  year: number | 'all'
  /** 1~4 = 분기 · 0 = 그 해 전체 */
  quarterN: number
  yearTabs: { year: number; upcoming: boolean; live: boolean }[]
  quarterTabs: { n: number; live: boolean }[]
  mvp: Mvp
  /** 그 해 「전체」에만 — 퍼스트팀 등(lib/stats/seasonHonors.ts) */
  honors: HonorsView
  data: AwardsData | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const openCard = useOpenPlayerCard()
  const open = (e: AwardEntry) => {
    track('awards_click', { what: 'player' })
    openCard?.({ playerId: e.player_id, playerName: e.name, quarterId: data?.quarterId ?? null })
  }
  const go = (y: number | 'all', n: number | null, what: string) => {
    track('awards_click', { what })
    startTransition(() => router.replace(`${base}/awards?y=${y}${n != null ? `&n=${n}` : ''}`, { scroll: false }))
  }
  const yearUpcoming = yearTabs.find(t => t.year === year)?.upcoming ?? false
  // (2026-12-19 운영진) 누적 기록 / 하루 최다 기록 = 탭 — 분기·해를 바꿔도 고른 탭은 그대로
  const [tab, setTab] = useState<'total' | 'day'>('total')

  return (
    <div className="mm-brand space-y-24px">
      <StatsGroupTabs base={base} active="awards" />
      <SectionCard variant="standalone">
        <h2 className="mm-page-title mb-4px">어워즈</h2>
        <p className="text-[13px] font-semibold break-keep mb-16px" style={{ color: 'var(--mm-muted)' }}>
          통산 · 시즌 · 분기별 순위 · 노란 점 = 진행 중
        </p>
        {/* (2026-12-18 운영진) 위 = 해(시즌) · 아래 = 그 해 1Q~4Q */}
        <div className="space-y-8px">
          <SegBoard
            ariaLabel="시즌 고르기"
            items={[{ key: 'all', label: '통산' }, ...yearTabs.map(t => ({ key: String(t.year), label: `${t.year} 시즌`, dot: t.live }))]}
            value={String(year)}
            full
            onChange={k => go(k === 'all' ? 'all' : Number(k), null, k === 'all' ? 'all_time' : 'year')}
          />
          {year !== 'all' && (
            <SegBoard
              ariaLabel="분기 고르기"
              items={[{ key: '0', label: '전체' }, ...quarterTabs.map(t => ({ key: String(t.n), label: `${t.n}Q`, dot: t.live }))]}
              value={String(quarterN)}
              full
              size="sm"
              onChange={k => go(year, Number(k), k === '0' ? 'year_all' : 'quarter')}
            />
          )}
        </div>
      </SectionCard>

      {mvp && year !== 'all' && <SeasonMvp year={year} mvp={mvp} onOpen={open} />}
      {honors && <SeasonHonorsView honors={honors} onOpen={open} />}

      {!data ? (
        <SectionCard variant="standalone">
          <div className="flex items-center gap-16px lg:gap-24px">
            <span className="inline-flex items-center justify-center w-12 h-12 lg:w-20 lg:h-20 rounded-full shrink-0"
              style={{ border: '2px dashed var(--mm-muted)', background: 'var(--mm-panel-alt)' }} aria-hidden>
              <Trophy className="w-6 h-6 lg:w-10 lg:h-10" strokeWidth={2.2} style={{ color: 'var(--mm-muted)' }} />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] lg:text-sm font-black tracking-[0.12em] whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>UPCOMING</p>
              <p className="text-lg lg:text-3xl font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                {yearUpcoming ? `${year} 시즌` : quarterN === 0 ? `${year} 시즌 전체` : `${year} ${quarterN}분기`}
              </p>
              <p className="text-[13px] lg:text-base font-semibold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>기록이 쌓이면 어워즈 공개.</p>
            </div>
          </div>
        </SectionCard>
      ) : (
        <div className={`space-y-24px transition-opacity ${pending ? 'opacity-50' : ''}`}>
          {!data.quarterId ? null : data.live ? (
            <SectionCard variant="standalone">
              <div className="flex items-center gap-16px lg:gap-24px">
                <span className="inline-flex items-center justify-center w-12 h-12 lg:w-20 lg:h-20 rounded-full shrink-0"
                  style={{ border: '2px dashed var(--mm-muted)', background: 'var(--mm-panel-alt)' }} aria-hidden>
                  <span className="text-xl lg:text-3xl font-black" style={{ color: 'var(--mm-muted)' }}>?</span>
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] lg:text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{data.title} · 진행 중</p>
                  <p className="text-lg lg:text-3xl font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>우승 팀 미정</p>
                  <p className="text-[13px] lg:text-base font-semibold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>분기 끝나면 결정.</p>
                </div>
              </div>
            </SectionCard>
          ) : data.champions.map(c => (
            <SectionCard key={c.name} variant="standalone" emphasized>
              <div className="flex flex-col lg:flex-row lg:items-center gap-16px lg:gap-24px">
                <div className="flex items-center gap-16px lg:gap-24px lg:w-80 shrink-0">
                  <span className="inline-flex items-center justify-center w-12 h-12 lg:w-24 lg:h-24 rounded-full shrink-0" style={{ background: 'var(--mm-yellow)' }} aria-hidden>
                    <Trophy className="w-6 h-6 lg:w-12 lg:h-12" strokeWidth={2.4} style={{ color: 'var(--mm-ink)' }} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12px] lg:text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{data.title} 우승</p>
                    <p className="text-lg lg:text-4xl font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{c.name}</p>
                    <p className="text-[13px] lg:text-lg font-bold tabular-nums whitespace-nowrap lg:mt-4px" style={{ color: 'var(--mm-ink-soft)' }}>
                      {c.W}승 {c.L}패{c.D ? ` ${c.D}무` : ''}
                    </p>
                  </div>
                </div>
                {c.members.length > 0 && (
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-bold mb-8px break-keep" style={{ color: 'var(--mm-muted)' }}>
                      우승 멤버 {c.members.length}명 · 석 달 중 두 달 이상 정규
                    </p>
                    <ul className="grid grid-cols-2 sm:grid-cols-3 gap-8px">
                      {c.members.map(m => (
                        <li key={m.player_id} className="min-w-0">
                          <button type="button" onClick={() => open({ player_id: m.player_id, name: m.name } as AwardEntry)}
                            className="w-full flex items-center gap-2 min-h-11 pl-1 pr-1.5 text-left"
                            style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
                            <Avatar src={m.photo_url} name={m.name} size={32} decorative />
                            <span className="min-w-0 flex-1 leading-tight">
                              <span className="block font-bold text-sm whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{m.name}</span>
                              {m.position && <span className="block text-[12px] font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{positionShortOf(m.position)}</span>}
                            </span>
                            <span className="shrink-0" title={`${data.title} 우승반지`}><Ring size={26} /></span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </SectionCard>
          ))}

          <SectionCard variant="standalone">
            <div className="flex items-center gap-8px mb-4px">
              <CalendarCheck size={18} strokeWidth={2.4} style={{ color: 'var(--mm-ink)' }} aria-hidden />
              <h3 className="font-black text-[15px] whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>개근상</h3>
              <span className="text-[12px] font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{data.perfect.length}명</span>
            </div>
            <p className="text-[12px] font-semibold break-keep mb-16px" style={{ color: 'var(--mm-muted)' }}>
              {data.live ? '지금까지 ' : ''}열린 날 {data.totalRounds}일 모두 출석.
            </p>
            {data.perfect.length === 0 ? (
              <p className="text-[13px] font-semibold" style={{ color: 'var(--mm-ink-soft)' }}>{data.live ? '지금까지 개근 없음.' : `${data.scope} 개근 없음.`}</p>
            ) : (
              <ul className="flex flex-wrap gap-8px">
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
          </SectionCard>

          {/* (2026-12-19 운영진) 누적 기록(+ 구역별 최다 득점) / 하루 최다 기록 = 탭 */}
          <SegBoard
            ariaLabel="기록 종류 고르기"
            items={[{ key: 'total', label: '누적 기록' }, { key: 'day', label: '하루 최다 기록' }]}
            value={tab}
            full
            onChange={k => { track('awards_click', { what: `tab_${k}` }); setTab(k as 'total' | 'day') }}
          />

          {tab === 'total' ? data.groups.map(g => (
            <section key={g.key} aria-label={g.title} className="space-y-8px">
              <h3 className="font-black text-base px-4px whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                {g.title}{data.live && <span className="text-[12px] font-bold ml-8px" style={{ color: 'var(--mm-muted)' }}>진행 중 · 지금까지 기록</span>}
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-16px">
                {g.awards.map(a => <AwardCard key={a.key} award={a} onOpen={open} />)}
              </ul>
            </section>
          )) : (
            <section aria-label="하루 최다 기록" className="space-y-8px">
              <p className="text-[12px] font-semibold break-keep px-4px" style={{ color: 'var(--mm-muted)' }}>
                하루 합계 · 누르면 그날 박스스코어{data.live ? ' · 지금까지' : ''}
              </p>
              {data.dayBests.length === 0 ? (
                <p className="text-[13px] font-semibold px-4px" style={{ color: 'var(--mm-ink-soft)' }}>기록 없음.</p>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-16px">
                  {data.dayBests.map(b => <DayBestCard key={b.key} best={b} base={base} />)}
                </ul>
              )}
            </section>
          )}

        </div>
      )}
    </div>
  )
}

function AwardCard({ award, onOpen }: { award: Award; onOpen: (e: AwardEntry) => void }) {
  const winners = award.entries.filter(e => e.rank === 1)
  const rest = award.entries.filter(e => e.rank > 1)
  return (
    <li className="p-16px min-w-0 flex flex-col"
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
      <div className="flex items-center gap-8px">
        <Crown size={18} strokeWidth={2.4} style={{ color: 'var(--mm-yellow-strong)' }} aria-hidden />
        <h4 className="font-black text-[15px] whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{award.title}</h4>
      </div>
      <p className="text-[12px] font-semibold break-keep mb-16px" style={{ color: 'var(--mm-muted)' }}>{award.desc}</p>
      {award.entries.length === 0 ? (
        <p className="text-[13px] font-semibold" style={{ color: 'var(--mm-ink-soft)' }}>기록 없음.</p>
      ) : (
        <>
          <ul className="space-y-8px">
            {winners.map(e => (
              <li key={e.player_id}>
                <button type="button" onClick={() => onOpen(e)} className="w-full flex items-center gap-3 min-h-11 p-2 text-left"
                  style={{ background: 'var(--mm-yellow-soft)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <Avatar src={e.photo_url} name={e.name} size={56} decorative />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-8px">
                      <RankDot rank={1} size={22} />
                      <span className="font-black text-base break-keep" style={{ color: 'var(--mm-ink)' }}>{e.name}</span>
                    </span>
                    {e.team_name && <span className="block text-[12px] font-semibold whitespace-nowrap mt-4px" style={{ color: 'var(--mm-muted)' }}>{e.team_name}</span>}
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                      <span className="text-2xl font-black tabular-nums">{e.value}</span>
                      <span className="text-[13px] font-bold ml-4px">{award.unit}</span>
                    </span>
                    {e.avg != null && <span className="block text-[12px] font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>하루 평균 {fmtAvg(e.avg)}</span>}
                    {e.sub && <span className="block text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{e.sub}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {rest.length > 0 && (
            <ul className="mt-8px divide-y" style={{ borderColor: 'var(--mm-rule)' }}>
              {rest.map(e => (
                <li key={e.player_id} style={{ borderColor: 'var(--mm-rule)' }}>
                  <button type="button" onClick={() => onOpen(e)} className="w-full flex items-center gap-2 min-h-11 px-2 text-left">
                    <RankDot rank={e.rank} />
                    <Avatar src={e.photo_url} name={e.name} size={32} decorative />
                    <span className="min-w-0 flex-1 font-bold text-sm break-keep" style={{ color: 'var(--mm-ink)' }}>{e.name}</span>
                    <span className="shrink-0 text-right">
                      <span className="block whitespace-nowrap tabular-nums text-sm font-black" style={{ color: 'var(--mm-ink)' }}>
                        {e.value}<span className="text-[12px] font-bold ml-4px">{award.unit}</span>
                      </span>
                      {(e.avg != null || e.sub) && (
                        <span className="block whitespace-nowrap tabular-nums text-[12px] font-semibold" style={{ color: 'var(--mm-muted)' }}>
                          {e.avg != null ? `평균 ${fmtAvg(e.avg)}` : e.sub}
                        </span>
                      )}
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

const fmtDay = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`

// 시즌 MVP(동호회가 뽑은 상 · 있을 때만) — 해 판 바로 아래
function SeasonMvp({ year, mvp, onOpen }: { year: number; mvp: NonNullable<Mvp>; onOpen: (e: AwardEntry) => void }) {
  return (
    <SectionCard variant="standalone" emphasized>
      <button type="button" onClick={() => onOpen({ player_id: mvp.player_id, name: mvp.name } as AwardEntry)}
        className="w-full flex items-center gap-3 lg:gap-5 min-h-11 text-left">
        <Avatar src={mvp.photo_url} name={mvp.name} size={56} decorative />
        <span className="min-w-0">
          <span className="flex items-center gap-8px text-[12px] lg:text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
            <Crown size={16} strokeWidth={2.4} style={{ color: 'var(--mm-ink)' }} aria-hidden />{year} 시즌 MVP
          </span>
          <span className="block text-lg lg:text-3xl font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{mvp.name}</span>
          <span className="block text-[13px] font-semibold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>동호회가 뽑은 시즌 MVP.</span>
        </span>
      </button>
    </SectionCard>
  )
}

// 시즌 시상(2026-12-26 운영진) — 퍼스트팀 네 칸(다섯 명 얼굴 한 줄) + 특별상 한 상자
function SeasonHonorsView({ honors, onOpen }: { honors: NonNullable<HonorsView>; onOpen: (e: AwardEntry) => void }) {
  const pick = (p: { player_id: string; name: string }) => onOpen({ player_id: p.player_id, name: p.name } as AwardEntry)
  return (
    <>
      <ul className="grid grid-cols-1 lg:grid-cols-2 gap-16px" aria-label="시즌 팀 선정">
        {honors.teams.map((t, i) => (
          <li key={t.key} className="p-16px min-w-0" style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
            <div className="flex items-baseline gap-8px mb-8px">
              <h3 className="font-black text-base whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{t.title}</h3>
              <span className="text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{t.desc}</span>
            </div>
            <ul className="grid grid-cols-5 gap-4px">
              {t.players.map(p => (
                <li key={p.player_id} className="min-w-0">
                  <button type="button" onClick={() => pick(p)} className="w-full flex flex-col items-center gap-4px py-2 leading-tight"
                    style={{ background: i === 0 ? 'var(--mm-yellow-soft)' : 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
                    <Avatar src={p.photo_url} name={p.name} size={48} decorative />
                    <span className="font-bold text-sm whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{p.name}</span>
                    {p.position && <span className="text-[12px] font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{positionShortOf(p.position)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <SectionCard variant="standalone">
        <h3 className="font-black text-base whitespace-nowrap mb-8px" style={{ color: 'var(--mm-ink)' }}>특별상</h3>
        <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-24px">
          {honors.specials.map(h => (
            <li key={h.key} className="flex items-center justify-between gap-8px py-8px" style={{ borderTop: '1px solid var(--mm-rule)' }}>
              <span className="min-w-0 leading-tight">
                <span className="block font-black text-[15px] whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{h.title}</span>
                <span className="block text-[12px] font-semibold whitespace-nowrap mt-4px" style={{ color: 'var(--mm-muted)' }}>{h.desc}</span>
              </span>
              <span className="shrink-0 flex flex-col sm:flex-row gap-4px sm:gap-8px">
                {h.players.map(p => (
                  <button key={p.player_id} type="button" onClick={() => pick(p)}
                    className="inline-flex items-center gap-2 min-h-11 pl-1 pr-3 font-bold text-sm whitespace-nowrap"
                    style={{ background: 'var(--mm-yellow-soft)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}>
                    <Avatar src={p.photo_url} name={p.name} size={32} decorative />
                    {p.name}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </SectionCard>
    </>
  )
}

// 하루 최다 한 부문 — 1위 크게 · 2·3위 줄. 줄을 누르면 그날 박스스코어 선수 기록 탭(그 선수 줄로)
function DayBestCard({ best, base }: { best: DayBestRow; base: string }) {
  const href = (e: DayBestEntry) => `${base}/boxscore/${e.date}?tab=players&player=${e.player_id}`
  const go = () => track('awards_click', { what: 'day_best' })
  const top = best.entries.filter(e => e.rank === 1)
  const rest = best.entries.filter(e => e.rank > 1)
  return (
    <li className="p-16px min-w-0 flex flex-col"
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
      <div className="flex items-center gap-8px mb-16px">
        <Flame size={18} strokeWidth={2.4} style={{ color: 'var(--mm-ink)' }} aria-hidden />
        <h4 className="font-black text-[15px] whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{best.title}</h4>
      </div>
      {best.entries.length === 0 ? (
        <p className="text-[13px] font-semibold" style={{ color: 'var(--mm-ink-soft)' }}>기록 없음.</p>
      ) : (
        <>
          <ul className="space-y-8px">
            {top.map(e => (
              <li key={`${e.player_id}-${e.date}`}>
                <Link href={href(e)} onClick={go} className="w-full flex items-center gap-3 min-h-11 p-2"
                  style={{ background: 'var(--mm-yellow-soft)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <Avatar src={e.photo_url} name={e.name} size={56} decorative />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-8px">
                      <RankDot rank={1} size={22} />
                      <span className="font-black text-base break-keep" style={{ color: 'var(--mm-ink)' }}>{e.name}</span>
                    </span>
                    <span className="flex items-center text-[12px] font-bold whitespace-nowrap mt-4px" style={{ color: 'var(--mm-ink-soft)' }}>
                      {fmtDay(e.date)} 박스스코어<ChevronRight size={14} strokeWidth={2.6} aria-hidden />
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                    <span className="text-2xl font-black tabular-nums">{e.value}</span>
                    <span className="text-[13px] font-bold ml-4px">{best.unit}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {rest.length > 0 && (
            <ul className="mt-8px divide-y" style={{ borderColor: 'var(--mm-rule)' }}>
              {rest.map(e => (
                <li key={`${e.player_id}-${e.date}`} style={{ borderColor: 'var(--mm-rule)' }}>
                  <Link href={href(e)} onClick={go} className="w-full flex items-center gap-2 min-h-11 px-2">
                    <RankDot rank={e.rank} />
                    <Avatar src={e.photo_url} name={e.name} size={32} decorative />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block font-bold text-sm break-keep" style={{ color: 'var(--mm-ink)' }}>{e.name}</span>
                      <span className="block text-[12px] font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{fmtDay(e.date)}</span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums text-sm font-black" style={{ color: 'var(--mm-ink)' }}>
                      {e.value}<span className="text-[12px] font-bold ml-4px">{best.unit}</span>
                    </span>
                    <ChevronRight size={16} strokeWidth={2.4} style={{ color: 'var(--mm-muted)' }} aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  )
}
