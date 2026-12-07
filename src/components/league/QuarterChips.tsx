// 리그 스탯 계열 화면(리더보드·어워즈·팀순위)이 각자 그리던 분기 칩을 하나로 모은 것.
// 세 화면의 크기·문구·현재 분기 표시가 제각각이라 같은 선택(공유 컨텍스트)이 다른 컨트롤처럼 보였다.
export type QuarterChipItem = { id: string; label: string; isCurrent?: boolean }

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
  const chip = (id: string, label: string, isCurrent?: boolean) => {
    const active = value === id
    return (
      <button
        key={id}
        type="button"
        onClick={() => onChange(id)}
        aria-pressed={active}
        className="relative min-w-0 px-1 sm:px-3 py-1.5 text-xs sm:text-sm tracking-tight sm:tracking-normal font-bold transition-colors cursor-pointer mm-press min-h-11 whitespace-nowrap tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
        style={active
          ? { background: 'var(--mm-ink)', color: 'var(--mm-panel)', border: '1px solid var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }
          : { background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }
        }
      >
        {label}
        {isCurrent && (
          // 지금 분기 점 = 칸 오른쪽 위 모서리 안(2026-12-07 운영진 — 폰에서 글자 옆에 붙이면 칸 밖으로 나갔다)
          <span
            className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
            style={{ background: active ? 'var(--mm-yellow)' : 'var(--mm-yellow-strong)' }}
            aria-hidden
          />
        )}
      </button>
    )
  }

  return (
    // 필터는 늘 한 줄(2026-12-01 운영진 「4분기만 다음 줄로 밀렸다」) — 칸을 똑같이 나눠 한 줄에, 보조 기능이라 한 단계 작게.
    <div className="mm-seg w-full sm:w-auto gap-1 sm:gap-1.5">
      {chip('all', allLabel)}
      {quarters.map(q => chip(q.id, q.label, q.isCurrent))}
    </div>
  )
}
