'use client'
// 드래프트 배경음악·효과음 (2026-12-04 운영진 — ElevenLabs 로 만듦, public/draft-sound/*.mp3)
// 사회자 목소리와 같은 스위치(league_drafts.voice_on)로 켜고 끈다. 목소리보다 작게 튼다.

type Bgm = 'bgm_wait' | 'bgm_lottery' | 'bgm_draft'
export type Sfx = 'curtain' | 'drumroll' | 'cheer' | 'lottery_result' | 'lottery_ball' | 'pick' | 'buzzer' | 'drumroll_only'

let bgm: HTMLAudioElement | null = null
let bgmId: Bgm | null = null

// 사람마다 배경음악 크기(0 = 끔 ~ 1) — 이 기기에만 저장(2026-12-04 운영진)
const VOL_KEY = 'draft_bgm_vol'
let userVol = 1
try { if (typeof window !== 'undefined') { const v = parseFloat(localStorage.getItem(VOL_KEY) ?? ''); if (Number.isFinite(v)) userVol = Math.min(1, Math.max(0, v)) } } catch { /* ignore */ }
// 기본 크기를 낮췄다(2026-12-04 운영진) · 사회자 목소리가 나오는 동안은 더 작게(duck)
const baseVol = (id: Bgm) => (id === 'bgm_draft' ? 0.07 : 0.14)
let ducked = false
let muteAll = false   // 화면 위 소리 끄기 단추 — 효과음과 같이 배경음악도 끈다
const effVol = (id: Bgm) => (muteAll ? 0 : baseVol(id) * userVol * (ducked ? 0.35 : 1))
function applyVol() {
  if (!bgm || !bgmId) return
  bgm.volume = effVol(bgmId)
  if (muteAll || userVol === 0) bgm.pause(); else if (bgm.paused) bgm.play().catch(() => {})
}
export function duckBgm(v: boolean) { if (ducked !== v) { ducked = v; applyVol() } }
export function setBgmMuted(v: boolean) { muteAll = v; applyVol() }
export function getBgmUserVolume() { return userVol }
export function setBgmUserVolume(v: number) {
  userVol = Math.min(1, Math.max(0, v))
  try { localStorage.setItem(VOL_KEY, String(userVol)) } catch { /* ignore */ }
  applyVol()
}

export function playBgm(id: Bgm | null) {
  if (typeof window === 'undefined' || id === bgmId) return
  if (bgm) { try { bgm.pause() } catch { /* ignore */ } bgm = null }
  bgmId = id
  if (!id) return
  const a = new Audio(`/draft-sound/${id}.mp3`)
  a.loop = true
  // 지명 중 음악은 더 작게 — 시계 소리·지명 발표 목소리를 덮지 않게
  a.volume = effVol(id)
  bgm = a
  if (userVol === 0 || muteAll) return
  a.play().catch(() => { /* 첫 터치 전이면 막힌다 — 다음 터치 때 다시 */ })
}

/** 폰은 터치 뒤에야 소리가 난다 — 막혔던 배경음악을 다시 튼다 */
export function resumeBgm() {
  if (bgm && bgm.paused && userVol > 0 && !muteAll) bgm.play().catch(() => {})
}

export function playSfx(id: Sfx, volume = 0.6) {
  if (typeof window === 'undefined' || muteAll) return
  const a = new Audio(`/draft-sound/${id}.mp3`)
  a.volume = volume
  a.play().catch(() => {})
}
