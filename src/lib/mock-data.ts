export type InterviewStatus = 'IN_PROGRESS' | 'ANALYZING' | 'COMPLETED' | 'FAILED'
export type Career = 'NEW' | 'EXPERIENCED'

export const JOB_ROLES = [
  { value: 'BACKEND', label: '백엔드 개발자', description: 'API 설계, DB, 서버 아키텍처' },
  { value: 'FRONTEND', label: '프론트엔드 개발자', description: 'React, 웹 성능, 접근성' },
  { value: 'AI', label: 'AI 엔지니어', description: 'ML 모델링, LLM, MLOps' },
  { value: 'DATA', label: '데이터 엔지니어', description: '파이프라인, 웨어하우스' },
  { value: 'DEVOPS', label: 'DevOps 엔지니어', description: 'CI/CD, 클라우드 인프라' },
  { value: 'PM', label: '프로덕트 매니저', description: '문제 정의, 지표, 협업' },
] as const

export const CAREER_LABEL: Record<Career, string> = {
  NEW: '신입',
  EXPERIENCED: '경력',
}

export type InterviewQuestion = {
  id: number
  text: string
  isFollowUp: boolean
  sampleAnswer: string
}

export const INTERVIEW_QUESTIONS: InterviewQuestion[] = [
  {
    id: 1,
    text: '간단하게 자기소개와 함께 백엔드 개발자로 지원하게 된 계기를 말씀해 주세요.',
    isFollowUp: false,
    sampleAnswer:
      '안녕하세요, 사용자 경험을 뒷받침하는 안정적인 서버를 만드는 것에 관심이 많은 김지원입니다. 학부 시절 동아리 예약 서비스를 운영하면서 트래픽이 몰릴 때 서버가 멈추는 경험을 했고, 그 문제를 해결하는 과정에서 백엔드에 매력을 느꼈습니다.',
  },
  {
    id: 2,
    text: '프로젝트에서 트래픽이 몰릴 때 발생했던 성능 문제를 어떻게 진단하고 해결하셨나요?',
    isFollowUp: false,
    sampleAnswer:
      '먼저 APM으로 응답 시간이 긴 API를 찾았고, 슬로우 쿼리 로그를 확인해 보니 예약 목록 조회에서 N+1 문제가 발생하고 있었습니다. 페치 조인으로 쿼리 수를 줄이고 자주 조회되는 데이터에 Redis 캐시를 적용해 평균 응답 시간을 약 70% 개선했습니다.',
  },
  {
    id: 3,
    text: '말씀하신 Redis 캐시를 적용할 때, 캐시와 DB 간 데이터 정합성은 어떻게 보장하셨나요?',
    isFollowUp: true,
    sampleAnswer:
      '쓰기 작업이 발생하면 해당 키를 즉시 무효화하는 Cache-Aside 전략을 사용했습니다. 짧은 TTL을 함께 설정해서 무효화가 누락되더라도 오래된 데이터가 오래 남지 않도록 했습니다.',
  },
  {
    id: 4,
    text: 'RESTful API를 설계할 때 가장 중요하게 생각하는 원칙은 무엇인가요?',
    isFollowUp: false,
    sampleAnswer:
      '리소스 중심의 일관된 URI 설계와 HTTP 메서드의 의미를 정확히 지키는 것을 가장 중요하게 생각합니다. 또한 상태 코드와 에러 응답 포맷을 통일해서 클라이언트가 예측 가능하게 사용할 수 있도록 합니다.',
  },
  {
    id: 5,
    text: '팀원과 기술적인 의견 충돌이 있었던 경험과, 이를 어떻게 해결했는지 말씀해 주세요.',
    isFollowUp: false,
    sampleAnswer:
      'ORM 도입 여부로 의견이 갈린 적이 있었습니다. 각자의 주장을 정리한 뒤 실제 쿼리 성능과 개발 생산성을 비교하는 작은 PoC를 진행했고, 데이터를 바탕으로 합의할 수 있었습니다.',
  },
]

export type QuestionFeedback = {
  question: string
  isFollowUp: boolean
  answer: string
  score: number
  feedback: string
  keyPoints: string[]
}

export const REPORT = {
  role: '백엔드 개발자',
  career: 'NEW' as Career,
  date: '2026.04.12',
  duration: '18분 42초',
  totalScore: 82,
  categories: [
    { label: '직무 전문성', score: 85 },
    { label: '논리적 구성', score: 80 },
    { label: '전달력', score: 78 },
    { label: '문제 해결력', score: 86 },
  ],
  summary:
    '실무 경험을 바탕으로 성능 문제를 구체적인 수치와 함께 설명한 점이 돋보였습니다. 다만 꼬리 질문에서 캐시 정합성 전략의 트레이드오프를 설명하는 부분이 다소 짧았고, 답변 초반에 결론을 먼저 제시하는 두괄식 구성을 연습하면 전달력이 더욱 좋아질 것입니다.',
  strengths: [
    'N+1 문제 해결 과정을 원인 → 조치 → 결과(응답 시간 70% 개선) 순서로 명확히 설명했습니다.',
    '협업 갈등 상황에서 데이터 기반 PoC로 합의를 이끈 경험이 설득력 있었습니다.',
    '전반적으로 안정적인 말하기 속도와 차분한 태도를 유지했습니다.',
  ],
  improvements: [
    'Cache-Aside 외의 전략(Write-Through 등)과 비교한 선택 근거를 함께 제시해 보세요.',
    '자기소개가 다소 길었습니다. 핵심 역량 2~3개를 중심으로 1분 내외로 압축해 보세요.',
    'REST 설계 원칙 답변에 실제 프로젝트 적용 사례를 덧붙이면 신뢰도가 높아집니다.',
  ],
  questions: [
    {
      question: INTERVIEW_QUESTIONS[0].text,
      isFollowUp: false,
      answer: INTERVIEW_QUESTIONS[0].sampleAnswer,
      score: 78,
      feedback:
        '지원 동기가 경험과 잘 연결되어 있습니다. 다만 본인의 강점이 무엇인지 한 문장으로 먼저 제시하면 인상이 더 선명해집니다.',
      keyPoints: ['핵심 강점 한 문장 요약', '경험 기반의 지원 동기', '입사 후 기여 방향'],
    },
    {
      question: INTERVIEW_QUESTIONS[1].text,
      isFollowUp: false,
      answer: INTERVIEW_QUESTIONS[1].sampleAnswer,
      score: 90,
      feedback: '문제 진단 도구, 원인, 해결책, 정량적 결과까지 모두 갖춘 훌륭한 답변입니다.',
      keyPoints: ['모니터링 도구로 병목 식별', '쿼리 최적화(페치 조인, 인덱스)', '캐시 도입과 정량적 개선 수치'],
    },
    {
      question: INTERVIEW_QUESTIONS[2].text,
      isFollowUp: true,
      answer: INTERVIEW_QUESTIONS[2].sampleAnswer,
      score: 74,
      feedback:
        '선택한 전략은 적절하지만, 동시성 상황에서 발생할 수 있는 문제와 대안 전략 비교가 빠져 있어 깊이가 아쉽습니다.',
      keyPoints: ['Cache-Aside vs Write-Through 비교', '동시 쓰기 시 경쟁 조건', 'TTL과 무효화 전략의 조합'],
    },
    {
      question: INTERVIEW_QUESTIONS[3].text,
      isFollowUp: false,
      answer: INTERVIEW_QUESTIONS[3].sampleAnswer,
      score: 80,
      feedback: '원칙은 정확하게 알고 있습니다. 버저닝, 페이지네이션 등 실무 고려 사항을 추가하면 좋습니다.',
      keyPoints: ['리소스 중심 URI', 'HTTP 메서드·상태 코드의 의미', 'API 버저닝과 에러 포맷 표준화'],
    },
    {
      question: INTERVIEW_QUESTIONS[4].text,
      isFollowUp: false,
      answer: INTERVIEW_QUESTIONS[4].sampleAnswer,
      score: 88,
      feedback:
        '갈등을 감정이 아닌 데이터로 풀어낸 접근이 인상적입니다. 결과적으로 팀에 어떤 영향이 있었는지 덧붙이면 완벽합니다.',
      keyPoints: ['상대 의견 경청과 정리', '객관적 근거(PoC) 기반 합의', '결과와 배운 점 공유'],
    },
  ] satisfies QuestionFeedback[],
}

export type HistoryItem = {
  id: string
  date: string
  role: string
  career: Career
  status: InterviewStatus
  score: number | null
}

export const HISTORY: HistoryItem[] = [
  { id: 'iv-1042', date: '2026.04.12', role: '백엔드 개발자', career: 'NEW', status: 'COMPLETED', score: 82 },
  { id: 'iv-1039', date: '2026.04.11', role: '백엔드 개발자', career: 'NEW', status: 'ANALYZING', score: null },
  { id: 'iv-1031', date: '2026.04.08', role: 'AI 엔지니어', career: 'NEW', status: 'FAILED', score: null },
  {
    id: 'iv-1027',
    date: '2026.04.05',
    role: '프론트엔드 개발자',
    career: 'EXPERIENCED',
    status: 'IN_PROGRESS',
    score: null,
  },
  { id: 'iv-1018', date: '2026.03.29', role: '백엔드 개발자', career: 'NEW', status: 'COMPLETED', score: 71 },
  { id: 'iv-1004', date: '2026.03.21', role: '백엔드 개발자', career: 'NEW', status: 'COMPLETED', score: 64 },
]
