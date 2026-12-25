'use client'
// 파란날개 하이라이트 첫 화면 (2026-12-20 리뉴얼 — 「파란날개 리뉴얼 시안」 하이라이트 화면)
// 위 판 [최근 대회 | 선수 | 대회 목록] 하나로 고른다(드롭다운 없음).
//  · 최근 대회 = 가장 최근 대회 큰 카드 + 「지난 대회」(재생할 수 있는 대회만)
//  · 선수 = 얼굴 칸 격자(PlayerPickerGrid)
//  · 대회 목록 = 모든 대회(영상 없음·기록 대기 포함), 해마다 묶음
import { useState } from 'react'
import Link from 'next/link'
import { Play, ChevronRight, Film } from 'lucide-react'
import { SegBoard } from '@/components/league/ui/SegBoard'
import TeamHighlightsPlayerPicker from './TeamHighlightsPlayerPicker'
import type { TeamTournamentHighlight } from '@/lib/highlights/teamLoader'
import { tournamentShortName, tournamentShortParts } from '@/lib/tournament/shortName'

type View = 'latest' | 'players' | 'all'

function dateSpan(a: string | null, b: string | null): string {
  if (!a || !b) return ''
  const [, am, ad] = a.split('-').map(Number)
  const [, bm, bd] = b.split('-').map(Number)
  if (a === b) return `${am}월 ${ad}일`
  if (am === bm) return `${am}월 ${ad}~${bd}일`
  return `${am}월 ${ad}일 ~ ${bm}월 ${bd}일`
}

function Empty({ text }: { text: string }) {
  return (
    <div className="p-24px text-center" style={{ background: 'var(--mm-panel)', border: '1px dashed var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
      <Film size={24} className="mx-auto mb-8px" style={{ color: 'var(--mm-muted)' }} aria-hidden />
      <p className="text-sm font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>{text}</p>
    </div>
  )
}

function LatestCard({ t, href }: { t: TeamTournamentHighlight; href: string }) {
  return (
    <Link href={href} className="mm-press block overflow-hidden"
      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
      aria-label={`${t.name} 하이라이트 재생`}>
      <div className="px-16px py-8px text-xs font-black tracking-[0.16em]" style={{ background: 'var(--pnd-wing, var(--mm-ink))', color: '#fff' }}>
        LATEST TOURNAMENT
      </div>
      <div className="flex items-center gap-16px p-16px lg:p-24px">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-black" style={{ color: 'var(--pnd-wing, var(--mm-ink))' }}>{tournamentShortParts(t.name, t.year).year}</div>
          <div className="font-black text-lg sm:text-xl lg:text-2xl whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{tournamentShortParts(t.name, t.year).title}</div>
          <div className="mt-4px text-sm font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>
            <span className="whitespace-nowrap">{dateSpan(t.first_date, t.last_date) || `${t.year}년`}</span>
            {' · '}<span className="whitespace-nowrap">클립 {t.clips_count}개</span>
          </div>
        </div>
        <span className="shrink-0 inline-flex items-center justify-center w-14 h-14 rounded-full"
          style={{ background: 'var(--pnd-wing, var(--mm-ink))', color: '#fff' }} aria-hidden>
          <Play size={26} fill="currentColor" className="ml-4px" />
        </span>
      </div>
    </Link>
  )
}

function Row({ t, href }: { t: TeamTournamentHighlight; href: string | null }) {
  const ready = t.status === 'ready'
  const status = ready ? `클립 ${t.clips_count}개` : t.status === 'pending_record' ? '기록 대기 중' : '영상 없음'
  const inner = (
    <>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-sm sm:text-base break-keep" style={{ color: ready ? 'var(--mm-ink)' : 'var(--mm-ink-soft)' }}><span className="whitespace-nowrap">{tournamentShortName(t.name, t.year)}</span></div>
        <div className="mt-4px text-xs font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>
          {t.first_date && <span className="whitespace-nowrap">{dateSpan(t.first_date, t.last_date)}</span>}
          {t.first_date && ' · '}
          <span className="whitespace-nowrap">{status}</span>
        </div>
      </div>
      {href && <ChevronRight size={18} aria-hidden style={{ color: 'var(--mm-muted)' }} className="shrink-0" />}
    </>
  )
  const cls = 'flex items-center gap-3 min-h-11 px-4 py-3'
  return href
    ? <Link href={href} className={`mm-press ${cls}`} aria-label={`${t.name} 하이라이트 보기`}>{inner}</Link>
    : <div className={cls} style={{ opacity: 0.6 }} aria-disabled>{inner}</div>
}

function List({ title, items, hrefOf }: { title?: string; items: TeamTournamentHighlight[]; hrefOf: (t: TeamTournamentHighlight) => string | null }) {
  return (
    <section>
      {title && <h2 className="mb-8px text-sm font-black" style={{ color: 'var(--mm-ink)' }}>{title}</h2>}
      <div className="divide-y overflow-hidden"
        style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', borderColor: 'var(--mm-rule)' }}>
        {items.map(t => <Row key={t.id} t={t} href={hrefOf(t)} />)}
      </div>
    </section>
  )
}

export default function TeamHighlightsLanding({ org, team, tournaments }: {
  org: string; team: string; tournaments: TeamTournamentHighlight[]
}) {
  const [view, setView] = useState<View>('latest')
  const base = `/${org}/${team}/highlights`
  const hrefOf = (t: TeamTournamentHighlight) => (t.status === 'ready' ? `${base}/${t.id}` : null)
  const ready = tournaments.filter(t => t.status === 'ready')
  const [latest, ...rest] = ready

  const years = Array.from(new Set(tournaments.map(t => t.year))).sort((a, b) => b - a)

  return (
    <div className="space-y-24px">
      <SegBoard<View>
        ariaLabel="하이라이트 보기"
        full
        value={view}
        onChange={setView}
        items={[
          { key: 'latest', label: '최근 대회' },
          { key: 'players', label: '선수' },
          { key: 'all', label: '대회 목록' },
        ]}
      />

      {view === 'latest' && (
        latest ? (
          <>
            <LatestCard t={latest} href={`${base}/${latest.id}`} />
            {rest.length > 0 && <List title="지난 대회" items={rest} hrefOf={hrefOf} />}
          </>
        ) : <Empty text="아직 재생할 수 있는 대회가 없어요" />
      )}

      {view === 'players' && <TeamHighlightsPlayerPicker org={org} team={team} />}

      {view === 'all' && (
        tournaments.length === 0
          ? <Empty text="아직 대회가 없어요" />
          : years.map(y => (
              <List key={y} title={`${y}년`} items={tournaments.filter(t => t.year === y)} hrefOf={hrefOf} />
            ))
      )}
    </div>
  )
}
