// 시즌 시상(2026-12-26 운영진) — 송년회에서 준 상 가운데 기록 순위로 저절로 나오지 않는 것.
//   출처 = 송년회 기획 시트 「온볼어워즈」 탭(발표 장표와 같음). 시즌 MVP 는 seasonMvp.ts 에 따로 둔다(선수 카드·리캡도 쓴다).
//   어워즈 화면의 그 해 「전체」에만 보인다. 새 해 상이 정해지면 여기 한 덩어리 더한다. 기록상(득점왕 등)은 화면이 계산하므로 넣지 않는다.
//   (2026-12-26 운영진) 릴스 스타 뺌 · 철강왕 넣음. 선수 카드 = 머리에는 CARD_HONORS 만, 「수상」 탭에는 전부(awardWinners.ts).
export type SeasonHonor = { key: string; title: string; desc: string; players: string[] }
export type SeasonHonors = { year: number; teams: SeasonHonor[]; specials: SeasonHonor[] }

/** 선수 카드 머리에 다는 상(2026-12-26 운영진) — 시즌 MVP 는 seasonMvp.ts */
export const CARD_HONORS = ['first', 'second', 'def_first', 'def_second', 'mip']

const P = {
  천세원: '23c180f8-4e03-4e40-9f5b-098b8b38e16f', 박현욱: '3679abf1-4fcb-4213-ae91-11d18ba21643',
  김로빈: 'de588497-78ed-472c-b3b0-f2b43c63e506', 구범준: '82c13bbf-014e-4045-b06c-4f15fe5fe129',
  김성현: '060df61a-4c82-40e4-b483-a796dea75620', 김민수: '34aa6e92-22b0-4061-98db-579c57917f60',
  이수진: '99acaaa2-cbfe-4641-a4a8-12e135917c5e', 이채민: 'eaecfb92-fb0e-4a58-a8c7-42fcdae55cbc',
  변원식: '220f050d-dfba-42b4-9dec-ef72dfbdfb28', 유승원: 'c20c022d-4e05-455b-a6ab-5e8e643ad5a0',
  문상혁: '2077658c-8f5f-40c7-9f6f-0b56e1c60041', 김종수: '09f8bcea-6340-4cdd-8d6a-a9406b5e0f4b',
  성원준: '9b7be9fe-bc17-49f6-b840-3f395dfa01ad', 박수정: '12db89eb-84b9-48ff-a04c-aa200dc6c8d4',
  강경호: '53c5fa1c-4f15-489b-8183-cd51779db755', 정경윤: '7b8bafdd-c527-4567-9925-e641d5c28324',
  장준태: 'df012144-30cc-4d59-a887-a10a2e7a6a78', 이대원: 'b739f712-944c-42c4-b688-7c986ea8a6e6',
}

export const SEASON_HONORS: Record<string, SeasonHonors[]> = {
  // 미라클
  'ec4b250b-e3ab-4f7e-a83d-9d9cb6816981': [
    {
      year: 2026,
      teams: [
        { key: 'first', title: '퍼스트팀', desc: '포지션별 최우수 선수', players: [P.천세원, P.박현욱, P.김로빈, P.구범준, P.김성현] },
        { key: 'second', title: '세컨드팀', desc: '포지션별 우수 선수', players: [P.김민수, P.이수진, P.이채민, P.변원식, P.유승원] },
        { key: 'def_first', title: '디펜시브 퍼스트팀', desc: '수비 최우수 선수', players: [P.천세원, P.김민수, P.김로빈, P.김성현, P.문상혁] },
        { key: 'def_second', title: '디펜시브 세컨드팀', desc: '수비 우수 선수', players: [P.박현욱, P.김종수, P.성원준, P.구범준, P.유승원] },
      ],
      specials: [
        { key: 'dpoy', title: 'DPOY', desc: '최고의 수비 선수', players: [P.김민수] },
        { key: 'xfactor', title: 'X-Factor', desc: '보이지 않는 기여 1위', players: [P.성원준] },
        { key: 'mip', title: 'MIP', desc: '하반기에 가장 성장', players: [P.유승원] },
        { key: 'rookie', title: '신인왕', desc: '올해 입단 · 공동 수상', players: [P.정경윤, P.장준태] },
        { key: 'sportsmanship', title: '스포츠맨십', desc: '매너 1위 · 8인 투표', players: [P.박수정] },
        { key: 'unselfish', title: '양보맨', desc: '득점 대비 어시스트', players: [P.강경호] },
        { key: 'mood', title: '분위기 메이커', desc: '운영진 선정', players: [P.이대원] },
        { key: 'ironman', title: '철강왕', desc: '출석률 1위', players: [P.김성현] },
      ],
    },
  ],
}
