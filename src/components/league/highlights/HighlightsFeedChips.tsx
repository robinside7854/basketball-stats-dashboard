'use client'
// 하이라이트 피드 필터 칩 (리뉴얼 4단계, 2026-10-12).
//
// 종전엔 하이라이트가 탭 4개(경기별 · 명경기 · 커리어 마일스톤 · 베스트샷)로 갈려 있었고, 선수별 화면은
// 경기별 탭 안쪽에 따로 있었다. 지금은 한 피드에 칩 한 줄 — 상태는 전부 URL 쿼리에 둔다(링크·뒤로가기).
//
//   ?date=YYYY-MM-DD   그날 클립          ?player=<id>   그 선수 클립
//   ?f=best            베스트샷(핀)        ?f=classics    명경기        ?f=milestones   커리어 마일스톤
//
// 조합 규칙 — 의미가 있는 것만 남긴다
//   · 날짜 + 선수        → 그날 그 선수 클립
//   · 베스트샷 + 선수    → 그 선수의 핀
//   · 명경기·마일스톤은 단독 (날짜·선수를 고르면 클립 보기로 돌아간다)
// 칩을 바꾸면 재생 위치(clip·type 등 안쪽 필터)는 버린다 — 다른 목록의 번호라 엉뚱한 클립을 가리킨다.
//
// 바로가기 칩 (2026-10-15)
//   · 「내 클립」 — 로그인 회원만. ?player=<내 선수 id> 와 같다(새 쿼리를 만들지 않는다 — 링크 공유 시
//     받는 사람에게도 그 선수 클립으로 열려야 한다). 내 id 는 브라우저의 로그인 상태에서 푼다.
//   · 최근 날짜 3개 — 날짜 시트를 열지 않고 한 번에. 나머지 날짜는 그대로 「날짜 ▾」 시트에 있다.
import { useEffect, useMemo, useState } from 'react'
import { track } from '@vercel/analytics'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { ChevronDown, Pin, Search, Star, Trophy, X, RotateCw } from 'lucide-react'
import { Avatar, Chip, Sheet } from '@/components/league/ui'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { formatFeedDate } from './feedFormat'
import { useOptionalCurrentUser } from '@/contexts/LeagueAuthContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'

/** 선수 고르기 = 얼굴 칸 격자(2026-12-15 운영진 「세로로 길어지지 않게」) — 폰 4칸 · 태블릿 6칸 · PC 넓은 창 8칸 */
const GRID = 'grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-4px'

/** '2026-12-05' → '12.5' — 「보기」 판의 좁은 칸용 */
const shortDate = (iso: string) => `${Number(iso.slice(5, 7))}.${Number(iso.slice(8, 10))}`

export type FeedKind = 'all' | 'best' | 'classics' | 'shortform'   // 'milestones' 는 2026-11-02 뺐다(R6) · 'shortform' = 운영진 숏폼 모음(2026-12-05)

export type FeedDay = { date: string; clips: number }
export type FeedPlayerLabel = { id: string; name: string; number: number | null; photo_url: string | null }

interface Props {
  leagueId: string
  days: FeedDay[]
  /** 서버가 이미 아는 선수(현재 player 파라미터) — 칩 이름을 바로 그린다 */
  knownPlayer: FeedPlayerLabel | null
  /** 날짜를 골랐을 때 — 그날 장면이 있는 선수 id(선수 고르기를 이것으로 줄인다). null = 거르지 않음 */
  datePlayerIds?: string[] | null
  /** 선수를 골랐을 때 — 그 선수 장면이 있는 날짜(날짜 고르기를 이것으로 줄인다). null = 거르지 않음 */
  playerDates?: string[] | null
}

type ApiPlayer = { id: string; name: string; number?: number | string | null; photo_url?: string | null; is_active?: boolean; is_guest?: boolean }

function toNum(v: number | string | null | undefined): number | null {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase()

export default function HighlightsFeedChips({ leagueId, days: allDays, knownPlayer, datePlayerIds = null, playerDates = null }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const fRaw = sp.get('f')
  const kind: FeedKind = fRaw === 'best' || fRaw === 'classics' || fRaw === 'shortform' ? fRaw : 'all'
  const { isEditMode } = useLeagueEditMode()
  const date = sp.get('date')
  const playerId = sp.get('player')
  const dateLimited = !!playerId && !!playerDates && kind === 'all'
  const days = dateLimited ? allDays.filter(d => playerDates!.includes(d.date) || d.date === date) : allDays
  const playerLimited = !!date && !!datePlayerIds && kind === 'all'

  const [dateOpen, setDateOpen] = useState(false)
  const [playerOpen, setPlayerOpen] = useState(false)
  const [players, setPlayers] = useState<FeedPlayerLabel[] | null>(null)
  // 목록을 못 받았을 때 — 빈 목록([])으로 두면 「맞는 선수가 없어요」로 읽혀 고장이 안 보인다
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState('')
  // 내 선수 id — 리그 로그인(회원)일 때만. 게이트 화면 등 프로바이더 밖이면 null(칩을 안 그린다)
  const myId = useOptionalCurrentUser()?.user?.player_id ?? null
  // 리뉴얼 R4 (2026-10-31): 칩 10 → 5. 최근 날짜 바로가기 칩 3개는 「날짜 ▾」 시트 안으로,
  //   베스트샷·명경기·마일스톤은 「더 보기 ▾」 시트 하나로 묶었다. 되돌리기: docs/renewal-rollback.md (R4).
  const SPECIAL: { key: FeedKind; label: string; Icon: typeof Pin }[] = [
    { key: 'best', label: '베스트샷', Icon: Pin },
    { key: 'classics', label: '명경기', Icon: Trophy },
  ]
  // 내 클립 = 선수가 나인 보기(날짜와 함께 골라도 켜진 채) — 그때 「선수」 칸은 비워 둔다
  const isMine = !!myId && playerId === myId && kind === 'all'
  const dateOn = !!date && kind === 'all'
  const playerOn = !!playerId && !isMine && (kind === 'all' || kind === 'best')

  // 선수 목록 — 시트를 열 때, 또는 칩 이름을 서버가 모를 때(안쪽 필터에서 선수를 바꾼 경우)만 받는다
  const needPlayers = playerOpen || (!!playerId && knownPlayer?.id !== playerId)
  useEffect(() => {
    if (!needPlayers || players || loadError) return
    let cancelled = false
    fetch(`/api/leagues/${leagueId}/players`)
      .then(r => {
        if (!r.ok) throw new Error(`players ${r.status}`)
        return r.json()
      })
      .then((d: ApiPlayer[]) => {
        if (cancelled) return
        setPlayers(
          (Array.isArray(d) ? d : [])
            .filter(p => p.is_active !== false && p.is_guest !== true && !p.name.includes('게스트'))
            .map(p => ({ id: p.id, name: p.name, number: toNum(p.number), photo_url: p.photo_url ?? null }))
            .sort((a, b) => ((a.number ?? 999) - (b.number ?? 999)) || a.name.localeCompare(b.name, 'ko')),
        )
      })
      .catch(() => { if (!cancelled) setLoadError(true) })
    return () => { cancelled = true }
  }, [needPlayers, players, loadError, leagueId])

  const currentPlayer: FeedPlayerLabel | null = useMemo(() => {
    if (!playerId) return null
    if (knownPlayer?.id === playerId) return knownPlayer
    return players?.find(p => p.id === playerId) ?? null
  }, [playerId, knownPlayer, players])

  const filteredPlayers = useMemo(() => {
    const q = norm(query)
    if (!players) return []
    const base = playerLimited ? players.filter(p => datePlayerIds!.includes(p.id) || p.id === playerId) : players
    if (!q) return base
    return base.filter(p => norm(p.name).includes(q) || (p.number != null && String(p.number).startsWith(q)))
  }, [players, query, playerLimited, datePlayerIds, playerId])

  function go(next: { f?: FeedKind; date?: string | null; player?: string | null }) {
    // 어느 칩이 눌리는지 측정(2026-12-05 「핵심만」 1단계 — 2주 뒤 숫자로 칩을 정리한다). 선수·날짜 값은 싣지 않는다
    try {
      const what = next.f && next.f !== 'all' ? next.f
        : next.player && next.player === myId ? 'mine'
        : next.player ? 'player' : next.date ? 'date' : 'all'
      track('highlight_chip', { what })
    } catch { /* ignore */ }
    const p = new URLSearchParams()
    const f = next.f ?? kind
    if (f !== 'all') p.set('f', f)
    const d = next.date === undefined ? date : next.date
    const pl = next.player === undefined ? playerId : next.player
    if (d && (f === 'all')) p.set('date', d)
    if (pl && (f === 'all' || f === 'best')) p.set('player', pl)
    const qs = p.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const isAll = kind === 'all' && !date && !playerId
  const cellCls = 'mm-press min-h-11 px-1 inline-flex items-center justify-center gap-0.5 text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)]'
  const cellStyle = (on: boolean): React.CSSProperties => on
    ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }
    : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)' }

  return (
    <>
      {/* 상단 두 줄(2026-12-06 운영진 「버튼이 많아 뭘 눌러야 할지 모르겠다」)
          ① 「보기」 = 붙은 판 한 줄 — 전체 · 내 클립 · 날짜 ▾ · 선수 ▾ (무엇을 볼지 거르는 것)
          ② 「모아 보기」 = 작은 둥근 단추 — 베스트샷 · 명경기 (+ 운영진 숏폼 모음). 따로 모아 둔 목록이라 모양을 다르게 */}
      <div className="space-y-8px">
        <div role="toolbar" aria-label="하이라이트 보기"
          className={`grid ${myId ? 'grid-cols-4' : 'grid-cols-3'} gap-px overflow-hidden`}
          style={{ background: 'var(--mm-rule)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
          <button type="button" aria-pressed={isAll} onClick={() => go({ f: 'all', date: null, player: null })}
            className={cellCls} style={cellStyle(isAll)}>전체</button>
          {myId && (
            <button type="button" aria-pressed={isMine}
              onClick={() => go(isMine ? { f: 'all', player: null } : { f: 'all', player: myId })}
              className={cellCls} style={cellStyle(isMine)}>내 클립</button>
          )}
          <button type="button" aria-pressed={dateOn} onClick={() => setDateOpen(true)}
            aria-label={dateOn ? `날짜 ${formatFeedDate(date!)} — 바꾸기` : '날짜 고르기'}
            className={cellCls} style={cellStyle(dateOn)}>
            <span className="whitespace-nowrap">{dateOn ? shortDate(date!) : '날짜'}</span>
            <ChevronDown size={14} aria-hidden className="shrink-0" />
          </button>
          <button type="button" aria-pressed={playerOn} onClick={() => setPlayerOpen(true)}
            aria-label={playerOn && currentPlayer ? `선수 ${currentPlayer.name} — 바꾸기` : '선수 고르기'}
            className={cellCls} style={cellStyle(playerOn)}>
            <span className="whitespace-nowrap">{playerOn ? (currentPlayer?.name ?? '선수') : '선수'}</span>
            <ChevronDown size={14} aria-hidden className="shrink-0" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-8px gap-y-4px" role="toolbar" aria-label="모아 보기">
          <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>모아 보기</span>
          {/* 다시 누르면 해제 */}
          {SPECIAL.map(({ key, label, Icon }) => (
            <Chip key={key} as="button" size="xs" icon={Icon} selected={kind === key} className="!rounded-full"
              onClick={() => go({ f: kind === key ? 'all' : key, date: null, ...(key === 'best' ? {} : { player: null }) })}
              ariaLabel={kind === key ? `${label} — 해제` : label}>
              {label}
            </Chip>
          ))}
          {/* 숏폼 모음 — 릴스 제작용(운영진이 「숏폼에 담기」로 모은 장면). 운영진에게만 · 「회원 화면으로 보기」에서도 숨는다 */}
          {isEditMode && (
            <Chip as="button" size="xs" icon={Star} selected={kind === 'shortform'} className="!rounded-full"
              onClick={() => go({ f: kind === 'shortform' ? 'all' : 'shortform', date: null, player: null })}
              ariaLabel={kind === 'shortform' ? '숏폼 모음 — 해제' : '숏폼 모음 (운영진)'}>
              숏폼 모음
            </Chip>
          )}
        </div>
      </div>

      {/* 날짜 — 클립이 있는 날만. 고르면 클립 보기로(베스트샷·명경기·마일스톤에서 빠져나온다) */}
      <Sheet open={dateOpen} onClose={() => setDateOpen(false)} title="날짜 고르기" width="sm">
        {days.length === 0 ? (
          <p className="text-sm pb-16px" style={{ color: 'var(--mm-muted)' }}>아직 클립이 있는 날이 없어요.</p>
        ) : (
          <ul className="pb-8px -mx-1">
            {dateLimited && (
              <li className="px-8px pb-8px text-xs font-semibold break-keep" style={{ color: 'var(--mm-muted)' }}>
                {currentPlayer?.name ?? '고른 선수'} 장면이 있는 날만 보여요.
              </li>
            )}
            {date && (
              <li>
                <button
                  type="button"
                  onClick={() => { setDateOpen(false); go({ f: 'all', date: null }) }}
                  className="mm-press w-full flex items-center gap-2 min-h-11 px-2 text-sm font-bold cursor-pointer rounded-[var(--mm-radius-ctl)] hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={{ color: 'var(--mm-muted)' }}
                >
                  <X size={16} aria-hidden /> 날짜 해제
                </button>
              </li>
            )}
            <li>
              <DateDrill key={`${dateOpen}-${date}`} days={days} date={kind === 'all' ? date : null}
                onPick={d => { setDateOpen(false); go({ f: 'all', date: d }) }} />
            </li>
          </ul>
        )}
      </Sheet>

      {/* 선수 — 얼굴로 찾는다(이름 검색 + 사진). 고르면 그 선수 클립(베스트샷이면 그 선수의 핀) */}
      <Sheet open={playerOpen} onClose={() => setPlayerOpen(false)} title="선수 고르기" width="wide">
        <div className="pb-8px space-y-8px">
          <label className="relative block">
            <span className="sr-only">이름·등번호 검색</span>
            <Search size={16} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--mm-muted)' }} />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="이름 또는 등번호"
              className="w-full min-h-11 pl-9 pr-3 text-base rounded outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
              style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)' }}
            />
          </label>
          {playerLimited && (
            <p className="px-8px text-xs font-semibold break-keep" style={{ color: 'var(--mm-muted)' }}>
              {formatFeedDate(date!)}에 장면이 있는 선수만 보여요.
            </p>
          )}
          {playerId && (
            <button
              type="button"
              onClick={() => { setPlayerOpen(false); go({ player: null }) }}
              className="mm-press w-full flex items-center gap-2 min-h-11 px-2 text-sm font-bold cursor-pointer rounded-[var(--mm-radius-ctl)] hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
              style={{ color: 'var(--mm-muted)' }}
            >
              <X size={16} aria-hidden /> 선수 해제
            </button>
          )}
          {loadError ? (
            <div role="alert" className="flex flex-col items-center gap-16px py-24px text-center">
              <p className="text-sm font-semibold" style={{ color: 'var(--mm-ink-soft)' }}>선수 목록을 불러오지 못했어요</p>
              <button
                type="button"
                onClick={() => setLoadError(false)}
                className="mm-press inline-flex items-center gap-1.5 min-h-11 px-4 text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
              >
                <RotateCw size={14} aria-hidden /> 다시 시도
              </button>
            </div>
          ) : players == null ? (
            <ul className={GRID} aria-busy="true" aria-label="선수 목록 불러오는 중">
              {Array.from({ length: 12 }, (_, i) => (
                <li key={i} className="flex flex-col items-center gap-8px py-8px" aria-hidden>
                  <span className="mm-shimmer rounded-full w-12 h-12 lg:w-14 lg:h-14" />
                  <span className="mm-shimmer h-3 w-10 rounded-full" />
                </li>
              ))}
            </ul>
          ) : filteredPlayers.length === 0 ? (
            <p className="text-sm py-16px text-center" style={{ color: 'var(--mm-muted)' }}>맞는 선수가 없어요</p>
          ) : (
            <ul className={GRID}>
              {filteredPlayers.map(p => {
                const active = p.id === playerId
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayerOpen(false)
                        // 명경기·마일스톤은 선수 단위가 아니다 → 클립 보기로. 베스트샷은 그 선수의 핀으로.
                        go({ f: kind === 'best' ? 'best' : 'all', player: p.id })
                      }}
                      aria-current={active || undefined}
                      aria-label={p.number != null ? `#${p.number} ${p.name}` : p.name}
                      className="mm-press w-full flex flex-col items-center gap-1 py-2 px-0.5 cursor-pointer rounded-[var(--mm-radius-ctl)] hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                      style={active ? { background: 'var(--mm-yellow-soft)' } : undefined}
                    >
                      <span className="lg:hidden"><Avatar src={p.photo_url} name={p.name} size={48} decorative /></span>
                      <span className="hidden lg:inline-flex"><Avatar src={p.photo_url} name={p.name} size={56} decorative /></span>
                      <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{p.name}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </Sheet>
    </>
  )
}

// ── 날짜 고르기 = 분기 → 월 → 날짜 (2026-12-15 운영진 「세로로 쭉 나열하지 말고」) ──
// 분기는 달력 기준(1~3월 = 1Q) — 미라클 분기가 달력 날짜로 자동 생성된다. 처음엔 고른 날짜(없으면 가장 최근 날)의 분기·월.
const DOW = ['일', '월', '화', '수', '목', '금', '토']
const qKeyOf = (iso: string) => `${iso.slice(0, 4)}-${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`
const qLabel = (k: string) => `${k.slice(2, 4)}.${k.slice(5)}Q`

// 시트를 열 때마다 key 가 바뀌어 새로 그린다 → 고른 날짜(없으면 최근 날) 자리에서 시작
function DateDrill({ days, date, onPick }: { days: FeedDay[]; date: string | null; onPick: (d: string) => void }) {
  const asc = useMemo(() => [...days].sort((a, b) => a.date.localeCompare(b.date)), [days])
  const quarters = useMemo(() => [...new Set(asc.map(d => qKeyOf(d.date)))], [asc])
  const anchor = date && asc.some(d => d.date === date) ? date : asc[asc.length - 1]?.date ?? null
  const [q, setQ] = useState<string | null>(anchor ? qKeyOf(anchor) : null)
  const [m, setM] = useState<string | null>(anchor ? anchor.slice(0, 7) : null)

  const months = useMemo(() => [...new Set(asc.filter(d => qKeyOf(d.date) === q).map(d => d.date.slice(0, 7)))], [asc, q])
  const shown = asc.filter(d => d.date.slice(0, 7) === m)

  const pickQ = (k: string) => {
    setQ(k)
    const ms = [...new Set(asc.filter(d => qKeyOf(d.date) === k).map(d => d.date.slice(0, 7)))]
    setM(ms[ms.length - 1] ?? null)
  }

  const label = (t: string) => (
    <span className="block pb-4px text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>{t}</span>
  )

  return (
    <div className="space-y-16px px-4px pb-8px">
      <div>
        {label('분기')}
        <SegBoard ariaLabel="분기" value={q} onChange={pickQ} full wrap={quarters.length > 4} cols="grid-cols-4"
          items={quarters.map(k => ({ key: k, label: qLabel(k) }))} />
      </div>
      <div>
        {label('월')}
        <SegBoard ariaLabel="월" value={m} onChange={k => setM(k)} full
          items={months.map(k => ({ key: k, label: `${Number(k.slice(5, 7))}월` }))} />
      </div>
      <div>
        {label('날짜')}
        <ul className="grid grid-cols-3 gap-8px" role="group" aria-label="날짜">
          {shown.map(d => {
            const on = d.date === date
            const dt = new Date(d.date + 'T00:00:00')
            return (
              <li key={d.date}>
                <button type="button" aria-pressed={on} onClick={() => onPick(d.date)}
                  className="mm-press w-full min-h-14 px-1 py-1.5 flex flex-col items-center justify-center cursor-pointer rounded-[var(--mm-radius-ctl)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={on
                    ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)', border: '1px solid var(--mm-ink)' }
                    : { background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)' }}>
                  <span className="text-sm font-bold whitespace-nowrap tabular-nums">
                    {dt.getMonth() + 1}.{dt.getDate()} ({DOW[dt.getDay()]})
                  </span>
                  <span className="text-xs font-semibold whitespace-nowrap tabular-nums" style={{ opacity: 0.75 }}>{d.clips}클립</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
