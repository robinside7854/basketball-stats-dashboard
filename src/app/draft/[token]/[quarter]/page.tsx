// 드래프트 초대 짧은 링크 화면 — /draft/<동호회>/<분기>(예: /draft/miracle/27-1Q, 2026-12-16 운영진).
//   메신저 미리보기가 이 주소의 그림(같은 폴더 opengraph-image)을 읽어야 하므로 서버가 바로 넘기지(redirect) 않고
//   화면을 한 번 그린 뒤 브라우저가 드래프트 탭으로 옮긴다. 미리보기 글에는 동호회 이름을 넣지 않는다(비공개 리그 규칙).
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { resolveDraftShortLink } from '@/lib/draft/shortLink'
import GoNow from './GoNow'

export const dynamic = 'force-dynamic'

type P = { params: Promise<{ token: string; quarter: string }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { token, quarter } = await params
  const t = await resolveDraftShortLink(token, quarter).catch(() => null)
  if (!t) return { title: '온볼 드래프트' }
  const title = `${t.quarterName} 드래프트 초대`
  const description = '팀장·운영진은 로그인하면 자기 자리로 들어가요.'
  return { title, description, openGraph: { title, description }, twitter: { card: 'summary_large_image', title, description }, robots: { index: false } }
}

export default async function DraftShortLinkPage({ params }: P) {
  const { token, quarter } = await params
  const t = await resolveDraftShortLink(token, quarter).catch(() => null)
  if (!t) notFound()
  return <GoNow to={t.path} label={`${t.quarterName} 드래프트`} />
}
