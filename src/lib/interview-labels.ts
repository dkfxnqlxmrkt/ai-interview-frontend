// 면접 세션 입력값(직군·경력)의 화면 표시용 라벨. 값 타입은 API 타입 모듈을 따른다.
import type { CategoryScores, Experience, Occupation } from '@/api/types'

export type OccupationOption = {
  value: Occupation
  label: string
  description: string
}

/** AI Hub 직군 코드 7개 (contracts.md 3-1) */
export const OCCUPATION_LABEL: Record<Occupation, string> = {
  BM: '경영·사무',
  SM: '영업·판매',
  PS: '공공·서비스',
  RND: '건설·제조·연구개발',
  ICT: '정보통신(IT)',
  ARD: '예술·디자인',
  MM: '생산·정비',
}

/** 직군 선택지. 화면 표시 순서 */
export const OCCUPATION_OPTIONS: readonly OccupationOption[] = [
  { value: 'BM', label: OCCUPATION_LABEL.BM, description: '기획, 인사, 재무, 회계, 총무' },
  { value: 'SM', label: OCCUPATION_LABEL.SM, description: '영업 관리, 마케팅, 고객 응대' },
  { value: 'PS', label: OCCUPATION_LABEL.PS, description: '공공 행정, 교육, 보건, 서비스' },
  { value: 'RND', label: OCCUPATION_LABEL.RND, description: '설계, 공정, 품질, 연구' },
  { value: 'ICT', label: OCCUPATION_LABEL.ICT, description: '소프트웨어 개발, 데이터, 인프라' },
  { value: 'ARD', label: OCCUPATION_LABEL.ARD, description: '시각·제품 디자인, 콘텐츠 제작' },
  { value: 'MM', label: OCCUPATION_LABEL.MM, description: '생산 관리, 설비 운영, 정비' },
]

/** 경력 구분 표시 순서 */
export const EXPERIENCE_OPTIONS: readonly Experience[] = ['NEW', 'EXPERIENCED']

export const EXPERIENCE_LABEL: Record<Experience, string> = {
  NEW: '신입',
  EXPERIENCED: '경력',
}

/** 리포트 범주 4개 (contracts.md 4장). 화면 표시 순서 */
export const CATEGORY_OPTIONS: readonly { key: keyof CategoryScores; label: string }[] = [
  { key: 'expertise', label: '직무 전문성' },
  { key: 'logic', label: '논리성' },
  { key: 'communication', label: '전달력' },
  { key: 'attitude', label: '태도·인성' },
]
