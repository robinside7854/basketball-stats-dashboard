// 동호회 기능 스위치 목록 — 화면(클라이언트)과 서버가 같이 쓴다(2026-11-10). 판정 정본은 settings.ts 의 buildClub.

export const FEATURE_KEYS = ['wallet', 'rsvp', 'draft', 'youtube', 'tournament', 'uniform_photos', 'bank_auto', 'monthly_roster', 'team_stats', 'awards'] as const
export type FeatureKey = typeof FEATURE_KEYS[number]
export type ClubFeatures = Record<FeatureKey, boolean>

export const FEATURE_LABELS: Record<FeatureKey, { label: string; desc: string }> = {
  wallet: { label: '월렛', desc: '포인트 충전·티켓·환불' },
  rsvp: { label: '주간 참가신청', desc: '참/불 · 팀 배치 · 마감' },
  draft: { label: '드래프트', desc: '분기 팀 뽑기' },
  youtube: { label: '영상 연동', desc: '유튜브 영상 자동 연결 · 하이라이트' },
  tournament: { label: '대회', desc: '외부 대회 기록 묶음' },
  uniform_photos: { label: '유니폼별 사진', desc: '달마다 팀 색 사진으로 바꾸기' },
  bank_auto: { label: '입금 자동 확인', desc: '은행 입금 알림으로 자동 충전' },
  monthly_roster: { label: '달별 정규 멤버', desc: '달마다 팀 소속 바꾸기' },
  team_stats: { label: '팀 기록', desc: '스탯의 「팀」 탭 · 팀 순위 · 분기 우승' },
  awards: { label: '어워즈', desc: '분기·시즌 시상(득점왕·개근상 등)' },
}


export interface ClubSettings {
  /** 경기 요일 0(일)~6(토) — 참가신청 창·마감·문구 */
  game_weekday: number
  /** 참가 정원 — null 이면 안내 안 함 */
  capacity: number | null
  /** 한 날 팀 수 */
  team_count: number
  /** 대진 자동 배정 방식 — winner_stays = 승자 잔류·2연속 휴식(미라클) · none = 손으로 */
  rotation: 'winner_stays' | 'none'
  /** 파울 기록 여부 */
  record_fouls: boolean
  /** 소속 방식 */
  roster_mode: Array<'quarter_draft' | 'monthly_regular' | 'fixed'>
  /** 입금자명에 쓸 수 없는 낱말(입금 알림 글에 늘 들어 있는 통장 이름 등) */
  bank_reserved_words: string[]
  /** 동호회 인스타그램 주소(https://www.instagram.com/…) — 있으면 홈 머리 줄에 바로가기 버튼 */
  instagram_url: string | null
  /** 기록기 자유투 방식(2026-12-25) — one_shot_2 = 2점슛 파울 1구 2점(미라클) · standard = 정식 1구 1점씩 */
  ft_mode: 'one_shot_2' | 'standard'
  /** 기록기 턴오버 종류 묻기(패스·드리블 등) — 끄면 턴오버를 바로 저장 */
  tov_kind_prompt: boolean
  /** 기록기 선발 인원 — exact5 = 팀마다 꼭 5명 · up_to_5 = 팀마다 1~5명(3대3·4대4) */
  starter_rule: 'exact5' | 'up_to_5'
  /** 박스스코어 기본 열(운영진이 고름, lib/boxscore/columns.ts 의 key) — null 이면 종전 열 */
  boxscore_cols: string[] | null
  /** 선수 개인 프로필 동호회(2026-12-26) — 이 값이 있으면 그 선수 한 명의 대회 기록 대시보드로 쓴다(홈 = 선수 프로필 · 스탯 탭 없음 · 경기 최종 점수는 손으로) */
  solo_player_id: string | null
}

/** 지금 미라클 동작 = 기본값 */
export const DEFAULT_SETTINGS: ClubSettings = {
  game_weekday: 6,
  capacity: 18,
  team_count: 3,
  rotation: 'winner_stays',
  record_fouls: false,
  roster_mode: ['quarter_draft', 'monthly_regular'],
  bank_reserved_words: ['모임통장'],
  instagram_url: null,
  ft_mode: 'one_shot_2',
  tov_kind_prompt: true,
  starter_rule: 'exact5',
  boxscore_cols: null,
  solo_player_id: null,
}

/** 선발 인원이 규칙에 맞는가 — 시작 단추·서버 쪽 확인이 같이 쓴다 */
export function starterCountOk(n: number, rule: ClubSettings['starter_rule']): boolean {
  return rule === 'up_to_5' ? n >= 1 && n <= 5 : n === 5
}
export function starterRuleText(rule: ClubSettings['starter_rule']): string {
  return rule === 'up_to_5' ? '1~5명' : '5명'
}

/** 동호회를 모를 때(화면 기본값) — 종전처럼 전부 켬 */
export const ALL_FEATURES_ON: ClubFeatures = { wallet: true, rsvp: true, draft: true, youtube: true, tournament: true, uniform_photos: true, bank_auto: true, monthly_roster: true, team_stats: true, awards: true }

/** 새 동호회 견본(2026-11-10 4단계 마법사) — 고른 뒤 상세 화면에서 하나씩 바꿀 수 있다 */
export type ClubTemplateKey = 'miracle' | 'record_only'
export const CLUB_TEMPLATES: Record<ClubTemplateKey, { label: string; desc: string; features: ClubFeatures; settings: Partial<ClubSettings> }> = {
  miracle: {
    label: '전부 쓰기',
    desc: '기록에 더해 월렛·참가신청·드래프트까지 다 켜요.',
    features: { ...ALL_FEATURES_ON },
    settings: {},
  },
  record_only: {
    label: '기록만',
    desc: '경기 기록·스탯·영상만 써요. 돈과 신청은 꺼 둬요.',
    features: { wallet: false, rsvp: false, draft: false, youtube: true, tournament: true, uniform_photos: false, bank_auto: false, monthly_roster: false, team_stats: false, awards: true },
    settings: { capacity: null, roster_mode: ['fixed'], bank_reserved_words: [], rotation: 'none' },
  },
}
