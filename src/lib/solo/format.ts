// 선수 개인 프로필 숫자 표기 — 서버·클라이언트 조각이 같이 쓴다
export const per = (v: number, gp: number) => (gp > 0 ? (v / gp).toFixed(1) : '–')
export const pct = (m: number, a: number) => (a > 0 ? `${Math.round(m / a * 100)}%` : '–')
