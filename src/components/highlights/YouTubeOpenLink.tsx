// 클립의 YouTube 원본 주소(그 시각) — 숏폼 후보 저장에만 쓴다(ShortformMarkButton).
// 「YouTube에서 열기」 단추와 YouTube 링크 공유는 2026-12-10 운영진 결정으로 없앴다 — 공유는 온볼 링크(clipShare.ts)만. 되살리지 말 것.
import type { HighlightClip } from '@/lib/highlights/types'

export function youtubeWatchUrl(clip: Pick<HighlightClip, 'video_id' | 'clip_start'>): string {
  const t = Math.max(0, Math.floor(clip.clip_start))
  return `https://www.youtube.com/watch?v=${encodeURIComponent(clip.video_id)}&t=${t}s`
}
