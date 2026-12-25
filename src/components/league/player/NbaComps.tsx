'use client'
// 선수 카드 「닮은 NBA 선수」 (2026-10-25) — 6축 레이더 값으로 NBA 137명 중 3명. 규칙·표는 lib/stats/nbaComps.ts.
//   사진은 NBA CDN 얼굴 사진을 그대로 띄운다(2026-10-25 운영진 결정 — 비영리 동호회). 없거나 실패하면 팀 색 이니셜 동그라미.
//   끄는 스위치: NEXT_PUBLIC_NBA_PHOTOS=off (빌드 때 반영).
import { useMemo, useState } from 'react'
import { Pager } from '@/components/league/wallet/walletParts'
import { matchNbaComps, nbaHeadshotUrl, shotMix, type NbaComp } from '@/lib/stats/nbaComps'
import { pinFirst } from '@/lib/stats/nbaPins'
import { Lock } from 'lucide-react'
import type { NbaBase, NbaLock } from '@/lib/stats/nbaBase'

/** base = 우리 선수의 시즌 누적 6축·슛 시도(2026-12-25 운영진 — 고른 분기를 따르지 않는다, lib/stats/nbaBase.ts) */
/** position = 우리 선수 포지션 그룹 — 같은 포지션 NBA 선수만 고른다(포지션이 없으면 전원) */
export default function NbaComps({ base, position = null }: { base: NbaBase; position?: 'G' | 'F' | 'C' | null }) {
  // 전체 순위(2026-12-09 운영진 「전체 리스트를 보고 싶다」) — 같은 계산을 상한 없이 · 위 3명은 그대로
  const all = useMemo(() => {
    return pinFirst(matchNbaComps(base.axes, Infinity, undefined, shotMix(base.shots), position), base.pin)
  }, [base, position])
  const matches = all.slice(0, 3)
  const [showAll, setShowAll] = useState(false)
  const [page, setPage] = useState(0)
  if (matches.length === 0) return null
  const PAGE = 10
  const rest = all.slice(3)
  const pageItems = rest.slice(page * PAGE, page * PAGE + PAGE)

  return (
    <section aria-labelledby="nba-comps-title" className="mt-16px">
      <div className="mb-8px flex flex-wrap items-baseline justify-between gap-x-16px gap-y-4px">
        <h3 id="nba-comps-title" className="text-sm font-black" style={{ color: 'var(--mm-ink)' }}>닮은 NBA 선수</h3>
        <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>재미로 보는 비교 · {base.year} 시즌과 NBA 통산 기록</span>
      </div>
      <ul className="overflow-hidden rounded-sm" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
        {matches.map((m, i) => (
          <li key={m.comp.name} className="flex items-center gap-16px px-16px py-8px" style={i > 0 ? { borderTop: '1px solid var(--mm-rule)' } : undefined}
            aria-label={`${m.comp.name}, ${m.comp.team}, ${m.comp.role}${m.strengths.length ? `, 강점 ${m.strengths.join(' ')}` : ''}${m.shotStyle ? `, ${m.shotStyle}` : ''}`}>
            <NbaFace comp={m.comp} />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-8px">
                <span className="truncate text-sm font-black" style={{ color: 'var(--mm-ink)' }}>{m.comp.name}</span>
                <span className="shrink-0 rounded-sm px-1.5 py-0.5 text-xs font-bold whitespace-nowrap"
                  style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', color: 'var(--mm-ink-soft)' }}>
                  {m.comp.legend ? '레전드' : m.comp.team}
                </span>
              </span>
              <span className="mt-4px block text-sm font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>{m.comp.role}</span>
              {/* 닮은 까닭 — 한 줄 글 대신 이름표를 나눠서(2026-12-25 운영진 「텍스트로만 있어 가독성이 떨어진다」) */}
              {(m.strengths.length > 0 || m.shotStyle) && (
                <span className="mt-8px grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-8px gap-y-4px text-xs">
                  {m.strengths.length > 0 && <Why label="강점" items={m.strengths} strong />}
                  {m.shotStyle && <Why label="슛" items={[m.shotStyle]} />}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {rest.length > 0 && (
        <button type="button" onClick={() => { setShowAll(v => !v); setPage(0) }} aria-expanded={showAll}
          className="mt-4px w-full min-h-11 text-xs font-bold cursor-pointer break-keep underline underline-offset-4"
          style={{ color: 'var(--mm-ink-soft)' }}>
          {showAll ? '전체 순위 접기' : `전체 순위 보기 · ${all.length}명`}
        </button>
      )}
      {showAll && rest.length > 0 && (
        <div className="space-y-8px">
          <p className="text-xs font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>4위부터 · 오른쪽 숫자 = 닮은 정도</p>
          <ol className="overflow-hidden rounded-sm" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
            {pageItems.map((m, i) => {
              const rank = 4 + page * PAGE + i
              return (
                <li key={m.comp.name} className="flex items-center gap-8px px-16px py-8px" style={i > 0 ? { borderTop: '1px solid var(--mm-rule)' } : undefined}>
                  <span className="w-7 shrink-0 text-center text-xs font-black tabular-nums" style={{ color: 'var(--mm-muted)' }}>{rank}</span>
                  <NbaFace comp={m.comp} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-black break-keep" style={{ color: 'var(--mm-ink)' }}>{m.comp.name}</span>
                    <span className="block text-xs font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
                      {[m.comp.legend ? '레전드' : m.comp.team, m.comp.role].join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-black tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>{m.score}%</span>
                </li>
              )
            })}
          </ol>
          <Pager page={page} total={rest.length} size={PAGE} onChange={setPage} />
        </div>
      )}
    </section>
  )
}

/** 출전일이 모자랄 때 — 빈칸 대신 며칠 더 나오면 되는지(2026-12-25 운영진) */
export function NbaLocked({ lock }: { lock: NbaLock }) {
  const { kind, year, gp, need, more, nextYear, nextNeed } = lock
  const title = kind === 'missed' ? `${year} 시즌은 ${more}일이 모자랐어요` : more > 0 ? `${more}일 더 나오면 볼 수 있어요` : '곧 볼 수 있어요'
  const note = kind === 'open' ? '시즌 기록이 쌓일수록 더 정확해져요'
    : kind === 'next' ? `${year} 시즌 경기일 10일부터 공개 · ${need}일 이상 출전`
    : `${nextYear} 시즌은 첫 10일 중 ${nextNeed}일만 나와도 공개`
  return (
    <section aria-labelledby="nba-lock-title" className="mt-16px">
      <h3 id="nba-lock-title" className="mb-8px text-sm font-black" style={{ color: 'var(--mm-ink)' }}>닮은 NBA 선수</h3>
      <div className="rounded-sm p-16px" style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)' }}>
        <p className="flex items-center gap-8px text-base font-black break-keep" style={{ color: 'var(--mm-ink)' }}>
          <Lock size={18} aria-hidden className="shrink-0" />{title}
        </p>
        <div className="mt-16px h-3 overflow-hidden rounded-full" style={{ background: 'var(--mm-rule)' }} aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, (gp / need) * 100)}%`, background: 'var(--mm-yellow)' }} />
        </div>
        <p className="mt-8px flex justify-between gap-8px text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
          <span>{year} 시즌 {gp}일 출전</span><span>기준 {need}일{kind !== 'next' && ' · 경기일의 30%'}</span>
        </p>
        <p className="mt-8px text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>{note}</p>
      </div>
    </section>
  )
}

// 닮은 까닭 한 줄 — 왼쪽 이름, 오른쪽 낱말 칸
function Why({ label, items, strong = false }: { label: string; items: string[]; strong?: boolean }) {
  return (
    <>
      <span className="whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{label}</span>
      <span className="flex flex-wrap gap-4px">
        {items.map(t => (
          <span key={t} className="rounded-sm px-1.5 py-0.5 font-black whitespace-nowrap"
            style={{ background: strong ? 'var(--mm-yellow)' : 'var(--mm-panel)', color: 'var(--mm-ink)' }}>{t}</span>
        ))}
      </span>
    </>
  )
}

const PHOTOS_ON = process.env.NEXT_PUBLIC_NBA_PHOTOS !== 'off'

// 얼굴 사진 — 팀 색 동그라미 안에 넣고, 못 불러오면 이니셜로 바꾼다(번호가 틀렸거나 옛 선수라 사진이 없는 경우).
function NbaFace({ comp, size = 'md' }: { comp: NbaComp; size?: 'md' | 'sm' }) {
  const url = PHOTOS_ON ? nbaHeadshotUrl(comp.name) : null
  const [failed, setFailed] = useState(false)
  return (
    <span aria-hidden className={`relative ${size === 'sm' ? 'w-10 h-10 text-xs' : 'w-14 h-14 text-sm'} shrink-0 overflow-hidden rounded-full flex items-center justify-center font-black`}
      style={{ background: comp.color, color: '#fff', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.25)' }}>
      {comp.name.replace(/\s/g, '').slice(0, 2)}
      {url && !failed && (
        // eslint-disable-next-line @next/next/no-img-element -- NBA CDN 을 그대로 쓴다(Vercel 이미지 변환 사용량을 늘리지 않게)
        <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-top" style={{ background: comp.color }} />
      )}
    </span>
  )
}
