// 이벤트 1건 → 박스스코어 한 줄(선수 또는 팀) 누적 — 날짜별 박스스코어와 누적 맞대결이 같이 쓴다.
//
// ⚠ 점수(pts)는 여기서 계산하지 않는다. 호출부가 `scorePoints()`(+1 판정은 `isPlusOneFor()`)로
//   구해 넘긴다 — 득점 규칙의 정본은 scoring.ts 하나여야 한다.
// ⚠ 어시스트는 이벤트의 related_player_id 쪽에 붙으므로 호출부가 따로 센다(`isAssistEvent`).

export interface BoxLine {
  pts: number; reb: number; oreb: number; dreb: number; ast: number; stl: number; blk: number
  tov: number; pf: number; fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number
  /** 속공 득점(2026-11, 판정 정본 fastBreak.ts) */
  fb_pts: number
  /** 슛 종류별 성공·시도(2026-11-15 운영진 — 박스스코어 「야투」 펼치기). 3점은 fg3m·fg3a */
  lay_m: number; lay_a: number; post_m: number; post_a: number; mid_m: number; mid_a: number
  /** 턴오버 종류별(2026-12-12 운영진 — 박스스코어 「턴오버」 펼치기, 종류는 2026-12-09 부터 기록). 합이 tov 보다 작으면 나머지는 종류 없음 */
  tov_pass: number; tov_catch: number; tov_dribble: number; tov_viol: number; tov_off: number
}

export const emptyBoxLine = (): BoxLine => ({
  pts: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
  fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, fb_pts: 0,
  lay_m: 0, lay_a: 0, post_m: 0, post_a: 0, mid_m: 0, mid_a: 0,
  tov_pass: 0, tov_catch: 0, tov_dribble: 0, tov_viol: 0, tov_off: 0,
})

/** 턴오버 종류(league_game_events.tov_kind) → BoxLine 칸 */
export const TOV_KIND_FIELD: Record<string, 'tov_pass' | 'tov_catch' | 'tov_dribble' | 'tov_viol' | 'tov_off'> = {
  pass: 'tov_pass', catch: 'tov_catch', dribble: 'tov_dribble', violation: 'tov_viol', offensive_foul: 'tov_off',
}

/** 야투(필드골) 이벤트 타입 — 자유투·앤드원 제외. 공격 유형 분석도 이 목록을 쓴다. */
export const FIELD_SHOT_TYPES: readonly string[] = ['shot_3p', 'shot_2p_mid', 'shot_layup', 'shot_post']
const SHOT_TYPES = FIELD_SHOT_TYPES

/** 성공한 야투 + 어시스트 대상이 있으면 어시스트 1개 */
export function isAssistEvent(type: string, result: string | null, relatedPlayerId: string | null): boolean {
  return !!relatedPlayerId && result === 'made' && SHOT_TYPES.includes(type)
}

/** fastBreak = 이 기록이 속공 득점인가(fastBreakIds 로 판정해 호출부가 넘긴다) */
/** tovKind = 턴오버 종류(없으면 종류 없음으로 tov 만 센다) */
export function applyEventToBoxLine(s: BoxLine, type: string, result: string | null, pts: number, fastBreak = false, tovKind: string | null = null): void {
  const made = result === 'made'
  if (made && fastBreak) s.fb_pts += pts
  switch (type) {
    case 'shot_3p':
      s.fg3a++; s.fga++
      if (made) { s.fg3m++; s.fgm++; s.pts += pts }
      break
    case 'shot_2p_mid': case 'shot_layup': case 'shot_post': {
      s.fga++
      if (made) { s.fgm++; s.pts += pts }
      const k = type === 'shot_layup' ? 'lay' : type === 'shot_post' ? 'post' : 'mid'
      s[`${k}_a`]++
      if (made) s[`${k}_m`]++
      break
    }
    case 'and_one':
      if (made) { s.pts += pts }
      break
    case 'ft_2pt': case 'ft_3pt_1': case 'ft_3pt_2': case 'free_throw':
      s.fta++
      if (made) { s.ftm++; s.pts += pts }
      break
    case 'oreb': s.oreb++; s.reb++; break
    case 'dreb': s.dreb++; s.reb++; break
    case 'steal': s.stl++; break
    case 'block': s.blk++; break
    case 'turnover': { s.tov++; const f = tovKind ? TOV_KIND_FIELD[tovKind] : undefined; if (f) s[f]++; break }
    case 'foul': s.pf++; break
  }
}

export function addBoxLine(into: BoxLine, s: BoxLine): void {
  for (const k of Object.keys(into) as (keyof BoxLine)[]) into[k] += s[k]
}
