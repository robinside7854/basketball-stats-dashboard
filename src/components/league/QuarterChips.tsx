import SlideMark from '@/components/league/ui/SlideMark'
// 리그 스탯 계열 화면(리더보드·어워즈·팀순위)이 각자 그리던 분기 칩을 하나로 모은 것.
// 세 화면의 크기·문구·현재 분기 표시가 제각각이라 같은 선택(공유 컨텍스트)이 다른 컨트롤처럼 보였다.
export type QuarterChipItem = { id: string; label: string; isCurrent?: boolean; /** 분기 아래 작은 글씨(선수 카드 = 그 분기 소속 팀, 2026-12-26 운영진) */ sub?: string }

export function QuarterChips({
  quarters,
  value,
  onChange,
  allLabel = '전체',
}: {
  quarters: QuarterChipItem[]
  value: string
  onChange: (v: string) => void
  allLabel?: string
}) {
  const chip = (id: string, label: string, isCurrent?: boolean, sub?: string) => {
    const active = value === id
    return (
      <button
        key={id}
        type="button"
        onClick={() => onChange(id)}
        aria-pressed={active}
        className="relative min-w-0 px-1 sm:px-3 py-1.5 text-xs sm:text-sm tracking-tight sm:tracking-normal font-bold transition-colors cursor-pointer min-h-11 whitespace-nowrap tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--mm-yellow-strong)]"
        style={active
          ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)' }
          : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)' }
        }
      >
        {sub ? (
          <span className="block leading-tight">
            {label}
            <span className="block mt-px text-xs font-semibold tracking-tight" style={{ opacity: 0.8 }}>{sub}</span>
          </span>
        ) : label}
        {isCurrent && (
          // 지금 분기 점 = 칸 오른쪽 위 모서리 안(2026-12-07 운영진 — 폰에서 글자 옆에 붙이면 칸 밖으로 나갔다)
          <span
            className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
            style={{ background: 'var(--mm-yellow)', boxShadow: '0 0 0 1px color-mix(in srgb, var(--mm-yellow) 55%, var(--mm-ink))' }}
            aria-hidden
          />
        )}
      </button>
    )
  }

  return (
    // 하나만 고르는 분기 = 칸이 맞붙은 판(2026-12-07 운영진 — 여러 개 고르는 팀 칩과 모양이 같아 헷갈렸다).
    // 리더보드의 평균/누적·순위 범위 스위치와 같은 판 모양 · 늘 한 줄.
    <div role="group" aria-label="분기" className="mm-seg w-full sm:w-auto gap-px overflow-hidden mm-joined mm-slide"
      style={{ background: 'var(--mm-rule)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
      <SlideMark />
      {chip('all', allLabel)}
      {quarters.map(q => chip(q.id, q.label, q.isCurrent, q.sub))}
    </div>
  )
}
