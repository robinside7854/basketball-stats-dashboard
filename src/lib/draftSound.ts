'use client'
// 드래프트 배경음악·효과음 (2026-12-04 운영진 — ElevenLabs 로 만듦, public/draft-sound/*.mp3)
// 사회자 목소리와 같은 스위치(league_drafts.voice_on)로 켜고 끈다. 목소리보다 작게 튼다.

type Bgm = 'bgm_wait' | 'bgm_lottery' | 'bgm_draft'
export type Sfx = 'curtain' | 'drumroll' | 'cheer' | 'pick' | 'buzzer'

let bgm: HTMLAudioElement | null = null
let bgmId: Bgm | null = null

export function playBgm(id: Bgm | null) {
  if (typeof window === 'undefined' || id === bgmId) return
  if (bgm) { try { bgm.pause() } catch { /* ignore */ } bgm = null }
  bgmId = id
  if (!id) return
  const a = new Audio(`/draft-sound/${id}.mp3`)
  a.loop = true
  // 지명 중 음악은 더 작게 — 시계 소리·지명 발표 목소리를 덮지 않게
  a.volume = id === 'bgm_draft' ? 0.13 : 0.25
  bgm = a
  a.play().catch(() => { /* 첫 터치 전이면 막힌다 — 다음 터치 때 다시 */ })
}

/** 폰은 터치 뒤에야 소리가 난다 — 막혔던 배경음악을 다시 튼다 */
export function resumeBgm() {
  if (bgm && bgm.paused) bgm.play().catch(() => {})
}

export function playSfx(id: Sfx, volume = 0.6) {
  if (typeof window === 'undefined') return
  const a = new Audio(`/draft-sound/${id}.mp3`)
  a.volume = volume
  a.play().catch(() => {})
}
