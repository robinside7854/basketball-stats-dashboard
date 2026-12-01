'use client'
// 정규권 판매 결과 그림 — 「이미지 복사」(2026-12-01 운영진)
//   정원이 다 찬 뒤에만 누를 수 있다(그 전엔 비활성). 팀별로 산 사람 + 「팀 정하는 중」(지난달 정규가 아니라 팀이 없는 사람).
//   그림은 밝은 고정 색 · 폭 720(참가 명단 그림과 같은 모양). 순위·전적은 넣지 않는다(2026-11-26 운영진 방침).
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Image as ImageIcon, Loader2, Crown } from 'lucide-react'
import { positionShortOf } from '@/lib/league/positionGroup'
import { copyNodeImage } from '@/lib/util/copyNodeImage'
import { UNIFORM_FILL } from '@/components/league/rsvp/rsvpTypes'
import type { PassSale, PassBuyer } from '@/lib/wallet/passSales'

const mon = (m: string) => `${Number(m.slice(5, 7))}월`

/** 민소매 농구 유니폼 그림 — 그 달 유니폼 색(색 점보다 알아보기 쉽다, 2026-12-01 운영진). 흰색도 보이게 회색 테두리. */
function Jersey({ color }: { color: string }) {
  return (
    <svg width="30" height="34" viewBox="0 0 30 34" aria-hidden style={{ flex: 'none' }}>
      <path d="M8 1H11.5C12 6 13.4 8.2 15 8.2S18 6 18.5 1H22C22 7 24.5 11 28 12V33H2V12C5.5 11 8 7 8 1Z"
        fill={color} stroke="#9ca3af" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}

export default function PassResultShare({ sale, buyers }: { sale: PassSale; buyers: PassBuyer[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const full = sale.sold >= sale.capacity
  const byName = (a: PassBuyer, b: PassBuyer) => a.name.localeCompare(b.name, 'ko')
  // 팀장은 늘 맨 위(2026-12-01 운영진)
  const leaderFirst = (a: PassBuyer, b: PassBuyer) => (a.is_leader ? 0 : 1) - (b.is_leader ? 0 : 1) || byName(a, b)

  const teamMap = new Map<string, { id: string; name: string; uniform: PassBuyer['uniform']; members: PassBuyer[] }>()
  for (const b of buyers) {
    if (!b.team_id) continue
    const t = teamMap.get(b.team_id) ?? { id: b.team_id, name: b.team_name ?? '팀', uniform: b.uniform ?? null, members: [] }
    t.members.push(b)
    teamMap.set(b.team_id, t)
  }
  const teams = [...teamMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  teams.forEach(t => t.members.sort(leaderFirst))
  const noTeam = buyers.filter(b => !b.team_id).sort(byName)
  const title = `${mon(sale.month)} 정규 멤버`

  async function copy() {
    if (!ref.current || !full) return
    setBusy(true)
    try {
      const r = await copyNodeImage(ref.current, `정규권-${sale.month.slice(0, 7)}.png`, title)
      if (r === 'copied') toast.success('정규권 결과 그림 복사 완료. 카톡에 붙여 넣기.')
      else if (r === 'downloaded') toast.success('복사가 안 되는 브라우저라 그림을 내려받았어요')
    } catch (e) {
      console.error('[pass-result] 그림 만들기 실패', e)
      toast.error('그림 만들기 실패')
    } finally { setBusy(false) }
  }

  const cols = Math.max(1, Math.min(3, teams.length))
  return (
    <>
      <button type="button" onClick={copy} disabled={busy || !full}
        title={full ? '팀별 정규권 결과를 그림으로 복사' : `정원 마감 후 사용 (${sale.sold}/${sale.capacity}명)`}
        className="mm-press inline-flex items-center gap-1 min-h-10 px-3 text-sm font-bold border whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
        style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-ctl)' }}>
        {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ImageIcon size={14} aria-hidden />}결과 이미지
      </button>

      {/* 그림 원본 — 화면 밖에 그려 두고 복사할 때만 찍는다 */}
      {full && (
        <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0, pointerEvents: 'none' }}>
          <div ref={ref} style={{ width: 720, padding: 28, background: '#ffffff', color: '#111827', fontFamily: 'inherit', wordBreak: 'keep-all' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{title}</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#4b5563', whiteSpace: 'nowrap' }}>정규권 마감 {sale.sold}/{sale.capacity}명</div>
            </div>
            {teams.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 14, marginTop: 18 }}>
                {teams.map(t => (
                  <div key={t.id} style={{ border: '1.5px solid #e5e7eb', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Jersey color={UNIFORM_FILL[t.uniform ?? 'yellow']} />
                      <span style={{ minWidth: 0, lineHeight: 1.1 }}>
                        <span style={{ display: 'block', fontSize: 10, fontWeight: 900, letterSpacing: '0.12em', color: '#9ca3af' }}>TEAM</span>
                        <span style={{ display: 'block', fontSize: 19, fontWeight: 900, whiteSpace: 'nowrap' }}>{t.name}</span>
                      </span>
                    </div>
                    <div style={{ height: 1, background: '#e5e7eb', margin: '10px 0' }} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {t.members.map(m => {
                        const pos = positionShortOf(m.position ?? null)
                        return (
                          <div key={m.player_id} style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 16 }}>
                            <span style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{m.name}</span>
                            {m.is_leader && <Crown size={15} color="#D4AF37" fill="#D4AF37" aria-label="팀장" style={{ alignSelf: 'center', flex: 'none' }} />}
                            {pos && <span style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 700, color: '#6b7280' }}>{pos}</span>}
                          </div>
                        )
                      })}
                    </div>
                    <div style={{ flex: 1, minHeight: 12 }} />
                    <div style={{ paddingTop: 8, borderTop: '1px dashed #e5e7eb', textAlign: 'right', fontSize: 12, fontWeight: 800, color: '#6b7280' }}>{t.members.length}명</div>
                  </div>
                ))}
              </div>
            )}
            {noTeam.length > 0 && (
              <div style={{ marginTop: 14, border: '1.5px dashed #d1d5db', borderRadius: 14, padding: 14 }}>
                <div style={{ fontSize: 14, fontWeight: 900, color: '#4b5563' }}>팀 정하는 중 {noTeam.length}명</div>
                <div style={{ marginTop: 6, fontSize: 15, fontWeight: 800, lineHeight: 1.6 }}>{noTeam.map(b => b.name).join(' · ')}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
