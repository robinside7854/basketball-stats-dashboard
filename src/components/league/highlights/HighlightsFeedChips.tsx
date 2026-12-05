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
import { CalendarDays, ChevronDown, Pin, Search, Star, Trophy, User, X, RotateCw } from 'lucide-react'
import { Avatar, Chip, Sheet } from '@/components/league/ui'
import { formatFeedDate } from './feedFormat'
import { useOptionalCurrentUser } from '@/contexts/LeagueAuthContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'

// 칩 줄에 바로 꺼내 둘 최근 날짜 수 — 360px 에서 가로 스크롤 한 번이면 닿는 만큼
const QUICK_DAYS = 3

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
  const quickDays: typeof days = []
  void QUICK_DAYS
  const [moreOpen, setMoreOpen] = useState(false)
  const SPECIAL: { key: FeedKind; label: string; Icon: typeof Pin }[] = [
    { key: 'best', label: '베스트샷', Icon: Pin },
    { key: 'classics', label: '명경기', Icon: Trophy },
  ]
  const special = SPECIAL.find(x => x.key === kind)
  const isMine = !!myId && playerId === myId && kind === 'all' && !date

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

  return (
    <>
      <div
        className="flex flex-wrap items-center gap-2"
        role="toolbar"
        aria-label="하이라이트 필터"
      >
        <Chip as="button" size="md" selected={isAll} onClick={() => go({ f: 'all', date: null, player: null })}>
          전체
        </Chip>

        {myId && (
          <Chip
            as="button" size="md" icon={User}
            selected={isMine}
            onClick={() => go(isMine ? { f: 'all', date: null, player: null } : { f: 'all', date: null, player: myId })}
          >
            내 클립
          </Chip>
        )}

        {/* 최근 날짜 바로가기 — 다시 누르면 해제 */}
        {quickDays.map(d => {
          const on = d.date === date && kind === 'all'
          return (
            <Chip
              key={d.date}
              as="button" size="md"
              selected={on}
              onClick={() => go({ f: 'all', date: on ? null : d.date })}
              ariaLabel={`${formatFeedDate(d.date, true)} 클립 ${d.clips}개${on ? ' — 해제' : ''}`}
            >
              {formatFeedDate(d.date)}
            </Chip>
          )
        })}

        <Chip
          as="button" size="md" icon={CalendarDays}
          // 바로가기 칩에 없는 날짜를 골랐을 때만 이 칩이 그 날짜를 보인다(같은 날짜가 두 칩에 켜지지 않게)
          selected={!!date && kind === 'all' && !quickDays.some(d => d.date === date)}
          onClick={() => setDateOpen(true)}
          ariaLabel={date ? `날짜 ${formatFeedDate(date)} — 바꾸기` : '날짜 고르기'}
        >
          {date && kind === 'all' && !quickDays.some(d => d.date === date) ? formatFeedDate(date) : quickDays.length > 0 ? '다른 날짜' : '날짜'}
          <ChevronDown size={14} aria-hidden />
        </Chip>

        <Chip
          as="button" size="md"
          icon={currentPlayer
            ? <Avatar src={currentPlayer.photo_url} name={currentPlayer.name} size={24} decorative />
            : User}
          selected={!!playerId && (kind === 'all' || kind === 'best')}
          onClick={() => setPlayerOpen(true)}
          ariaLabel={currentPlayer ? `선수 ${currentPlayer.name} — 바꾸기` : '선수 고르기'}
        >
          {playerId && (kind === 'all' || kind === 'best')
            ? <span className="max-w-[7em] truncate">{currentPlayer?.name ?? '선수'}</span>
            : '선수'}
          <ChevronDown size={14} aria-hidden />
        </Chip>

        {/* 베스트샷·명경기는 「더 보기」 시트 안에 숨어 아무도 안 눌렀다(2026-11-27 운영진) — 칩으로 꺼냄 · 다시 누르면 해제 */}
        {SPECIAL.map(({ key, label, Icon }) => (
          <Chip key={key} as="button" size="md" icon={Icon} selected={kind === key}
            onClick={() => go({ f: kind === key ? 'all' : key, date: null, ...(key === 'best' ? {} : { player: null }) })}
            ariaLabel={kind === key ? `${label} — 해제` : label}>
            {label}
          </Chip>
        ))}

        {/* 숏폼 모음 — 운영진이 「숏폼에 담기」로 모은 장면(2026-12-05 운영진). 운영진에게만 보인다 */}
        {isEditMode && (
          <Chip as="button" size="md" icon={Star} selected={kind === 'shortform'}
            onClick={() => go({ f: kind === 'shortform' ? 'all' : 'shortform', date: null, player: null })}
            ariaLabel={kind === 'shortform' ? '숏폼 모음 — 해제' : '숏폼 모음'}>
            숏폼 모음
          </Chip>
        )}
      </div>

      {/* 날짜 — 클립이 있는 날만. 고르면 클립 보기로(베스트샷·명경기·마일스톤에서 빠져나온다) */}
      <Sheet open={dateOpen} onClose={() => setDateOpen(false)} title="날짜 고르기" width="sm">
        {days.length === 0 ? (
          <p className="text-sm pb-4" style={{ color: 'var(--mm-muted)' }}>아직 클립이 있는 날이 없어요.</p>
        ) : (
          <ul className="pb-2 -mx-1">
            {dateLimited && (
              <li className="px-2 pb-2 text-xs font-semibold break-keep" style={{ color: 'var(--mm-muted)' }}>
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
            {days.map(d => {
              const active = d.date === date && kind === 'all'
              return (
                <li key={d.date}>
                  <button
                    type="button"
                    onClick={() => { setDateOpen(false); go({ f: 'all', date: d.date }) }}
                    aria-current={active || undefined}
                    className="mm-press w-full flex items-center justify-between gap-3 min-h-11 px-2 text-sm cursor-pointer rounded-[var(--mm-radius-ctl)] hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                    style={active ? { background: 'var(--mm-yellow-soft)', color: 'var(--mm-ink)' } : { color: 'var(--mm-ink)' }}
                  >
                    <span className="font-bold">{formatFeedDate(d.date, true)}</span>
                    <span className="text-xs font-semibold tabular-nums" style={{ color: 'var(--mm-muted)' }}>{d.clips}클립</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Sheet>

      {/* 선수 — 얼굴로 찾는다(이름 검색 + 사진). 고르면 그 선수 클립(베스트샷이면 그 선수의 핀) */}
      <Sheet open={playerOpen} onClose={() => setPlayerOpen(false)} title="선수 고르기" width="md">
        <div className="pb-2 space-y-2">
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
            <p className="px-2 text-xs font-semibold break-keep" style={{ color: 'var(--mm-muted)' }}>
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
            <div role="alert" className="flex flex-col items-center gap-3 py-6 text-center">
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
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1" aria-busy="true" aria-label="선수 목록 불러오는 중">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-2.5 min-h-12 px-2" aria-hidden>
                  <span className="mm-shimmer shrink-0 rounded-full" style={{ width: 32, height: 32 }} />
                  <span className="mm-shimmer h-3.5 rounded-full" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
                </li>
              ))}
            </ul>
          ) : filteredPlayers.length === 0 ? (
            <p className="text-sm py-4 text-center" style={{ color: 'var(--mm-muted)' }}>맞는 선수가 없어요</p>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1">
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
                      className="mm-press w-full flex items-center gap-2.5 min-h-12 px-2 text-left cursor-pointer rounded-[var(--mm-radius-ctl)] hover:bg-[color:var(--mm-panel-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                      style={active ? { background: 'var(--mm-yellow-soft)' } : undefined}
                    >
                      <Avatar src={p.photo_url} name={p.name} size={32} decorative />
                      <span className="min-w-0 truncate text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>
                        {p.number != null && <span className="tabular-nums mr-1" style={{ color: 'var(--mm-muted)' }}>#{p.number}</span>}
                        {p.name}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </Sheet>
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="더 보기" width="sm">
        <ul className="grid gap-2 pb-2">
          {SPECIAL.map(({ key, label, Icon }) => (
            <li key={key}>
              <button type="button"
                onClick={() => { setMoreOpen(false); go({ f: kind === key ? 'all' : key, date: null, ...(key === 'best' ? {} : { player: null }) }) }}
                className="mm-press w-full flex items-center gap-3 min-h-12 px-3 text-base font-black cursor-pointer"
                style={kind === key
                  ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }
                  : { background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
                <Icon size={18} aria-hidden />{label}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}
