// 지명 순간 카드의 「장점 한 줄」(2026-12-12 운영진 — 모두가 크게 보고, 모든 선수에게 장점이 하나는 보이게).
// 정본 숫자 = 드래프트 브리프(briefs 라우트 — 참가 인원 중 순위). 출석은 브리프 안 순위가 없어 같은 참가자끼리 여기서 센다.
// 순위가 낮은 부문을 「15위」처럼 드러내지 않는다 — 5위 안이면 순위, 아니면 「가장 돋보이는 기록」으로 값만.
import type { DraftPlayerBrief } from '@/app/api/leagues/[leagueId]/drafts/[draftId]/briefs/route'

export interface StrengthLine {
  /** 크게 — 별명(운영진이 적은 것 먼저, 없으면 부문별 자동 별명) */
  headline: string
  /** 그 아래 — 근거 숫자 */
  detail: string
}

type Key = 'ppg' | 'rpg' | 'apg' | 'spg' | 'bpg' | 'fg_pct' | 'fg3_pct' | 'att'

const CATS: { key: Key; label: string; nick: string; value: (b: DraftPlayerBrief) => string }[] = [
  { key: 'ppg', label: '득점', nick: '득점 기계', value: b => `하루 ${b.ppg.toFixed(1)}점` },
  { key: 'rpg', label: '리바운드', nick: '골밑 장악형', value: b => `하루 ${b.rpg.toFixed(1)}개` },
  { key: 'apg', label: '어시스트', nick: '코트 위 지휘관', value: b => `하루 ${b.apg.toFixed(1)}개` },
  { key: 'spg', label: '스틸', nick: '스틸 사냥꾼', value: b => `하루 ${b.spg.toFixed(1)}개` },
  { key: 'bpg', label: '블록', nick: '림 프로텍터', value: b => `하루 ${b.bpg.toFixed(1)}개` },
  { key: 'fg_pct', label: '야투율', nick: '효율형 슈터', value: b => `${(b.fg_pct ?? 0).toFixed(1)}%` },
  { key: 'fg3_pct', label: '3점슛', nick: '3점 저격수', value: b => `성공률 ${(b.fg3_pct ?? 0).toFixed(1)}%` },
  { key: 'att', label: '출석', nick: '개근 일꾼', value: b => `${Math.round(b.attendance_pct)}%` },
]

/** 출석 순위 — 같은 참가자 중 출전 기록이 있는 사람끼리(동점 1·1·3) */
function attendanceRank(brief: DraftPlayerBrief, pool: DraftPlayerBrief[]): number | null {
  if (!brief.gp) return null
  const vals = pool.filter(p => p.gp > 0).map(p => p.attendance_pct)
  return 1 + vals.filter(v => v > brief.attendance_pct).length
}

export function strengthLineOf(brief: DraftPlayerBrief | null | undefined, pool: DraftPlayerBrief[] = []): StrengthLine | null {
  if (!brief) return null
  const own = brief.nickname?.trim() || null
  if (!brief.gp) {
    return { headline: own || '새 얼굴 기대주', detail: '기록은 오늘부터 · 첫 시즌을 기대해요' }
  }
  let best: { cat: (typeof CATS)[number]; rank: number } | null = null
  for (const cat of CATS) {
    const r = cat.key === 'att' ? attendanceRank(brief, pool) : (brief.rank?.[cat.key] ?? null)
    if (r == null) continue
    // 기록이 0 인 부문은 장점이 아니다(0 끼리 공동 순위가 붙는다, 2026-12-13)
    if (cat.key !== 'att' && !((brief[cat.key] ?? 0) > 0)) continue
    if (!best || r < best.rank) best = { cat, rank: r }
  }
  if (!best) return { headline: own || '팀의 숨은 일꾼', detail: `출석 ${Math.round(brief.attendance_pct)}%` }
  const { cat, rank } = best
  const detail = rank <= 5
    ? `참가자 중 ${cat.label} ${rank}위 · ${cat.value(brief)}`
    : `가장 돋보이는 기록 · ${cat.label} ${cat.value(brief)}`
  return { headline: own || cat.nick, detail }
}
