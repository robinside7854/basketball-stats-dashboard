// 공유 열쇠 → 그 한 사람의 리캡. 화면 · 제목 · 미리보기 그림이 같은 함수를 쓴다(한 요청 안에서는 한 번만 읽는다)
import { cache } from 'react'
import { getCachedRecap } from './loadRecap'
import { readRecapShare } from './shareToken'

export const sharedRecap = cache(async (token: string) => {
  const s = readRecapShare(token)
  const data = s && await getCachedRecap(s.leagueId, s.pid, s.year)
  return data ? { ...s, data } : null
})
