'use client'
import { draftRounds } from '@/lib/draft/rounds'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'
// 드래프트 무대(2026-12-03 운영진 · 2026-12-11 픽 자리 합침 · 2026-12-12 배경 전체 · 현수막 · 화살표)
//   추첨 쇼의 팀장·총무가 드래프트 내내 화면 맨 위에 앉아 있다.
//   지금 차례 팀장 = 조명 + 고민(턱 괴기) · 나머지 = 무릎에 손 · 픽이 들어오면 그 팀장이 가리키고 환호,
//   총무는 발표 · 드래프트가 끝나면 모두 박수. 그림은 추첨 쇼와 같은 것(draftShowArt).
//   · 배경은 잘리지 않게 그림 비율 그대로(studio-clean = 현수막을 지운 그림) — 현수막은 화면이 그려 팀장 머리 위에 단다
//     (팀 이름을 바꾸면 그대로 바뀐다 · 색 = 유니폼 색).
//   · 무대 가운데 전광판에 지금 차례 팀 · 남은 초 · 라운드/픽.
//   · 아래 책상 = 팀장 바로 앞에 그 팀이 뽑은 선수 이름표. 한 줄 = 한 라운드, 칸 사이 화살표 = 지명 순서(스네이크면 줄마다 방향이 바뀐다).
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { teamAccentOnDark, textOnBg } from '@/lib/util/contrastColor'
import { positionShortOf } from '@/lib/league/positionGroup'
import { Sprite, usePreload, pingpong, leaderArt, hasFinaleArt, StageFx, ART, TeamBanner } from './draftShowArt'

interface Team { id: string; name: string; color: string; banner_color?: string }
export interface BenchPick {
  pick_number: number
  round_number: number
  team_id: string
  player_name: string
  player_position: string | null
  player_photo_url?: string | null
}
interface Props {
  /** 지명 순서대로 */
  teams: Team[]
  /** 팀 id → 팀장 선수 id */
  leaderIds: Record<string, string | null | undefined>
  currentTeamId: string | null
  /** 가장 최근 픽 — 바뀌는 순간 그 팀장이 환호한다 */
  lastPick: { team_id: string; pick_number: number } | null
  completed: boolean
  /** 뽑은 선수 — 팀장 앞 책상에 이름표로 */
  picks?: BenchPick[]
  /** 풀 인원 — 팀마다 빈 이름표를 몇 장 깔지 */
  poolSize?: number | null
  /** 지금 라운드 · 픽 번호(전광판) */
  round?: number
  pickNo?: number
  /** 남은 초(null = 시계 아직) · 시간 초과 유예 중 */
  secondsLeft?: number | null
  inGrace?: boolean
  /** 이번 픽에 주어진 전체 초(줄어드는 막대 기준) */
  totalSeconds?: number | null
  /** 팀 id → 팀장 이름(「지금 지명」 띠) */
  leaderNames?: Record<string, string | null | undefined>
  /** 스네이크면 짝수 라운드는 거꾸로 */
  snake?: boolean
  /** 순서를 감출 때(화살표·라운드 글자 숨김) */
  hideOrder?: boolean
  /** PC(lg↑)에서 페이지가 세로로 넘치지 않게 무대 크기를 화면 높이에 맞춘다(2026-12-13 운영진) */
  fitViewport?: boolean
  /** 팀장 화면 — 우리 팀 이름표를 박스로 표시(2026-12-17 운영진) */
  myTeamId?: string | null
}

const POINT_MS = 1000
const CELEBRATE_MS = 4000
const ARROW_W = '14px'

export default function DraftCharacterBench({ teams, leaderIds, currentTeamId, lastPick, completed, picks = [], poolSize, round, pickNo, secondsLeft, inGrace, snake = true, hideOrder, totalSeconds, leaderNames, fitViewport = false, myTeamId = null }: Props) {
  // PC 한 화면 맞춤 — 페이지가 넘친 만큼 무대(그림·시계 띠)를 줄인다. 책상 높이는 폭과 거의 무관해 빼고 계산한다.
  const rootRef = useRef<HTMLDivElement>(null)
  const deskRef = useRef<HTMLDivElement>(null)
  const [fitW, setFitW] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!fitViewport) { setFitW(null); return }
    const mq = window.matchMedia('(min-width: 1024px)')
    let raf = 0
    const run = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = rootRef.current, desk = deskRef.current
        if (!el || !desk) return
        if (!mq.matches) { setFitW(null); return }
        // PC = 그리드 [무대 auto | 오른쪽 칸 ≥ 18rem](2026-12-14 운영진 — 책상은 오른쪽 칸으로 옮겼다).
        //   무대는 화면 높이에 맞춰 키우고(오른쪽 칸 22rem 은 남긴다), 남는 폭은 오른쪽 칸(안내 카드 + 지명 순서판)이 가진다.
        const gridW = el.parentElement?.clientWidth ?? el.offsetWidth
        // 큰 화면(1920)에서 오른쪽 칸이 22rem 까지 줄어 순서판 팀 이름이 꺾였다 — 오른쪽 칸은 폭의 26% 이상(2026-12-14)
        const cap = Math.max(420, gridW - Math.max(22 * 16, gridW * 0.26) - 16)
        const W = el.offsetWidth > 50 ? el.offsetWidth : Math.round(cap * 0.7)
        const H = el.offsetHeight - desk.offsetHeight
        if (H <= 0) return
        const top = el.getBoundingClientRect().top + window.scrollY
        const main = document.getElementById('mm-main')
        const padB = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0
        const mb = parseFloat(getComputedStyle(el).marginBottom) || 0
        // 무대와 본문 사이 감싼 칸들의 아래 여백도 뺀다(진행 화면 바깥 칸 lg:pb — 1280↑ 에서 11px 넘쳤다 ·
        //   참관인 응원 입력 칸 자리도 바깥 칸 아래 여백으로 잡혀 있어 같이 빠진다)
        let wrapPad = 0
        for (let p = el.parentElement; p && p !== main && p !== document.body; p = p.parentElement) wrapPad += parseFloat(getComputedStyle(p).paddingBottom) || 0
        const avail = window.innerHeight - top - padB - mb - wrapPad - 6
        const over = H - avail
        const next = Math.round(Math.max(420, Math.min(cap, W * avail / H)))
        setFitW(prev => prev != null && over <= 0 && Math.abs(prev - next) < 12 ? prev : next)
      })
    }
    run()
    const ro = new ResizeObserver(run)
    ro.observe(document.body)
    // 오른쪽 칸이 무대 높이에 붙어(absolute) 페이지 크기가 안 바뀌는 경우가 생겼다 — 무대와 그 칸도 지켜본다(2026-12-19)
    if (rootRef.current) ro.observe(rootRef.current)
    if (rootRef.current?.parentElement) ro.observe(rootRef.current.parentElement)
    // 큰 화면 글씨 키우기(html.mm-draft-big)가 켜지면 머리 줄·오른쪽 칸 크기가 바뀌는데 body 크기는 그대로라 다시 잰다(2026-12-19)
    const mo = new MutationObserver(run)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    window.addEventListener('resize', run)
    mq.addEventListener('change', run)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', run); mq.removeEventListener('change', run) }
  }, [fitViewport])
  const [now, setNow] = useState(() => Date.now())
  const startRef = useRef(Date.now())
  // 새 픽이 들어온 시각 — 처음 열었을 때의 마지막 픽은 환호하지 않는다
  const seenRef = useRef<number | null>(null)
  const [celebrate, setCelebrate] = useState<{ teamId: string; at: number } | null>(null)
  useEffect(() => {
    if (!lastPick) return
    if (seenRef.current == null) { seenRef.current = lastPick.pick_number; return }
    if (lastPick.pick_number <= seenRef.current) return
    seenRef.current = lastPick.pick_number
    setCelebrate({ teamId: lastPick.team_id, at: Date.now() })
  }, [lastPick])
  const [reduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (reduced) return
    const id = window.setInterval(() => { if (!document.hidden) setNow(Date.now()) }, 60)
    return () => window.clearInterval(id)
  }, [reduced])
  // 동작 줄이기 기기는 시계가 안 돌아 환호가 안 끝났다 — 끝날 때 한 번 시각을 새로 읽는다(2026-12-12 점검)
  useEffect(() => {
    if (!reduced || !celebrate) return
    const id = window.setTimeout(() => setNow(Date.now()), Math.max(0, CELEBRATE_MS - (Date.now() - celebrate.at)) + 50)
    return () => window.clearTimeout(id)
  }, [reduced, celebrate])
  useEffect(() => { if (reduced && celebrate) setNow(Date.now()) }, [reduced, celebrate])
  // 드래프트가 끝난 순간(2026-12-17 운영진 「끝 장면 단체 환호」) — 화면을 연 뒤 끝났으면 그때부터 일어나 트로피를 드는 동작을 처음부터,
  // 처음 열었을 때 이미 끝나 있었으면 트로피를 든 채 바로(0 = 오래전)
  const [doneAt, setDoneAt] = useState<number | null>(() => (completed ? 0 : null))
  useEffect(() => { if (completed && doneAt == null) setDoneAt(Date.now()); if (!completed && doneAt != null) setDoneAt(null) }, [completed, doneAt])
  const t = now - startRef.current
  const ct = celebrate ? now - celebrate.at : Infinity
  const celebrating = ct < CELEBRATE_MS

  usePreload(['host-idle', 'host-talk', 'host-announce', 'host-clap',
    ...teams.flatMap((tm, i) => ['think', 'fold', 'nervous', 'point', 'cheer', 'clap', 'finale'].map(m => leaderArt(leaderIds[tm.id], i, m)))])

  const hostSrc = completed ? 'host-clap' : celebrating ? 'host-announce' : currentTeamId ? 'host-talk' : 'host-idle'
  const hostPick = (n: number) => {
    if (celebrating && !completed) { const i = Math.floor(ct / 60); return i < n ? i : pingpong(i - n, Math.floor(n * 0.6), n - 1) }
    return pingpong(Math.floor(t / (hostSrc === 'host-talk' ? 110 : 70)), 0, n - 1)
  }

  // 팀마다 뽑은 선수(픽 순서) · 팀당 이름표 수 = 예상 라운드 수
  const byTeam: Record<string, BenchPick[]> = {}
  for (const p of picks) (byTeam[p.team_id] ||= []).push(p)
  for (const k of Object.keys(byTeam)) byTeam[k].sort((a, b) => a.pick_number - b.pick_number)
  // 자리 줄 = 풀 ÷ 팀 내림(draftRounds) — 남은 한 명은 직전 픽과 함께 붙고 그 줄은 이름표만(빈 칸·「6R」 없음, 2026-12-13)
  const baseRounds = draftRounds(poolSize ?? picks.length, teams.length)
  const curTeam = teams.find(tm => tm.id === currentTeamId) ?? null
  const curRow = curTeam ? (byTeam[curTeam.id]?.length ?? 0) : -1
  // 팀 수보다 적게 남은 마지막 라운드(16명 · 3팀의 6R)도 팀장이 직접 뽑는다(2026-12-17 — 자동 붙임 폐지) — 그 줄은 지명 중·뽑힌 칸만 그린다
  const rounds = Math.max(baseRounds, ...Object.values(byTeam).map(l => l.length), !completed && curRow >= 0 ? curRow + 1 : 0)

  // 팀 칸 사이에 화살표 칸(좁게) · 맨 끝 = 총무 칸 — 무대와 책상이 같은 격자라 팀장 아래로 이름표 줄이 맞는다
  const cols = [...teams.flatMap((_, i) => i === 0 ? ['minmax(0, 1fr)'] : [ARROW_W, 'minmax(0, 1fr)']), 'minmax(0, 0.7fr)'].join(' ')

  // 「지금 지명」 띠(2026-12-12 운영진 — 다 같이 보는 화면에서 누가 고르는지 · 남은 시간이 작았다)
  const showClock = !completed && !!curTeam && !celebrating
  const focus = showClock
  const urgent = secondsLeft != null && !inGrace && secondsLeft <= 10
  const frac = secondsLeft != null && totalSeconds ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : inGrace ? 0 : 1
  const leaderName = curTeam ? leaderNames?.[curTeam.id] ?? null : null

  return (
    <div ref={rootRef} className={`mb-3 sm:mb-4 mx-auto w-full overflow-hidden rounded-[var(--mm-radius-ctl)] bg-[#05060a] ${fitViewport ? 'max-w-[46rem] lg:max-w-none lg:self-start lg:mb-0' : 'max-w-[46rem] lg:max-w-none'}`}
      style={fitW != null ? { width: fitW, maxWidth: 'none' } : undefined} aria-label="드래프트 무대">
      {showClock && curTeam && (
        <div className={`relative px-3 sm:px-5 pt-2.5 pb-3 ${urgent || inGrace ? 'bg-[#3a0d0d]' : 'bg-[#0b1220]'}`} style={{ containerType: 'inline-size' }}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-black text-[#ffd23f] whitespace-nowrap" style={{ fontSize: 'clamp(12px, 2.6cqw, 22px)' }}>
                지금 지명{round != null && pickNo != null ? ` · ${round}R ${pickNo}픽` : ''}
              </p>
              <p className="font-black leading-tight break-keep" style={{ fontSize: 'clamp(22px, 7cqw, 64px)', color: teamAccentOnDark(curTeam.color), fontFamily: DRAFT_TEAM_FONT, fontWeight: 400 }}>
                <span className="whitespace-nowrap">{curTeam.name}</span>
              </p>
              {leaderName && (
                <p className="font-bold text-[#e5e7eb] whitespace-nowrap" style={{ fontSize: 'clamp(12px, 3cqw, 26px)' }}>팀장 {leaderName}</p>
              )}
            </div>
            <div className="shrink-0 text-right">
              <p className={`font-black tabular-nums leading-none whitespace-nowrap ${inGrace || urgent ? 'text-[#ff6b6b]' : 'text-[#ffd23f]'} ${urgent && secondsLeft != null && secondsLeft <= 5 ? 'motion-safe:animate-pulse' : ''}`}
                style={{ fontSize: inGrace ? 'clamp(22px, 7cqw, 64px)' : 'clamp(44px, 15cqw, 140px)' }}>
                {inGrace ? '시간 끝' : secondsLeft != null ? secondsLeft : '준비'}
                {!inGrace && secondsLeft != null && <span style={{ fontSize: '0.35em' }}>초</span>}
              </p>
            </div>
          </div>
          {/* 줄어드는 시간 막대 */}
          <div className="mt-2 h-2.5 sm:h-3.5 rounded-full bg-[#1f2a44] overflow-hidden" aria-hidden>
            <div className={`h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none ${inGrace || urgent ? 'bg-[#ff6b6b]' : 'bg-[#ffd23f]'}`} style={{ width: `${frac * 100}%` }} />
          </div>
        </div>
      )}
      {/* 무대 — 그림 비율 그대로(잘리지 않게) */}
      <div data-cheer-stage="bench" className="relative w-full" style={{ aspectRatio: '1000 / 576', containerType: 'inline-size' }}>
        {/* 클로즈업 때 배경·전광판을 같이 살짝 당긴다(전광판이 그림 화면 자리에서 어긋나지 않게 한 겹으로) */}
        <div className="absolute inset-0 transition-transform duration-700 ease-out motion-reduce:transition-none"
          style={{ transform: focus ? 'scale(1.1)' : 'none', transformOrigin: '50% 60%' }}>
        <div aria-hidden className="absolute inset-0"
            style={{ backgroundImage: `url(${ART}/studio-clean.png)`, backgroundSize: '100% 100%', filter: 'brightness(.8)' }} />
          {/* 무대 배경 움직임(2026-12-17 운영진) — 가운데 768칸 그림 자리(1000칸 그림의 왼쪽 116칸부터) */}
          <div aria-hidden className="absolute inset-y-0 pointer-events-none" style={{ left: '11.6%', width: '76.8%', filter: 'brightness(.8)' }}><StageFx /></div>
          {/* 전광판 — 그림의 흰 화면 자리(1000×576 기준 x 235~478 · y 190~358) */}
          {(curTeam || completed) && (
            <div className="absolute flex flex-col items-center justify-center text-center rounded-[2px] bg-[#0b1220] border-2 border-[#1f2a44] leading-none"
              style={{ left: '23.5%', top: '33%', width: '24.3%', height: '29%', containerType: 'inline-size' }}>
              {completed ? (
                <p className="font-black text-[#ffd23f] whitespace-nowrap" style={{ fontSize: 'max(12px, 13cqw)' }}>드래프트 끝</p>
              ) : curTeam && (
                <>
                  <p className="font-black whitespace-nowrap" style={{ fontSize: 'max(12px, 11cqw)', color: teamAccentOnDark(curTeam.color), fontFamily: DRAFT_TEAM_FONT, fontWeight: 400 }}>{curTeam.name}</p>
                  <p className="font-black tabular-nums whitespace-nowrap text-[#ffd23f] my-[3%]" style={{ fontSize: 'max(18px, 28cqw)' }}>
                    {inGrace ? '시간 끝' : secondsLeft != null ? `${secondsLeft}` : '—'}
                  </p>
                  {round != null && pickNo != null && (
                    <p className="font-bold whitespace-nowrap text-[#d1d5db]" style={{ fontSize: 'max(12px, 9cqw)' }}>{round}R · {pickNo}픽</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        {/* 지명 고민 중 = 그 팀장만 크게 클로즈업(2026-12-13 운영진) — 다른 팀장·총무·현수막은 숨긴다.
            지명이 들어오면(환호) 다시 무대 전체로 돌아간다. */}
        {focus && curTeam && (
          <div key={curTeam.id} className="db-zoom absolute inset-0 pointer-events-none">
            {/* 현수막·조명·「고민 중」 라벨은 뺐다(2026-12-13 운영진 — 팀 이름이 셋이나 보였다) */}
            <div className="absolute bottom-0 h-[80%] aspect-square -translate-x-1/2" style={{ left: '72%' }}>
              <Sprite src={leaderArt(leaderIds[curTeam.id], Math.max(0, teams.findIndex(x => x.id === curTeam.id)), 'think')}
                pick={n => pingpong(Math.floor(t / 85), 0, n - 1)} />
            </div>
          </div>
        )}
        {/* 팀장 · 현수막 · 총무 */}
        <div className={`absolute inset-0 grid ${focus ? 'invisible' : ''}`} style={{ gridTemplateColumns: cols }}>
          {teams.map((tm, i) => {
            const onClock = !completed && tm.id === currentTeamId && !celebrating
            const mine = celebrating && celebrate?.teamId === tm.id
            const pace = [1, 1.18, 0.86][i % 3]
            // 끝나면 팀장 모두 일어나 트로피를 머리 위로(2026-12-17 운영진) · 그림 없는 팀장은 지명 때 그 환호 동작을 계속(2026-12-15)
            const finale = completed && hasFinaleArt(leaderIds[tm.id])
            const mood = finale ? 'finale' : completed ? 'cheer'
              : mine ? (ct < POINT_MS ? 'point' : 'cheer')
              : onClock ? 'think'
              : 'nervous'  // 대기 = 무릎에 손 얹고 가만히(2026-12-04 운영진)
            const pick = (n: number) => {
              if (mood === 'point') return ct / POINT_MS * n
              // 일어나기 → 번쩍 트로피 → 머리 위로(0~16칸, 칸당 0.11초) · 그 뒤 트로피를 든 채 들썩(12~16칸 오가기)
              if (finale) {
                const k = Math.floor(((doneAt ? now - doneAt : 1e9) - i * 250) / 110)
                return k < 0 ? 0 : k < n ? k : pingpong(Math.floor((k - n) * 110 / (150 * pace)), Math.min(12, n - 1), n - 1)
              }
              if (completed) return pingpong(Math.floor((t + i * 420) / (70 * pace)), Math.floor(n / 2), n - 1)
              if (mood === 'cheer') { const k = Math.floor((ct - POINT_MS) / 60); return k < n ? k : pingpong(k - n, Math.floor(n / 2), n - 1) }
              if (!onClock) return 0
              return pingpong(Math.floor((t + i * 900) / (75 * pace)), 0, n - 1)
            }
            return (
              <Fragment key={tm.id}>
                {i > 0 && <div aria-hidden />}
                <div className="relative h-full min-w-0">
                  <div className="absolute left-1/2 -translate-x-1/2 top-0 w-[86%] h-[21%]">
                    <TeamBanner name={tm.name} color={tm.banner_color ?? tm.color} />
                  </div>
                  {(onClock || mine) && (
                    // 추첨 무대와 같은 픽셀 조명 그림(PixelLab) — 캐릭터 뒤에 깔린다
                    // eslint-disable-next-line @next/next/no-img-element
                    <img aria-hidden src={`${ART}/spotlight.png`} alt=""
                      className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[2%] h-[78%] w-auto max-w-none"
                      style={{ imageRendering: 'pixelated', opacity: 0.6 }} />
                  )}
                  {/* 지금 차례 팀장 발밑 「지명 중」(머리 위는 전광판과 겹쳤다) · 나머지 팀장은 흐리게(2026-12-12 운영진) */}
                  {onClock && (
                    <span className="absolute left-1/2 -translate-x-1/2 bottom-[1%] z-30 px-2 py-0.5 rounded-md bg-[#ffd23f] text-[#111] font-black whitespace-nowrap motion-safe:animate-bounce"
                      style={{ fontSize: 'clamp(12px, 2.4cqw, 22px)' }}>지명 중</span>
                  )}
                  {/* 앉은 팀장 = 서 있는 총무의 4분의 3 높이(2026-12-12 점검 — 같은 크기라 팀장이 커 보였다) */}
                  <div className="absolute left-1/2 -translate-x-1/2 bottom-[3%] h-[34%] aspect-square transition-opacity duration-300"
                    style={{ opacity: !completed && currentTeamId && !onClock && !mine ? 0.45 : 1 }}>
                    <Sprite src={leaderArt(leaderIds[tm.id], i, mood)} pick={pick} />
                  </div>
                </div>
              </Fragment>
            )
          })}
          <div className="relative h-full min-w-0">
            <div className="absolute right-0 bottom-[3%] h-[44%] aspect-square">
              <Sprite src={hostSrc} pick={hostPick} />
            </div>
          </div>
        </div>
      </div>

      {/* 책상 — 한 줄 = 한 라운드 · 팀장 바로 앞에 그 팀이 뽑은 선수 이름표 · 칸 사이 화살표 = 지명 순서 */}
      <div ref={deskRef} className={`relative ${fitViewport ? 'lg:hidden' : ''} border-t-4 border-[#7a4a22] bg-[#2a1a0e] px-1 sm:px-2 py-2 sm:py-3`}>
        <div className="grid gap-y-1.5 items-stretch" style={{ gridTemplateColumns: cols }}>
          {Array.from({ length: rounds }).map((_, r) => {
            const reverse = snake && r % 2 === 1
            const extra = r >= baseRounds
            const rowLive = !completed && r === curRow
            const showRow = !extra || rowLive || teams.some(t => (byTeam[t.id] ?? [])[r])
            return (
              <Fragment key={r}>
                {teams.map((tm, i) => {
                  const p = (byTeam[tm.id] ?? [])[r]
                  const next = !completed && tm.id === currentTeamId && r === curRow
                  const isNew = !!p && celebrating && celebrate?.teamId === tm.id && r === (byTeam[tm.id]?.length ?? 0) - 1
                  return (
                    <Fragment key={tm.id}>
                      {i > 0 && (
                        <div aria-hidden className={`flex items-center justify-center ${rowLive ? 'text-[#ffd23f]' : 'text-[#8a6a4a]'}`}>
                          {!hideOrder && showRow && (reverse ? <ChevronLeft size={14} strokeWidth={3} /> : <ChevronRight size={14} strokeWidth={3} />)}
                        </div>
                      )}
                      {p ? (
                        <div className={`db-card flex items-center gap-1.5 min-w-0 min-h-11 rounded-md px-1.5 py-1 sm:px-2 ${fitViewport ? 'lg:min-h-0 lg:py-0.5' : ''} ${isNew ? 'ring-2 ring-[#ffd23f]' : ''} ${tm.id === myTeamId ? 'outline outline-2 outline-[#4ade80] outline-offset-1 mm-mine-glow' : ''}`}
                          style={tagStyle(tm.banner_color ?? tm.color)}>
                          {p.player_photo_url
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={p.player_photo_url} alt="" loading="lazy" className={`hidden min-[400px]:block ${fitViewport ? 'lg:hidden' : ''} w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 bg-[#d9cbb0]`} />
                            : <span aria-hidden className={`hidden min-[400px]:flex ${fitViewport ? 'lg:hidden' : ''} w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0 bg-[#d9cbb0] items-center justify-center text-xs font-black`}>{p.player_name.slice(0, 1)}</span>}
                          <span className={`min-w-0 flex-1 leading-tight ${fitViewport ? 'lg:flex lg:items-baseline lg:gap-1.5' : ''}`}>
                            <span className={`block text-xs sm:text-sm font-black ${fitViewport ? 'lg:whitespace-nowrap' : ''} break-keep`}>{p.player_name}</span>
                            <span className="block text-[12px] font-bold whitespace-nowrap opacity-75">{positionShortOf(p.player_position) || '—'}</span>
                          </span>
                        </div>
                      ) : extra && !next ? <div aria-hidden /> : (
                        <div className={`flex items-center justify-center min-h-11 ${fitViewport ? 'lg:min-h-7' : ''} rounded-md border border-dashed text-[12px] font-bold whitespace-nowrap ${next ? 'border-[#ffd23f] text-[#ffd23f] motion-safe:animate-pulse' : 'border-[#7a5a3a] text-[#a3866a]'}`}>
                          {next ? '지명 중' : ''}
                        </div>
                      )}
                    </Fragment>
                  )
                })}
                {/* 줄 끝 = 라운드(옆 화살표는 2026-12-13 운영진 「헷갈린다」로 뺐다) */}
                <div className={`flex items-center justify-center gap-0.5 text-[12px] font-black whitespace-nowrap ${rowLive ? 'text-[#ffd23f]' : 'text-[#a3866a]'}`}>
                  {!hideOrder && showRow && `${r + 1}R`}
                </div>
              </Fragment>
            )
          })}
        </div>
      </div>
      <style jsx>{`
        .db-card { animation: db-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .db-zoom { animation: db-zoom 700ms ease-out both; transform-origin: 72% 100%; }
        @keyframes db-zoom { from { opacity: 0; transform: scale(.8); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .db-zoom { animation: none; } }
        @keyframes db-in { from { opacity: 0; transform: translateY(-10px) scale(.96); } to { opacity: 1; transform: none; } }
        /* 우리 팀 칸 = 나타나기 + 연두 테 은은한 깜빡임 함께(2026-12-18 운영진 — 한 칸에 animation 이 둘이라 한쪽이 덮였다) */
        .db-card.mm-mine-glow { animation: db-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both, db-mine 2.4s ease-in-out 320ms infinite; }
        @keyframes db-mine { 0%, 100% { outline-color: #4ade80; } 50% { outline-color: rgba(74, 222, 128, 0.3); } }
        @media (prefers-reduced-motion: reduce) { .db-card, .db-card.mm-mine-glow { animation: none; } }
      `}</style>
    </div>
  )
}

/** 책상 이름표 = 그 팀 유니폼 색 바탕 + 대비 글자(2026-12-12 운영진) · 밝은 바탕은 가는 남색 테 */
function tagStyle(color: string | null | undefined): React.CSSProperties {
  const bg = color || '#f6ecd8'
  const fg = textOnBg(bg)
  return { background: bg, color: fg, boxShadow: fg !== '#ffffff' ? 'inset 0 0 0 1px #1d2738' : 'inset 0 0 0 1px #f6ecd833' }
}
