/** 점수 표시: 소수 첫째 자리까지 (87.5, 90). null이면 '-' */
export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return '-'
  return String(Math.round(score * 10) / 10)
}

/** 0~100으로 자른 값 (막대·원 그래프 비율용) */
export function clampScore(score: number): number {
  return Math.min(100, Math.max(0, score))
}
