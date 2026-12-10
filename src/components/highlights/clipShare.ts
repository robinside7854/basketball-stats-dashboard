// 온볼 클립 공유 (2026-12-10 운영진) — 지금 화면 주소에 그 클립의 기록 번호(e=)를 붙여 짧은 링크로 만든다.
// 링크를 연 사람은 그 클립부터 바로 재생된다(소리는 꺼진 채 시작 · 「소리 켜기」).
// ⚠ 클립 순번(clip=)으로 공유하지 않는다 — 새 경기 클립이 위에 쌓이면 순번이 밀려 다른 장면이 열린다.
// YouTube 원본 링크 공유는 없앴다(같은 날 운영진) — 되살리지 말 것.
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { shortenUrl } from '@/lib/shortUrl'
import type { HighlightClip } from '@/lib/highlights/types'
import { hiddenByDefault, type ShotCategory } from '@/lib/highlights/clip'

/** 공유 주소에서 클립을 가리키는 칸 */
export const SHARE_CLIP_PARAM = 'e'

export function clipShareTarget(clip: Pick<HighlightClip, 'event_id'>): string {
  const u = new URL(window.location.href)
  u.searchParams.delete('clip')
  u.searchParams.set(SHARE_CLIP_PARAM, String(clip.event_id))
  return u.toString()
}

export async function shareClip(clip: HighlightClip, source: string): Promise<void> {
  if (typeof window === 'undefined' || !clip?.event_id) return
  const short = await shortenUrl(clipShareTarget(clip), { source, event_id: clip.event_id })
  try { track('highlight_share', { source }) } catch { /* ignore */ }
  // 폰은 공유 창(카카오톡 등) — 막히거나 없으면 복사
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> }
  const touch = window.matchMedia?.('(pointer: coarse)').matches
  if (touch && typeof nav.share === 'function') {
    try {
      await nav.share({ title: `${clip.player_name} 하이라이트`, url: short })
      return
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(short)
    toast.success('클립 링크 복사됨. 열면 바로 재생.')
  } catch {
    toast.error('링크 복사 실패')
  }
}

/** 주소의 e= 가 가리키는 클립의 순번 — 없으면 -1 */
export function sharedClipIndex(list: HighlightClip[], eventId: string | null): number {
  if (!eventId) return -1
  return list.findIndex(c => String(c.event_id) === eventId)
}

/** 공유받은 클립이 지금 필터에 걸려 안 보일 때 쓸 필터 유형 — 스틸은 「수비」에서만 보인다 */
export function sharedCategoryFor(clip: HighlightClip): ShotCategory | null {
  return hiddenByDefault(clip) ? 'defense' : null
}
