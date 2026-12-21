'use client'
// 리캡 장면들 (2026-12-21 운영진) — 순서와 문구. 숫자는 받은 그대로 그리기만 한다.
import { useRef, useState, type ReactNode } from 'react'
import { ArrowDownToLine, Crown, Flame, HeartHandshake, Lock, Swords } from 'lucide-react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import Avatar from '@/components/league/ui/Avatar'
import CountUp from '@/components/league/ui/CountUp'
import Confetti from '@/components/league/Confetti'
import RecapCourt from './RecapCourt'
import HighlightsPlayer from '@/components/highlights/HighlightsPlayer'
import { SHOT_TYPE_LABEL } from '@/lib/highlights/clip'
import { LEAGUE_BASELINE } from '@/lib/stats/shootingBaseline'
import type { RecapCompare, RecapData, RecapTrait } from '@/lib/recap/types'

type ThemeKey = 'navy' | 'paper' | 'yellow' | 'wood'
type Theme = { bg: string; fg: string; sub: string; line: string; card: string; accent: string; btn: string; btnFg: string; hiBg: string; hiFg: string }
const NAVY = 'var(--mm-ink)'
export const THEME: Record<ThemeKey, Theme> = {
  navy: { bg: NAVY, fg: '#fff', sub: 'rgba(255,255,255,0.78)', line: 'rgba(255,255,255,0.26)', card: 'rgba(255,255,255,0.10)', accent: 'var(--mm-yellow)', btn: 'var(--mm-yellow)', btnFg: NAVY, hiBg: 'transparent', hiFg: 'var(--mm-yellow)' },
  // 토스 소비 리포트처럼 — 흰 바탕에 옅은 칸, 강조는 문장 속 핵심 한 곳만 (2026-12-21 운영진)
  paper: { bg: '#fff', fg: NAVY, sub: 'var(--mm-muted)', line: 'var(--mm-rule)', card: 'var(--mm-panel-alt)', accent: 'var(--mm-yellow)', btn: NAVY, btnFg: '#fff', hiBg: 'var(--mm-yellow)', hiFg: NAVY },
  yellow: { bg: 'var(--mm-yellow)', fg: NAVY, sub: 'rgba(27,42,74,0.86)', line: 'rgba(27,42,74,0.28)', card: 'rgba(255,255,255,0.42)', accent: '#fff', btn: NAVY, btnFg: '#fff', hiBg: '#fff', hiFg: NAVY },
  wood: { bg: 'var(--mm-ground)', fg: NAVY, sub: 'rgba(27,42,74,0.88)', line: 'rgba(27,42,74,0.26)', card: 'rgba(255,248,236,0.72)', accent: 'var(--mm-yellow)', btn: NAVY, btnFg: '#fff', hiBg: 'var(--mm-yellow)', hiFg: NAVY },
}

type Ctl = { next: () => void; first: () => void }
export type Slide = { key: string; theme: ThemeKey; cta?: string; noTap?: boolean; body: (c: Ctl) => ReactNode }

const sub = { color: 'var(--rc-sub)' }
const card = { background: 'var(--rc-card)', borderRadius: 'var(--mm-radius-card)' }
const day = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const rec = (x: { w: number; l: number; d: number }) => `${x.w}승 ${x.l}패${x.d ? ` ${x.d}무` : ''}`
const Num = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap tabular-nums">{children}</span>

/** 문장 속 핵심 한 곳 강조 — 한 장에 한두 번만 */
const Hi = ({ children }: { children: ReactNode }) => (
  <span className="whitespace-nowrap tabular-nums" style={{ background: 'var(--rc-hi-bg)', color: 'var(--rc-hi-fg)', borderRadius: 8, padding: '0 .18em', margin: '0 -.04em', boxDecorationBreak: 'clone' }}>{children}</span>
)
const josa = (w: string) => (/(드|트|버)$/.test(w) ? '가' : '이')

/** 순위 말하기 (2026-12-21 운영진) — 1위는 칭찬 · 5위까지는 몇 위 · 10위까지는 「10위 안」 · 그 아래는 순위를 말하지 않는다 */
const rankText = (rank: number): string | null => (rank <= 5 ? `${rank}위` : rank <= 10 ? '10위 안' : null)
function RankChip({ rank }: { rank: number }) {
  const t = rankText(rank); if (!t) return null
  const first = rank === 1
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-black whitespace-nowrap tabular-nums"
      style={{ borderRadius: 999, background: first ? 'var(--mm-yellow)' : 'var(--rc-card)', color: NAVY }}>
      {first && <Crown size={13} strokeWidth={2.6} aria-hidden />}{t}
    </span>
  )
}
const goodName = (x: { key: string; label: string }) => (x.key === 'topg' ? '적은 턴오버' : x.label)
const PRAISE: Record<string, string> = {
  ppg: '올해 리그 최고의 득점원', rpg: '올해 리그 최고의 리바운더', apg: '올해 리그 최고의 패서', spg: '올해 리그 최고의 스틸러',
  bpg: '올해 리그 최고의 블로커', topg: '올해 리그에서 공을 가장 아낀 선수', fg_pct: '올해 리그에서 가장 정확한 손',
  fg3_pct: '올해 리그 최고의 3점 슈터', ft_pct: '올해 리그 최고의 자유투 슈터',
}

function Head({ eyebrow, title, note }: { eyebrow?: string; title: ReactNode; note?: ReactNode }) {
  return (
    <div>
      {eyebrow && <p className="text-sm font-bold" style={sub}>{eyebrow}</p>}
      <h2 className="text-[26px] sm:text-3xl font-black leading-[1.3]">{title}</h2>
      {note && <p className="mt-1 text-sm" style={sub}>{note}</p>}
    </div>
  )
}

export function buildSlides(d: RecapData, club: string): Slide[] {
  const out: (Slide | false)[] = [
    { key: 'cover', theme: 'navy', cta: '시작하기', body: () => <Cover d={d} club={club} /> },
    { key: 'attendance', theme: 'paper', body: () => <Attendance d={d} /> },
    { key: 'record', theme: 'paper', cta: '알아보기', body: () => <RecordSlide d={d} /> },
    { key: 'totals', theme: 'paper', body: () => <Totals d={d} /> },
    d.qualified && { key: 'compare', theme: 'paper', body: () => <Compare d={d} /> },
    d.qualified && { key: 'strength', theme: 'paper', body: () => <Strengths d={d} /> },
    d.qualified && (d.homework.length > 0 || !!d.winLoss) && { key: 'homework', theme: 'paper', body: () => <Homework d={d} /> },
    !d.qualified && { key: 'locked', theme: 'paper', body: () => <Locked d={d} /> },
    d.zones.post.a + d.zones.layup.a + d.zones.mid.a + d.zones.three.a >= 10 && { key: 'shots', theme: 'paper', body: () => <Shots d={d} /> },
    d.bests.length > 0 && { key: 'best', theme: 'navy', body: () => <BestDay d={d} /> },
    d.tripleDoubles.length > 0 && { key: 'triple', theme: 'yellow', body: () => <Triple d={d} /> },
    (!!d.buddy || !!d.charm) && { key: 'buddy', theme: 'paper', body: () => <Buddy d={d} /> },
    !!d.rival && { key: 'rival', theme: 'paper', body: () => <Rival d={d} /> },
    d.quarters.length >= 2 && { key: 'growth', theme: 'paper', body: () => <Growth d={d} /> },
    d.clips.length > 0 && { key: 'clips', theme: 'paper', noTap: true, body: () => <Clips d={d} /> },
    { key: 'finale', theme: 'wood', noTap: true, body: ({ first }) => <Finale d={d} club={club} onFirst={first} /> },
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

/** 얼굴 사진 — 없거나 못 받으면 이름 첫 글자.
 *  ⚠ crossOrigin 을 달지 말 것: 앱(서비스워커)이 다른 화면에서 받아 둔 같은 사진은 「보여주기 전용」이라,
 *    crossOrigin 이 있으면 브라우저가 거절해 첫 장 사진이 깨졌다(2026-12-21). 그림 저장은 html-to-image 가 따로 받는다(cacheBust). */
function Face({ src, name, className, color }: { src: string | null; name: string; className: string; color?: string }) {
  const [bad, setBad] = useState(false)
  return src && !bad
    // eslint-disable-next-line @next/next/no-img-element -- 그림 저장(html-to-image)이 원본 주소를 다시 읽는다
    ? <img src={src} alt={name} fetchPriority="high" onError={() => setBad(true)} className="absolute inset-0 w-full h-full object-cover object-top" />
    : <span className={`absolute inset-0 flex items-center justify-center font-black ${className}`} style={{ color }} role="img" aria-label={name}>{name.slice(0, 1)}</span>
}

function Photo({ src, name, className }: { src: string | null; name: string; className: string }) {
  return (
    <div className={`relative shrink-0 overflow-hidden ${className}`} style={{ ...card, border: '2px solid var(--rc-accent)' }}>
      <Face src={src} name={name} className="text-5xl" />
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
      <Head eyebrow={`올해 뛴 ${d.games}경기`} title={<>내가 뛴 경기 승률<br /><span className="text-6xl sm:text-7xl tabular-nums">{r.rate == null ? '–' : <><CountUp value={r.rate} />%</>}</span></>} />
      <div>
        <div className="flex h-4 overflow-hidden rounded-full" aria-hidden>
          <span style={{ width: `${(r.w / n) * 100}%`, background: NAVY }} />
          <span style={{ width: `${(r.d / n) * 100}%`, background: 'var(--mm-yellow)' }} />
          <span style={{ width: `${(r.l / n) * 100}%`, background: 'var(--mm-rule)' }} />
        </div>
        <p className="mt-2 text-lg font-black"><Num>{rec(r)}</Num></p>
        {d.bestMonth && <p className="text-sm" style={sub}>가장 잘 나간 달 <Num>{d.bestMonth.month}월 · {d.bestMonth.w}승 {d.bestMonth.l}패</Num></p>}
      </div>
      <div className="p-4 space-y-3" style={card}>
        <p className="text-sm leading-relaxed" style={sub}>농구는 팀 스포츠예요.<br />승률을 나 혼자의 성적이라고 말하긴 어려워요.</p>
        <p className="text-lg font-black leading-snug"><Hi>우리 팀의 승리</Hi>를 위해<br />내가 해야 할 것을 이제 알아볼까요?</p>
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
      <Head eyebrow="올해 내가 쌓은 숫자" title={<><Hi>{t.pts.toLocaleString()}점</Hi>을 넣었어요</>} />
      <dl>
        {rows.map(([label, v, unit]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2 sm:py-2.5">
            <dt className="text-base font-bold" style={sub}>{label}</dt>
            <dd className="text-xl font-black whitespace-nowrap tabular-nums leading-tight"><CountUp value={v} />{unit}</dd>
          </div>
        ))}
      </dl>
      <div className="px-4 py-3 flex items-center justify-between gap-3" style={card}>
        <p className="text-sm font-bold">{t.tov === 0 ? '턴오버는 하나도 없었어요' : '턴오버는 내년에 같이 줄여 봐요'}</p>
        <p className="text-xl font-black whitespace-nowrap tabular-nums">{t.tov}개</p>
      </div>
    </>
  )
}

/** 리그 평균과 나 — 굵은 막대 = 리그에서 가장 낮은 값~높은 값 사이의 내 자리, 세로 눈금 = 리그 평균. 턴오버는 뒤집어 늘 길수록 좋다 */
function CompareRow({ c }: { c: RecapCompare }) {
  const lo = Math.min(...c.dots), hi = Math.max(...c.dots), span = Math.max(0.1, hi - lo)
  const x = (v: number) => { const p = ((v - lo) / span) * 100; return 4 + (c.lowBetter ? 100 - p : p) * 0.96 }
  const better = c.lowBetter ? c.me < c.avg : c.me > c.avg
  const rank = rankText(c.rank)
  return (
    <div className="py-1">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-base font-bold whitespace-nowrap">{c.label}<RankChip rank={c.rank} /></span>
        <span className="whitespace-nowrap tabular-nums"><b className="text-lg font-black">{c.me}{c.unit}</b> <span className="text-xs" style={sub}>평균 {c.avg}</span></span>
      </div>
      <div className="relative mt-0.5 h-2.5 rounded-full" role="img" aria-label={`${c.label} 나 ${c.me}, 리그 평균 ${c.avg}${rank ? `, 리그 ${rank}` : ''}`} style={{ background: 'var(--mm-panel-alt)' }}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${x(c.me)}%`, background: c.rank === 1 ? 'var(--mm-yellow)' : better ? NAVY : 'var(--mm-muted)' }} />
        <span className="absolute -top-0.5 -bottom-0.5 w-1 rounded-full" style={{ left: `${x(c.avg)}%`, transform: 'translateX(-50%)', background: NAVY, boxShadow: '0 0 0 2px #fff' }} />
      </div>
    </div>
  )
}

function Compare({ d }: { d: RecapData }) {
  const good = d.compare.filter(c => (c.lowBetter ? c.me < c.avg : c.me > c.avg)).length
  const firsts = d.compare.filter(c => c.rank === 1)
  return (
    <>
      <Head eyebrow="하루 평균으로 본 리그 평균과 나" title={good > 0
        ? <>{good === d.compare.length ? <><Hi>{good}개 모두</Hi></> : <>{d.compare.length}개 중 <Hi>{good}개</Hi>가</>}<br />리그 평균보다 좋아요</>
        : <>리그 평균까지<br />조금만 더 가면 돼요</>} />
      {firsts.length > 0 && (
        <div className="px-4 py-3 flex items-center gap-3" style={{ background: 'var(--mm-yellow)', borderRadius: 'var(--mm-radius-card)' }}>
          <Crown size={28} strokeWidth={2.4} className="shrink-0" aria-hidden />
          <div>
            <p className="text-lg font-black leading-snug">{firsts.map((c, i) => <span key={c.key}>{i > 0 && ' · '}<Num>{goodName(c)}</Num></span>)} <Num>리그 1위!</Num></p>
            <p className="text-sm font-bold">올해 리그에서 나보다 잘한 사람은 없어요</p>
          </div>
        </div>
      )}
      <div>{d.compare.map(c => <CompareRow key={c.key} c={c} />)}</div>
      <p className="flex items-center gap-1.5 text-xs" style={sub}><span className="w-1 h-4 rounded-full" style={{ background: NAVY }} aria-hidden />세로 눈금 = 리그 평균 · 막대가 길수록 좋아요</p>
    </>
  )
}

const gapText = (t: RecapTrait) => {
  const gap = Math.round(Math.abs(t.me - t.avg) * 10) / 10
  const more = t.me > t.avg
  return t.unit === '%' ? `평균보다 ${gap}%p ${more ? '높아요' : '낮아요'}` : `평균보다 하루 ${gap}${t.unit} ${more ? '많아요' : '적어요'}`
}

function Strengths({ d }: { d: RecapData }) {
  const top = d.strengths[0], t = rankText(top.rank)
  return (
    <>
      <Head eyebrow="리그에서 내가 잘하는 것" title={top.rank === 1
        ? <>{PRAISE[top.key] ?? '올해 리그 최고'},<br /><Hi>{d.player.name}</Hi></>
        : t ? <>{goodName(top)}<br /><Hi>리그 {t}</Hi></> : <>{d.player.name}의 무기는<br /><Hi>{goodName(top)}</Hi></>} />
      <div className="space-y-2">
        {d.strengths.map(s => {
          const first = s.rank === 1
          return (
            <div key={s.key} className="p-4 flex items-center justify-between gap-3" style={{ ...card, ...(first && { background: 'var(--mm-yellow)' }) }}>
              <div className="min-w-0">
                <p className="text-lg font-black whitespace-nowrap">{goodName(s)}</p>
                <p className="text-sm font-bold tabular-nums" style={first ? undefined : sub}>{first ? PRAISE[s.key] : gapText(s)}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-2xl font-black tabular-nums whitespace-nowrap leading-tight">{s.me}{s.unit}</p>
                {rankText(s.rank) && <p className="inline-flex items-center gap-1 text-sm font-black whitespace-nowrap">{first && <Crown size={15} strokeWidth={2.6} aria-hidden />}리그 {rankText(s.rank)}</p>}
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-xs" style={sub}>하루 평균 · 경기일 30% 이상 나온 <Num>{Math.max(...d.compare.map(c => c.total), top.total)}명</Num> 기준 순위예요</p>
    </>
  )
}

/** 이긴 경기의 나 · 진 경기의 나 (2026-12-21 운영진 — 진 경기도 보여 준다) */
function WinLoss({ d }: { d: RecapData }) {
  const w = d.winLoss; if (!w) return null
  const find = (k: string | null) => w.rows.find(x => x.key === k)
  const a = find(w.winKey), b = find(w.lossKey)
  return (
    <div className="p-4" style={card}>
      {a && <p className="text-base font-black">이긴 경기에선 {a.label}{josa(a.label)} <Num>{a.key === 'fg' ? '올라갔고' : '늘었고'}</Num>{b ? ',' : '요'}</p>}
      {b && <p className="text-base font-black">{'진 경기에선 '}{b.label}{josa(b.label)} <Num>{b.key === 'tov' ? '늘었어요' : b.key === 'fg' ? '떨어졌어요' : '줄었어요'}</Num></p>}
      <table className="mt-2 w-full text-sm tabular-nums">
        <thead><tr className="text-xs" style={sub}>
          <th className="text-left font-bold">경기당</th>
          <th className="text-right font-bold whitespace-nowrap">이긴 {w.wins}경기</th>
          <th className="text-right font-bold whitespace-nowrap">진 {w.losses}경기</th>
        </tr></thead>
        <tbody>
          {w.rows.map(x => (
            <tr key={x.key}>
              <td className="py-0.5 font-bold whitespace-nowrap">{x.label}</td>
              <td className="py-0.5 text-right font-black whitespace-nowrap">{x.key === w.winKey ? <Hi>{x.win}{x.unit}</Hi> : <>{x.win}{x.unit}</>}</td>
              <td className="py-0.5 text-right font-black whitespace-nowrap" style={x.key === w.lossKey ? { color: 'var(--mm-negative-fg)' } : undefined}>{x.loss}{x.unit}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Homework({ d }: { d: RecapData }) {
  return (
    <>
      <Head eyebrow="우리 팀의 승리를 위해" title={d.homework.length ? '내년 숙제' : '이대로만 하면 돼요'} />
      {d.homework.length > 0 && (
        <ul className="space-y-3">
          {d.homework.map((h, i) => (
            <li key={h.key} className="flex gap-3">
              <span className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-full text-sm font-black tabular-nums" style={{ background: NAVY, color: '#fff' }}>{i + 1}</span>
              <div>
                <p className="text-lg font-black leading-tight">{h.label} {h.key === 'topg' ? '줄이기' : '올리기'}</p>
                <p className="text-sm" style={sub}>{gapText(h)}</p>
                {h.tip && <p className="text-sm font-bold">{h.tip}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <WinLoss d={d} />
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
      <WinLoss d={d} />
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
      <Head eyebrow={`올해 던진 슛 ${total.toLocaleString()}개`} title={<>가장 많이 던진 슛은<br /><Hi>{most[1]}</Hi></>} />
      <div className="w-full max-w-[400px]">
        <RecapCourt zones={d.zones} avg={d.zoneAvg} baseline={{ ...LEAGUE_BASELINE, zone: d.zoneAvg }} />
        <p className="mt-2 flex flex-wrap gap-x-3 text-xs" style={sub}>
          {([['var(--mm-positive)', '평균보다 정확'], ['var(--mm-yellow)', '평균만큼'], ['var(--mm-negative)', '평균보다 아쉬움']] as const).map(([c, l]) => (
            <span key={l} className="inline-flex items-center gap-1 whitespace-nowrap"><span className="w-2.5 h-2.5 rounded-full" style={{ background: c }} aria-hidden />{l}</span>
          ))}
        </p>
      </div>
      {sharp && (
        <div className="w-full max-w-[400px] grid grid-cols-2 gap-2">
          <Tile label="가장 많이" value={most[1]} note={`전체의 ${Math.round((d.zones[most[0]].a / Math.max(1, total)) * 100)}%`} />
          <Tile label={d.zones[sharp[0]].fg_pct > d.zoneAvg[sharp[0]] ? '평균보다 정확한 곳' : '평균에 가장 가까운 곳'} value={sharp[1]} note={`${d.zones[sharp[0]].fg_pct}% · 평균 ${d.zoneAvg[sharp[0]]}%`} />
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
            <div>
              <p className="text-2xl font-black">둘이 <Hi>{b.givenPts + b.takenPts}점</Hi>을 만들었어요</p>
              <p className="mt-1 text-sm" style={sub}>패스로 이어진 골 <Num>{b.given + b.taken}개</Num></p>
            </div>
            <PassBar b={b} />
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

function PassBar({ b }: { b: NonNullable<RecapData['buddy']> }) {
  const all = Math.max(1, b.givenPts + b.takenPts)
  return (
    <div>
      <div className="flex h-4 rounded-full overflow-hidden" aria-hidden>
        <span style={{ width: `${(b.givenPts / all) * 100}%`, background: NAVY }} />
        <span className="flex-1" style={{ background: 'var(--mm-yellow)' }} />
      </div>
      <dl className="mt-3 space-y-1.5 text-sm">
        {([[NAVY, `내 패스 → ${b.name}`, b.given, b.givenPts], ['var(--mm-yellow)', `${b.name} 패스 → 나`, b.taken, b.takenPts]] as const).map(([c, l, n, p]) => (
          <div key={l} className="flex items-center justify-between gap-2">
            <dt className="inline-flex items-center gap-1.5 font-bold whitespace-nowrap"><span className="w-2.5 h-2.5 rounded-full" style={{ background: c }} aria-hidden />{l}</dt>
            <dd className="whitespace-nowrap tabular-nums"><span style={sub}>{n}개</span> <b className="text-base font-black">{p}점</b></dd>
          </div>
        ))}
      </dl>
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
      <p className="text-2xl font-black tabular-nums whitespace-nowrap">{a}</p>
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
      <Head eyebrow="분기마다 하루 평균" title={d.bestQuarter ? <>가장 빛난 분기는<br /><Hi>{d.bestQuarter}</Hi></> : '분기별 흐름'} />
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
  const honors = honorsOf(d)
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
      <div ref={ref} className="p-2 break-keep" style={{ background: NAVY, color: '#fff', borderRadius: 'var(--mm-radius-card)' }}>
        <div className="px-4 py-4 sm:px-6 text-center" style={{ border: `1.5px solid ${GOLD}`, borderRadius: 14 }}>
          <p className="text-sm font-bold" style={{ color: 'rgba(255,255,255,0.86)' }}>{club}</p>
          <p className="text-[52px] font-black leading-none tabular-nums tracking-tight" style={{ color: GOLD }}>{d.year}</p>
          <div className="relative mx-auto mt-2 w-[190px] h-[112px]">
            <Laurel />
            <div className="absolute left-1/2 top-0 -translate-x-1/2 w-[106px] h-[106px] overflow-hidden rounded-full" style={{ background: 'var(--mm-panel)', border: `3px solid ${GOLD}` }}>
              <Face src={d.player.photo_url} name={d.player.name} className="text-4xl" color={NAVY} />
            </div>
          </div>
          <p className="mt-1.5 text-[28px] font-black whitespace-nowrap leading-tight">{d.player.name}</p>
          <p className="text-base font-bold" style={{ color: GOLD }}>{d.headline}</p>
          <div className="mt-3 grid grid-cols-3 gap-y-2 py-2.5" style={{ borderTop: '1px solid rgba(255,255,255,0.24)', borderBottom: '1px solid rgba(255,255,255,0.24)' }}>
            {([['출석', `${d.days}일`], ['득점', t.pts.toLocaleString()], ['리바운드', t.reb.toLocaleString()], ['어시스트', t.ast.toLocaleString()], ['스틸', String(t.stl)], ['블록', String(t.blk)]] as const).map(([l, v]) => (
              <div key={l}>
                <p className="text-xs font-bold" style={{ color: 'rgba(255,255,255,0.78)' }}>{l}</p>
                <p className="text-[22px] font-black tabular-nums whitespace-nowrap leading-tight">{v}</p>
              </div>
            ))}
          </div>
          {honors.length > 0 && (
            <dl className="mt-3 space-y-1.5 text-left">
              {honors.map(h => (
                <div key={h.title} className="flex items-baseline justify-between gap-3 px-3 py-1.5"
                  style={{ borderRadius: 10, ...(h.big ? { background: GOLD, color: NAVY } : { background: 'rgba(255,255,255,0.10)' }) }}>
                  <dt className="text-base font-black whitespace-nowrap leading-tight">{h.title}</dt>
                  <dd className="flex-1 min-w-0 text-sm font-bold tabular-nums text-right leading-tight">{/* 남는 폭을 다 쓴다 — 글자에 딱 맞는 칸이면 그림으로 저장할 때 줄이 넘어갔다 */}{h.when.map((w, k) => <span key={w}>{k > 0 && ' · '}<Num>{w}</Num></span>)}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-3 text-xs font-bold" style={{ color: 'rgba(255,255,255,0.78)' }}>함께 뛴 {d.year}년을 기념하며</p>
        </div>
      </div>
      <button type="button" onClick={save} disabled={busy}
        className="mm-press sticky bottom-0 z-10 inline-flex items-center justify-center gap-2 min-h-12 w-full text-base font-black cursor-pointer disabled:opacity-60"
        style={{ background: '#fff', color: NAVY, borderRadius: 'var(--mm-radius-ctl)' }}>
        <ArrowDownToLine size={18} aria-hidden />{busy ? '그림 만드는 중' : '이미지로 저장'}
      </button>
      <p className="text-center text-sm" style={sub}>올해도 함께 뛰어서 즐거웠어요 · <button type="button" onClick={onFirst} className="min-h-11 font-bold underline underline-offset-4 cursor-pointer whitespace-nowrap">처음부터 다시</button></p>
    </>
  )
}
const GOLD = 'var(--mm-yellow)'

/** 수상 — 상마다 한 칸, 받은 때를 모아 적는다. 시즌 MVP · 우승 · 시즌 누적상 · 트리플더블이 앞(노란 칸 = 우승과 시즌 상) */
function honorsOf(d: RecapData): { title: string; when: string[]; big: boolean }[] {
  const by = new Map<string, { title: string; when: string[]; big: boolean; order: number }>()
  const put = (title: string, when: string, big: boolean, order: number) => {
    const x = by.get(title) ?? { title, when: [], big: false, order }
    x.when.push(when); x.big ||= big; x.order = Math.min(x.order, order); by.set(title, x)
  }
  for (const r of d.rings) put('우승', r.label, true, 1)
  for (const a of d.awards) {
    const season = a.title === '시즌 MVP' || a.label.endsWith('시즌')
    put(a.title, a.label, season, a.title === '시즌 MVP' ? 0 : season ? 2 : 4)
  }
  if (d.tripleDoubles.length) put('트리플더블', `${d.tripleDoubles.length}번 달성`, false, 3)
  return [...by.values()].sort((a, b) => a.order - b.order || b.when.length - a.when.length)
}

/** 사진 양옆 월계수 */
function Laurel() {
  // 각도 0 = 사진 바로 아래, 180 = 바로 위. 아래 가운데는 이름 자리라 비운다
  const side = (dir: 1 | -1) => [48, 66, 84, 102, 120, 138].map(a => {
    const rad = (a * Math.PI) / 180, R = 69
    const x = 95 + dir * Math.sin(rad) * R, y = 53 + Math.cos(rad) * R
    return <ellipse key={a} cx={x} cy={y} rx="10" ry="4.2" transform={`rotate(${dir * -(a - 28)} ${x} ${y})`} />
  })
  return <svg viewBox="0 0 190 112" className="absolute inset-0 w-full h-full overflow-visible" fill="var(--mm-yellow)" aria-hidden>{side(1)}{side(-1)}</svg>
}

/** 폰 = 공유 창(「이미지 저장」·카톡이 거기 있다) · PC = 바로 내려받기 */
async function saveImage(node: HTMLElement, fileName: string): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const { toBlob } = await import('html-to-image')
  const blob = await toBlob(node, {
    pixelRatio: 3, cacheBust: true,
    // ⚠ 이 값이 카드 바탕을 덮어쓴다 — 카드와 같은 색이어야 글자가 보인다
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
