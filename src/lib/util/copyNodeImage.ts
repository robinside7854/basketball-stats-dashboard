'use client'
// 화면 밖에 그린 카드를 그림으로 클립보드에 복사 — 카톡에 바로 붙여 넣기(RsvpShareCard 와 같은 방식).
//   iOS 사파리는 클릭 순간 ClipboardItem 을 만들어야 해서 그림은 약속(Promise)으로 넘긴다.
//   클립보드가 안 되는 브라우저만 공유 창 → 내려받기로 물러난다.
//   결과: 'copied' | 'shared' | 'downloaded' | 'cancelled' — 실패면 throw.
export async function copyNodeImage(node: HTMLElement, fileName: string, title: string, bg = '#ffffff'): Promise<'copied' | 'shared' | 'downloaded' | 'cancelled'> {
  const blobP = import('html-to-image')
    .then(({ toBlob }) => toBlob(node, { pixelRatio: 2, backgroundColor: bg, cacheBust: true,
      // 화면 밖(fixed·left −10000px)에 둔 복제본은 위치까지 복사돼 그림이 비어 검게 나왔다 — 그림 안에선 제자리로
      style: { position: 'static', left: '0', top: '0', margin: '0' } }))
    .then(b => { if (!b) throw new Error('빈 그림'); return b })
  const CI = (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem
  if (CI && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new CI({ 'image/png': blobP })])
      return 'copied'
    } catch (e) { console.warn('[copy-image] 클립보드 복사 실패 — 다른 방법으로', e) }
  }
  const blob = await blobP
  const file = new File([blob], fileName, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try { await nav.share({ files: [file], title }); return 'shared' }
    catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled' }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = fileName
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return 'downloaded'
}
