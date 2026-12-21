// 면접 진행 설정값. 화면·훅에서 숫자를 직접 쓰지 않고 이 모듈을 가져다 쓴다.
// 문항 수는 여기 두지 않는다 — 세션 상세 응답의 maxQuestions를 쓴다.

/** 문항당 답변 제한 시간(초). 대기실 안내 문구와 면접 타이머가 함께 쓴다 (5-1 화면 설계서) */
export const ANSWER_TIME_LIMIT_SEC = 90

/** 마지막 음성 인식 결과 이후 이 시간(초) 동안 말이 없으면 답변을 자동 제출한다. 마지막 카운트다운을 포함한다 (5-1 화면 설계서) */
export const SILENCE_TIMEOUT_SEC = 8

/** 침묵 자동 제출 전 화면에 보여주는 카운트다운(초). SILENCE_TIMEOUT_SEC보다 작거나 같다 */
export const SILENCE_COUNTDOWN_SEC = 3

/** 답변 본문 최대 길이 (backend SubmitAnswerRequest @Size(max = 5000)) */
export const MAX_ANSWER_TEXT_LENGTH = 5000

/** answerTimeSec 상한 (backend SubmitAnswerRequest @Max(120)) */
export const MAX_ANSWER_TIME_SEC = 120

/** 음성 인식 언어 */
export const SPEECH_LANG = 'ko-KR'
