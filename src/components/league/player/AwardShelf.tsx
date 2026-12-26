'use client'
// 선수 카드 수상 알약 (2026-12-11 아이콘 → 2026-12-12 운영진 「아이콘 + 짧은 이름」, 4개 넘으면 +N 펼치기).
//   · AwardShelf(머리 · 분기별 소속 아래) = 시즌 MVP → 시즌 뱃지 → 분기 기록상 1위(득점·리바·어시·스틸·블록·출석).
//   · 시즌 뱃지(2026-12-13 운영진) = 끝난 시즌 누적 1위 — 남색 바탕 + 노란 아이콘 동그라미 + 「시즌 득점왕」(분기 뱃지는 크림 알약 그대로).
//   · ZoneAwards(플레이스타일 · 코트 그림 아래) = 구역별 득점왕 3위까지(메달 색).
//   · 시즌 시상(2026-12-26 운영진) = 퍼스트·세컨드·디펜시브·MIP, MVP 다음 · 「수상 전체」 = 수상 탭(PlayerAwardsTab).
//   같은 상을 여러 번 받으면 아이콘 하나 + 「×N」. 누르면(마우스는 올리면) 상 이름과 언제 받았는지 툴팁.
//   재료 GET /awards?playerId=(정본 lib/stats/awardWinners) — 두 곳이 한 번 받은 것을 나눠 쓴다.
import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { AwardIcon } from '@/lib/stats/awardIcons'
import { CARD_HONORS } from '@/lib/stats/seasonHonors'
import InfoTip from '@/components/league/ui/InfoTip'
import type { PlayerAward } from '@/lib/stats/awardWinners'

const cache = new Map<string, Promise<PlayerAward[]>>()
function load(leagueId: string, playerId: string) {
  const k = `${leagueId}:${playerId}`
  let p = cache.get(k)
  if (!p) {
    p = fetch(`/api/leagues/${leagueId}/awards?playerId=${encodeURIComponent(playerId)}`)
      .then(r => r.ok ? r.json() : { awards: [] }).then(j => (j.awards ?? []) as PlayerAward[]).catch(() => [])
    cache.set(k, p)
  }
  return p
}
export function usePlayerAwards(leagueId: string, playerId: string) {
  const [awards, setAwards] = useState<PlayerAward[] | null>(null)
  useEffect(() => {
    let alive = true
    setAwards(null)
    load(leagueId, playerId).then(a => { if (alive) setAwards(a) })
    return () => { alive = false }
  }, [leagueId, playerId])
  return awards
}

const ORDER = ['mvp', ...CARD_HONORS, 'pts', 'reb', 'ast', 'stl', 'blk', 'att', 'lu', 'ds', 'md', 'fg3']
export const MEDAL: Record<number, { bg: string; edge: string }> = {
  1: { bg: 'var(--mm-yellow)', edge: 'color-mix(in srgb, var(--mm-yellow) 60%, var(--mm-ink))' },
  2: { bg: '#D5DAE1', edge: '#9AA3AF' },
  3: { bg: '#E4B48C', edge: '#B98157' },
}

type Bundle = { key: string; kind: string; rank: number; title: string; labels: string[]; season: boolean; honor: boolean }
function bundle(list: PlayerAward[]): Bundle[] {
  const m = new Map<string, Bundle>()
  for (const a of list) {
    const season = a.group === 'season'
    const key = `${a.group === 'honor' ? 'h' : season ? 's' : 'q'}:${a.kind}:${a.rank}`
    const b = m.get(key) ?? { key, kind: a.kind, rank: a.rank, title: a.title, labels: [], season, honor: a.group === 'honor' }
    b.labels.push(a.label)
    m.set(key, b)
  }
  // MVP → 시즌 시상(퍼스트팀 등) → 시즌 뱃지 → 분기 뱃지
  const tier = (b: Bundle) => b.kind === 'mvp' ? 0 : b.honor ? 1 : b.season ? 2 : 3
  return [...m.values()].sort((x, y) => tier(x) - tier(y) || ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind) || x.rank - y.rank)
}

const SHORT: Record<string, string> = { lu: '레이업', ds: '골밑슛', md: '미드레인지', fg3: '3점슛' }
const LIMIT = 4

// 아이콘 + 짧은 이름 알약(2026-12-12 운영진 「아이콘만으로는 직관적이지 않다」) — 누르면 받은 분기 툴팁.
function Badge({ b, zone }: { b: Bundle; zone?: boolean }) {
  const mvp = b.kind === 'mvp'
  const season = b.season || b.honor  // 남색 + 노란 테
  const md = MEDAL[b.rank] ?? MEDAL[3]
  const name = zone ? `${SHORT[b.kind] ?? b.title} ${b.rank}위` : b.season ? `시즌 ${b.title}` : b.title
  const full = zone ? `${b.title.replace(' 득점왕', ' 득점')} ${b.rank}위` : b.season ? `시즌 ${b.title} (시즌 누적 1위)` : b.title
  return (
    <li>
      <InfoTip label={`${full} ${b.labels.length}번`} lines={[full, b.labels.join(' · ')]}
        buttonClassName="inline-flex items-center min-h-11 cursor-pointer">
        <span className="inline-flex items-center gap-1.5 h-8 pl-1 pr-2.5 rounded-full whitespace-nowrap"
          style={{
            background: mvp ? 'var(--mm-yellow)' : season ? 'var(--mm-ink)' : 'var(--mm-panel)',
            boxShadow: `inset 0 0 0 ${season ? 2 : 1}px ${mvp ? md.edge : season ? 'var(--mm-yellow)' : 'var(--mm-rule)'}`,
            color: season ? 'var(--mm-panel)' : 'var(--mm-ink)',
          }}>
          <span className="inline-flex items-center justify-center rounded-full shrink-0"
            style={{ width: 24, height: 24, background: mvp ? 'var(--mm-panel)' : md.bg, color: 'var(--mm-ink)', boxShadow: `0 0 0 1px ${season ? 'var(--mm-yellow)' : md.edge}` }}>
            <AwardIcon award={b.kind} size={14} strokeWidth={2.4} aria-hidden />
          </span>
          <span className="text-xs font-bold">{name}</span>
          {b.labels.length > 1 && <span className="text-xs font-black tabular-nums">×{b.labels.length}</span>}
        </span>
      </InfoTip>
    </li>
  )
}

function Pills({ list, zone, label, onMore }: { list: Bundle[]; zone?: boolean; label: string; onMore?: () => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, LIMIT)
  const rest = list.length - LIMIT
  return (
    <ul className="flex flex-wrap items-center gap-x-8px" aria-label={label}>
      {shown.map(b => <Badge key={b.key} b={b} zone={zone} />)}
      {/* 머리에서는 「수상 전체」 = 수상 탭으로(2026-12-26 운영진) */}
      {onMore ? (
        <li>
          <button type="button" onClick={onMore}
            className="inline-flex items-center min-h-11 px-1 text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
            수상 전체<ChevronRight size={14} strokeWidth={2.6} aria-hidden />
          </button>
        </li>
      ) : rest > 0 && (
        <li>
          <button type="button" onClick={() => setAll(v => !v)} aria-expanded={all}
            className="inline-flex items-center min-h-11 px-1 text-xs font-bold underline underline-offset-2 whitespace-nowrap"
            style={{ color: 'var(--mm-muted)' }}>
            {all ? '접기' : `+${rest}`}
          </button>
        </li>
      )}
    </ul>
  )
}

export default function AwardShelf({ leagueId, playerId, className = '', onMore }: { leagueId: string; playerId: string; className?: string; onMore?: () => void }) {
  const awards = usePlayerAwards(leagueId, playerId)
  // 시즌 시상은 MVP·퍼스트·세컨드·디펜시브·MIP 만(운영진) — 나머지(DPOY·신인왕…)와 구역별·개근상은 수상 탭에
  const list = bundle((awards ?? []).filter(a => a.group === 'honor' ? CARD_HONORS.includes(a.kind) : a.group !== 'shot' && a.group !== 'perfect'))
  if (list.length === 0) return null
  return <div className={className}><Pills list={list} label="수상" onMore={onMore} /></div>
}

export function ZoneAwards({ leagueId, playerId }: { leagueId: string; playerId: string }) {
  const awards = usePlayerAwards(leagueId, playerId)
  // 구역별은 높은 등수(1위)부터
  const list = bundle((awards ?? []).filter(a => a.group === 'shot')).sort((x, y) => x.rank - y.rank)
  if (list.length === 0) return null
  return (
    <div>
      <p className="text-xs font-black" style={{ color: 'var(--mm-muted)' }}>구역별 득점 수상</p>
      <Pills list={list} zone label="구역별 득점 수상" />
    </div>
  )
}
