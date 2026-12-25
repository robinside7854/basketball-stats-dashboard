'use client'
// AI 분석 답 그리기 (2026-11-29 운영진 「그림·표 중심, 간결·구조화」) — 서버가 받은 JSON 을 카드로.
//   { title, blocks:[bar|line|table|points], summary }. JSON 이 아니면(옛 기록) 글 그대로.
import { BarChart, Bar, XAxis, YAxis, LineChart, Line, ResponsiveContainer, LabelList, CartesianGrid } from 'recharts'

type Datum = { label: string; value: number }
type Block =
  | { type: 'text'; title?: string; body: string }
  | { type: 'bar' | 'line'; title?: string; unit?: string; data: Datum[] }
  | { type: 'table'; title?: string; columns: string[]; rows: (string | number)[][] }
  | { type: 'points'; title?: string; items: { tag?: string; text: string }[] }
type Answer = { title?: string; basis?: string; blocks?: Block[]; summary?: string }

function parse(raw: string): Answer | null {
  try {
    const t = raw.trim().replace(/^```(?:json)?/, '').replace(/```$/, '').trim()
    const a = JSON.parse(t) as Answer
    return a && Array.isArray(a.blocks) ? a : null
  } catch { return null }
}

const TAG_COLOR: Record<string, string> = { 강점: '#1f9d55', 약점: '#c2410c', 공략: 'var(--mm-ink)', 개선: '#b7791f' }
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v))

function ChartBlock({ b }: { b: Extract<Block, { type: 'bar' | 'line' }> }) {
  const data = (b.data ?? []).filter(d => d && isFinite(num(d.value))).slice(0, 10).map(d => ({ label: String(d.label), value: num(d.value) }))
  if (!data.length) return null
  const h = b.type === 'bar' ? Math.max(120, data.length * 34) : 180
  const fmt = (v: unknown) => `${v}${b.unit && b.unit !== '개' && b.unit !== '없음' ? b.unit : ''}`
  return (
    <div style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%">
        {b.type === 'bar' ? (
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 44, bottom: 4, left: 4 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="label" width={78} tick={{ fontSize: 12, fill: 'var(--mm-ink)' }} axisLine={false} tickLine={false} />
            <Bar dataKey="value" fill="var(--mm-yellow)" radius={[0, 6, 6, 0]} isAnimationActive={false}>
              <LabelList dataKey="value" position="right" formatter={fmt} style={{ fontSize: 12, fontWeight: 800, fill: 'var(--mm-ink)' }} />
            </Bar>
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 18, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="var(--mm-rule)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--mm-muted)' }} axisLine={false} tickLine={false} />
            <YAxis hide domain={['dataMin - 1', 'dataMax + 1']} />
            <Line dataKey="value" stroke="var(--mm-ink)" strokeWidth={2.5} dot={{ r: 4, fill: 'var(--mm-yellow)' }} isAnimationActive={false}>
              <LabelList dataKey="value" position="top" formatter={fmt} style={{ fontSize: 12, fontWeight: 800, fill: 'var(--mm-ink)' }} />
            </Line>
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}

function BlockView({ b }: { b: Block }) {
  return (
    <section className="flex flex-col gap-8px">
      {b.title && <h3 className="text-[13px] font-black" style={{ color: 'var(--mm-ink)' }}>{b.title}</h3>}
      {b.type === 'text' && <p className="whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--mm-ink)' }}>{b.body}</p>}
      {(b.type === 'bar' || b.type === 'line') && <ChartBlock b={b} />}
      {b.type === 'table' && Array.isArray(b.columns) && (
        <table className="mm-fit w-full text-[13px] tabular-nums">
          <thead>
            <tr>{b.columns.map((c, i) => <th key={i} className="py-1.5 px-1.5 text-left font-bold" style={{ color: 'var(--mm-muted)', borderBottom: '1px solid var(--mm-rule)' }}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {(b.rows ?? []).slice(0, 15).map((r, i) => {
              // 강점·약점 판정 칸은 색 칩, 그 줄의 선수 값도 같은 색(2026-11-29 운영진)
              const verdict = r.map(String).find(c => /^(강점|약점)/.test(c))
              const tone = verdict?.startsWith('강점') ? TAG_COLOR.강점 : verdict?.startsWith('약점') ? TAG_COLOR.약점 : null
              return (
                <tr key={i} style={tone ? { background: `color-mix(in srgb, ${tone} 7%, transparent)` } : undefined}>{r.map((c, j) => {
                  const t = String(c)
                  const chip = /^(강점|약점)/.test(t)
                  return (
                    <td key={j} className={`py-1.5 px-1.5 ${j === 0 || (tone && j === 1) ? 'font-bold' : ''}`}
                      style={{ color: tone && j === 1 ? tone : 'var(--mm-ink)', borderBottom: '1px solid var(--mm-rule)' }}>
                      {chip ? <span className="inline-block px-1.5 py-0.5 rounded text-[12px] font-black whitespace-nowrap" style={{ background: tone ?? 'var(--mm-ink)', color: '#fff' }}>{t}</span> : t}
                    </td>
                  )
                })}</tr>
              )
            })}
          </tbody>
        </table>
      )}
      {b.type === 'points' && (
        <ul className="flex flex-col gap-8px">
          {(b.items ?? []).slice(0, 6).map((it, i) => (
            <li key={i} className="flex items-start gap-8px text-[13px]">
              {it.tag && (
                <span className="shrink-0 px-1.5 py-0.5 text-[12px] font-black rounded"
                  style={{ color: '#fff', background: TAG_COLOR[it.tag] ?? 'var(--mm-ink)' }}>{it.tag}</span>
              )}
              <span style={{ color: 'var(--mm-ink)' }}>{it.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** 팀원 공유용 글(2026-11-29 운영진 「응답 복사」) — 차트·표도 글로 풀어 쓴다 */
export function answerToText(raw: string, question?: string): string {
  const a = parse(raw)
  const out: string[] = question ? [`Q. ${question}`, ''] : []
  if (!a) return [...out, raw].join('\n')
  if (a.title) out.push(`■ ${a.title}`)
  if (a.basis) out.push(`(${a.basis})`)
  for (const b of a.blocks ?? []) {
    if (b.title) out.push(`[${b.title}]`)
    if (b.type === 'text') out.push(b.body)
    else if (b.type === 'bar' || b.type === 'line') {
      const u = b.unit && b.unit !== '없음' ? b.unit : ''
      for (const d of b.data ?? []) out.push(`- ${d.label}: ${d.value}${u}`)
    } else if (b.type === 'table') {
      out.push((b.columns ?? []).join(' | '))
      for (const r of b.rows ?? []) out.push(r.map(String).join(' | '))
    } else if (b.type === 'points') for (const it of b.items ?? []) out.push(`- ${it.tag ? `[${it.tag}] ` : ''}${it.text}`)
    out.push('')
  }
  if (a.summary) out.push(`→ ${a.summary}`)
  return out.join('\n').trim()
}

export default function AnswerView({ raw }: { raw: string }) {
  const a = parse(raw)
  if (!a) {
    // 틀이 깨진 답(옛 기록 등) — 날 JSON 을 그대로 보이지 않고 글 조각만 추려 보인다
    if (raw.trim().startsWith('{')) {
      const texts = [...raw.matchAll(/"(?:title|text|summary)"\s*:\s*"([^"]+)"/g)].map(m => m[1])
      return <ul className="flex flex-col gap-4px">{texts.map((t, i) => <li key={i}>{t}</li>)}</ul>
    }
    return <span className="whitespace-pre-wrap">{raw.replace(/\*\*/g, '')}</span>
  }
  return (
    <div className="flex flex-col gap-16px">
      {a.title && <p className="text-base font-black" style={{ color: 'var(--mm-ink)' }}>{a.title}</p>}
      {a.basis && <p className="-mt-2 text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>{a.basis}</p>}
      {(a.blocks ?? []).slice(0, 8).map((b, i) => <BlockView key={i} b={b} />)}
      {a.summary && (
        <p className="px-16px py-8px text-[13px] font-bold" style={{ background: 'var(--mm-yellow-soft, var(--mm-panel-alt))', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}>
          {a.summary}
        </p>
      )}
    </div>
  )
}
