// 시즌 리캡 공개 설정 (2026-12-21 운영진 · 2026-12-22 자동 공개)
//   운영진은 늘 본다. 회원에게는 올해 마지막 경기일(RECAP_LAST_DAY) 기록이 끝나는 순간 저절로 열린다
//   (판정 = lib/recap/gate.ts — 홈 카드와 화면 입구가 같은 함수를 쓴다).
export const RECAP_YEAR = 2026
export const RECAP_LAST_DAY = '2026-12-26'
/** 평소 하루 경기 수 — 이만큼 마감되면 바로 연다 */
export const RECAP_DAY_GAMES = 9
/** 9경기보다 적게 한 날 — 마지막 기록 뒤 이만큼 조용하면 끝난 것으로 본다 */
export const RECAP_QUIET_HOURS = 3
/** 이 날까지만 미리 만들어 둔다 — 새 시즌 기록이 쌓일 때마다 지난해 리캡을 다시 만들 필요는 없다 */
export const RECAP_WARM_UNTIL = '2027-02-28'
/** 리캡 배경음악(public/ 아래 mp3) — 운영진이 정해 주면 넣는다. null 이면 회원에게는 소리 팝업·소리 단추가 나오지 않는다 */
export const RECAP_MUSIC: string | null = null
/** 음악을 정하기 전 — 운영진 미리보기에서만 쓰는 임시 곡(드래프트 음악) */
export const RECAP_MUSIC_TEMP = '/draft-sound/bgm_wait.mp3'
