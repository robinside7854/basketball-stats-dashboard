'use client'
// 리캡 장면들 (2026-12-21 운영진) — 순서와 문구. 숫자는 받은 그대로 그리기만 한다.
import { useRef, useState, type ReactNode } from 'react'
import { ArrowDownToLine, Crown, Flame, HeartHandshake, Lock, Swords, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import Avatar from '@/components/league/ui/Avatar'
import CountUp from '@/components/league/ui/CountUp'
import Confetti from '@/components/league/Confetti'
import HalfCourtShotChart from '@/components/league/HalfCourtShotChart'
import HighlightsPlayer from '@/components/highlights/HighlightsPlayer'
import { SHOT_TYPE_LABEL } from '@/lib/highlights/clip'
import { LEAGUE_BASELINE } from '@/lib/stats/shootingBaseline'
import { positionLabelOf } from '@/lib/league/positionGroup'
import type { RecapCompare, RecapData, RecapTrait } from '@/lib/recap/types'

type ThemeKey = 'navy' | 'cream' | 'yellow' | 'wood'
type Theme = { bg: string; fg: string; sub: string; line: string; card: string; accent: string; btn: string; btnFg: string }
const NAVY = 'var(--mm-ink)'
export const THEME: Record<ThemeKey, Theme> = {
  navy: { bg: NAVY, fg: '#fff', sub: 'rgba(255,255,255,0.78)', line: 'rgba(255,255,255,0.26)', card: 'rgba(255,255,255,0.10)', accent: 'var(--mm-yellow)', btn: 'var(--mm-yellow)', btnFg: NAVY },
  cream: { bg: 'var(--mm-panel)', fg: NAVY, sub: 'var(--mm-muted)', line: 'var(--mm-rule)', card: 'var(--mm-panel-alt)', accent: 'var(--mm-yellow)', btn: NAVY, btnFg: '#fff' },
  yellow: { bg: 'var(--mm-yellow)', fg: NAVY, sub: 'rgba(27,42,74,0.86)', line: 'rgba(27,42,74,0.28)', card: 'rgba(255,255,255,0.42)', accent: '#fff', btn: NAVY, btnFg: '#fff' },
  wood: { bg: 'var(--mm-ground)', fg: NAVY, sub: 'rgba(27,42,74,0.88)', line: 'rgba(27,42,74,0.26)', card: 'rgba(255,248,236,0.72)', accent: 'var(--mm-yellow)', btn: NAVY, btnFg: '#fff' },
}

type Ctl = { next: () => void; first: () => void }
export type Slide = { key: string; theme: ThemeKey; cta?: string; noTap?: boolean; body: (c: Ctl) => ReactNode }

const sub = { color: 'var(--rc-sub)' }
const card = { background: 'var(--rc-card)', borderRadius: 'var(--mm-radius-card)' }
const day = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const rec = (x: { w: number; l: number; d: number }) => `${x.w}승 ${x.l}패${x.d ? ` ${x.d}무` : ''}`
const Num = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap tabular-nums">{children}</span>

function Head({ eyebrow, title, note }: { eyebrow?: string; title: ReactNode; note?: ReactNode }) {
  return (
    <div>
      {eyebrow && <p className="text-sm font-bold" style={sub}>{eyebrow}</p>}
      <h2 className="text-[26px] sm:text-3xl font-black leading-tight">{title}</h2>
      {note && <p className="mt-1 text-sm" style={sub}>{note}</p>}
    </div>
  )
}

export function buildSlides(d: RecapData, club: string): Slide[] {
  const out: (Slide | false)[] = [
    { key: 'cover', theme: 'navy', cta: '시작하기', body: () => <Cover d={d} club={club} /> },
    { key: 'attendance', theme: 'cream', body: () => <Attendance d={d} /> },
    { key: 'record', theme: 'navy', cta: '알아보기', body: () => <RecordSlide d={d} /> },
    { key: 'totals', theme: 'wood', body: () => <Totals d={d} /> },
    d.qualified && { key: 'compare', theme: 'cream', body: () => <Compare d={d} /> },
    d.qualified && { key: 'strength', theme: 'yellow', body: () => <Strengths d={d} /> },
    d.qualified && (d.homework.length > 0 || !!d.winKey) && { key: 'homework', theme: 'cream', body: () => <Homework d={d} /> },
    !d.qualified && { key: 'locked', theme: 'cream', body: () => <Locked d={d} /> },
    d.zones.post.a + d.zones.layup.a + d.zones.mid.a + d.zones.three.a >= 10 && { key: 'shots', theme: 'wood', body: () => <Shots d={d} /> },
    d.bests.length > 0 && { key: 'best', theme: 'navy', body: () => <BestDay d={d} /> },
    d.tripleDoubles.length > 0 && { key: 'triple', theme: 'yellow', body: () => <Triple d={d} /> },
    (!!d.buddy || !!d.charm) && { key: 'buddy', theme: 'cream', body: () => <Buddy d={d} /> },
    !!d.rival && { key: 'rival', theme: 'navy', body: () => <Rival d={d} /> },
    d.quarters.length >= 2 && { key: 'growth', theme: 'cream', body: () => <Growth d={d} /> },
    d.clips.length > 0 && { key: 'clips', theme: 'wood', noTap: true, body: () => <Clips d={d} /> },
    { key: 'finale', theme: 'navy', noTap: true, body: ({ first }) => <Finale d={d} club={club} onFirst={first} /> },
  ]
  return out.filter((s): s is Slide => !!s)
}

function Cover({ d, club }: { d: RecapData; club: string }) {
  return (
    <>
      <p className="text-sm font-bold" style={sub}>{club}</p>
      <div>
        <p className="text-[84px] sm:text-[112px] font-black leading-[0.9] tabular-nums tracking-tight" style={{ color: 'var(--rc-accent)' }}>{d.year}</p>
        <h2 className="mt-2 text-3xl sm:text-4xl font-black leading-tight">{d.player.name}의 한 해</h2>
      </div>
      <div className="flex items-end gap-4">
        <Photo src={d.player.photo_url} name={d.player.name} className="w-36 h-44 sm:w-44 sm:h-56" />
        <div className="min-w-0 space-y-2 pb-1">
          {d.teams.map(t => (
            <p key={t.label} className="text-sm leading-tight">
              <span className="block text-xs tabular-nums" style={sub}>{t.label}</span>
              <span className="font-black whitespace-nowrap">{t.name}</span>
            </p>
          ))}
        </div>
      </div>
      <p className="text-xs" style={sub}><Num>{day(d.through)}</Num> 경기까지의 기록</p>
    </>
  )
}

function Photo({ src, name, className }: { src: string | null; name: string; className: string }) {
  return (
    <div className={`relative shrink-0 overflow-hidden ${className}`} style={{ ...card, border: '2px solid var(--rc-accent)' }}>
      {src
        // eslint-disable-next-line @next/next/no-img-element -- 그림 저장(html-to-image)이 같은 그림을 다시 읽는다
        ? <img src={src} alt={name} crossOrigin="anonymous" className="absolute inset-0 w-full h-full object-cover object-top" />
        : <span className="absolute inset-0 flex items-center justify-center text-5xl font-black" aria-hidden>{name.slice(0, 1)}</span>}
    </div>
  )
}

function Attendance({ d }: { d: RecapData }) {
  const max = Math.max(1, ...d.months.map(m => m.open))
  const rate = Math.round((d.days / Math.max(1, d.joinedDays)) * 100)
  const perfect = d.months.filter(m => m.open > 0 && m.played === m.open)
  return (
    <>
      <Head eyebrow="올해 코트에 나온 날" title={<><span className="text-6xl sm:text-7xl tabular-nums"><CountUp value={d.days} /></span>일</>}
        note={<><Num>{d.joinedDays}일</Num> 중 <Num>{rate}%</Num> 출석</>} />
      <div className="p-3 sm:p-4" style={card}>
        <div className="grid grid-cols-12 gap-1 sm:gap-2 items-end" role="img" aria-label={d.months.filter(m => m.open).map(m => `${m.month}월 ${m.open}일 중 ${m.played}일`).join(', ')}>
          {d.months.map(m => (
            <div key={m.month} className="flex flex-col items-center gap-1">
              <span className="text-sm font-black tabular-nums" style={m.played ? undefined : sub}>{m.open ? m.played : ''}</span>
              <div className="w-full flex flex-col-reverse gap-0.5" style={{ height: max * 16 }}>
                {Array.from({ length: m.open }, (_, i) => (
                  <span key={i} className="w-full" style={{ height: 14, borderRadius: 3, background: i < m.played ? NAVY : 'transparent', border: `1.5px solid ${i < m.played ? NAVY : 'var(--rc-line)'}` }} />
                ))}
              </div>
              <span className="text-xs tabular-nums whitespace-nowrap" style={sub}>{m.month}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-center" style={sub}>칸 하나 = 경기일 하루 · 채운 칸 = 나온 날</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Tile label="가장 길게 이어 나온 날" value={`${d.streak}일 연속`} />
        <Tile label="빠짐없이 나온 달" value={perfect.length ? `${perfect.length}개월` : '내년에 도전'} />
      </div>
    </>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="p-3" style={card}>
      <p className="text-xs" style={sub}>{label}</p>
      <p className="text-xl font-black whitespace-nowrap tabular-nums">{value}</p>
      {note && <p className="text-xs" style={sub}>{note}</p>}
    </div>
  )
}

function RecordSlide({ d }: { d: RecapData }) {
  const r = d.record, n = Math.max(1, r.w + r.l + r.d)
  return (
    <>
      <Head eyebrow={`올해 뛴 ${d.games}경기`} title={<>내가 뛴 경기 승률<br /><span className="text-6xl sm:text-7xl tabular-nums" style={{ color: 'var(--rc-accent)' }}>{r.rate == null ? '–' : <><CountUp value={r.rate} />%</>}</span></>} />
      <div>
        <div className="flex h-4 overflow-hidden rounded-full" aria-hidden>
          <span style={{ width: `${(r.w / n) * 100}%`, background: 'var(--rc-accent)' }} />
          <span style={{ width: `${(r.d / n) * 100}%`, background: 'rgba(255,255,255,0.55)' }} />
          <span style={{ width: `${(r.l / n) * 100}%`, background: 'rgba(255,255,255,0.2)' }} />
        </div>
        <p className="mt-2 text-lg font-black"><Num>{rec(r)}</Num></p>
        {d.bestMonth && <p className="text-sm" style={sub}>가장 잘 나간 달 <Num>{d.bestMonth.month}월 · {d.bestMonth.w}승 {d.bestMonth.l}패</Num></p>}
      </div>
      <div className="p-4 space-y-3" style={card}>
        <p className="text-sm leading-relaxed" style={sub}>농구는 팀 스포츠예요.<br />승률을 나 혼자의 성적이라고 말하긴 어려워요.</p>
        <p className="text-lg font-black leading-snug">우리 팀의 승리를 위해<br />내가 해야 할 것을 이제 알아볼까요?</p>
      </div>
    </>
  )
}

function Totals({ d }: { d: RecapData }) {
  const t = d.totals
  const rows: [string, number, string][] = [
    ['득점', t.pts, '점'], ['리바운드', t.reb, '개'], ['어시스트', t.ast, '개'], ['스틸', t.stl, '개'],
    ['블록', t.blk, '개'], ['야투 성공', t.fgm, '개'], ['3점 성공', t.fg3m, '개'], ['자유투 성공', t.ftm, '개'],
  ]
  return (
    <>
      <Head eyebrow="올해 내가 쌓은 숫자" title={<><span className="tabular-nums">{t.pts.toLocaleString()}</span>점을 넣었어요</>} />
      <div className="grid grid-cols-2 gap-2">
        {rows.map(([label, v, unit]) => (
          <div key={label} className="px-3 py-2.5" style={card}>
            <p className="text-xs" style={sub}>{label}</p>
            <p className="font-black whitespace-nowrap tabular-nums text-[28px] leading-tight"><CountUp value={v} /><span className="text-sm">{unit}</span></p>
          </div>
        ))}
      </div>
      <div className="px-3 py-3 flex items-center justify-between gap-3" style={{ borderRadius: 'var(--mm-radius-card)', border: '2px dashed var(--rc-line)' }}>
        <div>
          <p className="text-xs" style={sub}>그리고 턴오버</p>
          <p className="font-black whitespace-nowrap tabular-nums text-2xl leading-tight">{t.tov}<span className="text-sm">개</span></p>
        </div>
        <p className="text-sm font-bold text-right">{t.tov === 0 ? '하나도 없었어요!' : <>이건 내년에<br />같이 줄여 봐요</>}</p>
      </div>
    </>
  )
}

/** 리그 평균과 나 — 점 = 선수 한 명, 세로선 = 리그 평균, 큰 노란 점 = 나. 턴오버는 뒤집어 늘 오른쪽이 좋은 쪽 */
function CompareRow({ c }: { c: RecapCompare }) {
  const lo = Math.min(...c.dots), hi = Math.max(...c.dots), span = Math.max(0.1, hi - lo)
  const x = (v: number) => { const p = ((v - lo) / span) * 100; return 3 + (c.lowBetter ? 100 - p : p) * 0.94 }
  const better = c.lowBetter ? c.me < c.avg : c.me > c.avg
  const same = c.me === c.avg
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-black whitespace-nowrap">{c.label} <span className="tabular-nums">{c.me}{c.unit}</span></span>
        <span className="text-xs whitespace-nowrap tabular-nums" style={sub}>평균 {c.avg} · <b style={{ color: 'var(--rc-fg)' }}>{c.rank}위</b> / {c.total}명</span>
      </div>
      <div className="relative h-7" role="img" aria-label={`${c.label} 나 ${c.me}, 리그 평균 ${c.avg}, ${c.total}명 중 ${c.rank}위`}>
        <span className="absolute left-0 right-0 top-1/2 h-px" style={{ background: 'var(--rc-line)' }} />
        {c.dots.map((v, i) => <span key={i} className="absolute top-1/2 w-2 h-2 rounded-full" style={{ left: `${x(v)}%`, transform: 'translate(-50%,-50%)', background: 'var(--mm-muted)', opacity: 0.35 }} />)}
        <span className="absolute top-0.5 bottom-0.5 w-0.5" style={{ left: `${x(c.avg)}%`, transform: 'translateX(-50%)', background: NAVY }} />
        <span className="absolute top-1/2 w-5 h-5 rounded-full" style={{ left: `${x(c.me)}%`, transform: 'translate(-50%,-50%)', background: better ? 'var(--mm-yellow)' : same ? 'var(--mm-panel)' : '#fff', border: `3px solid ${NAVY}` }} />
      </div>
    </div>
  )
}

function Compare({ d }: { d: RecapData }) {
  return (
    <>
      <Head eyebrow="하루 평균으로 본" title="리그 평균과 나" note="오른쪽일수록 좋아요 · 점 하나 = 선수 한 명" />
      <div className="space-y-1.5">{d.compare.map(c => <CompareRow key={c.key} c={c} />)}</div>
      <p className="flex items-center justify-center gap-4 text-xs" style={sub}>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="w-3.5 h-3.5 rounded-full" style={{ background: 'var(--mm-yellow)', border: `2px solid ${NAVY}` }} />나</span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="w-0.5 h-4" style={{ background: NAVY }} />리그 평균</span>
      </p>
    </>
  )
}

const gapText = (t: RecapTrait) => {
  const gap = Math.round(Math.abs(t.me - t.avg) * 10) / 10
  const more = t.me > t.avg
  return t.unit === '%' ? `평균보다 ${gap}%p ${more ? '높아요' : '낮아요'}` : `평균보다 하루 ${gap}${t.unit} ${more ? '많아요' : '적어요'}`
}

function Strengths({ d }: { d: RecapData }) {
  return (
    <>
      <Head eyebrow="리그에서 내가 잘하는 것" title={<>{d.player.name}의 무기는<br />{d.strengths[0].label}</>} />
      <div className="space-y-2">
        {d.strengths.map(s => (
          <div key={s.key} className="p-4 flex items-center gap-4" style={card}>
            <span className="shrink-0 w-16 text-center font-black tabular-nums whitespace-nowrap text-3xl leading-none">{s.rank}<span className="text-base">위</span></span>
            <div className="min-w-0">
              <p className="text-lg font-black whitespace-nowrap">{s.label} <span className="tabular-nums">{s.me}{s.unit}</span></p>
              <p className="text-sm tabular-nums" style={sub}>{gapText(s)}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs" style={sub}><Num>{d.strengths[0].total}명</Num> 안팎의 회원과 비교한 순위예요</p>
    </>
  )
}

function WinKey({ d }: { d: RecapData }) {
  if (!d.winKey) return null
  return (
    <div className="p-4" style={{ background: NAVY, color: '#fff', borderRadius: 'var(--mm-radius-card)' }}>
      <p className="text-sm" style={{ color: 'rgba(255,255,255,0.78)' }}>이긴 경기의 나는 달랐어요</p>
      <p className="text-xl font-black">{d.winKey.label}{d.winKey.label === '리바운드' || d.winKey.label === '어시스트' ? '가' : '이'} 더 많았어요</p>
      <p className="mt-1 text-sm tabular-nums" style={{ color: 'rgba(255,255,255,0.9)' }}>경기당 <Num>이길 때 <b style={{ color: 'var(--mm-yellow)' }}>{d.winKey.win}</b></Num> · <Num>질 때 {d.winKey.loss}</Num></p>
    </div>
  )
}

function Homework({ d }: { d: RecapData }) {
  return (
    <>
      <Head eyebrow="우리 팀의 승리를 위해" title={d.homework.length ? '내년 숙제' : '이대로만 하면 돼요'} />
      {d.homework.map((h, i) => (
        <div key={h.key} className="p-4 space-y-1" style={card}>
          <p className="text-xs font-bold" style={sub}>숙제 {i + 1}</p>
          <p className="text-xl font-black">{h.label} {h.key === 'topg' ? '줄이기' : '올리기'}</p>
          <p className="text-sm tabular-nums" style={sub}>{gapText(h)}</p>
          {h.tip && <p className="pt-1 text-sm font-bold">→ {h.tip}</p>}
        </div>
      ))}
      <WinKey d={d} />
    </>
  )
}

function Locked({ d }: { d: RecapData }) {
  const more = Math.max(1, d.minDays - d.days)
  return (
    <>
      <span className="inline-flex items-center justify-center w-16 h-16 rounded-full" style={{ background: 'var(--rc-card)' }}><Lock size={30} aria-hidden /></span>
      <Head title={<>리그 평균과의 비교는<br />조금 더 나와야 보여요</>} note={<>경기일의 30%, <Num>{d.minDays}일 이상</Num> 나온 회원끼리 비교해요</>} />
      <div className="p-4" style={card}>
        <div className="flex justify-between text-sm font-bold"><Num>올해 {d.days}일</Num><Num>{d.minDays}일</Num></div>
        <div className="mt-2 h-4 rounded-full overflow-hidden" style={{ background: 'var(--mm-rule)' }}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, (d.days / d.minDays) * 100)}%`, background: 'var(--mm-yellow)' }} />
        </div>
        <p className="mt-3 text-lg font-black"><Num>{more}일</Num>만 더 나왔으면 볼 수 있었어요</p>
        <p className="text-sm" style={sub}>강점과 숙제는 내년에 같이 찾아봐요</p>
      </div>
      <WinKey d={d} />
    </>
  )
}

const ZONES: [keyof RecapData['zones'], string][] = [['layup', '레이업'], ['post', '골밑슛'], ['mid', '미드레인지'], ['three', '3점슛']]
function Shots({ d }: { d: RecapData }) {
  const total = ZONES.reduce((s, [k]) => s + d.zones[k].a, 0)
  const most = [...ZONES].sort((a, b) => d.zones[b[0]].a - d.zones[a[0]].a)[0]
  // 「정확하다」는 존 평균 대비 — 레이업은 원래 잘 들어가고 3점은 원래 안 들어간다
  const sharp = [...ZONES].filter(([k]) => d.zones[k].a >= 10)
    .sort((a, b) => (d.zones[b[0]].fg_pct - d.zoneAvg[b[0]]) - (d.zones[a[0]].fg_pct - d.zoneAvg[a[0]]))[0]
  return (
    <>
      <Head eyebrow={`올해 던진 슛 ${total.toLocaleString()}개`} title={<>가장 많이 던진 슛은<br />{most[1]}</>} />
      <div className="mx-auto w-full max-w-[380px] p-3" style={{ background: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-card)' }}>
        <HalfCourtShotChart size={360} zones={d.zones} baseline={{ ...LEAGUE_BASELINE, zone: d.zoneAvg }} />
      </div>
      {sharp && (
        <div className="grid grid-cols-2 gap-2">
          <Tile label="가장 많이" value={most[1]} note={`전체의 ${Math.round((d.zones[most[0]].a / Math.max(1, total)) * 100)}%`} />
          <Tile label="평균보다 정확한 곳" value={sharp[1]} note={`${d.zones[sharp[0]].fg_pct}% · 평균 ${d.zoneAvg[sharp[0]]}%`} />
        </div>
      )}
    </>
  )
}

function BestDay({ d }: { d: RecapData }) {
  return (
    <>
      <Head eyebrow="하루에 가장 많이 한" title="최고의 하루" />
      <div className="grid grid-cols-2 gap-2">
        {d.bests.map(b => (
          <div key={b.key} className="px-3 py-3" style={card}>
            <p className="text-sm font-bold">{b.label}</p>
            <p className="font-black tabular-nums whitespace-nowrap text-4xl leading-tight" style={{ color: 'var(--rc-accent)' }}>{b.value}<span className="text-base">{b.unit}</span></p>
            <p className="text-xs whitespace-nowrap tabular-nums" style={sub}>{day(b.date)}</p>
          </div>
        ))}
      </div>
      {d.dd > 0
        ? <p className="text-base font-bold">더블더블을 <Num>{d.dd}번</Num> 했어요</p>
        : <p className="text-sm" style={sub}>내년엔 더블더블에 도전해 봐요</p>}
    </>
  )
}

function Triple({ d }: { d: RecapData }) {
  const n = d.tripleDoubles.length
  const show = d.tripleDoubles.slice(-4).reverse()
  return (
    <>
      <Confetti trigger="triple" />
      <Crown size={52} strokeWidth={2.4} aria-hidden />
      <Head eyebrow="축하해요!" title={<><span className="text-5xl sm:text-6xl">트리플더블</span><br /><span className="tabular-nums">{n}번</span> 달성</>}
        note={d.leagueTd <= n ? '올해 리그에서 나 혼자만 해낸 기록이에요' : <>올해 리그 전체에서 단 <Num>{d.leagueTd}번</Num> 나온 기록이에요</>} />
      <div className="space-y-2">
        {show.map(t => (
          <div key={t.date} className="px-4 py-3" style={card}>
            <p className="text-xs tabular-nums" style={sub}>{day(t.date)}</p>
            <p className="font-black tabular-nums">{t.parts.map((p, i) => <span key={p.label}>{i > 0 && ' · '}<Num>{p.label} {p.value}</Num></span>)}</p>
          </div>
        ))}
        {n > show.length && <p className="text-sm font-bold">그리고 <Num>{n - show.length}번</Num> 더</p>}
      </div>
    </>
  )
}

function Buddy({ d }: { d: RecapData }) {
  const b = d.buddy, c = d.charm
  return (
    <>
      {b && (
        <>
          <p className="inline-flex items-center gap-1.5 text-sm font-bold" style={sub}><HeartHandshake size={20} aria-hidden />나의 절친</p>
          <div className="flex items-center gap-4">
            <Avatar src={b.photo_url} name={b.name} size={80} decorative />
            <div>
              <h2 className="text-3xl font-black whitespace-nowrap">{b.name}</h2>
              <p className="text-sm" style={sub}>패스를 가장 많이 주고받은 동료</p>
            </div>
          </div>
          <div className="p-4 space-y-3" style={card}>
            <p className="text-lg font-black">함께 만든 골 <Num>{b.given + b.taken}개</Num></p>
            <PassBar given={b.given} taken={b.taken} name={b.name} />
            <p className="text-sm" style={sub}>같은 팀으로 <Num>{b.games}경기</Num><br /><Num>{rec(b)}</Num>{b.rate != null && <> · <Num>승률 {b.rate}%</Num></>}</p>
          </div>
        </>
      )}
      {c && (
        <div className="p-4 flex items-center gap-3" style={{ borderRadius: 'var(--mm-radius-card)', border: '1.5px solid var(--rc-line)' }}>
          <Avatar src={c.photo_url} name={c.name} size={48} decorative />
          <div className="min-w-0">
            <p className="text-xs font-bold" style={sub}>같이 뛰면 잘 이기는 승리 요정</p>
            <p className="text-lg font-black"><Num>{c.name}</Num> <span className="text-sm font-bold"><Num>승률 {c.rate}%</Num> · <Num>{rec(c)}</Num></span></p>
          </div>
        </div>
      )}
    </>
  )
}

function PassBar({ given, taken, name }: { given: number; taken: number; name: string }) {
  const all = Math.max(1, given + taken)
  return (
    <div>
      <div className="flex h-4 rounded-full overflow-hidden" aria-hidden>
        <span style={{ width: `${(given / all) * 100}%`, background: NAVY }} />
        <span className="flex-1" style={{ background: 'var(--mm-yellow)' }} />
      </div>
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs font-bold">
        <Num>내 패스 → {name} {given}</Num><Num>{name} 패스 → 나 {taken}</Num>
      </div>
    </div>
  )
}

function Rival({ d }: { d: RecapData }) {
  const r = d.rival!
  const statUp = r.sumVsMe > r.sumOther, rateUp = r.rateVsMe != null && r.rateOther != null && r.rateVsMe > r.rateOther
  return (
    <>
      <p className="inline-flex items-center gap-1.5 text-sm font-bold" style={sub}><Swords size={20} aria-hidden />나의 라이벌</p>
      <div className="flex items-center gap-4">
        <Avatar src={r.photo_url} name={r.name} size={80} decorative />
        <div>
          <h2 className="text-3xl font-black whitespace-nowrap">{r.name}</h2>
          <p className="text-sm" style={sub}>{r.hot ? '나만 만나면 유독 강해지는 상대' : '올해 가장 많이 맞붙은 상대'}</p>
        </div>
      </div>
      <div className="p-4" style={card}>
        <p className="text-sm" style={sub}>올해 맞대결 <Num>{r.games}경기</Num></p>
        <p className="text-2xl font-black"><Num>나 {rec(r)}</Num></p>
        {r.rate != null && <p className="text-sm" style={sub}>내 승률 <Num>{r.rate}%</Num>{d.record.rate != null && <> · 평소 <Num>{d.record.rate}%</Num></>}</p>}
      </div>
      {r.hot && (
        <div className={`grid gap-2 ${statUp && rateUp ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {statUp && <Versus label="경기당 득점+리바+어시" a={String(r.sumVsMe)} b={String(r.sumOther)} />}
          {rateUp && <Versus label={`${r.name} 승률`} a={`${r.rateVsMe}%`} b={`${r.rateOther}%`} />}
        </div>
      )}
      <p className="text-base font-bold">{(r.rate ?? 0) >= 50 ? '그래도 앞서는 건 나예요' : '내년엔 꼭 넘어 봐요'}</p>
    </>
  )
}

function Versus({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <div className="p-3" style={card}>
      <p className="text-xs" style={sub}>{label}</p>
      <p className="text-2xl font-black tabular-nums whitespace-nowrap" style={{ color: 'var(--rc-accent)' }}>{a}</p>
      <p className="text-xs" style={sub}><Num>나를 만날 때</Num> · <Num>평소 {b}</Num></p>
    </div>
  )
}

const LINES: ['pts' | 'reb' | 'ast', string, string][] = [['pts', '득점', NAVY], ['reb', '리바운드', '#C2571A'], ['ast', '어시스트', '#2F7D4F']]
function Growth({ d }: { d: RecapData }) {
  const q = d.quarters
  const W = 320, H = 88, PAD = 26
  const x = (i: number) => PAD + (i * (W - PAD * 2)) / Math.max(1, q.length - 1)
  return (
    <>
      <Head eyebrow="분기마다 하루 평균" title={d.bestQuarter ? <>가장 빛난 분기는<br /><span className="tabular-nums">{d.bestQuarter}</span></> : '분기별 흐름'} />
      <div className="w-full max-w-[400px] space-y-2">
        {LINES.map(([k, label, color]) => {
          const vs = q.map(p => p[k]), lo = Math.min(...vs), hi = Math.max(...vs)
          const y = (v: number) => H - 14 - ((v - lo) / Math.max(0.1, hi - lo)) * (H - 46)
          return (
            <div key={k} className="px-3 pt-2.5 pb-1" style={card}>
              <p className="text-sm font-black" style={{ color }}>{label}</p>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label={`${label} ${q.map(p => `${p.label} ${p[k]}`).join(', ')}`}>
                <polyline points={q.map((p, i) => `${x(i)},${y(p[k])}`).join(' ')} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
                {q.map((p, i) => (
                  <g key={p.label}>
                    <circle cx={x(i)} cy={y(p[k])} r={p.label === d.bestQuarter ? 6 : 4} fill={p.label === d.bestQuarter ? 'var(--mm-yellow)' : color} stroke={color} strokeWidth="2" />
                    <text x={x(i)} y={y(p[k]) - 11} textAnchor="middle" fontSize="14" fontWeight="900" fill={NAVY}>{p[k]}</text>
                  </g>
                ))}
              </svg>
            </div>
          )
        })}
        <div className="flex justify-between px-[7%]">
          {q.map(p => <span key={p.label} className="text-xs text-center tabular-nums whitespace-nowrap" style={sub}><b className="block">{p.label}</b>{p.gp}일</span>)}
        </div>
      </div>
    </>
  )
}

const TAG_STYLE: Record<string, { background: string; color: string }> = {
  '클러치': { background: '#B3261E', color: '#fff' }, '베스트샷': { background: 'var(--mm-yellow)', color: NAVY }, '숏폼': { background: NAVY, color: '#fff' },
}
function Clips({ d }: { d: RecapData }) {
  const [i, setI] = useState(0)
  const [on, setOn] = useState(false)
  const c = d.clips[i]
  const clutch = d.clips.filter(x => x.is_clutch).length
  return (
    <>
      <Head eyebrow={`올해 내 하이라이트 ${d.clipTotal}개 중`} title="올해의 장면"
        note={<>고른 장면 <Num>{d.clips.length}개</Num>{clutch > 0 && <> · 클러치 <Num>{clutch}개</Num></>}</>} />
      <div data-no-tap className="w-full max-w-[440px] mx-auto space-y-2">
        <HighlightsPlayer clips={d.clips} currentIdx={i} onIndexChange={n => { setI(n); setOn(true) }} autoAdvance />
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold" aria-live="polite">
          <Num>{c.game_day ? day(c.game_day) : ''}</Num><span>{SHOT_TYPE_LABEL[c.shot_type] ?? c.shot_type}</span>
          {c.recap_tags.map(t => <span key={t} className="px-1.5 py-0.5 text-xs font-black whitespace-nowrap" style={{ ...TAG_STYLE[t], borderRadius: 6 }}>{t}</span>)}
        </p>
        <div className="grid grid-cols-5 gap-1.5">
          {d.clips.map((x, n) => (
            <button key={x.event_id} type="button" onClick={() => { setI(n); setOn(true) }} aria-pressed={n === i}
              aria-label={`${n + 1}번째 장면 ${x.game_day ? day(x.game_day) : ''} ${SHOT_TYPE_LABEL[x.shot_type] ?? ''}`}
              className="relative aspect-video min-h-11 w-full overflow-hidden cursor-pointer"
              style={{ borderRadius: 6, background: NAVY, outline: n === i ? `3px solid ${NAVY}` : 'none', outlineOffset: 1 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- YouTube 썸네일(외부 호스트) */}
              <img src={`https://i.ytimg.com/vi/${x.video_id}/default.jpg`} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover opacity-80" />
              {x.is_clutch && <span className="absolute left-0.5 top-0.5 inline-flex p-0.5" style={{ ...TAG_STYLE['클러치'], borderRadius: 4 }}><Flame size={12} aria-hidden /></span>}
            </button>
          ))}
        </div>
        {!on && <p className="text-xs" style={sub}>영상을 누르면 여기서 바로 이어서 재생돼요</p>}
      </div>
    </>
  )
}

/** 마지막 장 — 이 카드가 그대로 그림으로 저장된다. 숙제(약점)는 넣지 않는다(단톡방에 올리는 그림) */
function Finale({ d, club, onFirst }: { d: RecapData; club: string; onFirst: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const awards = d.awards.map(a => `${a.label} ${a.title}`)
  const save = async () => {
    if (!ref.current || busy) return
    setBusy(true)
    try {
      const how = await saveImage(ref.current, `recap-${d.year}.png`)
      track('recap_click', { what: `save_${how}` })
      if (how === 'downloaded') toast.success('그림을 저장했어요')
    } catch { toast.error('그림을 만들지 못했어요 · 다시 눌러 주세요') } finally { setBusy(false) }
  }
  const t = d.totals
  return (
    <>
      <div ref={ref} className="p-5 break-keep" style={{ background: 'var(--mm-yellow)', color: NAVY, borderRadius: 'var(--mm-radius-card)' }}>
        <div className="flex items-center justify-between gap-2 text-xs font-bold"><span>{club}</span><Num>{d.year} 리캡</Num></div>
        <div className="mt-3 flex gap-4 items-end">
          <div className="relative shrink-0 w-24 h-28 overflow-hidden" style={{ background: '#fff', borderRadius: 12 }}>
            {d.player.photo_url
              // eslint-disable-next-line @next/next/no-img-element -- 그림으로 저장할 때 같은 그림을 다시 읽는다
              ? <img src={d.player.photo_url} alt="" crossOrigin="anonymous" className="absolute inset-0 w-full h-full object-cover object-top" />
              : <span className="absolute inset-0 flex items-center justify-center text-4xl font-black">{d.player.name.slice(0, 1)}</span>}
          </div>
          <div className="min-w-0">
            <p className="text-3xl font-black whitespace-nowrap leading-tight">{d.player.name}</p>
            <p className="text-xs font-bold">{[d.teams.at(-1)?.name, positionLabelOf(d.player.position)].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <p className="mt-4 text-xl font-black leading-tight">{d.headline}</p>
        <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden" style={{ background: NAVY, borderRadius: 12, border: `1px solid ${NAVY}` }}>
          {([['출석', `${d.days}일`], ['득점', t.pts.toLocaleString()], ['리바운드', t.reb.toLocaleString()], ['어시스트', t.ast.toLocaleString()], ['스틸', String(t.stl)], ['블록', String(t.blk)]] as const).map(([l, v]) => (
            <div key={l} className="py-2 text-center" style={{ background: '#FFF8EC' }}>
              <p className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>{l}</p>
              <p className="text-xl font-black tabular-nums whitespace-nowrap leading-tight">{v}</p>
            </div>
          ))}
        </div>
        {(d.tripleDoubles.length > 0 || d.rings.length > 0 || awards.length > 0) && (
          <ul className="mt-3 space-y-1 text-sm font-bold">
            {d.tripleDoubles.length > 0 && <Line icon={<Crown size={16} aria-hidden />}>트리플더블 <Num>{d.tripleDoubles.length}번</Num></Line>}
            {d.rings.length > 0 && <Line icon={<Trophy size={16} aria-hidden />}>우승 {d.rings.map((r, n) => <span key={r.label}>{n > 0 && ' · '}<Num>{r.label} {r.team}</Num></span>)}</Line>}
            {awards.length > 0 && <Line icon={<Trophy size={16} aria-hidden />}>{awards.slice(0, 4).map((a, n) => <span key={a}>{n > 0 && ' · '}<Num>{a}</Num></span>)}{awards.length > 4 && <Num> 외 {awards.length - 4}개</Num>}</Line>}
          </ul>
        )}
      </div>
      <button type="button" onClick={save} disabled={busy}
        className="mm-press inline-flex items-center justify-center gap-2 min-h-12 w-full text-base font-black cursor-pointer disabled:opacity-60"
        style={{ background: '#fff', color: NAVY, borderRadius: 'var(--mm-radius-ctl)' }}>
        <ArrowDownToLine size={18} aria-hidden />{busy ? '그림 만드는 중' : '이미지로 저장'}
      </button>
      <p className="text-center text-sm" style={sub}>올해도 함께 뛰어서 즐거웠어요 · <button type="button" onClick={onFirst} className="min-h-11 font-bold underline underline-offset-4 cursor-pointer whitespace-nowrap">처음부터 다시</button></p>
    </>
  )
}
function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <li className="flex gap-1.5"><span className="shrink-0 mt-0.5">{icon}</span><span>{children}</span></li>
}

/** 폰 = 공유 창(「이미지 저장」·카톡이 거기 있다) · PC = 바로 내려받기 */
async function saveImage(node: HTMLElement, fileName: string): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const { toBlob } = await import('html-to-image')
  const blob = await toBlob(node, {
    pixelRatio: 3, cacheBust: true,
    // ⚠ 이 값이 카드 바탕을 덮어쓴다 — 카드와 같은 노랑이어야 글자(남색)가 보인다
    backgroundColor: getComputedStyle(node).backgroundColor,
  })
  if (!blob) throw new Error('빈 그림')
  const file = new File([blob], fileName, { type: 'image/png' })
  if (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared' }
    catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled' }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = fileName
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return 'downloaded'
}
