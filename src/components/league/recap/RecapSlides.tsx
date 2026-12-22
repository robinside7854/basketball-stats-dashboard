'use client'
// 리캡 장면들 (2026-12-21 운영진) — 순서와 문구. 숫자는 받은 그대로 그리기만 한다.
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Coffee, Crown, Flame, Images, HeartHandshake, Lock, Swords, Trophy } from 'lucide-react'
import Avatar from '@/components/league/ui/Avatar'
import CountUpBase from '@/components/league/ui/CountUp'
import Confetti from '@/components/league/Confetti'
import RecapCourt from './RecapCourt'
import HighlightsPlayer from '@/components/highlights/HighlightsPlayer'
import { SHOT_TYPE_LABEL } from '@/lib/highlights/clip'
import { LEAGUE_BASELINE } from '@/lib/stats/shootingBaseline'
import type { RecapCompare, RecapData, RecapTrait } from '@/lib/recap/types'

type ThemeKey = 'cover' | 'navy' | 'paper' | 'yellow' | 'wood'
type Theme = { bg: string; fg: string; sub: string; line: string; card: string; accent: string; btn: string; btnFg: string; hiBg: string; hiFg: string }
const NAVY = 'var(--mm-ink)'
export const THEME: Record<ThemeKey, Theme> = {
  // 표지 — 프로필 사진 배경과 같은 어두운 남색(사진 네모 자국이 안 보이게)
  cover: { bg: '#1D2532', fg: '#fff', sub: 'rgba(255,255,255,0.78)', line: 'rgba(255,255,255,0.26)', card: 'rgba(255,255,255,0.10)', accent: 'var(--mm-yellow)', btn: 'var(--mm-yellow)', btnFg: NAVY, hiBg: 'transparent', hiFg: 'var(--mm-yellow)' },
  navy: { bg: NAVY, fg: '#fff', sub: 'rgba(255,255,255,0.78)', line: 'rgba(255,255,255,0.26)', card: 'rgba(255,255,255,0.10)', accent: 'var(--mm-yellow)', btn: 'var(--mm-yellow)', btnFg: NAVY, hiBg: 'transparent', hiFg: 'var(--mm-yellow)' },
  // 토스 소비 리포트처럼 — 흰 바탕에 옅은 칸, 강조는 문장 속 핵심 한 곳만 (2026-12-21 운영진)
  paper: { bg: '#fff', fg: NAVY, sub: 'var(--mm-muted)', line: 'var(--mm-rule)', card: 'var(--mm-panel-alt)', accent: 'var(--mm-yellow)', btn: NAVY, btnFg: '#fff', hiBg: 'var(--mm-yellow)', hiFg: NAVY },
  yellow: { bg: 'var(--mm-yellow)', fg: NAVY, sub: 'rgba(27,42,74,0.86)', line: 'rgba(27,42,74,0.28)', card: 'rgba(255,255,255,0.42)', accent: '#fff', btn: NAVY, btnFg: '#fff', hiBg: '#fff', hiFg: NAVY },
  wood: { bg: 'var(--mm-ground)', fg: NAVY, sub: 'rgba(27,42,74,0.88)', line: 'rgba(27,42,74,0.26)', card: 'rgba(255,248,236,0.72)', accent: 'var(--mm-yellow)', btn: NAVY, btnFg: '#fff', hiBg: 'var(--mm-yellow)', hiFg: NAVY },
}

type Ctl = { first: () => void; save: () => void }
export type Brand = { club: string; logo: string | null }
export type Slide = { key: string; theme: ThemeKey; cta?: string; noTap?: boolean; /** 폰에서 오른쪽 끝에 「다음 장」 세로 단추 — 영상이 폭을 다 써서 누를 빈 곳이 없는 장 */ rail?: boolean; /** 스토리 그림 목록에 보일 이름 — 없으면 그림으로 만들지 않는다(영상 장) */ name?: string; /** 그림으로 만들 때 따로 그리는 모양(단추 없음) */ still?: () => ReactNode; body: (c: Ctl) => ReactNode }

/** 그림으로 만드는 중인가 — 숫자 올라가기 · 폭죽을 끈다 */
export const StillCtx = createContext(false)
function CountUp({ value }: { value: number }) {
  return useContext(StillCtx) ? <span className="tabular-nums">{value}</span> : <CountUpBase value={value} />
}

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

export function buildSlides(d: RecapData, brand: Brand): Slide[] {
  const out: (Slide | false)[] = [
    { key: 'cover', name: '표지', theme: 'cover', cta: '시작하기', body: () => <Cover d={d} /> },
    { key: 'attendance', name: '출전', theme: 'paper', body: () => <Attendance d={d} /> },
    { key: 'record', name: '승률', theme: 'paper', cta: '알아보기', body: () => <RecordSlide d={d} /> },
    { key: 'totals', name: '쌓은 숫자', theme: 'paper', body: () => <Totals d={d} /> },
    d.qualified && { key: 'compare', name: '리그 평균과 나', theme: 'paper', body: () => <Compare d={d} /> },
    d.qualified && { key: 'strength', name: '강점', theme: 'paper', body: () => <Strengths d={d} /> },
    d.qualified && (d.homework.length > 0 || !!d.winLoss) && { key: 'homework', name: '숙제', theme: 'paper', body: () => <Homework d={d} /> },
    !d.qualified && { key: 'locked', name: '내 기록', theme: 'paper', body: () => <Locked d={d} /> },
    d.zones.post.a + d.zones.layup.a + d.zones.mid.a + d.zones.three.a >= 10 && { key: 'shots', name: '슛', theme: 'paper', body: () => <Shots d={d} /> },
    d.bests.length > 0 && { key: 'best', name: '최고의 하루', theme: 'navy', body: () => <BestDay d={d} /> },
    { key: 'double', name: '더블더블', theme: 'paper', body: () => <Double d={d} /> },
    d.tripleDoubles.length > 0 && { key: 'triple', name: '트리플더블', theme: 'yellow', body: () => <Triple d={d} /> },
    (!!d.buddy || !!d.charm) && { key: 'buddy', name: '절친', theme: 'paper', body: () => <Buddy d={d} /> },
    !!d.rival && { key: 'rival', name: '라이벌', theme: 'paper', body: () => <Rival d={d} /> },
    d.quarters.length >= 2 && { key: 'growth', name: '분기 흐름', theme: 'paper', body: () => <Growth d={d} /> },
    d.clips.length > 0 && { key: 'clips', theme: 'paper', rail: true, body: () => <Clips d={d} /> },
    { key: 'finale', name: '기념 카드', theme: 'wood', noTap: true, still: () => <FinaleCard d={d} brand={brand} />, body: c => <Finale d={d} brand={brand} ctl={c} /> },
  ]
  return out.filter((s): s is Slide => !!s)
}

const fade = (dir: string, a: number, b: number, c: number) => `linear-gradient(${dir}, transparent 0, #000 ${a}%, #000 ${b}%, transparent ${c}%)`
/** 표지 — 화면을 채운 사진 위에 연도를 가장 크게(2026-12-22 운영진 「비어 보인다」).
 *  프로필 사진은 모두 남색 배경이라 아래를 남색으로 녹이면 한 장의 포스터가 된다 */
function Cover({ d }: { d: RecapData }) {
  const still = useContext(StillCtx)
  const h = still ? '484px' : 'clamp(440px, calc(100dvh - 176px), 760px)'
  const fs = `min(58cqw, calc(${h} * 0.34))`
  // 턱(사진 높이의 약 63%)이 연도 숫자 바로 위에 오게 — 화면이 낮아도 얼굴을 가리지 않는다
  const ph = `calc((${h} - 152px - ${fs} * 0.74) / 0.63)`
  return (
    <div className="relative -mx-5 -my-3 flex flex-col justify-end overflow-hidden" style={{ height: h, containerType: 'inline-size' }}>
      <div className={`absolute inset-x-0 top-0 ${still ? '' : 'rc-zoom'}`}
        style={{ height: ph, maskImage: fade('to bottom', 6, 55, 94), WebkitMaskImage: fade('to bottom', 6, 55, 94) }}>
        <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 h-full aspect-[4/5] max-w-full"
          style={{ maskImage: fade('to right', 14, 86, 100), WebkitMaskImage: fade('to right', 14, 86, 100) }}>
          <Face src={d.player.photo_url} name={d.player.name} className="text-[120px]" color="var(--rc-line)" />
        </div>
      </div>
      <div className="relative px-5 pb-3">
        {/* 글꼴은 클래스로 — style 에 var() 로 적으면 그림 저장(html-to-image)이 글꼴을 못 찾아 다른 글씨로 나온다 */}
        <p className={`text-center tabular-nums whitespace-nowrap [font-family:var(--font-bebas),sans-serif] ${still ? '' : 'rc-slam'}`}
          style={{ fontSize: fs, lineHeight: 0.8, letterSpacing: '-0.02em', color: 'var(--mm-yellow)' }}>{d.year}</p>
        <h2 className="mt-1 text-center font-black whitespace-nowrap leading-tight" style={{ fontSize: `min(11cqw, 48px)` }}>{d.player.name}의 한 해</h2>
        {d.teams.length > 0 && (
          <div className="mt-3 pt-2.5 flex justify-center gap-4 sm:gap-8" style={{ borderTop: '2px solid var(--mm-yellow)' }}>
            {d.teams.map(t => (
              <p key={t.label} className="text-center leading-tight whitespace-nowrap">
                <span className="block text-xs font-bold tabular-nums" style={{ color: 'var(--mm-yellow)' }}>{t.label}</span>
                <span className="text-sm font-black">{t.name}</span>
              </p>
            ))}
          </div>
        )}
        <p className="mt-2 text-center text-xs" style={sub}><Num>{day(d.through)}</Num> 경기까지의 기록</p>
      </div>
    </div>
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

function Attendance({ d }: { d: RecapData }) {
  const max = Math.max(1, ...d.months.map(m => m.open))
  const rate = Math.round((d.days / Math.max(1, d.joinedDays)) * 100)
  const perfect = d.months.filter(m => m.open > 0 && m.played === m.open)
  return (
    <>
      <Head eyebrow="올해 코트에 나온 날" title={<><span className="text-6xl sm:text-7xl tabular-nums"><CountUp value={d.days} /></span>일</>}
        note={<><Num>{d.joinedDays}일</Num> 중 <Num>{rate}%</Num> 출전</>} />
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
      {d.mainTeam && (
        <div className="px-4 py-3" style={card}>
          <p className="text-xs" style={sub}>가장 많이 뛴 팀</p>
          <p className="text-lg font-black"><Hi>{d.mainTeam.name}</Hi> 소속으로 <Num>{d.mainTeam.days}일</Num> <span className="text-sm font-bold" style={sub}>· <Num>{d.mainTeam.games}경기</Num></span></p>
        </div>
      )}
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
        <p className="text-sm leading-relaxed" style={sub}>농구는 팀 스포츠예요.<br />승률은 나 혼자만의 성적이 아니에요.</p>
        <p className="text-lg font-black leading-snug"><Hi>우리 팀의 승리</Hi>를 위해<br />내가 해야 할 것을 이제 알아볼까요?</p>
      </div>
    </>
  )
}

function Totals({ d }: { d: RecapData }) {
  const t = d.totals
  const rows: [keyof typeof t, string, string][] = [
    ['pts', '득점', '점'], ['reb', '리바운드', '개'], ['ast', '어시스트', '개'], ['stl', '스틸', '개'],
    ['blk', '블록', '개'], ['fgm', '야투 성공', '개'], ['fg3m', '3점 성공', '개'], ['ftm', '자유투 성공', '개'],
  ]
  const firsts = rows.filter(([k]) => d.totalRanks[k] === 1).map(([, l]) => l)
  return (
    <>
      <Head eyebrow="올해 내가 쌓은 숫자" title={<><Hi>{t.pts.toLocaleString()}점</Hi>을 넣었어요</>}
        note={firsts.length > 0
          ? <b className="inline-flex items-start gap-1" style={{ color: 'var(--rc-fg)' }}><Crown size={16} strokeWidth={2.6} className="shrink-0 mt-0.5" aria-hidden /><span>{firsts.map((l, i) => <span key={l}>{i > 0 && ' · '}<Num>{l}</Num></span>)} <Num>리그 1위!</Num> <Num>올해 가장 많이 쌓았어요</Num></span></b>
          : rows.some(([k]) => (d.totalRanks[k] ?? 99) <= 10) ? '올해 합계로 본 리그 순위예요' : undefined} />
      <dl>
        {rows.map(([k, label, unit]) => (
          <div key={k} className="flex items-center justify-between gap-3 py-1.5 sm:py-2">
            <dt className="flex items-center gap-1.5 text-base font-bold whitespace-nowrap"><span style={sub}>{label}</span>{d.totalRanks[k] && <RankChip rank={d.totalRanks[k]!} />}</dt>
            <dd className="text-xl font-black whitespace-nowrap tabular-nums leading-tight"><CountUp value={t[k]} />{unit}</dd>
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
    </>
  )
}

/** 더블더블 — 무엇인지 · 얼마나 드문지 · 나는 몇 번 (2026-12-21 운영진) */
function Double({ d }: { d: RecapData }) {
  const x = d.dd
  const mine = d.days > 0 ? (x.mine / d.days) * 10 : 0, league = x.leagueDays > 0 ? (x.leagueDd / x.leagueDays) * 10 : 0
  const none = x.players - x.doers
  const dots: [string, number][] = [['나', mine], ['리그', league]]
  return (
    <>
      <Head eyebrow="득점만으로는 안 되는 기록" title={x.mine > 0
        ? <>더블더블 <Hi>{x.mine}번</Hi>{x.rank > 0 && x.rank <= 10 && <><br />{x.rank === 1 ? '올해 리그에서 가장 많이 했어요' : `리그 ${rankText(x.rank)}예요`}</>}</>
        : d.tripleDoubles.length > 0 ? <>더블더블을 넘어<br /><Hi>트리플더블</Hi>까지 했어요</> : <>내년 목표는<br /><Hi>더블더블</Hi></>} />
      <div className="p-4 space-y-2" style={card}>
        <p className="text-base font-black">하루에 두 부문을 10개 이상</p>
        <p className="flex flex-wrap gap-1">
          {['득점', '리바운드', '어시스트', '스틸', '블록'].map(l => <span key={l} className="px-2 py-0.5 text-xs font-bold whitespace-nowrap" style={{ background: '#fff', borderRadius: 999 }}>{l}</span>)}
        </p>
        <p className="text-sm" style={sub}>득점만 많아서는 안 돼요.<br />리바운드든 패스든 하나를 더 잘해야 나와요.</p>
      </div>
      <div className="p-4 space-y-3" style={card}>
        <p className="text-base font-black">얼마나 귀할까요?</p>
        {dots.map(([who, v]) => (
          <div key={who} className="flex items-center gap-2" role="img" aria-label={`${who} 10번 나오면 ${Math.round(v)}번`}>
            <span className="w-8 shrink-0 text-sm font-bold whitespace-nowrap">{who}</span>
            <span className="flex-1 flex gap-1">
              {Array.from({ length: 10 }, (_, i) => <span key={i} className="flex-1 max-w-5 aspect-square rounded-full" style={{ background: i < Math.round(v) ? (who === '나' ? 'var(--mm-yellow)' : NAVY) : 'transparent', border: `1.5px solid ${i < Math.round(v) ? (who === '나' ? 'var(--mm-yellow-strong)' : NAVY) : 'var(--mm-rule)'}` }} />)}
            </span>
            <span className="shrink-0 text-sm font-black whitespace-nowrap tabular-nums">10번 중 {Math.round(v)}번</span>
          </div>
        ))}
        {none > 0 && <p className="text-sm" style={sub}>올해 뛴 <Num>{x.players}명</Num> 가운데 <Num>{none}명</Num>은 한 번도 못 했어요</p>}
      </div>
      {x.kinds.length > 0 && (
        <dl className="px-1">
          {x.kinds.slice(0, 3).map(k => (
            <div key={k.label} className="flex items-baseline justify-between gap-3 py-0.5">
              <dt className="text-sm font-bold whitespace-nowrap" style={sub}>{k.label}</dt><dd className="font-black whitespace-nowrap tabular-nums">{k.n}번</dd>
            </div>
          ))}
        </dl>
      )}
      {x.near && (
        <p className="px-1 text-sm font-bold">가장 가까웠던 날 · <Num>{day(x.near.date)}</Num><br />{x.near.parts.map((q, i) => <span key={q.label}>{i > 0 && ' · '}<Num>{q.label} {q.value}</Num></span>)}</p>
      )}
    </>
  )
}

function Triple({ d }: { d: RecapData }) {
  const still = useContext(StillCtx)
  const n = d.tripleDoubles.length
  const show = d.tripleDoubles.slice(-4).reverse()
  return (
    <>
      {!still && <Confetti trigger="triple" />}
      <Crown size={52} strokeWidth={2.4} aria-hidden />
      <Head eyebrow="축하해요!" title={<><span className="text-5xl sm:text-6xl">트리플더블</span><br /><span className="tabular-nums">{n}번</span> 달성</>}
        note={d.leagueTd <= n ? '올해 리그에서 나 혼자만 해낸 기록이에요' : <>올해 리그 전체에서 단 <Num>{d.leagueTd}번</Num> 나온 기록이에요<br />더블더블은 <Num>{d.dd.leagueDd}번</Num>이나 나왔어요</>} />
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

/** 나에게 패스를 가장 많이 준 사람 카드 맨 아래 작은 한 줄 (2026-12-22 운영진) */
const CoffeeLine = () => <p className="flex items-center gap-1.5 text-xs font-bold"><Coffee size={15} strokeWidth={2.4} className="shrink-0" aria-hidden />이 사람에게 커피 한 잔 사주셔야 해요!</p>

function Buddy({ d }: { d: RecapData }) {
  const b = d.buddy, m = d.maker, c = d.charm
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
            {m?.id === b.id && <CoffeeLine />}
          </div>
        </>
      )}
      {m && m.id !== b?.id && (
        <div className="p-4 space-y-2" style={card}>
          <div className="flex items-center gap-3">
            <Avatar src={m.photo_url} name={m.name} size={48} decorative />
            <div className="min-w-0">
              <p className="text-xs font-bold" style={sub}>나에게 득점을 가장 많이 만들어 준 동료</p>
              <p className="text-lg font-black"><Num>{m.name}</Num> <span className="text-sm font-bold"><Num>패스 {m.taken}개</Num> · <Num>{m.takenPts}점</Num></span></p>
            </div>
          </div>
          <CoffeeLine />
        </div>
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
  // 빛난 분기 = 하루 평균 득점+리바운드+어시스트 합이 가장 큰 분기(3일 이상 나온 분기만 — loadRecap 의 bestQ 와 같은 규칙)
  const sum = (p: (typeof q)[number]) => Math.round((p.pts + p.reb + p.ast) * 10) / 10
  const best = q.find(p => p.label === d.bestQuarter)
  const W = 320, H = 88, PAD = 26
  const x = (i: number) => PAD + (i * (W - PAD * 2)) / Math.max(1, q.length - 1)
  return (
    <>
      <Head eyebrow="분기마다 하루 평균" title={d.bestQuarter ? <>가장 빛난 분기는<br /><Hi>{d.bestQuarter}</Hi></> : '분기별 흐름'}
        note={best && <>하루 득점+리바운드+어시스트 합이<br /><b style={{ color: 'var(--rc-fg)' }}><Num>{sum(best)}</Num></b>로 가장 컸어요{q.some(p => p.gp < 3) && <> · <Num>3일 이상 나온 분기 기준</Num></>}</>} />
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
        <div className="flex justify-between px-[4%]">
          {q.map(p => (
            <span key={p.label} className="w-16 text-xs text-center tabular-nums whitespace-nowrap" style={sub}>
              <b className="block">{p.label}</b>
              <b className="block my-0.5 text-sm font-black" style={{ color: NAVY, borderRadius: 8, background: p === best ? 'var(--mm-yellow)' : 'transparent' }}>합 {sum(p)}</b>
              {p.gp}일
            </span>
          ))}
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
      <div className="w-full max-w-[440px] mx-auto space-y-2 pr-9 sm:pr-0">
        <div data-no-tap><HighlightsPlayer clips={d.clips} currentIdx={i} onIndexChange={n => { setI(n); setOn(true) }} autoAdvance /></div>
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold" aria-live="polite">
          <Num>{c.game_day ? day(c.game_day) : ''}</Num><span>{SHOT_TYPE_LABEL[c.shot_type] ?? c.shot_type}</span>
          {c.recap_tags.map(t => <span key={t} className="px-1.5 py-0.5 text-xs font-black whitespace-nowrap" style={{ ...TAG_STYLE[t], borderRadius: 6 }}>{t}</span>)}
        </p>
        <div data-no-tap className="grid grid-cols-5 gap-1.5">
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

/** 마지막 장 — 기념 카드. 숙제(약점)와 팀 이름은 넣지 않는다(단톡방 · 스토리에 올리는 그림) */
export function FinaleCard({ d, brand }: { d: RecapData; brand: Brand }) {
  const t = d.totals, honors = honorsOf(d), total = honors.reduce((n, h) => n + h.when.length, 0)
  // 0인 칸은 빼고 남은 칸으로 줄을 다시 나눈다(2026-12-22 운영진) — 8=4·4, 7=4·3, 6=3·3, 5=3·2, 4 아래는 한 줄. 줄마다 폭을 꽉 채운다
  const cells = ([
    ['출전', d.days, '일'], ['득점', t.pts, ''], ['리바운드', t.reb, ''], ['어시스트', t.ast, ''],
    ['스틸', t.stl, ''], ['블록', t.blk, ''], ['더블더블', d.dd.mine, '번'], ['트리플더블', d.tripleDoubles.length, '번'],
  ] as [string, number, string][]).filter(([, n]) => n > 0)
  const cut = cells.length <= 4 ? cells.length : Math.ceil(cells.length / 2)
  const rows = [cells.slice(0, cut), cells.slice(cut)].filter(r => r.length > 0)
  const faint = 'rgba(255,255,255,0.78)', rule = '1px solid rgba(255,255,255,0.24)'
  return (
    <div className="p-2 break-keep" style={{ background: NAVY, color: '#fff', borderRadius: 'var(--mm-radius-card)' }}>
      <div className="px-3 py-4 sm:px-6 text-center" style={{ border: `1.5px solid ${GOLD}`, borderRadius: 14 }}>
        <p className="flex items-center justify-center gap-2 text-sm font-bold">
          {/* eslint-disable-next-line @next/next/no-img-element -- 그림으로 저장할 때 같은 그림을 다시 읽는다 */}
          {brand.logo && <img src={brand.logo} alt="" className="w-7 h-7" />}{brand.club}
        </p>
        <p className="mt-1 text-[48px] font-black leading-none tabular-nums tracking-tight" style={{ color: GOLD }}>{d.year}</p>
        <div className="relative mx-auto mt-2 w-[190px] h-[112px]">
          <Laurel />
          <div className="absolute left-1/2 top-0 -translate-x-1/2 w-[106px] h-[106px] overflow-hidden rounded-full" style={{ background: 'var(--mm-panel)', border: `3px solid ${GOLD}` }}>
            <Face src={d.player.photo_url} name={d.player.name} className="text-4xl" color={NAVY} />
          </div>
        </div>
        <p className="mt-1.5 text-[28px] font-black whitespace-nowrap leading-tight">{d.player.name}</p>
        <p className="text-base font-bold" style={{ color: GOLD }}>{d.headline}</p>
        <div className="mt-3 space-y-2 py-2.5" style={{ borderTop: rule, borderBottom: honors.length ? rule : 'none' }}>
          {rows.map((r, i) => (
            <div key={i} className="grid" style={{ gridTemplateColumns: `repeat(${r.length}, minmax(0, 1fr))` }}>
              {r.map(([l, n, u]) => (
                <div key={l}>
                  <p className="text-xs font-bold whitespace-nowrap tracking-tight" style={{ color: faint }}>{l}</p>
                  <p className="text-xl font-black tabular-nums whitespace-nowrap leading-tight">{n.toLocaleString()}{u}</p>
                </div>
              ))}
            </div>
          ))}
        </div>
        {honors.length > 0 && (
          <div className="mt-3">
            <p className="text-sm font-black" style={{ color: GOLD }}>올해 모은 트로피 {total}개</p>
            <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${honors.length === 4 || honors.some(h => h.when.length > 3) ? 2 : Math.min(3, honors.length)}, minmax(0, 1fr))` }}>
              {honors.map(h => (
                <div key={h.title} className="px-1 py-2" style={{ borderRadius: 12, ...(h.big ? { background: GOLD, color: NAVY } : { background: 'rgba(255,255,255,0.10)' }) }}>
                  <p className="flex justify-center gap-0.5" style={h.big ? undefined : { color: GOLD }} aria-label={`트로피 ${h.when.length}개`}>
                    {h.when.map(w => <Trophy key={w} size={h.when.length > 4 ? 14 : 18} strokeWidth={2.4} aria-hidden />)}
                  </p>
                  <p className="mt-1 text-sm font-black whitespace-nowrap leading-tight">{h.title}</p>
                  {/* 받은 때는 늘 한 줄 — 11px 은 운영진이 정한 예외(2026-12-22) */}
                  <p className="text-[11px] font-bold tabular-nums leading-snug whitespace-nowrap tracking-tight">{h.when.join(' · ')}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="mt-3 text-xs font-bold" style={{ color: faint }}>함께 뛴 {d.year}년을 기념하며</p>
      </div>
    </div>
  )
}

function Finale({ d, brand, ctl }: { d: RecapData; brand: Brand; ctl: Ctl }) {
  return (
    <>
      <FinaleCard d={d} brand={brand} />
      <button type="button" onClick={ctl.save}
        className="mm-press sticky bottom-0 z-10 inline-flex items-center justify-center gap-2 min-h-12 w-full text-base font-black cursor-pointer whitespace-nowrap"
        style={{ background: '#fff', color: NAVY, borderRadius: 'var(--mm-radius-ctl)' }}>
        <Images size={18} aria-hidden />그림으로 저장 · 스토리용
      </button>
      <p className="text-center text-sm" style={sub}>올해도 함께 뛰어서 즐거웠어요 · <button type="button" onClick={ctl.first} className="min-h-11 font-bold underline underline-offset-4 cursor-pointer whitespace-nowrap">처음부터 다시</button></p>
    </>
  )
}
const GOLD = 'var(--mm-yellow)'

/** 수상 — 상마다 한 칸, 받은 때를 모아 적는다. 시즌 MVP · 우승 · 시즌 누적상이 앞(노란 칸) */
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
