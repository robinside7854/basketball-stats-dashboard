import BouncingBall from '@/components/league/ui/BouncingBall'
// 처음 여는 사람은 한 해 기록을 한 번에 세느라 몇 초 걸린다 — 빈 화면 대신 안내
export default function RecapLoading() {
  return (
    <div className="flex flex-col items-center justify-center gap-16px text-center break-keep" style={{ minHeight: '60vh' }}>
      <BouncingBall label="리캡 만드는 중" />
      <p className="text-lg font-black" style={{ color: 'var(--mm-ink)' }}>한 해 기록을 모으는 중</p>
      <p className="text-sm" style={{ color: 'var(--mm-muted)' }}>처음 열 때는 조금 걸려요</p>
    </div>
  )
}
