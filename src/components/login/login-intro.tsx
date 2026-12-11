import { CheckCircle2 } from 'lucide-react'

const POINTS = [
  '직무·경력에 맞춘 AI 면접관의 실전 질문과 꼬리 질문',
  '음성 인식 기반 실시간 답변 기록, 면접 중에는 점수 비공개',
  '문항별 피드백과 모범 답안 핵심 포인트가 담긴 코칭 리포트',
]

export function LoginIntro() {
  return (
    <section className="flex flex-col gap-6">
      <p className="w-fit rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
        AI 모의 면접 & 피드백 코칭
      </p>
      <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance md:text-4xl">
        실전 같은 면접 연습,
        <br />
        끝나면 바로 받는 <span className="text-primary">맞춤 코칭 리포트</span>
      </h1>
      <p className="max-w-md leading-relaxed text-pretty text-muted-foreground">
        웹캠과 마이크만 있으면 언제든 모의 면접을 시작할 수 있어요. 답변이 끝나면 AI가 분석을 마치는 즉시 알림으로
        알려드립니다.
      </p>
      <ul className="flex flex-col gap-3">
        {POINTS.map((point) => (
          <li key={point} className="flex items-start gap-2.5 text-sm leading-relaxed">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            {point}
          </li>
        ))}
      </ul>
    </section>
  )
}
