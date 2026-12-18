'use client'
// 드래프트 배경음악·효과음 (2026-12-04 운영진 — ElevenLabs 로 만듦, public/draft-sound/*.mp3)
// 사회자 목소리와 같은 스위치(league_drafts.voice_on)로 켜고 끈다. 목소리보다 작게 튼다.

type Bgm = 'bgm_wait' | 'bgm_lottery' | 'bgm_draft'
export type Sfx = 'curtain' | 'drumroll' | 'cheer' | 'lottery_result' | 'lottery_ball' | 'pick' | 'buzzer' | 'drumroll_only' | 'stamp'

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
// 부드럽게(2026-12-17 운영진) — 음악이 뚝 끊기거나 뚝 커지지 않게 크기를 천천히 옮긴다
const ramps = new WeakMap<HTMLAudioElement, number>()
function rampTo(a: HTMLAudioElement, to: number, ms: number, then?: () => void) {
  const old = ramps.get(a); if (old) window.clearInterval(old)
  const from = a.volume
  if (ms <= 0 || Math.abs(from - to) < 0.005) { a.volume = Math.min(1, Math.max(0, to)); then?.(); return }
  const t0 = performance.now()
  const id = window.setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms)
    a.volume = Math.min(1, Math.max(0, from + (to - from) * k))
    if (k >= 1) { window.clearInterval(id); ramps.delete(a); then?.() }
  }, 30)
  ramps.set(a, id)
}
function applyVol(ms = 250) {
  if (!bgm || !bgmId) return
  const a = bgm
  if (muteAll || userVol === 0) { rampTo(a, 0, 200, () => a.pause()); return }
  if (a.paused) a.play().catch(() => {})
  rampTo(a, effVol(bgmId), ms)
}
// 목소리가 나오면 빨리 줄이고(0.25초), 끝나면 천천히 되돌린다(0.8초)
export function duckBgm(v: boolean) { if (ducked !== v) { ducked = v; applyVol(v ? 250 : 800) } }
export function setBgmMuted(v: boolean) { muteAll = v; applyVol(0) }
export function getBgmUserVolume() { return userVol }
export function setBgmUserVolume(v: number) {
  userVol = Math.min(1, Math.max(0, v))
  try { localStorage.setItem(VOL_KEY, String(userVol)) } catch { /* ignore */ }
  applyVol(0)
}

export function playBgm(id: Bgm | null) {
  if (typeof window === 'undefined' || id === bgmId) return
  // 앞 음악은 0.7초에 걸쳐 줄인 뒤 멈춘다(뚝 끊기지 않게)
  if (bgm) { const old = bgm; rampTo(old, 0, 700, () => { try { old.pause() } catch { /* ignore */ } }) ; bgm = null }
  bgmId = id
  if (!id) return
  startTrack(id, 0, false)
}

// 지명 중 음악 = 세 곡을 차례로 이어 튼다(2026-12-18 운영진 「한 곡만 반복된다」) — 다른 장면은 한 곡 반복
// 곡 크기는 파일에서 맞췄다(평균 −20dB 안팎 · 새 곡은 ffmpeg 로 −11dB)
const PLAYLIST: Partial<Record<Bgm, string[]>> = { bgm_draft: ['bgm_draft', 'bgm_draft_2', 'bgm_draft_3'] }
function startTrack(id: Bgm, idx: number, crossfade: boolean) {
  const list = PLAYLIST[id]
  const file = list ? list[idx % list.length] : id
  const a = new Audio(`/draft-sound/${file}.mp3`)
  a.loop = !list
  a.volume = 0
  if (list) a.addEventListener('ended', () => { if (bgm === a && bgmId === id) startTrack(id, idx + 1, true) }, { once: true })
  bgm = a
  if (userVol === 0 || muteAll) return
  // 새 음악은 0에서 1.2초에 걸쳐 키운다 · 지명 중 음악은 더 작게 — 시계 소리·지명 발표 목소리를 덮지 않게
  a.play().then(() => { if (bgm === a) rampTo(a, effVol(id), crossfade ? 800 : 1200) }).catch(() => { /* 첫 터치 전이면 막힌다 — 다음 터치 때 다시 */ })
}

/** 폰은 터치 뒤에야 소리가 난다 — 막혔던 배경음악을 다시 튼다 */
export function resumeBgm() {
  const a = bgm, id = bgmId
  if (a && id && a.paused && userVol > 0 && !muteAll) a.play().then(() => { if (bgm === a) rampTo(a, effVol(id), 1200) }).catch(() => {})
}

export function playSfx(id: Sfx, volume = 0.6) {
  if (typeof window === 'undefined' || muteAll) return
  const a = new Audio(`/draft-sound/${id}.mp3`)
  a.volume = volume
  a.play().catch(() => {})
}
