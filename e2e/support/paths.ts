// E2E 공용 경로. playwright.config.ts와 테스트가 함께 쓴다.

/** real-stt 가짜 마이크 입력 음성 파일 (bash e2e/real-stt/make-answer-wav.sh 로 생성, 커밋하지 않음) */
export const REAL_STT_WAV = new URL('../real-stt/fixtures/answer-ko.wav', import.meta.url).pathname
