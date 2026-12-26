'use client'
// 그날 내 기록 한 장짜리 박스스코어 (2026-12-26 운영진 「숫자를 그냥 띄어 놓은 것 같다 · 박스스코어스럽게」).
//   홈 「지난 경기일」 카드와 /me 가 같이 쓴다. 칸 순서·더블더블 노란 동그라미·성공/시도 표기는 박스스코어 표와 같다.
import type { ReactNode } from 'react'
import Avatar from '@/components/league/ui/Avatar'
import { doubleDoubleCategories, doubleDoubleKind, type DdCategory } from '@/lib/stats/doubleDouble'
import type { MyDay } from './HomeMeContext'

type Line = NonNullable<MyDay['line']>
const COUNTS = [['pts', '득점'], ['reb', '리바'], ['ast', '어시'], ['stl', '스틸'], ['blk', '블록'], ['tov', '턴오버']] as const
const SHOTS = [['야투', 'fgm', 'fga'], ['3점', 'fg3m', 'fg3a'], ['자유투', 'ftm', 'fta']] as const

const rule = '1px solid var(--mm-rule)'
const Th = ({ span = 1, i, children }: { span?: number; i: number; children: ReactNode }) => (
  <th scope="col" colSpan={span} className="px-0 py-4px text-xs font-bold whitespace-nowrap"
    style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', borderTop: rule, borderLeft: i ? rule : undefined }}>{children}</th>
)

export default function MyBoxLine({ line, who }: {
  line: Line
  /** 머리 띠(얼굴·이름·출전 경기) — 이름이 이미 위에 있는 화면(/me)은 넘기지 않는다 */
  who?: { name: string; photo: string | null; games: number }
}) {
  const ring = new Set<DdCategory>(doubleDoubleKind(line) ? doubleDoubleCategories(line) : [])
  return (
    <div className="overflow-hidden" style={{ background: 'var(--mm-panel)', border: rule, borderRadius: 'var(--mm-radius-ctl)' }}>
      {who && (
        <div className="flex items-center gap-8px px-8px py-4px" style={{ background: 'var(--mm-ink)', color: '#fff' }}>
          <Avatar src={who.photo} name={who.name} size={24} decorative />
          <span className="min-w-0 text-sm font-black whitespace-nowrap">{who.name}</span>
          <span className="ml-auto text-xs font-bold whitespace-nowrap">{who.games}경기 출전</span>
        </div>
      )}
      <table className="w-full table-fixed border-separate border-spacing-0 text-center tabular-nums" style={{ color: 'var(--mm-ink)', marginTop: who ? 0 : -1 }} aria-label="이날 내 기록">
        <thead><tr>{COUNTS.map(([k, label], i) => <Th key={k} i={i}>{label}</Th>)}</tr></thead>
        <tbody>
          <tr>
            {COUNTS.map(([k], i) => (
              <td key={k} className="px-0 py-4px align-middle" style={{ borderTop: rule, borderLeft: i ? rule : undefined }}>
                <span className="font-jersey inline-flex items-center justify-center min-w-9 h-9 px-4px rounded-full text-xl font-black leading-none whitespace-nowrap"
                  style={k !== 'tov' && ring.has(k) ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)' } : undefined}>{line[k]}</span>
              </td>
            ))}
          </tr>
          <tr>{SHOTS.map(([label], i) => <Th key={label} span={2} i={i}>{label}</Th>)}</tr>
          <tr>
            {SHOTS.map(([label, m, a], i) => (
              <td key={label} colSpan={2} className="px-0 py-8px whitespace-nowrap leading-none" style={{ borderTop: rule, borderLeft: i ? rule : undefined }}>
                <span className="text-sm font-black">{line[m]}/{line[a]}</span>
                <span className="ml-4px text-xs font-semibold" style={{ color: 'var(--mm-muted)' }}>{line[a] > 0 ? `${Math.round(line[m] / line[a] * 100)}%` : '—'}</span>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}
