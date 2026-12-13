'use client'
// 「드래프트 설정」 스테퍼 — ① 분기 ② 세션(팀장·참여 선수). 어드민·CEO 전용.
//
// 2026-12-03 운영진: 설정과 진행을 리그 드래프트 탭 한 화면으로 합쳤다.
//   · 코드 발급 칸을 없앴다 — 팀장은 로그인만 하면 단장으로, 어드민은 총무로 자동 입장한다(`drafts/[id]/me`).
//   · 링크 칸을 없앴다 — 모두 같은 드래프트 탭에서 진행한다(옛 /draft/<token> 은 이 탭으로 보낸다).
// 끝난 칸은 한 줄로 접고 지금 할 칸만 연다.

import { Fragment, useState, useEffect, useCallback, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import DraftSessionControl from './DraftSessionControl'
import NextQuarterButton from './NextQuarterButton'
import type { Quarter } from '@/types/league'

interface Team { id: string; name: string; color: string }

interface Props {
  leagueId: string
  quarters: Quarter[]
  selectedQid: string | null
  teams: Team[]
  /** 인증 헤더 — 쿠키 인증이라 Content-Type 정도만 실린다 */
  authHeaders?: Record<string, string>
  /** 분기 추가 성공 후 — 부모가 목록을 다시 읽고 새 분기를 고른다 */
  onQuarterCreated: (newQuarterId: string) => void
  /** 팀명·색상이 바뀌었을 때 부모가 팀 목록을 다시 읽도록 */
  onTeamsChanged?: () => void
  /** 세션이 바뀌었을 때(생성·삭제·저장) 부모 갱신 */
  onSessionChanged?: () => void
  /** ③ 운영 칸 내용(세션이 있을 때만 · 2026-12-04 운영진) */
  ops?: ReactNode
  /** 진행 중 — 분기·세션 편집을 잠근다 */
  editLocked?: boolean
}

type StepId = 1 | 2 | 3

export default function DraftSetupStepper({
  leagueId,
  quarters,
  selectedQid,
  teams,
  authHeaders = {},
  onQuarterCreated,
  onSessionChanged,
  ops,
  editLocked = false,
}: Props) {
  const [openStep, setOpenStep] = useState<StepId | 0 | null>(null)  // 0 = 모두 접음
  const [hasSession, setHasSession] = useState<boolean | null>(null)

  const refresh = useCallback(async () => {
    if (!selectedQid) return
    const dRes = await fetch(`/api/admin/leagues/${leagueId}/drafts?quarterId=${selectedQid}`, { headers: authHeaders }).catch(() => null)
    if (dRes?.ok) {
      const d = await dRes.json().catch(() => ({}))
      setHasSession(!!d.draft)
    } else {
      setHasSession(false)
    }
  // authHeaders 는 매 렌더 새 객체라 deps 에 넣으면 무한 루프가 된다
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueId, selectedQid])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { setOpenStep(null) }, [selectedQid])

  const quarter = quarters.find(q => q.id === selectedQid)
  const quarterLabel = quarter ? `${String(quarter.year).slice(2)}.${quarter.quarter}Q` : null

  const done: Record<StepId, boolean> = { 1: !!selectedQid, 2: hasSession === true, 3: false }
  const firstOpen: StepId = editLocked && ops ? 3 : ([1, 2] as StepId[]).find(n => !done[n]) ?? 2
  const current: StepId | 0 = openStep ?? firstOpen

  const summary: Record<StepId, string> = {
    1: quarterLabel ? `${quarterLabel} 선택됨` : '분기를 고르세요',
    2: hasSession === null ? '확인 중' : hasSession ? '세션 준비됨' : '세션 없음',
    // 좁은 왼쪽 칸에서도 한 줄(2026-12-13 — 「픽 / 시간」으로 꺾였다) · 항목 가운데서는 안 꺾이게 그릴 때 덩어리로 묶는다
    3: '목소리 · 채팅 · 확률 · 픽 시간',
  }
  const lockedNote = <p className="text-sm text-[var(--mm-ink-soft)] break-keep">진행 중에는 바꿀 수 없어요.</p>

  const steps: { id: StepId; title: string; body: ReactNode }[] = [
    {
      id: 1,
      title: '분기',
      body: editLocked ? lockedNote : (
        <div className="space-y-3">
          <p className="text-base text-[var(--mm-ink-soft)] leading-relaxed break-keep">
            드래프트할 분기를 위에서 고르세요.
            <br />다음 분기는 여기서 만들어요.
          </p>
          <NextQuarterButton leagueId={leagueId} quarters={quarters} authHeaders={authHeaders} onCreated={onQuarterCreated} />
        </div>
      ),
    },
    {
      id: 2,
      title: '세션',
      body: editLocked ? lockedNote : selectedQid ? (
        <div className="space-y-3">
          <p className="text-base text-[var(--mm-ink-soft)] leading-relaxed break-keep">
            팀장과 참여 선수를 정해요.
            <br />팀장은 로그인하면 자동 입장.
            <br />진행은 아래 화면에서.
          </p>
          <DraftSessionControl
            leagueId={leagueId}
            quarterId={selectedQid}
            teams={teams}
            authHeaders={authHeaders}
            section="editor"
            onChanged={() => { onSessionChanged?.(); void refresh() }}
          />
        </div>
      ) : null,
    },
    ...(ops ? [{ id: 3 as StepId, title: '운영', body: ops }] : []),
  ]

  return (
    <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-6 lg:items-start">
      {/* PC 좌측 레일 — 어느 칸까지 왔는지 한눈에. 모바일에서는 각 칸 헤더가 그 역할을 한다. */}
      <nav aria-label="드래프트 준비 단계" className="hidden lg:block sticky top-4 space-y-1.5">
        {steps.map(s => {
          const isCurrent = current === s.id
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setOpenStep(s.id)}
              aria-current={isCurrent ? 'step' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 min-h-14 rounded-[var(--mm-radius-ctl)] border text-left cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow-strong)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)] ${
                isCurrent
                  ? 'border-[var(--mm-yellow-strong)] bg-[var(--mm-yellow-soft)]'
                  : 'border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] hover:border-[var(--mm-ink-soft)]'
              }`}
            >
              <StepBadge n={s.id} done={done[s.id]} current={isCurrent} />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-[var(--mm-ink)]">{s.title}</span>
                <span className="block text-sm text-[var(--mm-ink-soft)]"><Summary text={summary[s.id]} /></span>
              </span>
            </button>
          )
        })}
      </nav>

      <div className="space-y-2.5 min-w-0">
        {steps.map(s => {
          const isOpen = current === s.id
          return (
            <section key={s.id} className="border border-[var(--mm-rule)] rounded-xl overflow-hidden bg-[var(--mm-panel)]">
              <h3>
                <button
                  type="button"
                  onClick={() => setOpenStep(isOpen ? 0 : s.id)}
                  aria-expanded={isOpen}
                  className={`w-full flex items-center gap-3 px-4 min-h-14 text-left cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow-strong)] focus-visible:ring-inset ${
                    isOpen ? 'bg-[var(--mm-yellow-soft)]' : 'bg-[var(--mm-panel-alt)] hover:bg-[var(--mm-yellow-soft)]'
                  }`}
                >
                  <StepBadge n={s.id} done={done[s.id]} current={isOpen} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold text-[var(--mm-ink)]">{s.title}</span>
                    {!isOpen && (
                      <span className="block text-sm text-[var(--mm-ink-soft)]"><Summary text={summary[s.id]} /></span>
                    )}
                  </span>
                  <span className="shrink-0 flex items-center gap-1.5 text-sm font-bold text-[var(--mm-ink-soft)]">
                    {isOpen ? '접기' : '펼치기'}
                    <ChevronDown size={16} aria-hidden className={isOpen ? 'rotate-180 transition-transform duration-200' : 'transition-transform duration-200'} />
                  </span>
                </button>
              </h3>
              {isOpen && <div className="p-4 border-t border-[var(--mm-rule)]">{s.body}</div>}
            </section>
          )
        })}
      </div>
    </div>
  )
}

/** 요약 글 — 「·」 사이 항목은 한 덩어리(항목 가운데서 꺾이지 않게) */
function Summary({ text }: { text: string }) {
  const parts = text.split(' · ')
  return <>{parts.map((p, i) => <Fragment key={i}>{i > 0 && ' · '}<span className="whitespace-nowrap">{p}</span></Fragment>)}</>
}

/** 단계 번호 원형 배지 — 끝난 칸은 체크, 지금 칸은 노랑, 나머지는 회색. 색만으로 구분하지 않는다. */
function StepBadge({ n, done, current }: { n: number; done: boolean; current: boolean }) {
  return (
    <span
      aria-hidden
      className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-base font-black tabular-nums border ${
        done
          ? 'bg-[var(--mm-positive-bg)] border-[var(--mm-positive)]/50 text-[var(--mm-positive-fg)]'
          : current
            ? 'bg-[var(--mm-yellow)] border-[var(--mm-yellow-strong)] text-[var(--mm-black)]'
            : 'bg-[var(--mm-panel)] border-[var(--mm-rule)] text-[var(--mm-muted)]'
      }`}
    >
      {done ? <Check size={18} /> : n}
    </span>
  )
}
