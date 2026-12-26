// 시즌 리캡 공개 설정 (2026-12-21 운영진 · 2026-12-22 자동 공개)
//   운영진은 늘 본다. 회원에게는 올해 마지막 경기일(RECAP_LAST_DAY) 기록이 끝나는 순간 저절로 열린다
//   (판정 = lib/recap/gate.ts — 홈 카드와 화면 입구가 같은 함수를 쓴다).
export const RECAP_YEAR = 2026
export const RECAP_LAST_DAY = '2026-12-26'
/** 이만큼 마감되면 바로 연다 — 마지막 경기일(12/26)이 8경기로 끝나 9 → 8 (2026-12-26 운영진 「지금 바로 열기」) */
export const RECAP_DAY_GAMES = 8
/** 8경기보다 적게 한 날 — 마지막 기록 뒤 이만큼 조용하면 끝난 것으로 본다 */
export const RECAP_QUIET_HOURS = 3
/** 이 날까지만 미리 만들어 둔다 — 새 시즌 기록이 쌓일 때마다 지난해 리캡을 다시 만들 필요는 없다 */
export const RECAP_WARM_UNTIL = '2027-02-28'
/** 리캡 배경음악(public/ 아래 mp3) — LOVE ROCKETS(2026-12-22 운영진 · 앞에 무음 0.3초 = 폰에서 첫 음성이 잘리지 않게 · 이 길이나 곡을 바꾸면 RecapSketch 의 시각도 같이).
 *  null 로 바꾸면 소리 팝업·스피커 단추가 나오지 않는다 */
export const RECAP_MUSIC: string | null = '/recap/bgm-3.mp3'
