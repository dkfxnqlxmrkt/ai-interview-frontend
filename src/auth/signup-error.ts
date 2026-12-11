// 회원가입은 성공(201)했지만 이어지는 자동 로그인(login·프로필 조회)이 실패했을 때의 에러.
// 화면은 이 에러를 가입 실패와 구분해 "로그인해 주세요" 안내로 바꾼다 (같은 아이디로 재가입하면 DUPLICATE_LOGIN_ID).

export const SIGNUP_LOGIN_FAILED_MESSAGE = '가입은 완료되었습니다. 로그인해 주세요.'

export class SignupLoginFailedError extends Error {
  /** 가입에 쓴 아이디. 로그인 화면에 미리 채울 때 쓴다 */
  readonly loginId: string
  /** 자동 로그인 단계에서 발생한 원래 에러 (보통 ApiError) */
  override readonly cause: unknown

  constructor(loginId: string, cause: unknown) {
    super(SIGNUP_LOGIN_FAILED_MESSAGE)
    this.name = 'SignupLoginFailedError'
    this.loginId = loginId
    this.cause = cause
  }
}

export function isSignupLoginFailedError(error: unknown): error is SignupLoginFailedError {
  return error instanceof SignupLoginFailedError
}
