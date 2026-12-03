// 드래프트 배경음악(2026-12-03 운영진) — public/draft-bgm/bgm.mp3 를 잔잔하게 반복.
// 나레이션이 나오는 동안은 소리를 더 줄인다(ducking) — 목소리가 묻히지 않게.
// 파일이 없으면 아무 소리도 안 낸다.
const BASE = 0.14
const DUCK = 0.035
let el: HTMLAudioElement | null = null
let on = false
let ducked = false

function target() { return ducked ? DUCK : BASE }
function fade(to: number) {
  if (!el) return
  const a = el
  const step = () => {
    const d = to - a.volume
    if (Math.abs(d) < 0.01) { a.volume = to; return }
    a.volume = Math.max(0, Math.min(1, a.volume + Math.sign(d) * 0.01))
    window.setTimeout(step, 25)
  }
  step()
}

export function isBgmOn() {
  try { return localStorage.getItem('draft_bgm_on') === '1' } catch { return false }
}
/** 사용자가 누를 때 부른다(자동 재생 규칙) */
export function setBgm(next: boolean) {
  try { localStorage.setItem('draft_bgm_on', next ? '1' : '0') } catch { /* ignore */ }
  on = next
  if (typeof window === 'undefined') return
  if (!next) { el?.pause(); return }
  if (!el) { el = new Audio('/draft-bgm/bgm.mp3'); el.loop = true; el.volume = 0 }
  el.play().then(() => fade(target())).catch(() => {})
}
/** 나레이션 시작·끝에 draftVoice 가 부른다 */
export function duckBgm(d: boolean) {
  ducked = d
  if (on && el) fade(target())
}
