// 드래프트 짧은 초대 링크 만들기 — 화면(브라우저)에서도 쓰므로 서버 코드를 섞지 않는다. 풀기는 shortLink.ts
/** 분기 이름 → 주소 조각(27.1Q → 27-1Q) */
export function quarterSlug(name: string): string {
  return name.trim().replace(/[.\s_]+/g, '-')
}

/** 짧은 링크 길(앞 주소 없이) */
export function draftShortPath(orgSlug: string, quarterName: string): string {
  return `/draft/${encodeURIComponent(orgSlug)}/${encodeURIComponent(quarterSlug(quarterName))}`
}

