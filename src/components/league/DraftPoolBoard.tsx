'use client'
// 남은 선수판 — PC(lg↑) 진행 화면 오른쪽 칸, 지명 순서판 아래(2026-12-19 운영진 「남은 선수 보기 창을 열지 않고
//   총무 화면에 띄워 둔 채로 누가 남았는지 보고 싶다」 — 27.1Q 현장 피드백).
//   포지션 묶음(가드·포워드·센터)마다 한 칸 · 이름은 크게(큰 화면에서 멀리서 읽히게 vw 로 키움).
//   폰·태블릿은 그대로 「남은 선수 보기」 창.
import { POSITION_GROUP_ORDER, POSITION_META, primaryPosition, OTHER, type PositionGroup } from '@/lib/draft/positions'

export interface PoolBoardPlayer { id: string; name: string; position: string | null; photo_url?: string | null }

export default function DraftPoolBoard({ players }: { players: PoolBoardPlayer[] }) {
  const groups = new Map<PositionGroup, PoolBoardPlayer[]>()
  for (const p of players) {
    const g = primaryPosition(p.position)
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g)!.push(p)
  }
  for (const list of groups.values()) list.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  // 기타는 있을 때만 칸을 낸다
  const shown = POSITION_GROUP_ORDER.filter(g => g !== OTHER || (groups.get(g)?.length ?? 0) > 0)

  return (
    <section aria-label="남은 선수" className="mt-3 flex-1 min-h-0 overflow-y-auto rounded-[var(--mm-radius-ctl)] border border-white/15 bg-[#0b1220]/90 p-2.5 xl:p-3">
      <h3 className="flex items-baseline gap-2 font-black text-[#F8FAFC] whitespace-nowrap" style={{ fontSize: 'clamp(16px, 1.3vw, 28px)' }}>
        남은 선수
        <span className="tabular-nums text-[#ffd23f]">{players.length}명</span>
      </h3>
      {players.length === 0 ? (
        <p className="mt-2 text-sm text-[#A8B3C7]">모두 지명됐어요</p>
      ) : (
        <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
          {shown.map(g => {
            const meta = POSITION_META[g]
            const list = groups.get(g) ?? []
            return (
              <div key={g} className="min-w-0">
                <p className="flex items-center justify-center gap-1.5 rounded-md py-1 font-black whitespace-nowrap"
                  style={{ background: meta.color, color: meta.ink, fontSize: 'clamp(13px, 1.05vw, 22px)' }}>
                  <meta.Icon size={14} aria-hidden />{meta.label}<span className="tabular-nums">{list.length}</span>
                </p>
                <ul className="mt-1.5 space-y-1">
                  {list.map(p => (
                    <li key={p.id} className="flex items-center gap-1.5 min-w-0 rounded-md bg-white/[.06] px-1.5 py-0.5">
                      {p.photo_url
                        ? <img src={p.photo_url} alt="" loading="lazy" className="hidden xl:block w-7 h-7 min-[1700px]:w-8 min-[1700px]:h-8 rounded-full object-cover shrink-0 bg-[#d9cbb0]" />
                        : <span aria-hidden className="hidden xl:flex w-7 h-7 min-[1700px]:w-8 min-[1700px]:h-8 rounded-full shrink-0 bg-[#d9cbb0] text-[#1d2738] items-center justify-center text-xs font-black">{p.name.slice(0, 1)}</span>}
                      <span className="min-w-0 font-black text-[#F8FAFC] leading-tight whitespace-nowrap" style={{ fontSize: 'clamp(14px, 1.25vw, 28px)' }}>{p.name}</span>
                    </li>
                  ))}
                  {list.length === 0 && <li className="text-center text-sm text-[#A8B3C7] py-1">없음</li>}
                </ul>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
