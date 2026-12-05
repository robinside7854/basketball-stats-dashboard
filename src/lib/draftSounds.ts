// 드래프트 효과음 — ElevenLabs 로 만든 파일(public/draft-sound, 2026-12-04 운영진).
// 종전 WebAudio 합성음(삐- 소리)은 촌스럽다고 해서 모두 파일로 바꿨다. 함수 이름·음소거 토글은 그대로.

// 소리 끄기 — 이 기기에 기억한다(새로고침해도 유지, 2026-12-04 점검). 효과음·배경음악·사회자 목소리 모두 이 값을 본다.
const MUTE_KEY = 'draft_sound_muted'
let muted = false
try { if (typeof window !== 'undefined') muted = localStorage.getItem(MUTE_KEY) === '1' } catch { /* ignore */ }
export function setMuted(m: boolean) {
  muted = m
  try { localStorage.setItem(MUTE_KEY, m ? '1' : '0') } catch { /* ignore */ }
}
export function isMuted() { return muted }
/** 예전엔 오디오 컨텍스트를 열었다 — 파일 재생이라 할 일이 없다(부르는 곳은 그대로 둔다) */
export function primeAudio() { /* no-op */ }

function play(id: string, volume = 0.6) {
  if (typeof window === 'undefined' || muted) return
  const a = new Audio(`/draft-sound/${id}.mp3`)
  a.volume = volume
  a.play().catch(() => {})
}

/** 카운트다운 째깍(마지막 초마다) */
export function playBeep(urgent = false) { play(urgent ? 'tick_urgent' : 'tick1', 0.5) }
/** 시간 끝 · 픽 확정 버저 */
export function playBuzzer() { play('buzzer', 0.6) }
/** 추첨 드럼롤 */
// 2026-12-05 운영진 「두구두구만」 — 원본 drumroll 끝의 심벌(쨍) 꼬리를 잘라내고 북소리 구간을 이어 4초로 만든 파일
export function playDrumroll() { play('drumroll_only', 0.55) }
/** 내 차례 알림 */
export function playMyTurnBeep() { play('myturn', 0.7) }
/** 채팅 새 메시지 */
export function playChatDing() { play('chat', 0.4) }
/** 추첨 결과(1픽) 팡파레 */
export function playLotteryHorn() { play('horn', 0.6) }
