'use client'
// 어워즈 「전체」의 시즌 시상 (2026-12-26 운영진 · 같은 날 디자인).
//   · MVP = 남색 큰 카드 · 퍼스트/세컨드팀 = 농구 코트 위 포지션 자리(옆으로 밀어 넘김) · 디펜시브 = 방패 모양 사진 · 특별상 = 상마다 그림.
//   코트 자리는 저장된 포지션(센터·포워드·가드)으로 저절로 정한다 — 골대가 위.
import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Shield } from 'lucide-react'
import { track } from '@vercel/analytics'
import Avatar from '@/components/league/ui/Avatar'
import SectionCard from '@/components/league/ui/SectionCard'
import { AwardIcon } from '@/lib/stats/awardIcons'
import { positionGroupOf, positionLabelOf } from '@/lib/league/positionGroup'

type P = { player_id: string; name: string; photo_url: string | null; position: string | null }
type HonorRow = { key: string; title: string; desc: string; players: P[] }
export type HonorsView = { teams: HonorRow[]; specials: HonorRow[] } | null
export type Mvp = { player_id: string; name: string; photo_url: string | null } | null
type Open = (p: { player_id: string; name: string }) => void

const GOLD = '#F2C230'
const SILVER = '#D5DAE1'

// 동호회가 뽑은 시즌 MVP
export function SeasonMvp({ year, mvp, onOpen }: { year: number; mvp: NonNullable<Mvp>; onOpen: Open }) {
  return (
    <button type="button" onClick={() => onOpen(mvp)} aria-label={`${year} 시즌 MVP ${mvp.name}`}
      className="relative w-full overflow-hidden flex items-center gap-16px lg:gap-24px p-16px lg:p-24px text-left"
      style={{ background: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-card)' }}>
      <AwardIcon award="mvp" className="absolute -right-4 -bottom-6 w-36 h-36 lg:w-48 lg:h-48" strokeWidth={1.2} style={{ color: GOLD, opacity: 0.16 }} aria-hidden />
      <span className="relative shrink-0 mt-8px">
        <Avatar src={mvp.photo_url} name={mvp.name} size={80} ringColor={GOLD} decorative />
        <span className="absolute -top-4 left-1/2 -translate-x-1/2 inline-flex items-center justify-center rounded-full"
          style={{ width: 28, height: 28, background: GOLD, color: 'var(--mm-ink)' }}><AwardIcon award="mvp" size={17} strokeWidth={2.4} aria-hidden /></span>
      </span>
      <span className="relative min-w-0">
        <span className="block text-xs lg:text-sm font-black tracking-[0.1em] whitespace-nowrap" style={{ color: GOLD }}>{year} 시즌 MVP</span>
        <span className="block text-3xl lg:text-4xl font-black whitespace-nowrap leading-tight" style={{ color: '#fff' }}>{mvp.name}</span>
        <span className="block text-[13px] font-semibold whitespace-nowrap" style={{ color: '#fff', opacity: 0.75 }}>동호회가 뽑은 올해 최고의 선수</span>
      </span>
    </button>
  )
}

export function SeasonHonorsView({ honors, onOpen }: { honors: NonNullable<HonorsView>; onOpen: Open }) {
  const court = honors.teams.filter(t => !t.key.startsWith('def_'))
  const def = honors.teams.filter(t => t.key.startsWith('def_'))
  return (
    <>
      <div className="grid gap-24px lg:grid-cols-2">
        {court.length > 0 && <CourtSlider teams={court} onOpen={onOpen} />}
        {def.length > 0 && (
          <div className="grid gap-24px lg:gap-16px min-w-0">
            {def.map((t, i) => <DefenseCard key={t.key} team={t} top={i === 0} onOpen={onOpen} />)}
          </div>
        )}
      </div>
      <SectionCard variant="standalone">
        <h3 className="font-black text-base whitespace-nowrap mb-16px" style={{ color: 'var(--mm-ink)' }}>특별상</h3>
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-8px lg:gap-16px">
          {honors.specials.map(h => <SpecialCard key={h.key} honor={h} onOpen={onOpen} />)}
        </ul>
      </SectionCard>
    </>
  )
}

// ── 퍼스트 · 세컨드팀 ──
function CourtSlider({ teams, onOpen }: { teams: HonorRow[]; onOpen: Open }) {
  const ref = useRef<HTMLUListElement>(null)
  const [idx, setIdx] = useState(0)
  const go = (i: number) => {
    const el = ref.current
    if (!el) return
    track('awards_click', { what: 'court_slide' })
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: el.clientWidth * i, behavior: still ? 'auto' : 'smooth' })
  }
  const arrow = 'inline-flex items-center justify-center w-11 min-h-11 shrink-0 disabled:opacity-30'
  const arrowStyle = { background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-ctl)' }
  return (
    <section aria-label="퍼스트팀 · 세컨드팀" className="min-w-0 overflow-hidden flex flex-col"
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }}>
      {/* 옆으로 한 장씩 — 「가로 스크롤 금지」의 운영진 지정 예외 */}
      <ul ref={ref} data-own-swipe className="flex-1 flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={e => setIdx(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {teams.map((t, i) => (
          <li key={t.key} className="w-full shrink-0 snap-start flex flex-col" style={{ scrollSnapStop: 'always' }} inert={i !== idx}>
            <CourtTeam team={t} first={t.key === 'first'} onOpen={onOpen} />
          </li>
        ))}
      </ul>
      {teams.length > 1 && (
        <div className="flex items-center justify-between gap-8px p-8px">
          <button type="button" aria-label="앞 팀" disabled={idx === 0} onClick={() => go(idx - 1)} className={arrow} style={arrowStyle}><ChevronLeft size={20} strokeWidth={2.6} aria-hidden /></button>
          <span className="flex items-center gap-8px text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
            {teams.map((t, i) => <span key={t.key} className="rounded-full" aria-hidden style={{ width: 8, height: 8, background: i === idx ? 'var(--mm-ink)' : 'var(--mm-rule)' }} />)}
            옆으로 밀기 · {teams[idx === 0 ? 1 : 0].title}
          </span>
          <button type="button" aria-label="다음 팀" disabled={idx === teams.length - 1} onClick={() => go(idx + 1)} className={arrow} style={arrowStyle}><ChevronRight size={20} strokeWidth={2.6} aria-hidden /></button>
        </div>
      )}
    </section>
  )
}

// 한 줄(같은 포지션)에 선 사람들의 가로 자리(%)
function spots(n: number, wide: boolean): number[] {
  if (n === 1) return [50]
  if (n === 2) return wide ? [18, 82] : [31, 69]
  return Array.from({ length: n }, (_, i) => 16 + (68 * i) / (n - 1))
}

function CourtTeam({ team, first, onOpen }: { team: HonorRow; first: boolean; onOpen: Open }) {
  const metal = first ? GOLD : SILVER
  const by = { C: [] as P[], F: [] as P[], G: [] as P[] }
  for (const p of team.players) by[positionGroupOf(p.position) ?? 'F'].push(p)
  const placed = ([['C', 27], ['F', 53], ['G', 81]] as const).flatMap(([g, y]) => {
    const xs = spots(by[g].length, g === 'F')
    return by[g].map((p, i) => ({ p, x: xs[i], y }))
  })
  return (
    <>
      <div className="flex items-center gap-8px px-16px py-8px min-h-14" style={{ background: 'var(--mm-ink)' }}>
        <span className="inline-flex items-center justify-center rounded-full shrink-0" style={{ width: 32, height: 32, background: metal, color: 'var(--mm-ink)' }}>
          <AwardIcon award={team.key} size={18} strokeWidth={2.4} aria-hidden />
        </span>
        <h3 className="text-lg font-black whitespace-nowrap" style={{ color: '#fff' }}>{team.title}</h3>
        <span className="ml-auto text-xs font-bold whitespace-nowrap" style={{ color: '#fff', opacity: 0.75 }}>{team.desc}</span>
      </div>
      <div className="relative flex-1 aspect-[300/340] lg:aspect-[300/250] overflow-hidden" style={{ background: '#D9A066' }}>
        <CourtLines />
        <ul className="absolute inset-0">
          {placed.map(({ p, x, y }) => (
            <li key={p.player_id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
              <button type="button" onClick={() => onOpen(p)} className="flex flex-col items-center">
                <Avatar src={p.photo_url} name={p.name} size={80} decorative className="!border-[3px]" ringColor={metal} />
                <span className="relative -mt-3 px-8px py-4px text-center leading-tight whitespace-nowrap" style={{ background: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}>
                  <span className="text-sm font-black" style={{ color: '#fff' }}>{p.name}</span>
                  <span className="ml-4px text-xs font-bold" style={{ color: metal }}>{positionLabelOf(p.position)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

// 위에서 본 반코트(골대가 위) — 넓은 화면에서는 아래가 잘린다
function CourtLines() {
  return (
    <svg viewBox="0 0 300 340" preserveAspectRatio="xMidYMin slice" className="absolute inset-0 w-full h-full" aria-hidden>
      {Array.from({ length: 15 }, (_, i) => <rect key={i} x={i * 20} y={0} width={20} height={340} fill={i % 3 === 0 ? '#D49A5E' : i % 3 === 1 ? '#DCA56C' : '#D9A066'} />)}
      <rect x={105} y={0} width={90} height={118} fill="#B9713A" opacity={0.55} />
      <g fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={2.4}>
        <rect x={8} y={8} width={284} height={330} />
        <rect x={105} y={8} width={90} height={110} />
        <path d="M115 118a35 35 0 0 0 70 0" />
        <path d="M115 118a35 35 0 0 1 70 0" strokeDasharray="7 6" />
        <path d="M26 8V62C26 160 90 206 150 206S274 160 274 62V8" />
        <path d="M108 338a42 42 0 0 1 84 0" />
        <path d="M130 22h40" strokeWidth={3.4} />
      </g>
      <circle cx={150} cy={31} r={7} fill="none" stroke="#E4572E" strokeWidth={3} />
    </svg>
  )
}

// ── 디펜시브팀 — 방패 모양 사진 ──
const SHIELD = 'polygon(50% 0%, 100% 12%, 100% 58%, 88% 78%, 50% 100%, 12% 78%, 0% 58%, 0% 12%)'

function DefenseCard({ team, top, onOpen }: { team: HonorRow; top: boolean; onOpen: Open }) {
  const metal = top ? GOLD : SILVER
  return (
    <section aria-label={team.title} className="relative overflow-hidden min-w-0 flex flex-col p-16px lg:p-24px"
      style={{ background: top ? '#16324F' : '#3B4A5C', borderRadius: 'var(--mm-radius-card)' }}>
      <Shield className="absolute -right-8 -top-8 w-44 h-44" strokeWidth={1} style={{ color: '#fff', opacity: 0.1 }} aria-hidden />
      <div className="relative flex items-center gap-8px mb-16px">
        <AwardIcon award={team.key} size={26} strokeWidth={2.2} style={{ color: metal }} aria-hidden />
        <h3 className="text-lg font-black whitespace-nowrap" style={{ color: '#fff' }}>{team.title}</h3>
        <span className="ml-auto text-xs font-bold whitespace-nowrap" style={{ color: '#fff', opacity: 0.8 }}>{team.desc}</span>
      </div>
      <ul className="relative my-auto grid grid-cols-5 gap-4px">
        {team.players.map(p => (
          <li key={p.player_id} className="min-w-0">
            <button type="button" onClick={() => onOpen(p)} className="w-full flex flex-col items-center gap-4px">
              <span className="block p-[3px]" style={{ background: metal, clipPath: SHIELD }}>
                <span className="block" style={{ clipPath: SHIELD }}>
                  <Avatar src={p.photo_url} name={p.name} size={56} decorative className="!rounded-none !border-0 !w-[50px] min-[380px]:!w-14 !h-16 lg:!w-[4.25rem] xl:!w-20 lg:!h-20 xl:!h-[5.75rem]" />
                </span>
              </span>
              <span className="text-center leading-tight whitespace-nowrap" style={{ color: '#fff' }}>
                <span className="block text-sm font-black">{p.name}</span>
                <span className="block text-xs font-bold" style={{ opacity: 0.8 }}>{positionLabelOf(p.position)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ── 특별상 ──
function SpecialCard({ honor, onOpen }: { honor: HonorRow; onOpen: Open }) {
  return (
    <li className="min-w-0 flex flex-col items-center p-8px pt-16px text-center" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
      <span className="inline-flex items-center justify-center rounded-full" style={{ width: 48, height: 48, background: 'var(--mm-yellow)', color: 'var(--mm-ink)' }}>
        <AwardIcon award={honor.key} size={25} strokeWidth={2.2} aria-hidden />
      </span>
      <h4 className="mt-8px text-[15px] font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{honor.title}</h4>
      <p className="mb-8px text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{honor.desc}</p>
      {/* 얼굴 위 · 이름 아래 — 두 명(신인왕)도 나란히 서서 모든 칸 높이가 같다(2026-12-26 운영진) */}
      <div className="mt-auto w-full flex" style={{ background: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-ctl)' }}>
        {honor.players.map(p => (
          <button key={p.player_id} type="button" onClick={() => onOpen(p)} className="flex-1 min-w-0 flex flex-col items-center gap-4px py-8px text-sm font-black leading-tight whitespace-nowrap"
            style={{ color: 'var(--mm-ink)' }}>
            <Avatar src={p.photo_url} name={p.name} size={48} decorative />{p.name}
          </button>
        ))}
      </div>
    </li>
  )
}
