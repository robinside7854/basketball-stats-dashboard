'use client'
// 리캡 장면들 (2026-12-21 운영진) — 순서와 문구. 숫자는 받은 그대로 그리기만 한다.
import { teamChipName } from '@/lib/league/teamShortName'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { ArrowLeftRight, ChevronsRight, Coffee, Crown, Equal, Flame, HeartHandshake, Lock, Medal, Play, Swords, Timer, TrendingUp, Trophy } from 'lucide-react'
import { track } from '@vercel/analytics'
import Avatar from '@/components/league/ui/Avatar'
import CountUpBase from '@/components/league/ui/CountUp'
import Confetti from '@/components/league/Confetti'
import RecapCourt, { zoneTop } from './RecapCourt'
import { IntroCtx, Sketch } from './RecapSketch'
import { FivePlayers, HoopShot, Scratch, TotalIcon, PassPlay } from './RecapFx'
import HighlightsPlayer, { type HighlightsPlayerHandle } from '@/components/highlights/HighlightsPlayer'
import { SHOT_TYPE_LABEL } from '@/lib/highlights/clip'
import { LEAGUE_BASELINE } from '@/lib/stats/shootingBaseline'
import { recapMusic } from '@/lib/recap/music'
import type { RecapClutchKind, RecapCompare, RecapData, RecapTrait } from '@/lib/recap/types'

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

export type Brand = { club: string; logo: string | null }
export type Slide = { key: string; theme: ThemeKey; cta?: string; noTap?: boolean; /** PC 에서 두 칸으로 넓게 */ wide?: boolean; /** 스토리 그림 목록에 보일 이름 — 없으면 그림으로 만들지 않는다(영상 장) */ name?: string; /** 화면에는 없고 그림으로 저장할 때만 나오는 장(기념 카드 뒷면) */ exportOnly?: boolean; /** 그림으로 만들 때 따로 그리는 모양(단추 없음) */ still?: () => ReactNode; body: () => ReactNode }

/** 그림으로 만드는 중인가 — 숫자 올라가기 · 폭죽을 끈다 */
export const StillCtx = createContext(false)
function CountUp({ value }: { value: number }) {
  return useContext(StillCtx) ? <span className="tabular-nums">{value.toLocaleString('en-US')}</span> : <CountUpBase value={value} comma />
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

/** 순위 말하기 (2026-12-21 운영진) — 1위는 칭찬 · 5위까지는 몇 위 · 10위까지는 「10위 안」 · 그 아래는 순위를 말하지 않는다 */
const rankText = (rank: number): string | null => (rank <= 5 ? `${rank}위` : rank <= 10 ? '10위 안' : null)
/** 1·2·3위 = 금·은·동(2026-12-22 운영진 — 2위와 10위 안이 같은 색이라 안 보였다) */
const MEDAL: Record<number, string> = { 1: 'var(--mm-yellow)', 2: '#CBD2DB', 3: '#E3A97A' }
const RankIcon = ({ rank, size = 14 }: { rank: number; size?: number }) => (rank === 1 ? <Crown size={size} strokeWidth={2.6} aria-hidden /> : rank <= 3 ? <Medal size={size} strokeWidth={2.6} aria-hidden /> : null)
/** 3위 안은 메달 색 + 그림 + 큰 글씨, 그 아래는 작게(2026-12-24 운영진 「1등만 강조하는 것 같다」). tight = 좁은 칸(그림 없음) */
function RankChip({ rank, text, tight = false }: { rank: number; text?: string; tight?: boolean }) {
  const t = text ?? rankText(rank); if (!t) return null
  const top = rank <= 3 && !tight
  return (
    <span className={`inline-flex items-center gap-1 py-0.5 font-black whitespace-nowrap tabular-nums ${top ? 'text-sm' : 'text-xs'} ${tight ? 'px-1.5 sm:px-2' : 'px-2'}`}
      style={{ borderRadius: 999, background: MEDAL[rank] ?? 'var(--rc-chip, var(--rc-card))', color: MEDAL[rank] ? NAVY : 'var(--rc-chip-fg, ' + NAVY + ')' }}>
      {top && <RankIcon rank={rank} />}{t}
    </span>
  )
}
const goodName = (x: { key: string; label: string }) => (x.key === 'topg' ? '적은 턴오버' : x.label)
const PRAISE: Record<string, string> = {
  ppg: '올해 리그 최고의 득점원', rpg: '올해 리그 최고의 리바운더', orpg: '올해 리그 최고의 공격 리바운더', drpg: '올해 리그 최고의 수비 리바운더', apg: '올해 리그 최고의 패서', spg: '올해 리그 최고의 스틸러',
  bpg: '올해 리그 최고의 블로커', topg: '올해 리그에서 공을 가장 아낀 선수', fg_pct: '올해 리그에서 가장 정확한 손',
  fg3_pct: '올해 리그 최고의 3점 슈터', ft_pct: '올해 리그 최고의 자유투 슈터',
}

function Head({ eyebrow, title, note }: { eyebrow?: ReactNode; title: ReactNode; note?: ReactNode }) {
  return (
    <div>
      {eyebrow && <p className="text-xs font-bold" style={sub}>{eyebrow}</p>}
      <h2 className="text-[26px] short:text-2xl sm:text-3xl font-black leading-[1.3] short:leading-[1.25]">{title}</h2>
      {note && <p className="mt-4px short:mt-0.5 text-xs" style={sub}>{note}</p>}
    </div>
  )
}

export function buildSlides(d: RecapData, brand: Brand): Slide[] {
  const out: (Slide | false)[] = [
    { key: 'cover', name: '표지', theme: 'cover', cta: '시작하기', body: () => <Cover d={d} /> },
    !!d.club && { key: 'club', name: '우리의 한 해', theme: 'navy', cta: '나의 한 해 보기', body: () => <Club d={d} /> },
    { key: 'attendance', name: '출전', theme: 'paper', body: () => <Attendance d={d} /> },
    { key: 'record', name: '승률', theme: 'paper', body: () => <RecordSlide d={d} /> },
    { key: 'totals', name: '쌓은 숫자', theme: 'paper', body: () => <Totals d={d} /> },
    d.qualified && { key: 'compare', name: '평균과 나 · 공격', theme: 'paper', body: () => <Compare d={d} part="off" /> },
    d.qualified && { key: 'compare2', name: '평균과 나 · 수비', theme: 'paper', body: () => <Compare d={d} part="def" /> },
    d.qualified && { key: 'strength', name: '강점', theme: 'paper', body: () => <Strengths d={d} /> },
    !d.qualified && { key: 'locked', name: '내 기록', theme: 'paper', body: () => <Locked d={d} /> },
    d.zones.post.a + d.zones.layup.a + d.zones.mid.a + d.zones.three.a >= 10 && { key: 'shots', name: '슛', theme: 'paper', body: () => <Shots d={d} /> },
    !!d.style && { key: 'style', name: '플레이스타일', theme: 'paper', body: () => <Style d={d} /> },
    d.nba.length > 0 && { key: 'nba', name: '닮은 NBA 선수', theme: 'navy', body: () => <Nba d={d} /> },
    d.bests.length > 0 && { key: 'best', name: '최고의 하루', theme: 'navy', body: () => <BestDay d={d} /> },
    // 한 번도 못 한 사람에게는 보이지 않는다(2026-12-22 운영진)
    (d.dd.mine > 0 || d.tripleDoubles.length > 0) && { key: 'double', name: '더블더블', theme: topDouble(d) ? 'yellow' : 'paper', body: () => (topDouble(d) ? <DoubleTop d={d} /> : <Double d={d} />) },
    d.tripleDoubles.length > 0 && { key: 'triple', name: '트리플더블', theme: 'yellow', body: () => <Triple d={d} /> },
    (!!d.buddy || !!d.charm) && { key: 'buddy', name: '절친', theme: 'paper', body: () => <Buddy d={d} /> },
    !!d.rival && { key: 'rival', name: '라이벌', theme: 'navy', body: () => <Rival d={d} /> },
    d.quarters.length >= 2 && { key: 'growth', name: '분기 흐름', theme: 'paper', body: () => <Growth d={d} /> },
    { key: 'clutch', name: '클러치', theme: 'navy', body: () => <Clutch d={d} /> },
    d.clips.length > 0 && { key: 'clips', theme: 'paper', wide: true, body: () => <Clips d={d} /> },
    d.qualified && (d.homework.length > 0 || !!d.winLoss) && { key: 'homework', name: '숙제', theme: 'paper', body: () => <Homework d={d} /> },
    { key: 'finale', name: '기념 카드', theme: 'wood', noTap: true, still: () => <><CardFront d={d} brand={brand} /><Goodbye /></>, body: () => <Finale d={d} brand={brand} /> },
    d.rings.length + d.awards.length > 0 && { key: 'trophies', name: '올해 트로피', theme: 'wood', exportOnly: true, still: () => <CardBack d={d} brand={brand} />, body: () => null },
  ]
  return out.filter((s): s is Slide => !!s)
}

const fade = (dir: string, a: number, b: number, c: number) => `linear-gradient(${dir}, transparent 0, #000 ${a}%, #000 ${b}%, transparent ${c}%)`
/** 표지 — 화면을 채운 사진 위에 연도를 가장 크게(2026-12-22 운영진 「비어 보인다」).
 *  프로필 사진은 모두 남색 배경이라 아래를 남색으로 녹이면 한 장의 포스터가 된다 */
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
/** 한 글자씩 타자 치듯 — 자리는 처음부터 잡아 두어 화면이 움직이지 않는다 */
function Typed({ text, from }: { text: string; from: number }) {
  return <><span className="sr-only">{text}</span><span aria-hidden>{[...text].map((ch, i) => <span key={i} className="rc-type" style={{ animationDelay: `${from + i * 58}ms` }}>{ch}</span>)}</span></>
}
/** 표지의 「시작하기」를 화면 맨 아래에서 띄우는 높이 — 표지 그림은 그만큼 줄어든다(2026-12-23 운영진) */
export const COVER_LIFT = 'clamp(32px, calc(16dvh - 60px), 96px)'
function Cover({ d }: { d: RecapData }) {
  const still = useContext(StillCtx), intro = useContext(IntroCtx)
  const phase = still ? 'done' : intro, burst = phase === 'burst'
  const h = still ? '484px' : `clamp(380px, calc(100dvh - 176px - ${COVER_LIFT}), 760px)`
  const fs = `min(58cqw, calc(${h} * 0.34))`
  // 턱(사진 높이의 약 63%)이 연도 숫자 바로 위에 오게 — 화면이 낮아도 얼굴을 가리지 않는다
  const ph = `calc((${h} - 120px - ${fs} * 0.74) / 0.63)`
  // 요일은 마지막 경기 날짜에서 — 토요일이 아닌 동호회도 맞게
  const copy = [`${d.year}년을 되돌아보며`, `당신이 매주 ${WEEKDAY[new Date(`${d.through}T00:00:00Z`).getUTCDay()]}요일 아침에 남긴 코트 위 발자국을 세봤어요`]
  const box = 'absolute inset-y-0 left-1/2 -translate-x-1/2 h-full aspect-[4/5] max-w-full'
  const side = { maskImage: fade('to right', 14, 86, 100), WebkitMaskImage: fade('to right', 14, 86, 100) }
  return (
    <div className={`relative -mx-16px -my-16px flex flex-col justify-end overflow-hidden ${burst ? 'rc-quake' : ''}`} style={{ height: h, containerType: 'inline-size' }}>
      <div className="absolute inset-x-0 top-0" style={{ height: ph, maskImage: fade('to bottom', 6, 55, 94), WebkitMaskImage: fade('to bottom', 6, 55, 94) }}>
        {phase !== 'draw' && (
          <div className={`${box} ${burst ? 'rc-develop' : ''}`} style={side}>
            <Face src={d.player.photo_url} name={d.player.name} className="text-[120px]" color="var(--rc-line)" />
          </div>
        )}
        {phase !== 'done' && <Sketch id={d.player.id} className={`${box} object-cover ${burst ? 'rc-ink' : ''}`} />}
      </div>
      <div className={`relative px-16px pb-16px ${phase === 'draw' ? 'invisible' : ''}`}>
        {/* 글꼴은 클래스로 — style 에 var() 로 적으면 그림 저장(html-to-image)이 글꼴을 못 찾아 다른 글씨로 나온다 */}
        <p className={`text-center tabular-nums whitespace-nowrap [font-family:var(--font-bebas),sans-serif] ${burst ? 'rc-stamp' : ''}`}
          style={{ fontSize: fs, lineHeight: 0.8, letterSpacing: '-0.02em', color: 'var(--mm-yellow)' }}>{d.year}</p>
        <h2 className={`mt-4px text-center font-black whitespace-nowrap leading-tight ${burst ? 'rc-title' : ''}`} style={{ fontSize: `min(11cqw, 48px)` }}>{d.player.name}의 농구</h2>
        <p className="mt-8px text-center text-xs @[26rem]:text-sm leading-relaxed tracking-tight whitespace-nowrap" style={sub}>
          {burst ? <><Typed text={copy[0]} from={1490} /><br /><Typed text={copy[1]} from={1490 + (copy[0].length + 4) * 58} /></> : <>{copy[0]}<br />{copy[1]}</>}
        </p>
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

/** 우리 동호회의 한 해 — 표지 다음 장. 게스트까지 모두 더한 숫자(2026-12-22 운영진) */
function Club({ d }: { d: RecapData }) {
  const c = d.club!
  const cells: [string, number, string][] = [['득점', c.pts, '점'], ['리바운드', c.reb, '개'], ['어시스트', c.ast, '개'], ['3점슛', c.fg3m, '개'], ['스틸', c.stl, '개'], ['블록', c.blk, '개']]
  return (
    <>
      <Head title={<>우리가 함께한 <Num>{d.year}년</Num></>} />
      <div className="grid grid-cols-2 gap-8px">
        {([['경기', c.games, '경기', `${c.days}일 동안`], ['함께한 사람', c.members + c.guests, '명', c.guests > 0 ? `회원 ${c.members} · 게스트 ${c.guests}` : `회원 ${c.members}`]] as [string, number, string, string][]).map(([l, n, u, t]) => (
          <div key={l} className="px-16px py-16px short:py-3" style={{ background: 'var(--mm-yellow)', color: NAVY, borderRadius: 'var(--mm-radius-card)' }}>
            <p className="text-sm font-bold whitespace-nowrap">{l}</p>
            <p className="mt-4px text-4xl font-black whitespace-nowrap tabular-nums leading-tight"><CountUp value={n} /><span className="text-xl">{u}</span></p>
            <p className="mt-4px text-xs font-bold whitespace-nowrap tabular-nums">{t}</p>
          </div>
        ))}
      </div>
      <dl className="grid grid-cols-2 gap-8px">
        {cells.map(([l, n, u]) => (
          <div key={l} className="px-16px py-16px short:py-2" style={card}>
            <dt className="text-sm font-bold whitespace-nowrap" style={sub}>{l}</dt>
            <dd className="text-2xl font-black whitespace-nowrap tabular-nums leading-tight" style={{ color: 'var(--mm-yellow)' }}><CountUp value={n} /><span className="text-base">{u}</span></dd>
          </div>
        ))}
      </dl>
      <p className="text-base font-bold"><Num>이 숫자에 {d.player.name}님도 기여했어요!</Num></p>
    </>
  )
}

/** 경기일 한 칸의 색 */
const DAY = { on: NAVY, full: 'var(--mm-yellow)', off: 'color-mix(in srgb, var(--mm-ink) 13%, #fff)' }
function Attendance({ d }: { d: RecapData }) {
  const max = Math.max(1, ...d.months.map(m => m.open))
  const rate = Math.round((d.days / Math.max(1, d.joinedDays)) * 100)
  const still = useContext(StillCtx)
  // 칸이 하루씩 차례로 찬다 — 열두 달을 다 합쳐 1.6초 안에 끝나게
  const opened = d.months.reduce((n, m) => n + m.open, 0), step = Math.min(45, 1500 / Math.max(1, opened))
  const from = (k: number) => d.months.slice(0, k).reduce((n, m) => n + m.open, 0)
  const perfect = d.months.filter(m => m.open > 0 && m.played === m.open)
  return (
    <>
      <Head eyebrow="올해 코트에 나온 날" title={<><span className="text-6xl short:text-5xl sm:text-7xl tabular-nums"><CountUp value={d.days} /></span>일{d.daysRank > 0 && rankText(d.daysRank) && <span className="ml-8px inline-flex align-middle"><RankChip rank={d.daysRank} text={`리그 ${rankText(d.daysRank)}`} /></span>}</>}
        note={<span className="text-sm"><Num>{d.joinedDays}일</Num> 중 <Num>{rate}%</Num> 출전</span>} />
      <div className="p-16px sm:p-16px" style={card}>
        <div className="grid grid-cols-12 gap-4px sm:gap-8px items-end" role="img" aria-label={d.months.filter(m => m.open).map(m => `${m.month}월 ${m.open}일 중 ${m.played}일`).join(', ')}>
          {d.months.map((m, k) => (
            <div key={m.month} className="flex flex-col items-center gap-4px">
              <span className="text-sm font-black tabular-nums" style={m.played ? undefined : sub}>{m.open ? m.played : ''}</span>
              <div className="w-full flex flex-col-reverse gap-4px" style={{ height: max * 16 }}>
                {Array.from({ length: m.open }, (_, i) => (
                  <span key={i} className="block w-full overflow-hidden" style={{ height: 14, borderRadius: 3, background: DAY.off }}>
                    {i < m.played && <span className={`block w-full h-full ${still ? '' : 'rc-pop'}`} style={{ background: m.played === m.open ? DAY.full : DAY.on, animationDelay: `${Math.round(450 + (from(k) + i) * step)}ms` }} />}
                  </span>
                ))}
              </div>
              <span className="text-xs tabular-nums whitespace-nowrap" style={sub}>{m.month}</span>
            </div>
          ))}
        </div>
        <p className="mt-16px short:mt-2 flex flex-wrap justify-center gap-x-16px gap-y-4px text-sm font-bold">
          {([[DAY.on, '나온 날'], ...(perfect.length ? [[DAY.full, '모두 나온 달']] : []), [DAY.off, '못 나온 날']] as [string, string][]).map(([c, l]) => (
            <span key={l} className="inline-flex items-center gap-8px whitespace-nowrap"><span className="w-4 h-3.5" style={{ background: c, borderRadius: 3 }} aria-hidden />{l}</span>
          ))}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-8px">
        <Tile label="가장 길게 이어 나온 날" value={`${d.streak}일 연속`} />
        <Tile label="빠짐없이 나온 달" value={perfect.length ? `${perfect.length}개월` : '내년에 도전'} />
      </div>
      {d.mainTeam && (
        <div className="px-16px py-16px short:py-2" style={card}>
          <p className="text-xs" style={sub}>가장 많이 뛴 팀</p>
          <p className="text-lg font-black"><Hi>{d.mainTeam.name}</Hi> 소속으로 <Num>{d.mainTeam.days}일</Num> <span className="text-sm font-bold" style={sub}>· <Num>{d.mainTeam.games}경기</Num></span></p>
        </div>
      )}
    </>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="p-16px short:py-2" style={card}>
      <p className="text-xs" style={sub}>{label}</p>
      <p className="text-xl short:text-lg font-black whitespace-nowrap tabular-nums">{value}</p>
      {note && <p className="text-xs" style={sub}>{note}</p>}
    </div>
  )
}

function RecordSlide({ d }: { d: RecapData }) {
  const r = d.record
  const still = useContext(StillCtx), grow = still ? '' : 'rc-grow'
  return (
    <>
      <Head eyebrow={`올해 뛴 ${d.games}경기`} title={<>내가 뛴 경기 승률<br /><span className="text-6xl sm:text-7xl tabular-nums">{r.rate == null ? '–' : <><CountUp value={r.rate} />%</>}</span></>} />
      <div>
        <div className="flex h-6 overflow-hidden rounded-full" style={{ background: 'var(--mm-rule)' }} aria-hidden>
          {/* 이긴 만큼만 채운다 — 무승부 노란 칸은 무엇인지 알 수 없었다(2026-12-22 운영진) */}
          <span className={grow} style={{ width: `${r.rate ?? 0}%`, background: NAVY }} />
        </div>
        <p className="mt-8px text-lg font-black"><Num>{rec(r)}</Num></p>
        {d.bestMonth && <p className="text-xs" style={sub}>가장 잘 나간 달 <Num>{d.bestMonth.month}월 · {d.bestMonth.w}승 {d.bestMonth.l}패</Num></p>}
      </div>
      {/* 「팀 스포츠라 혼자의 성적은 아니다」를 글 대신 그림으로 — 다섯 명 가운데 노란 사람이 나(2026-12-22 운영진) */}
      <div className="px-16px py-16px tiny:py-2 space-y-16px tiny:space-y-1.5" style={card}>
        <FivePlayers still={still} me={d.player} mates={d.five} />
        <p className="text-base sm:text-lg font-black text-center"><Num>{r.w > 0 ? <>함께 만든 <Hi>{r.w}승</Hi>,</> : <>함께 뛴 <Hi>{d.games}경기</Hi>,</>}</Num> <Num>내가 한 일은?</Num></p>
        {d.five.length > 0 && <p className="!mt-1 text-xs text-center whitespace-nowrap" style={sub}>올해 나와 함께 가장 많이 이긴 {['한', '두', '세', '네'][d.five.length - 1]} 명이에요</p>}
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
  const firsts = rows.flatMap(([k, l]) => ((d.totalRanks[k] ?? 99) <= 3 ? [{ l, r: d.totalRanks[k]! }] : [])).sort((a, b) => a.r - b.r).slice(0, 3)
  return (
    <>
      <Head eyebrow="올해 내가 쌓은 숫자" title={<><Hi>{t.pts.toLocaleString()}점</Hi>을 넣었어요</>}
        note={firsts.length > 0
          ? <b className="inline-flex items-start gap-4px text-sm" style={{ color: 'var(--rc-fg)' }}><span className="shrink-0 mt-4px"><RankIcon rank={firsts[0].r} size={16} /></span><span>{firsts.map(({ l, r }, i) => <span key={l}>{i > 0 && ' · '}<Num>{l} {r}위</Num></span>)}</span></b>
          : rows.some(([k]) => (d.totalRanks[k] ?? 99) <= 10) ? '올해 합계로 본 리그 순위예요' : undefined} />
      <dl>
        {rows.map(([k, label, unit]) => (
          <div key={k} className="py-16px short:py-2 tiny:py-1.5 [@media(max-height:640px)]:py-1 flex items-center justify-between gap-16px">
            <dt className="flex items-center gap-8px text-base font-bold whitespace-nowrap"><TotalIcon k={k} /><span style={sub}>{label}</span>{d.totalRanks[k] && <RankChip rank={d.totalRanks[k]!} />}</dt>
            <dd className="text-xl font-black whitespace-nowrap tabular-nums leading-tight"><CountUp value={t[k]} />{unit}</dd>
          </div>
        ))}
      </dl>
      <div className="px-16px py-16px flex items-center justify-between gap-16px" style={card}>
        <p className="text-sm font-bold">{t.tov === 0 ? '턴오버는 하나도 없었어요' : '턴오버는 내년에 같이 줄여 봐요'}</p>
        <p className="text-xl font-black whitespace-nowrap tabular-nums">{t.tov}개</p>
      </div>
    </>
  )
}

/** 리그 평균과 나 — 굵은 막대 = 리그에서 가장 낮은 값~높은 값 사이의 내 자리, 세로 눈금 = 리그 평균. 턴오버는 뒤집어 늘 길수록 좋다.
 *  한 장에 다 넣으니 막대가 가늘고 글이 빽빽했다 → 공격 · 리바운드와 수비 두 장으로 나눈다(2026-12-22 운영진) */
function CompareRow({ c, i }: { c: RecapCompare; i: number }) {
  const still = useContext(StillCtx)
  const lo = Math.min(...c.dots), hi = Math.max(...c.dots), span = Math.max(0.1, hi - lo)
  const x = (v: number) => { const p = ((v - lo) / span) * 100; return 4 + (c.lowBetter ? 100 - p : p) * 0.96 }
  const better = isBetter(c), rank = rankText(c.rank), at = x(c.avg)
  return (
    <div>
      <div className="flex items-end justify-between gap-8px">
        <span className="text-lg short:text-base font-bold whitespace-nowrap leading-tight">{c.label}</span>
        <b className="text-2xl short:text-xl font-black whitespace-nowrap tabular-nums leading-none">{c.me}{c.unit}</b>
      </div>
      <div className="relative mt-8px short:mt-1 h-5 short:h-4 tiny:h-3 rounded-full" role="img" aria-label={`${c.label} 나 ${c.me}, 리그 평균 ${c.avg}${rank ? `, 리그 ${rank}` : ''}`} style={{ background: 'var(--mm-panel-alt)' }}>
        <span className={`absolute inset-y-0 left-0 rounded-full ${still ? '' : 'rc-grow'}`} style={{ width: `${x(c.me)}%`, background: c.rank === 1 ? 'var(--mm-yellow)' : better ? NAVY : 'color-mix(in srgb, var(--mm-ink) 42%, #fff)', animationDelay: `${200 + i * 90}ms` }} />
        <span className="absolute -top-0.5 -bottom-1 w-1 rounded-full" style={{ left: `${at}%`, transform: 'translateX(-50%)', background: NAVY, boxShadow: '0 0 0 2px #fff' }} />
      </div>
      {/* 글자가 한데 몰리지 않게 네 귀퉁이로 — 위: 이름 · 내 숫자 / 아래: 내 순위 · 리그 평균(2026-12-22 운영진) */}
      <p className="mt-8px short:mt-1 flex items-center justify-between gap-8px text-xs font-bold whitespace-nowrap tabular-nums leading-4" aria-hidden>
        {c.rank <= 3 ? <RankChip rank={c.rank} text={`리그 ${rank}`} /> : <span className="font-black">{rank && `리그 ${rank}`}</span>}
        <span style={sub}>평균 {c.avg}{c.unit}</span>
      </p>
    </div>
  )
}
const isBetter = (c: RecapCompare) => (c.lowBetter ? c.me < c.avg : c.me > c.avg)
const DEF_KEYS = ['rpg', 'orpg', 'drpg', 'spg', 'bpg']

function Compare({ d, part }: { d: RecapData; part: 'off' | 'def' }) {
  const rows = d.compare.filter(c => DEF_KEYS.includes(c.key) === (part === 'def'))
  const good = rows.filter(isBetter).length
  return (
    <>
      <Head eyebrow={part === 'off' ? '리그 평균과 나 · 공격' : '리그 평균과 나 · 리바운드와 수비'} title={good > 0
        ? <>{good === rows.length ? <><Hi>{good}개 모두</Hi></> : <>{rows.length}개 중 <Hi>{good}개</Hi>가</>}<br />리그 평균보다 좋아요</>
        : <>리그 평균까지<br />조금만 더 가면 돼요</>} />
      <div className={`flex flex-col gap-24px short:gap-4 tiny:gap-3`}>{rows.map((c, i) => <CompareRow key={c.key} c={c} i={i} />)}</div>
      <p className="text-xs" style={sub}>하루 평균 · <Num>세로선 = 리그 평균</Num></p>
    </>
  )
}

const gapText = (t: RecapTrait) => {
  const gap = Math.round(Math.abs(t.me - t.avg) * 10) / 10
  const more = t.me > t.avg
  return t.unit === '%' ? `평균보다 ${gap}%p ${more ? '높아요' : '낮아요'}` : `평균보다 하루 ${gap}${t.unit} ${more ? '많아요' : '적어요'}`
}

/** 숙제 옆 짧은 차이 — 「−9.2점」 */
const gapSign = (t: RecapTrait) => `${t.me > t.avg ? '+' : '−'}${Math.round(Math.abs(t.me - t.avg) * 10) / 10}${t.unit === '%' ? '%p' : t.unit}`

/** 상위 몇 % — 반 안에 들 때만. 그 아래는 평균과의 차이로 말한다(2026-12-22 운영진) */
const topText = (t: RecapTrait) => {
  const p = Math.max(1, Math.round((t.rank / Math.max(1, t.total)) * 100))
  return p <= 50 ? `리그 상위 ${p}%` : gapText(t)
}

function Strengths({ d }: { d: RecapData }) {
  const top = d.strengths[0], t = rankText(top.rank)
  return (
    <>
      <Head eyebrow="리그에서 내가 잘하는 것" title={top.rank === 1
        ? <>{PRAISE[top.key] ?? '올해 리그 최고'},<br /><Hi>{d.player.name}</Hi></>
        : t ? <>{goodName(top)}<br /><Hi>리그 {t}</Hi></> : <>{d.player.name}의 무기는<br /><Hi>{goodName(top)}</Hi></>} />
      <div className="space-y-8px">
        {d.strengths.map(s => {
          return (
            <div key={s.key} className="p-16px short:py-3 flex items-center justify-between gap-16px" style={{ ...card, ...(MEDAL[s.rank] && { background: MEDAL[s.rank] }) }}>
              <div className="min-w-0">
                <p className="text-lg font-black whitespace-nowrap">{goodName(s)}</p>
                {/* 순위가 보이면 같은 말(「상위 13%」·「최고의 패서」)을 또 적지 않는다(2026-12-24 운영진 「텍스트를 더 줄여」) */}
                {!rankText(s.rank) && <p className="text-sm font-bold tabular-nums" style={sub}>{topText(s)}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-2xl font-black tabular-nums whitespace-nowrap leading-tight">{s.me}{s.unit}</p>
                {rankText(s.rank) && <p className="inline-flex items-center gap-4px text-sm font-black whitespace-nowrap"><RankIcon rank={s.rank} size={16} />리그 {rankText(s.rank)}</p>}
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
/** 이긴 경기의 나 | 진 경기의 나 — 가운데 이름을 두고 양쪽으로 뻗는 막대(2026-12-22 운영진 「너무 텍스트 중심」).
 *  부문마다 단위가 달라 막대 길이는 그 부문의 큰 쪽을 꽉 찬 것으로 잰다 */
function WinLoss({ d }: { d: RecapData }) {
  const still = useContext(StillCtx)
  const w = d.winLoss; if (!w) return null
  const grid = { gridTemplateColumns: 'minmax(0, 1fr) 4rem minmax(0, 1fr)' }
  const bar = (v: number, max: number, unit: string, bg: string, i: number, left: boolean) => (
    <span className={`flex items-center gap-8px ${left ? 'flex-row-reverse' : ''}`}>
      <span className="flex-1 min-w-0 h-3.5 tiny:h-3 flex" style={{ justifyContent: left ? 'flex-end' : 'flex-start' }}>
        <span className={`block h-full rounded-full ${still ? '' : 'rc-grow'}`} style={{ width: `${max > 0 ? (v / max) * 100 : 0}%`, background: bg, animationDelay: `${300 + i * 80}ms` }} />
      </span>
      <b className={`w-9 shrink-0 text-sm font-black whitespace-nowrap tabular-nums ${left ? 'text-left' : 'text-right'}`}>{v}{unit === '%' ? '%' : ''}</b>
    </span>
  )
  return (
    <div className="p-16px short:p-3" style={card}>
      <div className="grid items-center gap-8px text-center" style={grid}>
        <p className="py-4px text-sm font-black whitespace-nowrap" style={{ background: NAVY, color: '#fff', borderRadius: 8 }}>이긴 {w.wins}경기</p>
        <span className="text-xs font-bold whitespace-nowrap" style={sub}>경기당</span>
        <p className="py-4px text-sm font-black whitespace-nowrap" style={{ background: '#fff', borderRadius: 8 }}>진 {w.losses}경기</p>
      </div>
      <div className="mt-8px space-y-8px tiny:space-y-0.5">
        {w.rows.map((x, i) => {
          const max = Math.max(x.win, x.loss)
          return (
            <div key={x.key} className="grid items-center gap-8px" style={grid} role="img" aria-label={`${x.label} 이긴 경기 ${x.win}${x.unit}, 진 경기 ${x.loss}${x.unit}`}>
              {bar(x.win, max, x.unit, x.key === w.winKey ? 'var(--mm-yellow)' : NAVY, i, true)}
              <span className="text-xs font-bold text-center whitespace-nowrap">{x.label}</span>
              {bar(x.loss, max, x.unit, x.key === w.lossKey ? 'var(--mm-negative-fg)' : 'color-mix(in srgb, var(--mm-ink) 30%, #fff)', i, false)}
            </div>
          )
        })}
      </div>
      {(w.winKey || w.lossKey) && (
        <p className="mt-8px flex justify-center gap-16px text-xs font-bold whitespace-nowrap">
          {([[w.winKey, 'var(--mm-yellow)', '승리의 열쇠'], [w.lossKey, 'var(--mm-negative-fg)', '질 때 아쉬운 점']] as const).map(([k, c, l]) => k && <span key={l} className="inline-flex items-center gap-8px"><i className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />{l}</span>)}
        </p>
      )}
    </div>
  )
}

function Homework({ d }: { d: RecapData }) {
  return (
    <>
      <Head eyebrow="우리 팀의 승리를 위해" title={d.homework.length ? '내년 숙제' : '이대로만 하면 돼요'} />
      {d.homework.length > 0 && (
        <ul className="space-y-16px short:space-y-2">
          {d.homework.map((h, i) => (
            <li key={h.key} className="flex gap-16px tiny:gap-2">
              <span className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-full text-sm font-black tabular-nums" style={{ background: NAVY, color: '#fff' }}>{i + 1}</span>
              <div>
                <p className="flex flex-wrap items-baseline gap-x-8px"><span className="text-lg font-black leading-tight whitespace-nowrap">{h.label} {h.key === 'topg' ? '줄이기' : '올리기'}</span><span className="text-xs whitespace-nowrap tabular-nums" style={sub}>평균보다 {gapSign(h)}</span></p>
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
      <span className="inline-flex short:hidden items-center justify-center w-16 h-16 rounded-full" style={{ background: 'var(--rc-card)' }}><Lock size={30} aria-hidden /></span>
      <Head title={<>리그 평균과의 비교는<br />조금 더 나와야 보여요</>} note={<>경기일의 30%, <Num>{d.minDays}일 이상</Num> 나온 회원끼리 비교해요</>} />
      <div className="p-16px short:px-3 short:py-2.5" style={card}>
        <div className="flex justify-between text-sm font-bold"><Num>올해 {d.days}일</Num><Num>{d.minDays}일</Num></div>
        <div className="mt-8px h-4 rounded-full overflow-hidden" style={{ background: 'var(--mm-rule)' }}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, (d.days / d.minDays) * 100)}%`, background: 'var(--mm-yellow)' }} />
        </div>
        <p className="mt-16px short:mt-1.5 text-lg short:text-base font-black"><Num>{more}일</Num>만 더 나왔으면 볼 수 있었어요</p>
      </div>
      <WinLoss d={d} />
    </>
  )
}

const ZONES: [keyof RecapData['zones'], string][] = [['layup', '레이업'], ['post', '골밑슛'], ['mid', '미드레인지'], ['three', '3점슛']]
function Shots({ d }: { d: RecapData }) {
  const still = useContext(StillCtx)
  const total = ZONES.reduce((s, [k]) => s + d.zones[k].a, 0)
  const most = [...ZONES].sort((a, b) => d.zones[b[0]].a - d.zones[a[0]].a)[0]
  return (
    <>
      <Head eyebrow={<Num>올해 던진 슛 <CountUp value={total} />개</Num>} title={<>가장 많이 던진 슛은<br /><Hi>{most[1]}</Hi> <span className="text-xs font-bold whitespace-nowrap" style={sub}>던진 슛의 {Math.round((d.zones[most[0]].a / Math.max(1, total)) * 100)}%</span></>} />
      <div className="w-full max-w-[420px] [@media(max-height:640px)]:max-w-[300px] mx-auto">
        <RecapCourt zones={d.zones} ranks={d.zoneRanks} avg={d.zoneAvg} baseline={{ ...LEAGUE_BASELINE, zone: d.zoneAvg }} still={still} />
        <p className="mt-8px short:mt-1 flex flex-wrap gap-x-16px short:gap-x-2 text-xs" style={sub}>
          {([['var(--mm-positive)', '평균보다 정확'], ['var(--mm-yellow)', '평균만큼'], ['var(--mm-negative)', '평균보다 아쉬움']] as const).map(([c, l]) => (
            <span key={l} className="inline-flex items-center gap-4px whitespace-nowrap"><span className="w-2.5 h-2.5 rounded-full" style={{ background: c }} aria-hidden />{l}</span>
          ))}
        </p>
        {ZONES.some(([k]) => zoneTop(d.zoneRanks[k].pct)) && <p className="mt-4px text-xs whitespace-nowrap [@media(max-height:640px)]:hidden" style={sub}>성공률 순위 · 하루 1개(3점 2개) 이상 던진 회원끼리</p>}
      </div>
    </>
  )
}

function BestDay({ d }: { d: RecapData }) {
  return (
    <>
      <Head eyebrow="하루에 가장 많이 한" title="최고의 하루" />
      <div className="grid grid-cols-2 gap-8px [--rc-chip:rgba(255,255,255,0.16)] [--rc-chip-fg:#fff]">
        {d.bests.map(b => (
          <div key={b.key} className="px-8px sm:px-16px py-16px" style={{ ...card, boxShadow: MEDAL[b.rank] && `inset 0 0 0 2px ${MEDAL[b.rank]}` }}>
            <p className="text-sm font-bold">{b.label}</p>
            <p className="flex items-center justify-between gap-4px sm:gap-4px">
              <span className={`font-black tabular-nums whitespace-nowrap ${b.rank === 10 ? 'text-[26px]' : 'text-[30px]'} sm:text-4xl leading-[38px] sm:leading-tight tracking-tight`} style={{ color: 'var(--rc-accent)' }}>{b.value}<span className="text-base">{b.unit}</span></span>
              {b.rank <= 10 && <RankChip tight rank={b.rank} text={b.rank === 1 ? '리그 최고' : `리그 ${b.rank}번째`} />}
            </p>
            <p className="text-xs whitespace-nowrap tabular-nums" style={sub}>{day(b.date)}</p>
          </div>
        ))}
      </div>
    </>
  )
}

/** 「10번 나오면 몇 번」 동그라미 열 개 — 나와 리그 평균. 더블더블 두 장(보통 · 축하)이 같이 쓴다. 글로 바꾸지 말 것(2026-12-22 운영진) */
function TenDots({ mine, league, onYellow = false }: { mine: number; league: number; onYellow?: boolean }) {
  return ([['나', mine], ['리그', league]] as [string, number][]).map(([who, v]) => {
    const yellow = who === '나' && !onYellow, on = yellow ? 'var(--mm-yellow)' : NAVY, edge = yellow ? 'var(--mm-yellow-strong)' : NAVY
    return (
      <div key={who} className="flex items-center gap-8px" role="img" aria-label={`${who} 10번 나오면 ${Math.round(v)}번`}>
        <span className="w-8 shrink-0 text-sm font-bold whitespace-nowrap">{who}</span>
        <span className="flex-1 flex gap-4px">
          {Array.from({ length: 10 }, (_, i) => <span key={i} className="flex-1 max-w-5 aspect-square rounded-full" style={{ background: i < Math.round(v) ? on : 'transparent', border: `1.5px solid ${i < Math.round(v) ? edge : onYellow ? 'var(--rc-line)' : 'var(--mm-rule)'}` }} />)}
        </span>
        <span className="shrink-0 text-sm font-black whitespace-nowrap tabular-nums">10번 중 {Math.round(v)}번</span>
      </div>
    )
  })
}

/** 더블더블 — 무엇인지 · 얼마나 드문지 · 나는 몇 번 (2026-12-21 운영진) */
function Double({ d }: { d: RecapData }) {
  const x = d.dd
  const mine = d.days > 0 ? (x.mine / d.days) * 10 : 0, league = x.leagueDays > 0 ? (x.leagueDd / x.leagueDays) * 10 : 0
  const none = x.players - x.doers
  return (
    <>
      <Head eyebrow="득점만으로는 안 되는 기록" title={x.mine > 0
        ? <>더블더블 <Hi>{x.mine}번</Hi>{x.rank > 0 && x.rank <= 10 && <><br />{x.rank === 1 ? '올해 리그에서 가장 많이 했어요' : `리그 ${rankText(x.rank)}예요`}</>}</>
        : <>더블더블을 넘어<br /><Hi>트리플더블</Hi>까지 했어요</>} />
      <div className="p-16px short:px-3 short:py-2.5 space-y-8px short:space-y-1.5" style={card}>
        <p className="text-base font-black">하루에 두 부문을 10개 이상</p>
        <p className="flex flex-wrap gap-4px">
          {['득점', '리바운드', '어시스트', '스틸', '블록'].map(l => <span key={l} className="px-2 py-0.5 text-xs font-bold whitespace-nowrap" style={{ background: '#fff', borderRadius: 999 }}>{l}</span>)}
        </p>
      </div>
      <div className="p-16px short:px-3 short:py-2.5 space-y-16px short:space-y-1.5" style={card}>
        <p className="text-base font-black">얼마나 귀할까요?</p>
        <TenDots mine={mine} league={league} />
        {none > 0 && <p className="text-xs" style={sub}>올해 뛴 <Num>{x.players}명</Num> 가운데 <Num>{none}명</Num>은 한 번도 못 했어요</p>}
      </div>
      {x.kinds.length > 0 && (
        <dl className="px-4px">
          {x.kinds.slice(0, 3).map(k => (
            <div key={k.label} className="flex items-baseline justify-between gap-3 py-0.5">
              <dt className="text-sm font-bold whitespace-nowrap" style={sub}>{k.label}</dt><dd className="font-black whitespace-nowrap tabular-nums">{k.n}번</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  )
}

/** 더블더블을 리그에서 세 번째 안으로 많이 한 사람 — 트리플더블처럼 축하하는 장으로(2026-12-22 운영진) */
const topDouble = (d: RecapData) => d.dd.mine > 0 && d.dd.rank >= 1 && d.dd.rank <= 3
function DoubleTop({ d }: { d: RecapData }) {
  const still = useContext(StillCtx)
  const x = d.dd
  const per = (n: number, days: number) => (days > 0 ? (n / days) * 10 : 0)
  return (
    <>
      {!still && <Confetti trigger="double" />}
      {x.rank === 1 ? <Crown size={52} strokeWidth={2.4} className="short:w-9 short:h-9" aria-hidden /> : <Medal size={52} strokeWidth={2.2} className="short:w-9 short:h-9" aria-hidden />}
      <Head eyebrow="축하해요!" title={<><span className="text-5xl short:text-4xl sm:text-6xl">더블더블</span><br /><span className="tabular-nums">{x.mine}번</span> 달성</>}
        note={<>{x.rank === 1 ? '올해 리그에서 가장 많이 해냈어요' : `올해 리그에서 ${x.rank === 2 ? '두' : '세'} 번째로 많이 해냈어요`}<br /><Num>{x.players}명</Num> 가운데 <Num>{x.players - x.doers}명</Num>은 한 번도 못 한 기록이에요</>} />
      <div className="px-16px py-16px short:py-2" style={card}>
        <p className="text-xs font-bold">하루에 두 부문을 10개 이상</p>
        <div className="mt-8px space-y-8px short:space-y-1.5"><TenDots mine={per(x.mine, d.days)} league={per(x.leagueDd, x.leagueDays)} onYellow /></div>
      </div>
      {x.kinds.length > 0 && (
        <dl className="px-16px py-16px short:py-2" style={card}>
          {x.kinds.slice(0, 3).map(k => (
            <div key={k.label} className="flex items-baseline justify-between gap-16px">
              <dt className="text-base font-bold whitespace-nowrap">{k.label}</dt><dd className="text-lg font-black whitespace-nowrap tabular-nums">{k.n}번</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  )
}

function Triple({ d }: { d: RecapData }) {
  const still = useContext(StillCtx)
  const n = d.tripleDoubles.length
  const show = d.tripleDoubles.slice(-3).reverse()
  return (
    <>
      {!still && <Confetti trigger="triple" />}
      <Crown size={52} strokeWidth={2.4} className="short:w-9 short:h-9" aria-hidden />
      <Head eyebrow="축하해요!" title={<><span className="text-5xl short:text-4xl sm:text-6xl">트리플더블</span><br /><span className="tabular-nums">{n}번</span> 달성</>}
        note={d.leagueTd <= n ? '올해 리그에서 나 혼자만 해낸 기록이에요' : <>올해 리그 전체에서 단 <Num>{d.leagueTd}번</Num> 나온 기록이에요<br />더블더블은 <Num>{d.dd.leagueDd}번</Num>이나 나왔어요</>} />
      <div className="space-y-8px">
        {show.map(t => (
          <div key={t.date} className="px-16px py-16px short:py-1.5" style={card}>
            <p className="text-xs tabular-nums" style={sub}>{day(t.date)}</p>
            <p className="font-black tabular-nums">{t.parts.map((p, i) => <span key={p.label}>{i > 0 && ' · '}<Num>{p.label} {p.value}</Num></span>)}</p>
          </div>
        ))}
        {n > show.length && <p className="text-sm font-bold">그리고 <Num>{n - show.length}번</Num> 더</p>}
      </div>
    </>
  )
}

/** 나에게 패스를 가장 많이 준 사람에게 붙는 작은 한 줄 (2026-12-22 운영진) */
const CoffeeLine = () => <p className="flex items-center gap-8px text-xs font-bold whitespace-nowrap"><Coffee size={15} strokeWidth={2.4} className="shrink-0" aria-hidden />커피 한 잔 사주셔야 해요!</p>

/** 다음 분기 팀 배정 — 나와 그 사람 둘 다 정해졌을 때만(2026-12-22 운영진) */
function nextOf(d: RecapData, id: string) {
  const n = d.next, their = n?.teams[id]
  return n && their ? { label: n.label, mine: n.mine, their, same: n.mine === their } : null
}
function NextLine({ d, id, same, foe }: { d: RecapData; id: string; same: string; foe: string }) {
  const n = nextOf(d, id); if (!n) return null
  return (
    <div className="px-16px py-8px short:py-1.5 flex items-center gap-8px" style={{ borderRadius: 12, background: n.same ? 'var(--mm-yellow)' : 'var(--rc-fg)', color: n.same ? NAVY : 'var(--rc-foe-fg)' }}>
      {n.same ? <HeartHandshake size={20} className="shrink-0" aria-hidden /> : <Swords size={20} className="shrink-0" aria-hidden />}
      <div className="min-w-0">
        <p className="text-sm font-black leading-snug">{n.same ? same : foe}</p>
        <p className="text-xs font-bold" style={{ opacity: 0.86 }}>{!(n.same ? same : foe).includes('내년') && <><Num>내년 1분기</Num> · </>}{n.same ? <Num>{n.mine}</Num> : <><Num>나는 {n.mine},</Num> <Num>상대는 {n.their}</Num></>}</p>
      </div>
    </div>
  )
}

/** 절친 아래 동료 한 줄 — 왼쪽은 누구인지, 오른쪽은 숫자 하나 크게(2026-12-22 운영진 「글이 많고 복잡하다」) */
function MateRow({ who, label, unit, big, small, coffee }: { who: { id: string; name: string; photo_url: string | null }; label: string; unit?: string; big: string; small: string; coffee?: boolean }) {
  return (
    <div className="flex items-center gap-16px px-16px py-16px short:py-2 tiny:px-3 tiny:py-1.5">
      <Avatar src={who.photo_url} name={who.name} size={48} decorative />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold whitespace-nowrap" style={sub}>{label}</p>
        <p className="text-lg leading-tight font-black whitespace-nowrap">{who.name}</p>
        {coffee && <CoffeeLine />}
      </div>
      <div className="shrink-0 text-right whitespace-nowrap tabular-nums">
        <p className="text-2xl leading-tight font-black">{unit && <span className="mr-4px text-xs font-bold align-middle" style={sub}>{unit}</span>}{big}</p>
        <p className="text-xs font-bold" style={sub}>{small}</p>
      </div>
    </div>
  )
}

function Buddy({ d }: { d: RecapData }) {
  const still = useContext(StillCtx)
  const b = d.buddy, m = d.maker && d.maker.id !== d.buddy?.id ? d.maker : null, c = d.charm
  return (
    <div className="flex flex-col gap-16px short:gap-2.5 tiny:gap-2">
      {b && (
        <>
          <div>
            <p className="inline-flex items-center gap-8px text-xs font-bold" style={sub}><HeartHandshake size={18} aria-hidden />패스를 가장 많이 주고받은</p>
            <h2 className="text-3xl tiny:text-2xl font-black">나의 절친 <Num>{b.name}</Num></h2>
          </div>
          <div className="p-16px short:p-3 space-y-16px short:space-y-2 tiny:py-2 tiny:space-y-1.5" style={card}>
            <PassPlay still={still}
              left={<Avatar src={d.player.photo_url} name={d.player.name} size={56} decorative />}
              right={<Avatar src={b.photo_url} name={b.name} size={56} decorative />}>
              <p className="text-xs font-bold" style={sub}>둘이 만든</p>
              <p className="text-2xl font-black leading-tight tabular-nums"><Hi>{b.givenPts + b.takenPts}점</Hi></p>
            </PassPlay>
            <PassBar b={b} />
            <p className="text-xs whitespace-nowrap tabular-nums" style={sub}>같은 팀으로 {b.games}경기 {b.w}승{b.rate != null && ` · 승률 ${b.rate}%`}</p>
            {d.maker?.id === b.id && <CoffeeLine />}
            {/* 아래에 다른 동료가 이어져, 절친 상자 안에 이름까지 적는다(2026-12-22 운영진 「누구 얘기인지 헷갈린다」) */}
            <NextLine d={d} id={b.id} same={`내년에도 ${b.name}님과 같은 팀!`} foe={`내년 1분기, ${b.name}님을 상대로 만나요!`} />
          </div>
        </>
      )}
      {(m || c) && (
        <div style={{ borderRadius: 'var(--mm-radius-card)', border: '1.5px solid var(--rc-line)', background: '#fff' }}>
          {m && <MateRow who={m} label="나에게 패스를 가장 많이" big={`${m.takenPts}점`} small={`패스 ${m.taken}개`} coffee />}
          {m && c && <div className="mx-16px" style={{ height: 1.5, background: 'var(--rc-line)' }} />}
          {c && <MateRow who={c} label="같이 뛰면 승리 요정" unit="승률" big={`${c.rate}%`} small={`${c.games}경기 ${c.w}승`} />}
        </div>
      )}
    </div>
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
      <dl className="mt-16px short:mt-1.5 space-y-8px short:space-y-0.5 text-sm">
        {([[NAVY, `내 패스 → ${b.name}`, b.given, b.givenPts], ['var(--mm-yellow)', `${b.name} 패스 → 나`, b.taken, b.takenPts]] as const).map(([c, l, n, p]) => (
          <div key={l} className="flex items-center justify-between gap-8px">
            <dt className="inline-flex items-center gap-8px font-bold whitespace-nowrap"><span className="w-2.5 h-2.5 rounded-full" style={{ background: c }} aria-hidden />{l}</dt>
            <dd className="whitespace-nowrap tabular-nums"><span style={sub}>{n}개</span> <b className="text-base font-black">{p}점</b></dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** 맞대결 전적에 맞는 한마디 — [올해, 내년에 또 적, 내년 배정 모름] (2026-12-22 운영진). 비등 = 승률 45~55% */
function rivalWords(r: { w: number; l: number; rate: number | null }): [string, string, string] {
  if (r.w === r.l) return ['올해는 무승부예요', '내년에 제대로 겨뤄 봐요!', '내년에 제대로 겨뤄 봐요']
  if (r.rate != null && r.rate >= 45 && r.rate <= 55) return ['만날 때마다 박 터지게 싸워요', '내년에도 박 터지는 승부 예고!', '내년엔 누가 앞설까요?']
  return r.w > r.l ? ['올해 앞선 건 나예요', '내년에도 이 기세 그대로!', '내년에도 이 기세 그대로 가요'] : ['올해는 조금 밀렸어요', '설욕할 기회가 바로 와요!', '내년엔 꼭 넘어 봐요']
}

function Fighter({ name, photo, move, color }: { name: string; photo: string | null; move: string; color: string }) {
  return (
    <div className={`w-24 flex flex-col items-center gap-4px ${move}`}>
      <span className="flex rounded-full p-1 tiny:[zoom:0.7]" style={{ background: color }}><Avatar src={photo} name={name} size={80} decorative /></span>
      <p className="text-xl font-black whitespace-nowrap leading-tight" style={{ color }}>{name}</p>
    </div>
  )
}

/** 맞대결 전적 줄다리기 — 흰 쪽이 나, 노란 쪽이 라이벌. 처음엔 밀고 밀리다 실제 승수 자리에 선다(2026-12-22 운영진) */
function Tug({ r, still }: { r: NonNullable<RecapData['rival']>; still: boolean }) {
  const all = Math.max(1, r.w + r.l + r.d)
  return (
    <div>
      <div className="flex items-end justify-between gap-8px">
        <b className="text-2xl font-black leading-tight"><Num><CountUp value={r.w} />승</Num></b>
        <span className="text-xs pb-4px" style={sub}><Num>맞대결 {r.games}경기</Num>{r.d > 0 && <> · <Num>{r.d}무</Num></>}</span>
        <b className="text-2xl font-black leading-tight" style={{ color: 'var(--mm-yellow)' }}><Num><CountUp value={r.l} />승</Num></b>
      </div>
      <div aria-hidden className="mt-4px flex h-5 rounded-full overflow-hidden" style={{ background: 'var(--mm-yellow)' }}>
        <span className={still ? '' : 'fx-tug'} style={{ width: `${(r.w / all) * 100}%`, background: '#fff' }} />
        {r.d > 0 && <span style={{ width: `${(r.d / all) * 100}%`, background: '#8390AB' }} />}
      </div>
    </div>
  )
}

function Rival({ d }: { d: RecapData }) {
  const r = d.rival!, [now, foe, later] = rivalWords(r), still = useContext(StillCtx)
  const statUp = r.sumVsMe > r.sumOther, rateUp = r.rateVsMe != null && r.rateOther != null && r.rateVsMe > r.rateOther
  return (
    <>
      <p className="inline-flex items-center gap-8px text-sm font-bold" style={sub}><Swords size={20} className="shrink-0" aria-hidden /><span><Num>나의 라이벌</Num> · <Num>{r.hot ? '나만 만나면 강해지는 상대' : r.w + r.l > 0 && (r.w === r.l || (r.rate != null && r.rate >= 45 && r.rate <= 55)) ? '올해 막상막하였던 상대' : '올해 가장 많이 맞붙은 상대'}</Num></span></p>
      <div className="flex items-start justify-center gap-16px">
        <Fighter name={d.player.name} photo={d.player.photo_url} move={still ? '' : 'fx-from-l'} color="#fff" />
        <span aria-hidden className={`mt-24px tiny:mt-3 inline-flex items-center justify-center w-12 h-12 rounded-full text-xl font-black ${still ? '' : 'fx-vs'}`} style={{ background: 'var(--mm-negative)', color: '#fff', border: '3px solid #fff' }}>VS</span>
        <Fighter name={r.name} photo={r.photo_url} move={still ? '' : 'fx-from-r'} color="var(--mm-yellow)" />
      </div>
      <div className="p-16px short:p-3 tiny:py-2" style={card}>
        <Tug r={r} still={still} />
        <p className="mt-8px tiny:mt-1 text-base font-black text-center leading-snug">{now}</p>
        {r.rate != null && <p className="text-xs text-center" style={sub}>내 승률 <Num>{r.rate}%</Num>{d.record.rate != null && <> · 평소 <Num>{d.record.rate}%</Num></>}</p>}
      </div>
      {r.hot && (
        <div className="p-16px short:p-3 tiny:py-2 space-y-16px short:space-y-2.5 tiny:space-y-1.5" style={card}>
          {statUp && <Versus label="경기당 득점+리바+어시" me={r.sumVsMe} usual={r.sumOther} unit="" max={Math.max(r.sumVsMe, r.sumOther)} />}
          {rateUp && <Versus label={`${r.name} 승률`} me={r.rateVsMe!} usual={r.rateOther!} unit="%" max={100} />}
        </div>
      )}
      {nextOf(d, r.id)
        ? <NextLine d={d} id={r.id} same="내년엔 라이벌이 든든한 우리 편!" foe={foe} />
        : <p className="text-base font-bold">{later}</p>}
    </>
  )
}

/** 라이벌의 평소와 나를 만날 때 — 0 에서 시작하는 막대 둘 + 얼마나 올랐는지(2026-12-22 운영진) */
function Versus({ label, me, usual, unit, max }: { label: string; me: number; usual: number; unit: string; max: number }) {
  const still = useContext(StillCtx)
  const up = unit === '%' ? `+${Math.round(me - usual)}%p` : usual > 0 ? `+${Math.round((me / usual - 1) * 100)}%` : ''
  const bars: [string, number, string][] = [['평소', usual, 'rgba(255,255,255,0.5)'], ['나와 만나면', me, 'var(--mm-yellow)']]
  return (
    <div role="img" aria-label={`${label} 평소 ${usual}${unit}, 나를 만나면 ${me}${unit}`}>
      <p className="flex items-center justify-between gap-8px text-sm font-bold"><Num>{label}</Num>{up && <span className="px-2 py-0.5 text-sm font-black whitespace-nowrap tabular-nums" style={{ background: 'var(--mm-yellow)', color: NAVY, borderRadius: 999 }}>{up}</span>}</p>
      <div className="mt-8px short:mt-1 space-y-8px short:space-y-1">
        {bars.map(([l, v, c], i) => (
          <div key={l} className="grid items-center gap-8px" style={{ gridTemplateColumns: '4.75rem minmax(0, 1fr) 3rem' }}>
            <span className="text-xs font-bold whitespace-nowrap" style={i ? undefined : sub}>{l}</span>
            <span className="h-5 short:h-4 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }}><span className={`block h-full rounded-full ${still ? '' : 'rc-grow'}`} style={{ width: `${(v / Math.max(1, max)) * 100}%`, background: c, animationDelay: `${300 + i * 500}ms` }} /></span>
            <b className="text-base font-black text-right whitespace-nowrap tabular-nums">{v}{unit}</b>
          </div>
        ))}
      </div>
    </div>
  )
}

const Q_ROWS = [['pts', '득점'], ['reb', '리바운드'], ['ast', '어시스트'], ['stl', '스틸'], ['blk', '블록']] as const
/** 분기 흐름 — 막대 = 종합 점수(수비 기록 포함), 표 = 부문마다. 빛난 분기가 리그에서도 상위권이면 함께 말한다(2026-12-22 운영진) */
function Growth({ d }: { d: RecapData }) {
  const q = d.quarters, best = q.find(p => p.label === d.bestQuarter)
  const max = Math.max(1, ...q.map(p => p.score))
  const on = (p: (typeof q)[number]) => p === best
  const cols = { gridTemplateColumns: `4.25rem repeat(${q.length}, minmax(0, 1fr))` }
  const top = best && best.rank != null && best.rank <= 5 ? best.rank : null
  return (
    <>
      <Head eyebrow="분기마다 하루 평균" title={best ? <>가장 빛난 분기는 <Hi>{best.label}</Hi></> : '분기별 흐름'} />
      {best && (top || best.tops.length > 0) && (
        <div className="px-16px py-16px short:px-3 short:py-2" style={{ background: 'var(--mm-yellow)', borderRadius: 'var(--mm-radius-card)' }}>
          <p className="flex items-center gap-8px text-lg short:text-base font-black leading-snug"><span className="shrink-0"><RankIcon rank={top ?? best.tops[0]?.rank ?? 99} size={18} /></span>
            {top ? <span>종합 활약 <Num>리그 {top}위{top === 1 ? '!' : ''}</Num></span> : <span>리그에서도 돋보였어요</span>}</p>
          {best.tops.length > 0 && <p className="mt-4px flex flex-wrap items-center gap-8px text-sm font-bold">{best.tops.map(t => (
            <span key={t.label} className="inline-flex items-center gap-1 px-2 py-0.5 whitespace-nowrap tabular-nums" style={{ borderRadius: 999, ...(t.rank <= 3 ? { background: NAVY, color: MEDAL[t.rank], fontWeight: 900 } : { background: 'rgba(255,255,255,0.55)' }) }}><RankIcon rank={t.rank} />{t.label} {t.rank}위</span>
          ))}</p>}
        </div>
      )}
      <div className="p-16px short:p-3" style={card}>
        <div className="grid items-end gap-x-4px" style={cols}>
          <span className="pb-4px text-sm font-black whitespace-nowrap">종합</span>
          {q.map(p => (
            <div key={p.label} className="flex flex-col items-center gap-4px">
              <span className="text-base font-black tabular-nums">{p.score}</span>
              <span className="w-full max-w-12 h-24 short:h-16 tiny:h-11 flex items-end" aria-hidden><span className="w-full" style={{ height: `${Math.max(6, (p.score / max) * 100)}%`, borderRadius: '8px 8px 0 0', background: on(p) ? 'var(--mm-yellow)' : NAVY }} /></span>
            </div>
          ))}
        </div>
        <div style={{ borderTop: `2px solid ${NAVY}` }}>
          <div className="grid gap-x-4px py-4px text-center" style={cols}>
            <span className="self-end text-left text-xs font-bold whitespace-nowrap" style={sub}>소속</span>{q.map(p => <span key={p.label} className="text-sm font-black whitespace-nowrap tabular-nums">{p.label} <span className="block text-xs font-bold tracking-tight" style={sub}>{teamChipName(p.team)}</span></span>)}
          </div>
          {Q_ROWS.map(([k, l]) => (
            <div key={k} className="grid gap-x-1 py-1 short:py-0.5 text-center items-center" style={{ ...cols, borderTop: '1px solid var(--rc-line)' }}>
              <span className="text-left text-sm font-bold whitespace-nowrap" style={sub}>{l}</span>
              {q.map(p => <span key={p.label} className="text-base font-black tabular-nums" style={on(p) ? { background: 'var(--mm-yellow)', borderRadius: 6 } : undefined}>{p[k]}</span>)}
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs" style={sub}><Num>종합 = 득점+리바운드+어시스트×1.2+(스틸+블록)×2</Num>{q.some(p => p.gp < 3) && <><br /><Num>3일 이상 나온 분기 기준</Num></>}</p>
    </>
  )
}

/** 플레이스타일 한 줄 — 이름 · 짧은 뜻 · 하루 평균 · 순위(상위권만) */
function StyleRow({ label, tip, value, unit, rank, ranked }: { label: string; tip?: ReactNode; value: number; unit: string; rank: number; ranked: boolean }) {
  return (
    <div className="flex items-center justify-between gap-16px py-4px [--rc-card:#fff]">
      <dt><span className="flex items-center gap-8px text-base font-black whitespace-nowrap">{label}{ranked && value > 0 && <RankChip rank={rank} />}</span>{tip && <span className="block text-xs" style={sub}>{tip}</span>}</dt>
      <dd className="text-xl short:text-lg font-black whitespace-nowrap tabular-nums">{value.toFixed(1)}{unit}</dd>
    </div>
  )
}
/** 나뉜 막대 — 색은 남색 진하기로만, 세로 눈금 = 리그 평균 */
function SplitBar({ title, segs, unit, tick }: { title: ReactNode; segs: { label: string; n: number }[]; unit: string; tick?: number | null }) {
  const sum = segs.reduce((a, x) => a + x.n, 0) || 1
  const tone = [NAVY, 'color-mix(in srgb, var(--mm-ink) 48%, #fff)', 'color-mix(in srgb, var(--mm-ink) 16%, #fff)']
  const color = (i: number) => (segs.length === 2 && i === 1 ? tone[2] : tone[i])
  return (
    <div className="mt-4px pt-8px short:pt-1.5" style={{ borderTop: '1px solid var(--rc-line)' }}>
      <p className="text-xs font-bold" style={sub}>{title}</p>
      <div className="relative mt-8px">
        <div className="flex h-4 short:h-3 rounded-full overflow-hidden" aria-hidden>{segs.map((x, i) => <span key={x.label} style={{ width: `${(x.n / sum) * 100}%`, background: color(i) }} />)}</div>
        {tick != null && <span aria-hidden className="absolute -top-1 -bottom-1 w-1 rounded-full" style={{ left: `${tick}%`, transform: 'translateX(-50%)', background: 'var(--mm-yellow)', boxShadow: `0 0 0 1.5px ${NAVY}` }} />}
      </div>
      <p className="mt-8px flex flex-wrap items-baseline gap-x-16px text-xs font-bold tabular-nums">
        {segs.map((x, i) => <span key={x.label} className="inline-flex items-center gap-4px whitespace-nowrap"><span className="w-2.5 h-2.5 rounded-full" style={{ background: color(i) }} aria-hidden />{x.label} <b className="text-lg short:text-base font-black">{x.n}{unit}</b></span>)}
        {tick != null && <span className="ml-auto font-medium whitespace-nowrap" style={sub}>리그 평균 {tick}%</span>}
      </p>
    </div>
  )
}

const SCORE_TITLE = { self: '혼자서도 척척', assisted: '패스를 받아', balanced: '혼자서도 패스로도' }
const DEF_TITLE = { rim: '골밑에서', perimeter: '공을 뺏어서', balanced: '골밑도 외곽도' }
/** 플레이스타일 — 득점 · 수비를 한 장에(2026-12-22 운영진). 선수 카드 「플레이스타일」과 같은 숫자(올해 전체) */
function Style({ d }: { d: RecapData }) {
  const { scoring: x, defense: f, ranked } = d.style!, z = f.blocked.zones
  const box = 'px-16px py-16px short:px-3 short:py-2 tiny:py-1.5'
  return (
    <>
      <Head eyebrow="나의 플레이스타일 · 하루 평균" title={<>득점은 <Hi>{x.lean ? SCORE_TITLE[x.lean] : `골 ${d.totals.fgm}개`}</Hi><br />수비는 <Hi>{f.lean === 'quiet' ? `스틸·블록 ${d.totals.stl + d.totals.blk}개` : DEF_TITLE[f.lean]}</Hi></>} />
      <section className={box} style={card}>
        <dl>
          <StyleRow label="혼자 만든 득점" tip={<span className="short:hidden">어시스트 없이 넣은 골</span>} value={x.self_per_day} unit="점" rank={x.self_rank} ranked={ranked} />
          <StyleRow label="속공 득점" tip="공을 뺏고 10초 안에 넣은 골" value={x.fb_per_day} unit="점" rank={x.fb_rank} ranked={ranked} />
          <StyleRow label="세컨드 찬스" tip="공격 리바운드 뒤 다시 넣은 점수" value={x.sc_per_day} unit="점" rank={x.sc_rank} ranked={ranked} />
        </dl>
        {x.ast_share != null && <SplitBar title={<span className="tiny:hidden">내가 넣은 골의 점수</span>} unit="%" segs={[{ label: '혼자', n: 100 - x.ast_share }, { label: '패스 받음', n: x.ast_share }]} tick={x.league_ast_share != null ? 100 - x.league_ast_share : null} />}
      </section>
      <section className={box} style={card}>
        <dl>
          <StyleRow label="스틸" value={f.stl_per_day} unit="개" rank={f.stl_rank} ranked={ranked} />
          <StyleRow label="블록" value={f.blk_per_day} unit="개" rank={f.blk_rank} ranked={ranked} />
        </dl>
        {f.rim_share != null && <SplitBar title="상대 슛을 막은 곳" unit="개" segs={[{ label: '골밑', n: z.rim }, { label: '미드', n: z.mid }, { label: '3점', n: z.three }]} />}
      </section>
    </>
  )
}

/** 그림으로 저장할 때 쓰는 NBA 사진 주소 — NBA 서버는 그림 저장을 막아 우리 서버가 대신 받아 준다 */
const stillNba = (photo: string, small = false) => photo.replace(/^.*\/(\d+)\.png$/, `/api/nba-face/$1${small ? '-s' : ''}`)
/** NBA 얼굴 — 사진이 없으면 이름 두 글자 */
function NbaFace({ x, size }: { x: RecapData['nba'][number]; size: number }) {
  const still = useContext(StillCtx), [bad, setBad] = useState(false), [ok, setOk] = useState(false)
  const url = bad || !x.photo ? null : still ? stillNba(x.photo, true) : x.photo
  return (
    <span className="relative shrink-0 inline-flex items-center justify-center overflow-hidden rounded-full font-black" aria-hidden
      style={{ width: size, height: size, background: x.color, color: '#fff', fontSize: size * 0.3, border: '2px solid var(--mm-yellow)' }}>
      {x.name.replace(/\s/g, '').slice(0, 2)}
      {/* eslint-disable-next-line @next/next/no-img-element -- NBA CDN 을 그대로 쓴다(선수 카드와 같음) */}
      {url && <img src={url} alt="" referrerPolicy="no-referrer" onLoad={() => setOk(true)} onError={() => setBad(true)} className="absolute inset-0 w-full h-full object-cover object-top" style={{ background: x.color, opacity: ok ? 1 : 0 }} />}
    </span>
  )
}
function NbaWhy({ label, items, bg }: { label: string; items: string[]; bg: string }) {
  return (
    <span className="inline-flex items-center gap-4px whitespace-nowrap">
      <span className="mr-4px">{label}</span>
      {items.map(t => <span key={t} className="rounded-sm px-1.5 py-0.5 font-black" style={{ background: bg }}>{t}</span>)}
    </span>
  )
}
/** 가장 닮은 선수 큰 카드 — 팀 색 바탕에 큰 사진 */
function NbaCard({ x, team }: { x: RecapData['nba'][number]; team: string }) {
  const still = useContext(StillCtx), [step, setStep] = useState(0), [ok, setOk] = useState(false)
  // 큰 사진이 없는 옛 선수는 작은 사진으로, 그것도 없으면 이름 두 글자
  const url = !x.photo ? null : (still ? [stillNba(x.photo)] : [x.photo.replace('/260x190/', '/1040x760/'), x.photo])[step]
  return (
    <div className="text-center" style={{ background: x.color, color: '#fff' }}>
      <div className="relative h-[210px] short:h-[186px] tiny:h-[150px] overflow-hidden">
        <span aria-hidden className="absolute inset-0 flex items-center justify-center text-7xl font-black" style={{ color: 'rgba(255,255,255,0.28)' }}>{x.name.replace(/\s/g, '').slice(0, 2)}</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- NBA CDN 을 그대로 쓴다(선수 카드와 같음) */}
        {url && <img key={url} src={url} alt="" referrerPolicy="no-referrer" onLoad={() => setOk(true)} onError={() => setStep(n => n + 1)} className="absolute inset-0 w-full h-full object-contain object-bottom" style={{ background: x.color, opacity: ok ? 1 : 0 }} />}
      </div>
      <div className="px-16px py-16px short:py-2.5" style={{ background: '#fff', color: NAVY }}>
        <p className="text-3xl short:text-[28px] font-black leading-tight">{x.name}</p>
        <p className="mt-4px text-base font-bold"><Num>{team}</Num> · <Num>{x.role}</Num></p>
        {/* 닮은 까닭 — 선수 카드와 같이 낱말 칸으로(2026-12-25 운영진) */}
        {(x.strengths.length > 0 || x.shot) && (
          <div className="mt-8px flex flex-wrap items-center justify-center gap-x-16px gap-y-4px text-xs">
            {x.strengths.length > 0 && <NbaWhy label="강점" items={x.strengths} bg="var(--mm-yellow)" />}
            {x.shot && <NbaWhy label="슛" items={[x.shot]} bg="var(--mm-panel-alt)" />}
          </div>
        )}
      </div>
    </div>
  )
}

/** 나와 닮은 NBA 선수 — 복권처럼 긁어 1위를 열면 나머지 둘도 보인다(2026-12-22 운영진). 한 번 연 사람은 다시 와도 열린 채 */
const opened = new Set<string>()
/** 다른 선수로 바꾸면 긁은 자리도 처음으로 */
export const resetScratch = () => opened.clear()
function Nba({ d }: { d: RecapData }) {
  const still = useContext(StillCtx), [open, setOpen] = useState(() => still || opened.has(d.player.id)), [fresh, setFresh] = useState(false)
  const [a, ...rest] = d.nba
  const team = (x: typeof a) => (x.legend ? `${x.team} 레전드` : x.team)
  const show = (how: 'rub' | 'button') => { if (open) return; opened.add(d.player.id); setOpen(true); setFresh(true); navigator.vibrate?.(30); track('recap_click', { what: `nba_${how}` }) }
  return (
    <>
      {fresh && <Confetti trigger="nba" />}
      <Head eyebrow="올해 기록으로 찾은" title="나와 닮은 NBA 선수" />
      {still ? <div className="overflow-hidden" style={{ borderRadius: 'var(--mm-radius-card)' }}><NbaCard x={a} team={team(a)} /></div>
        : <Scratch done={open} onDone={() => show('rub')}><NbaCard x={a} team={team(a)} /></Scratch>}
      {rest.length > 0 && (
        <ul className="grid grid-cols-2 gap-8px">
          {rest.map((x, i) => (
            <li key={x.name} className="p-8px short:p-2 min-h-[118px] short:min-h-[104px] flex flex-col items-center justify-center text-center gap-4px" style={card}>
              {open ? (
                <div className={`flex flex-col items-center gap-4px short:gap-0.5 ${fresh ? 'fx-up' : ''}`} style={{ animationDelay: `${0.5 + i * 0.15}s` }}>
                  <NbaFace x={x} size={44} />
                  <p className="text-sm font-black leading-snug">{x.name}</p>
                  <p className="text-xs leading-snug" style={sub}><Num>{team(x)}</Num><br /><Num>{x.role}</Num></p>
                </div>
              ) : <><Lock size={22} aria-hidden style={{ color: 'var(--mm-yellow)' }} /><p className="text-sm font-bold" style={sub}>{i + 2}번째로 닮은 선수</p></>}
            </li>
          ))}
        </ul>
      )}
      <div className="min-h-11 flex items-center justify-between gap-3 text-xs" style={sub}>
        {open ? <p>재미로 보는 비교 · 내 올해 {d.qualified ? '' : `${d.days}일 `}기록과 NBA 통산 기록</p>
          : <><p>절반 넘게 긁으면 공개</p><button type="button" onClick={() => show('button')} className="min-h-11 px-1 font-bold underline underline-offset-4 whitespace-nowrap cursor-pointer">바로 보기</button></>}
      </div>
    </>
  )
}

const CLUTCH: Record<RecapClutchKind, { label: string; Icon: typeof Crown }> = {
  winning: { label: '위닝', Icon: Trophy }, reversal: { label: '역전', Icon: ArrowLeftRight }, tie: { label: '동점', Icon: Equal },
  dagger: { label: '도망', Icon: ChevronsRight }, chase: { label: '추격', Icon: TrendingUp },
}
/** 전광판 — 공이 들어가면 점수가 넘어간다. 가장 짜릿했던 클러치샷 하나(2026-12-22 운영진) */
function ClutchBoard({ t }: { t: RecapData['clutch']['top'][number] }) {
  const still = useContext(StillCtx)
  const cell = 'relative flex-1 text-center tabular-nums leading-none text-[64px] tiny:text-[52px] [font-family:var(--font-bebas),sans-serif]'
  return (
    <div className="px-16px pt-16px pb-16px tiny:pt-2 tiny:pb-3" style={{ background: '#0D1629', border: '3px solid rgba(255,255,255,0.32)', borderRadius: 'var(--mm-radius-card)' }}>
      <HoopShot still={still} />
      <div className="mt-4px flex items-end">
        <div className="flex-1 text-center">
          <p className="text-xs font-bold" style={{ color: 'var(--mm-yellow)' }}>우리 팀</p>
          <p className={cell} style={{ color: 'var(--mm-yellow)' }}>
            {!still && <span aria-hidden className="fx-old absolute inset-0 opacity-0">{t.before[0]}</span>}
            <span className={`block ${still ? '' : 'fx-new'}`}>{t.after[0]}</span>
          </p>
        </div>
        <span aria-hidden className="pb-16px text-3xl font-black">:</span>
        <div className="flex-1 text-center">
          <p className="text-xs font-bold whitespace-nowrap">{t.vs}</p>
          <p className={cell}>{t.after[1]}</p>
        </div>
      </div>
      <p className="mt-8px tiny:mt-1 flex flex-wrap items-center justify-center gap-x-8px gap-y-4px text-sm">
        <span className={`px-2.5 py-0.5 font-black whitespace-nowrap ${still ? '' : 'fx-tag'}`} style={{ background: 'var(--mm-yellow)', color: NAVY, borderRadius: 999 }}>{CLUTCH[t.kind].label} {t.shot}</span>
        <span className="whitespace-nowrap tabular-nums" style={sub}>{day(t.date)} · {t.before[0]}:{t.before[1]}에서</span>
      </p>
    </div>
  )
}

/** 나의 클러치샷 — 하이라이트 「클러치」와 같은 정의(2026-12-22 운영진) */
function Clutch({ d }: { d: RecapData }) {
  const c = d.clutch
  return (
    <>
      <div>
        <Head eyebrow="승부가 갈리는 순간" title={c.n > 0
          ? <>나의 클러치샷<br /><span className="inline-flex items-center gap-16px"><span className="text-6xl short:text-5xl tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-yellow)' }}><CountUp value={c.n} />개</span>
            {rankText(c.rank) && <span className="inline-flex text-base [--rc-chip:rgba(255,255,255,0.16)] [--rc-chip-fg:#fff]"><RankChip rank={c.rank} text={`리그 ${rankText(c.rank)}`} /></span>}</span></>
          : <>내년엔 하나 넣어 봐요<br /><Hi>클러치샷</Hi></>} />
        <p className="mt-4px flex items-center gap-8px text-xs font-bold" style={sub}><Timer size={16} strokeWidth={2.4} className="shrink-0" aria-hidden /><Num>마지막 2분 · 6점 차 이내</Num></p>
      </div>
      {c.top[0] && <ClutchBoard t={c.top[0]} />}
      {c.kinds.length > 0 && (
        <ul className="flex gap-8px">
          {c.kinds.map(k => {
            const { label, Icon } = CLUTCH[k.kind]
            return (
              <li key={k.kind} className="flex-1 min-w-0 py-8px tiny:py-1.5 flex flex-col items-center gap-4px" style={card}>
                <Icon size={20} strokeWidth={2.4} style={{ color: 'var(--mm-yellow)' }} aria-hidden />
                <b className="text-lg font-black tabular-nums leading-tight">{k.n}</b>
                <span className="text-xs font-bold whitespace-nowrap">{label}</span>
              </li>
            )
          })}
        </ul>
      )}
      {c.n === 0 ? <p className="text-sm font-bold">접전의 마지막 2분을 노려 봐요</p>
        : (c.record.rate ?? 0) >= 50 && <p className="text-xs" style={sub}><Num>클러치샷을 넣은 경기 {rec(c.record)}</Num></p>}
    </>
  )
}

const TAG_STYLE: Record<string, { background: string; color: string }> = {
  '클러치': { background: '#B3261E', color: '#fff' }, '베스트샷': { background: 'var(--mm-yellow)', color: NAVY }, '숏폼': { background: NAVY, color: '#fff' },
}
/** 올해의 장면 — 전체화면으로 한 번에 이어 본다(2026-12-25 운영진). 작은 재생기는 클립이 바뀔 때마다 음악이 끊겼다 이어졌다 했다.
 *  음악은 전체화면을 여는 순간부터 닫을 때까지 한 번만 멈춘다 · 다 보면 저절로 닫힌다 */
function Clips({ d }: { d: RecapData }) {
  const [i, setI] = useState(0)
  const strip = useRef<HTMLDivElement>(null)
  const c = d.clips[i], clutch = d.clips.filter(x => x.is_clutch).length
  // 재생기는 화면 밖에서 미리 준비한다(누른 뒤 만들면 아이폰이 재생을 막는다) · 움직이는 장 안에 두면 전체화면이 그 칸에 갇혀 리캡 창에 붙인다
  const player = useRef<HighlightsPlayerHandle>(null)
  const [host, setHost] = useState<Element | null>(null)
  const [film, setFilm] = useState(0)
  useEffect(() => () => recapMusic.clip(false), [])
  const watch = (n: number, what: string) => {
    flushSync(() => setI(n))
    player.current?.openImmersive()
    track('recap_click', { what })
  }
  const onFilm = (open: boolean) => {
    recapMusic.clip(open)
    if (open) return
    setFilm(k => k + 1) // 멈춘 새 재생기로 갈아 끼운다
    setI(n => n === d.clips.length - 1 ? 0 : n)
  }
  // 지금 장면을 필름 가운데로 — 양옆 장면이 걸쳐 보인다
  useEffect(() => {
    const el = strip.current, t = el?.children[i] as HTMLElement | undefined
    if (el && t) el.scrollTo({ left: t.offsetLeft - (el.clientWidth - t.offsetWidth) / 2, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [i])
  return (
    <>
      <Head eyebrow={<span className="short:hidden">올해 내 하이라이트 {d.clipTotal}개 중</span>} title={<>올해의 장면 <Hi>{d.clips.length}개</Hi></>}
        note={<span className="tiny:hidden">{clutch > 0 && <>클러치 <Num>{clutch}개</Num> · </>}<Num>전체화면으로 재생</Num></span>} />
      <div className="w-full max-w-[440px] mx-auto @[44rem]:max-w-none grid gap-8px @[44rem]:grid-cols-[minmax(0,440px)_minmax(0,1fr)] @[44rem]:gap-24px items-start">
        <button ref={el => setHost(el?.closest('[data-recap]') ?? null)} type="button" onClick={() => watch(i, 'film_play')}
          className="relative min-w-0 w-full aspect-video overflow-hidden flex items-center justify-center cursor-pointer" style={{ borderRadius: 12, background: NAVY }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- YouTube 썸네일(외부 호스트) */}
          <img src={`https://i.ytimg.com/vi/${c.video_id}/hqdefault.jpg`} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" />
          <span aria-hidden className="absolute inset-0" style={{ background: 'rgba(13,22,41,0.42)' }} />
          <span className="relative inline-flex items-center gap-8px min-h-14 px-5 text-lg font-black whitespace-nowrap" style={{ background: 'var(--mm-yellow)', color: NAVY, borderRadius: 999 }}>
            <Play size={22} fill="currentColor" aria-hidden />
            {i > 0 ? `${i + 1}번째부터 이어보기` : d.clips.length > 1 ? `${d.clips.length}개 이어보기` : '장면 보기'}
          </span>
        </button>
        {host && createPortal(
          // z 60 — 재생기 바깥 칸(fixed)이 층을 새로 만들어, 없으면 아이폰에서 리캡 위 줄이 전체화면 위로 비쳤다
          <div data-recap-film className="relative z-[60]"><HighlightsPlayer key={film} ref={player} clips={d.clips} currentIdx={i} onIndexChange={setI} onImmersiveChange={onFilm} immersiveOnly closeOnEnd oneLine /></div>, host)}
        <div className="min-w-0 space-y-8px">
          {/* 늘 한 줄 — 이름표 수에 따라 높이가 바뀌지 않게(2026-12-22 운영진) */}
          <p className="flex h-6 items-center gap-1.5 text-sm font-bold whitespace-nowrap" aria-live="polite">
            <Num>{[c.game_day ? day(c.game_day) : null, SHOT_TYPE_LABEL[c.shot_type]].filter(Boolean).join(' · ')}</Num>
            {c.recap_tags.map(t => <span key={t} className="px-1.5 py-0.5 text-xs font-black whitespace-nowrap" style={{ ...TAG_STYLE[t], borderRadius: 6 }}>{t}</span>)}
          </p>
          {/* 폰 = 옆으로 미는 필름(끝 장면이 반쯤 걸쳐 더 있다는 게 보인다) · PC = 모두 펼침 */}
          <div ref={strip} data-no-tap data-own-swipe className="relative -mx-16px px-16px py-4px flex gap-8px overflow-x-auto overscroll-x-contain @[44rem]:mx-0 @[44rem]:px-4px @[44rem]:grid @[44rem]:grid-cols-3 @[44rem]:overflow-visible" style={{ scrollbarWidth: 'none' }}>
            {d.clips.map((x, n) => (
              <button key={x.event_id} type="button" onClick={() => watch(n, 'film_scene')} aria-pressed={n === i}
                aria-label={`${n + 1}번째 장면부터 이어보기 ${x.game_day ? day(x.game_day) : ''} ${SHOT_TYPE_LABEL[x.shot_type] ?? ''}`}
                className="relative shrink-0 w-[100px] @[44rem]:w-full aspect-video overflow-hidden cursor-pointer"
                style={{ borderRadius: 6, background: NAVY, outline: n === i ? `3px solid ${NAVY}` : 'none', outlineOffset: 1 }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- YouTube 썸네일(외부 호스트) */}
                <img src={`https://i.ytimg.com/vi/${x.video_id}/default.jpg`} alt="" loading="lazy" draggable={false} className="absolute inset-0 w-full h-full object-cover opacity-80" />
                {x.is_clutch && <span className="absolute left-0.5 top-0.5 inline-flex p-0.5" style={{ ...TAG_STYLE['클러치'], borderRadius: 4 }}><Flame size={12} aria-hidden /></span>}
                <span className="absolute right-0.5 bottom-0.5 px-4px text-xs font-black tabular-nums text-[#fff]" style={{ background: 'rgba(0,0,0,0.6)', borderRadius: 4 }}>{n + 1}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

const FAINT = 'rgba(255,255,255,0.78)', CARD_RULE = '1px solid rgba(255,255,255,0.24)'
/** 기념 카드 틀 — 남색 바탕에 금색 테 두 줄 */
function CardShell({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`p-8px break-keep ${className}`} style={{ background: NAVY, color: '#fff', borderRadius: 18 }}>
      <div className="h-full p-[3px]" style={{ border: `2px solid ${GOLD}`, borderRadius: 12 }}>
        <div className="h-full px-8px py-8px short:py-2 text-center flex flex-col" style={{ border: `1px solid ${GOLD}`, borderRadius: 7 }}>{children}</div>
      </div>
    </div>
  )
}

/** 앞면 — 누구나 같은 크기 · 같은 자리. 숙제(약점)와 팀 이름은 넣지 않는다(단톡방 · 스토리에 올리는 그림).
 *  0인 칸은 빼고 줄 폭을 다시 나눈다(줄 높이는 그대로라 카드 크기가 같다) */
function CardFront({ d, brand, onFlip }: { d: RecapData; brand: Brand; onFlip?: () => void }) {
  const t = d.totals
  const small = ([['스틸', t.stl, '개'], ['블록', t.blk, '개'], ['더블더블', d.dd.mine, '번'], ['트리플더블', d.tripleDoubles.length, '번']] as [string, number, string][]).filter(x => x[1] > 0)
  return (
    <CardShell>
      <div className="flex items-center justify-between gap-8px">
        <span className="flex items-center gap-8px text-sm font-bold whitespace-nowrap">
          {/* eslint-disable-next-line @next/next/no-img-element -- 그림으로 저장할 때 같은 그림을 다시 읽는다 */}
          {brand.logo && <img src={brand.logo} alt="" className="w-7 h-7 short:w-6 short:h-6" />}{brand.club}
        </span>
        <span className="text-[34px] short:text-[28px] leading-none tabular-nums [font-family:var(--font-bebas),sans-serif]" style={{ color: GOLD }}>{d.year}</span>
      </div>
      <div className="relative mx-auto mt-8px w-[184px] h-[184px] short:w-[150px] short:h-[150px] tiny:w-[min(112px,calc(100dvh-506px))] tiny:h-[min(112px,calc(100dvh-506px))] overflow-hidden rounded-full" style={{ background: 'var(--mm-panel)', border: `4px solid ${GOLD}` }}>
        <Face src={d.player.photo_url} name={d.player.name} className="text-6xl" color={NAVY} />
      </div>
      <p className="mt-4px text-[30px] short:text-[26px] font-black whitespace-nowrap leading-tight">{d.player.name}</p>
      <p className="text-base short:text-[15px] font-bold whitespace-nowrap" style={{ color: GOLD }}>{d.headline}</p>
      {/* 득점 · 리바운드 · 어시스트 = 금색 명판 */}
      <div className="mt-16px short:mt-2 grid grid-cols-3 py-8px short:py-1.5" style={{ background: GOLD, color: NAVY, borderRadius: 8 }}>
        {([['득점', t.pts], ['리바운드', t.reb], ['어시스트', t.ast]] as [string, number][]).map(([l, n], i) => (
          <div key={l} style={i ? { borderLeft: '1px solid rgba(27,42,74,0.3)' } : undefined}>
            <p className="text-[40px] short:text-[34px] leading-none tabular-nums whitespace-nowrap [font-family:var(--font-bebas),sans-serif]">{n.toLocaleString('en-US')}</p>
            <p className="text-xs font-black whitespace-nowrap">{l}</p>
          </div>
        ))}
      </div>
      <div className="mt-8px short:mt-1.5 h-11 short:h-10 flex items-center justify-center">
        {small.length > 0 ? small.map(([l, n, u]) => (
          <div key={l} className="flex-1">
            <p className="text-base font-black tabular-nums whitespace-nowrap leading-tight">{n.toLocaleString('en-US')}{u}</p>
            <p className="text-xs font-bold whitespace-nowrap leading-tight" style={{ color: FAINT }}>{l}</p>
          </div>
        )) : <p className="text-sm font-bold">내년엔 더 많은 기록을 함께 써요</p>}
      </div>
      <div className="mt-8px short:mt-1.5 h-11 flex items-center justify-center text-sm font-bold whitespace-nowrap" style={{ borderTop: onFlip ? undefined : CARD_RULE }}>
        {onFlip
          ? <button type="button" onClick={onFlip} className="mm-press w-full h-11 inline-flex items-center justify-center gap-1 text-xs font-bold cursor-pointer" style={{ color: GOLD }}>
              <Trophy size={14} strokeWidth={2.4} className="shrink-0" aria-hidden />클릭해서 뒷면을 확인해보세요
            </button>
          : <span>{d.year}년, 코트에서 함께한 {d.days}일</span>}
      </div>
    </CardShell>
  )
}

/** 뒷면 — 올해 모은 트로피. 상을 받은 사람에게만 있다 */
function CardBack({ d, brand, onFlip, className = '' }: { d: RecapData; brand: Brand; onFlip?: () => void; className?: string }) {
  const honors = honorsOf(d), total = honors.reduce((n, h) => n + h.when.length, 0), rows = trophyRows(honors), many = rows.length > 1
  return (
    <CardShell className={`${className} ${onFlip ? '' : 'h-[480px]'}`}>
      <p className="text-sm font-bold whitespace-nowrap" style={{ color: FAINT }}>{brand.club} · {d.year} {d.player.name}</p>
      <p className="mt-4px text-xl short:text-lg font-black whitespace-nowrap" style={{ color: GOLD }}>올해 내가 모은 트로피 {total}개</p>
      <div className="flex-1 min-h-0 py-16px short:py-2 flex flex-col justify-center gap-8px">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-8px flex-1 max-h-[190px]" style={{ gridTemplateColumns: `repeat(${r.length}, minmax(0, 1fr))` }}>
            {r.map(h => (
              <div key={h.title} className="px-8px py-8px flex flex-col items-center justify-center" style={{ borderRadius: 10, ...(h.big ? { background: GOLD, color: NAVY } : { background: 'rgba(255,255,255,0.10)' }) }}>
                <p className="flex flex-wrap justify-center gap-4px" style={h.big ? undefined : { color: GOLD }} aria-label={`트로피 ${h.when.length}개`}>
                  {h.when.map(w => <Trophy key={w} size={h.when.length > 2 ? 20 : many || r.length > 2 ? 28 : 40} strokeWidth={2} aria-hidden />)}
                </p>
                <p className="mt-8px text-base short:text-sm font-black whitespace-nowrap leading-tight">{h.title}</p>
                {/* 받은 때는 늘 한 줄 — 11px 은 운영진이 정한 예외(2026-12-22) */}
                <p className="mt-4px text-[11px] font-bold tabular-nums leading-snug whitespace-nowrap">{h.when.join(' · ')}</p>
              </div>
            ))}
          </div>
        ))}
      </div>
      {onFlip && (
        <button type="button" onClick={onFlip} className="mm-press shrink-0 w-full h-11 inline-flex items-center justify-center text-xs font-bold whitespace-nowrap cursor-pointer" style={{ color: GOLD }}>
          다시 클릭하면 앞면이 나와요
        </button>
      )}
    </CardShell>
  )
}

const Goodbye = () => (
  <p className="text-center text-sm font-black leading-relaxed"><Num>올 한 해 당신의 농구는 어땠나요?</Num><br /><Num>내년에도 꼭 건강하게 코트에서 자주 만나요!</Num></p>
)

/** 마지막 장 — 기념 카드. 트로피가 있으면 옆으로 뒤집어 뒷면을 본다(2026-12-22 운영진) */
function Finale({ d, brand }: { d: RecapData; brand: Brand }) {
  const [back, setBack] = useState(false), [touched, setTouched] = useState(false)
  const can = d.rings.length + d.awards.length > 0
  const flip = () => { setBack(b => !b); setTouched(true); if (!touched) track('recap_click', { what: 'card_flip' }) }
  const face = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' } as const
  return (
    <>
      <div className="w-full max-w-[380px] mx-auto" style={{ perspective: 1200 }}>
        {can ? (
          // 카드 어디를 눌러도 뒤집힌다 — 안쪽 단추는 자기 누르기를 스스로 처리한다
          <div className={`cursor-pointer ${touched ? '' : 'rc-nudge'}`} style={{ transformStyle: 'preserve-3d' }} onClick={e => { if (!(e.target as HTMLElement).closest('button')) flip() }}>
            <div className="rc-flip relative" style={{ transformStyle: 'preserve-3d', transform: back ? 'rotateY(180deg)' : 'rotateY(0deg)' }}>
              <div style={face} inert={back}><CardFront d={d} brand={brand} onFlip={flip} /></div>
              <div className="absolute inset-0" style={{ ...face, transform: 'rotateY(180deg)' }} inert={!back}><CardBack d={d} brand={brand} onFlip={flip} className="h-full" /></div>
            </div>
          </div>
        ) : <CardFront d={d} brand={brand} />}
      </div>
      <Goodbye />
    </>
  )
}

const GOLD = 'var(--mm-yellow)'

/** 트로피 칸을 빈칸 없이 줄로 나눈다(2026-12-22 운영진) — 줄마다 폭을 꽉 채운다. 5 = 2·3, 4 = 2·2, 7 = 2·2·3.
 *  네 번 넘게 받은 상이 있으면 트로피가 넘치지 않게 한 줄에 둘까지 */
function trophyRows<T extends { when: string[] }>(list: T[]): T[][] {
  const max = list.length === 4 || list.some(h => h.when.length > 3) ? 2 : 3
  const rows = Math.ceil(list.length / max), base = Math.floor(list.length / rows), more = list.length % rows
  const out: T[][] = []
  for (let i = 0, at = 0; i < rows; i++) { const n = base + (i >= rows - more ? 1 : 0); out.push(list.slice(at, at + n)); at += n }
  return out
}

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
