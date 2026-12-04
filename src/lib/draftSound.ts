'use client'
// 드래프트 배경음악·효과음 (2026-12-04 운영진 — ElevenLabs 로 만듦, public/draft-sound/*.mp3)
// 사회자 목소리와 같은 스위치(league_drafts.voice_on)로 켜고 끈다. 목소리보다 작게 튼다.

type Bgm = 'bgm_wait' | 'bgm_lottery'
export type Sfx = 'curtain' | 'drumroll' | 'cheer' | 'pick' | 'tick' | 'buzzer'

let bgm: HTMLAudioElement | null = null
let bgmId: Bgm | null = null

export function playBgm(id: Bgm | null) {
  if (typeof window === 'undefined' || id === bgmId) return
  if (bgm) { try { bgm.pause() } catch { /* ignore */ } bgm = null }
  bgmId = id
  if (!id) return
  const a = new Audio(`/draft-sound/${id}.mp3`)
  a.loop = true
  a.volume = 0.25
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
