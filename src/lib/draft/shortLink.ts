// 드래프트 초대 짧은 링크(2026-12-16 운영진 「알파벳 조합이 아닌 깔끔한 링크」)
//   /draft/<동호회 주소>/<분기 이름>  예) /draft/miracle/27-1Q
//   → 그 동호회 리그의 드래프트 탭(/league/<org>/<리그 주소>/draft?q=<분기 id>)으로 보낸다.
//   분기 이름의 점(27.1Q)은 주소에서 하이픈으로 쓴다 — 메신저가 끝의 점을 링크에서 떼는 일이 있다.
import { createClient } from '@/lib/supabase/admin'

export { quarterSlug, draftShortPath } from './shortLinkPath'

const norm = (s: string) => s.normalize('NFC').toUpperCase().replace(/[.\-_\s]+/g, '')

export interface DraftShortTarget {
  leagueId: string
  leagueSlug: string | null
  orgSlug: string
  quarterId: string
  quarterName: string
  /** 원래 드래프트 탭 주소(앞 주소 없이) */
  path: string
}

/** 짧은 링크 풀기 — 못 찾으면 null. 같은 이름 분기가 여럿이면 드래프트 세션이 있는 쪽 · 늦게 만든 쪽 */
export async function resolveDraftShortLink(orgSlug: string, qSlug: string): Promise<DraftShortTarget | null> {
  const org = decodeURIComponent(orgSlug).trim()
  const want = norm(decodeURIComponent(qSlug))
  if (!org || !want || want.length > 20) return null
  const sb = createClient()
  const { data: leagues } = await sb.from('leagues').select('id, slug, org_slug').eq('org_slug', org)
  const ids = (leagues ?? []).map(l => l.id as string)
  if (!ids.length) return null
  const { data: qs } = await sb.from('league_quarters').select('id, name, league_id, created_at').in('league_id', ids)
  const hits = (qs ?? []).filter(q => norm(String(q.name ?? '')) === want)
  if (!hits.length) return null
  let pick = hits[0]
  if (hits.length > 1) {
    const { data: ds } = await sb.from('league_drafts').select('quarter_id').in('quarter_id', hits.map(h => h.id))
    const withDraft = new Set((ds ?? []).map(d => d.quarter_id as string))
    pick = [...hits].sort((a, b) => (withDraft.has(b.id) ? 1 : 0) - (withDraft.has(a.id) ? 1 : 0) || String(b.created_at).localeCompare(String(a.created_at)))[0]
  }
  const lg = (leagues ?? []).find(l => l.id === pick.league_id)!
  const seg = (lg.slug as string | null) || (lg.id as string)
  return {
    leagueId: lg.id as string, leagueSlug: (lg.slug as string | null) ?? null, orgSlug: org,
    quarterId: pick.id as string, quarterName: String(pick.name),
    path: `/league/${encodeURIComponent(org)}/${encodeURIComponent(seg)}/draft?q=${pick.id}`,
  }
}
