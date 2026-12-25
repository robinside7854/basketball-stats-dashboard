'use client'
// 선수 카드 「분기별 기록」 표 (2026-10-14).
// 출처: kbl-stats `app/components/CareerTable` — 시즌별 줄 + 그 시즌 리그 1위 굵게.
// 계산은 서버(`detail?quarterRows=1` → lib/stats/quarterTable.ts). 분기 경기는 날짜 범위로 골랐다.
import { MIN_ATTEMPTS_PER_DAY } from '@/lib/stats/eligibility'
import type { QuarterTableKey, QuarterTableRow } from '@/lib/stats/quarterTable'

// (2026-11-08) 분기 칸 — 폰에서 「26.3Q」가 두 줄로 꺾여 칸을 넓히고 줄바꿈을 막았다(w-14 · nowrap).
// wide = 폰(<640px)에서는 감추는 칸 — 9칸이면 폰 폭에서 숫자가 칸을 넘친다(2026-11-03 가로 스크롤 금지)
const COLS: { key: QuarterTableKey; label: string; pct?: boolean; int?: boolean; wide?: boolean }[] = [
  // 출전은 폰에서 분기 이름 아래 작은 글씨로 옮긴다(2026-12-09 — 턴오버 칸을 넣으며 폰 칸이 좁아졌다)
  { key: 'gp',      label: '출전', int: true, wide: true },
  { key: 'ppg',     label: '득점' },
  { key: 'rpg',     label: '리바' },
  { key: 'apg',     label: '어시' },
  { key: 'spg',     label: '스틸', wide: true },
  { key: 'bpg',     label: '블록', wide: true },
  // 턴오버(2026-12-09 운영진) — 폰에도 보인다. 적을수록 좋아 굵게 = 그 분기 가장 적은 선수.
  { key: 'topg',    label: '턴오버' },
  { key: 'fg_pct',  label: '야투%', pct: true },
  { key: 'fg3_pct', label: '3점%', pct: true },
]

/**
 * 표 아래 「전체」·「합계」 줄 (2026-10-17) — 이 묶음 전체 기간의 정본 한 줄(스탯 탭 전체 기간 행과 같다).
 *   분기 줄을 더한 값이 아니다(분기 밖 날짜 경기도 들어가고, 대회는 섞이지 않는다). 서버 `loadQuarterTotal`.
 */
export type QuarterTotal = {
  avg: QuarterTableRow
  sums: { gp: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov?: number; fgm: number; fga: number; fg3m: number; fg3a: number }
}

// 성공률의 「%」는 폰(<640px)에서 감춘다 — 칸이 좁아 「45.5 / %」 두 줄로 꺾였다(2026-11-08). 머리글이 이미 「야투율」이다.
const cellText = (c: typeof COLS[number], v: number | null) =>
  v === null ? '–' : c.pct ? <>{v.toFixed(1)}<span className="hidden sm:inline">%</span></> : c.int ? String(v) : v.toFixed(1)

export default function QuarterTable({ rows, total }: { rows: QuarterTableRow[]; total?: QuarterTotal | null }) {
  if (rows.length === 0) return null
  // 합계 줄 — 누적 개수. 성공률 칸은 전체 기간 값(전체 줄과 같다)이라 성공/시도로 보인다.
  const sumCells: Record<QuarterTableKey, string> | null = total ? {
    gp: String(total.sums.gp),
    ppg: String(total.sums.pts), rpg: String(total.sums.reb), apg: String(total.sums.ast),
    spg: String(total.sums.stl), bpg: String(total.sums.blk), topg: total.sums.tov == null ? '–' : String(total.sums.tov),
    fg_pct: `${total.sums.fgm}/${total.sums.fga}`, fg3_pct: `${total.sums.fg3m}/${total.sums.fg3a}`,
  } : null
  return (
    <div className="px-16px sm:px-24px py-16px">
      <p className="t-label font-black mb-4px" style={{ color: 'var(--mm-yellow-strong)' }}>분기별 기록</p>
      <p className="text-xs mb-16px" style={{ color: 'var(--mm-muted)' }}>
        하루 평균. <b style={{ color: 'var(--mm-ink)' }}>굵은 글씨</b> = 그 분기 리그 최고.
        <br />턴오버는 가장 적은 선수가 최고.
      </p>
      <div>
        <table className="mm-fit">
          <caption className="sr-only">분기별 하루 평균 기록. 굵은 글씨는 그 분기 리그 최고.</caption>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--mm-rule)' }}>
              <th scope="col" className="t-th text-left w-14 sm:w-16" style={{ color: 'var(--mm-muted)' }}>분기</th>
              {COLS.map(c => (
                <th key={c.key} scope="col" className={`t-th text-right ${c.wide ? 'hidden sm:table-cell' : ''} ${c.pct ? 'w-12 sm:w-20' : ''}`} style={{ color: 'var(--mm-muted)' }}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.quarter_id} style={{ borderBottom: '1px solid var(--mm-rule)' }} className="last:border-0">
                <th scope="row" className="t-td text-left pr-2 font-bold" style={{ color: 'var(--mm-ink-soft)', background: 'var(--mm-panel)', whiteSpace: 'nowrap' }}>
                  {r.label}
                  <span className="sm:hidden block text-[12px] font-semibold tabular-nums" style={{ color: 'var(--mm-muted)' }}>{r.values.gp ?? 0}일</span>
                </th>
                {COLS.map(c => {
                  const v = r.values[c.key]
                  const best = r.best.includes(c.key)
                  const text = cellText(c, v)
                  const title = c.key === 'fg_pct' ? `${r.fgm}/${r.fga}` : c.key === 'fg3_pct' ? `${r.fg3m}/${r.fg3a}` : c.key === 'gp' ? `열린 날 ${r.total_rounds}일` : undefined
                  return (
                    <td
                      key={c.key}
                      className={`t-td text-right tabular-nums ${best ? 'font-black' : ''} ${c.wide ? 'hidden sm:table-cell' : ''}`}
                      style={{ color: best ? 'var(--mm-ink)' : 'var(--mm-ink-soft)' }}
                      title={title}
                    >
                      {text}
                      {best && <span className="sr-only"> (리그 최고)</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          {total && sumCells && (
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--mm-ink)' }}>
                <th scope="row" className="t-td text-left pr-2 font-black" style={{ color: 'var(--mm-ink)', background: 'var(--mm-panel)' }}>
                  전체<span className="sr-only"> 기간 하루 평균</span>
                  <span className="sm:hidden block text-[12px] font-semibold tabular-nums" style={{ color: 'var(--mm-muted)' }}>{total.sums.gp}일</span>
                </th>
                {COLS.map(c => {
                  const best = total.avg.best.includes(c.key)
                  return (
                    <td key={c.key} className={`t-td text-right tabular-nums ${best ? 'font-black' : 'font-bold'} ${c.wide ? 'hidden sm:table-cell' : ''}`} style={{ color: 'var(--mm-ink)' }}>
                      {cellText(c, total.avg.values[c.key])}
                      {best && <span className="sr-only"> (리그 최고)</span>}
                    </td>
                  )
                })}
              </tr>
              <tr>
                <th scope="row" className="t-td text-left pr-2 font-black" style={{ color: 'var(--mm-ink-soft)', background: 'var(--mm-panel)' }}>
                  합계<span className="sr-only"> (누적)</span>
                </th>
                {COLS.map(c => (
                  <td key={c.key} className={`t-td text-right tabular-nums ${c.wide ? 'hidden sm:table-cell' : ''} ${c.pct ? 'text-[12px]' : ''}`} style={{ color: 'var(--mm-ink-soft)' }}>
                    {/* 성공/시도는 「/」 뒤에서 줄을 넘길 수 있게 — 폰 폭에서 「104/170」 이 칸을 넘치지 않게 */}
                    {c.pct ? sumCells[c.key].split('/').map((x, i) => i === 0 ? <span key={i}>{x}/<wbr /></span> : <span key={i}>{x}</span>) : sumCells[c.key]}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {/* (2026-12-15 사용자) 두 줄로 꺾이던 긴 설명을 짧은 줄 둘로 */}
      <div className="text-xs mt-8px space-y-4px break-keep" style={{ color: 'var(--mm-muted)' }}>
        {total && <p>「전체」 하루 평균 · 「합계」 누적 · 대회 제외</p>}
        <p>「–」 시도 부족 · 하루 야투 {MIN_ATTEMPTS_PER_DAY.fg}개 · 3점 {MIN_ATTEMPTS_PER_DAY.fg3}개 미만</p>
      </div>
    </div>
  )
}
