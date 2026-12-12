import { HistoryView } from '@/components/history/history-view'
import { ProfileSection } from '@/components/history/profile-section'

export function HistoryPage() {
  return (
    <>
      <title>내 면접 이력 | ai-interview</title>
      <div className="mx-auto max-w-5xl px-4 pt-8">
        <ProfileSection />
      </div>
      <HistoryView />
    </>
  )
}
