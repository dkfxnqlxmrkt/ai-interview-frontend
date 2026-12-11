import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { hasErrorCode, isAbortError } from '@/api/errors'
import { finishSession, getSession, requestNextQuestion, submitAnswer } from '@/api/interviews'
import { clearSessionHandoff, updateSessionHandoffQuestion } from '@/api/session-handoff'
import type { CreateSessionResponse, Question, SessionStatus, SubmitAnswerRequest } from '@/api/types'
import { MAX_ANSWER_TEXT_LENGTH, MAX_ANSWER_TIME_SEC } from '@/lib/interview-config'

/** 실패한 단계. 재시도 버튼이 이 단계부터 다시 진행한다 */
export type FailedStep = 'submit' | 'next' | 'finish'

/**
 * 면접 진행 단계.
 * - `answering`: 답변 중 (타이머·STT 동작)
 * - `submitting`: 답변 제출 중
 * - `loading-next`: 답변 202 후 다음 질문 생성 중
 * - `finishing`: 종료(finish) 요청 중
 * - `failed`: 요청 실패. 재시도 안내
 * - `closed`: 세션이 이미 진행 중이 아님 (다른 탭에서 종료 등). 리포트로 안내
 */
export type InterviewPhase =
  | { kind: 'answering' }
  | { kind: 'submitting' }
  | { kind: 'loading-next' }
  | { kind: 'finishing' }
  | { kind: 'failed'; step: FailedStep; error: unknown }
  | { kind: 'closed'; status: SessionStatus }

export interface InterviewLoop {
  question: Question
  maxQuestions: number
  phase: InterviewPhase
  /** 현재 질문이 마지막 문항인지 (step === maxQuestions) */
  isLast: boolean
  /** 현재 질문의 답변을 제출한다. 한 문항에 한 번만 보낸다 (이미 보냈으면 무시) */
  submit: (answerText: string, answerTimeSec: number) => void
  /** 면접을 끝낸다. 현재 문항에 입력한 답변이 있으면 먼저 제출하고 202 후 종료한다 */
  finish: (pendingAnswer?: { answerText: string; answerTimeSec: number }) => void
  /** 실패한 단계를 다시 시도한다 (사용자 버튼. 자동 재시도하지 않음) */
  retry: () => void
  /** 종료 실패 안내를 닫고 현재 문항 답변으로 돌아갈 수 있는지 (현재 문항을 아직 제출하지 않았을 때) */
  canDismiss: boolean
  /** 종료 실패 안내(NO_ANSWER_SUBMITTED 등)를 닫고 답변으로 돌아간다 */
  dismiss: () => void
}

function clampAnswer(answerText: string, answerTimeSec: number) {
  return {
    answerText: answerText.trim().slice(0, MAX_ANSWER_TEXT_LENGTH),
    answerTimeSec: Math.min(MAX_ANSWER_TIME_SEC, Math.max(0, Math.round(answerTimeSec))),
  }
}

/**
 * 면접 루프: 답변 제출(202) → 다음 질문 또는 종료(finish 202) → 리포트 화면.
 *
 * 타이밍 규칙 (contracts.md 7장):
 * - 다음 질문은 답변 202를 받은 뒤에 요청한다.
 * - 종료는 마지막 답변 202를 받은 뒤에 요청한다 (먼저 처리되면 그 답변이 SKIPPED가 된다).
 * - 409·503·504는 사용자에게 재시도 안내. 자동 재시도하지 않는다.
 * - 재시도는 같은 qaLogId·본문을 다시 보낸다. 이미 저장됐으면 409 ANSWER_ALREADY_SUBMITTED → 성공으로 보고 진행한다.
 */
export function useInterviewLoop(sessionId: number, handoff: CreateSessionResponse): InterviewLoop {
  const navigate = useNavigate()
  const maxQuestions = handoff.maxQuestions
  const [question, setQuestion] = useState<Question>(handoff.question)
  const [phase, setPhase] = useState<InterviewPhase>({ kind: 'answering' })

  // 한 문항에 두 번 제출하지 않도록 제출을 시작한 qaLogId를 기록한다 (침묵·타이머·버튼이 겹쳐도 한 번)
  const submittedRef = useRef(new Set<number>())
  // 실패한 제출을 재시도할 때 같은 본문을 다시 보낸다
  const pendingRef = useRef<{ request: SubmitAnswerRequest; thenFinish: boolean } | null>(null)
  // 진행 중인 요청. 화면을 떠나면 취소하고 결과를 버린다
  const controllerRef = useRef<AbortController | null>(null)
  const questionRef = useRef(question)
  // 마지막으로 제출을 시작한 qaLogId (화면 표시용. 중복 방지 판단은 submittedRef로 한다)
  const [lastSubmittedId, setLastSubmittedId] = useState<number | null>(null)

  useEffect(() => {
    return () => controllerRef.current?.abort()
  }, [])

  const newSignal = useCallback(() => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    return controller.signal
  }, [])

  /** 409 INVALID_SESSION_STATUS: 세션 상태를 다시 조회해 진행 중이 아니면 리포트로 안내한다 */
  const resync = useCallback(
    async (step: FailedStep, error: unknown, signal: AbortSignal) => {
      try {
        const detail = await getSession(sessionId, signal)
        if (signal.aborted) return
        if (detail.status !== 'IN_PROGRESS') {
          clearSessionHandoff(sessionId)
          setPhase({ kind: 'closed', status: detail.status })
          return
        }
      } catch (resyncError) {
        if (isAbortError(resyncError) || signal.aborted) return
      }
      setPhase({ kind: 'failed', step, error })
    },
    [sessionId],
  )

  const fail = useCallback(
    (step: FailedStep, error: unknown, signal: AbortSignal) => {
      if (isAbortError(error) || signal.aborted) return
      if (hasErrorCode(error, 'INVALID_SESSION_STATUS')) {
        void resync(step, error, signal)
        return
      }
      setPhase({ kind: 'failed', step, error })
    },
    [resync],
  )

  const showQuestion = useCallback(
    (next: Question) => {
      questionRef.current = next
      updateSessionHandoffQuestion(sessionId, next)
      setQuestion(next)
      setPhase({ kind: 'answering' })
    },
    [sessionId],
  )

  /** 409 PREVIOUS_ANSWER_REQUIRED: 세션 상세에서 답변 전(answerText === null) 마지막 문항을 찾아 현재 질문으로 삼는다 */
  const adoptUnanswered = useCallback(
    async (error: unknown, signal: AbortSignal) => {
      try {
        const detail = await getSession(sessionId, signal)
        if (signal.aborted) return
        const pending = detail.qaLogs.filter((log) => log.answerText === null).at(-1)
        if (detail.status === 'IN_PROGRESS' && pending) {
          const { qaLogId, step, questionType, questionText } = pending
          showQuestion({ qaLogId, step, questionType, questionText })
          return
        }
      } catch (resyncError) {
        if (isAbortError(resyncError) || signal.aborted) return
      }
      setPhase({ kind: 'failed', step: 'next', error })
    },
    [sessionId, showQuestion],
  )

  const doFinish = useCallback(async () => {
    const signal = newSignal()
    setPhase({ kind: 'finishing' })
    try {
      await finishSession(sessionId, signal)
    } catch (error) {
      fail('finish', error, signal)
      return
    }
    if (signal.aborted) return
    clearSessionHandoff(sessionId)
    navigate(`/report/${sessionId}?status=ANALYZING`)
  }, [fail, navigate, newSignal, sessionId])

  const doNext = useCallback(async () => {
    const signal = newSignal()
    setPhase({ kind: 'loading-next' })
    let next: Question
    try {
      next = await requestNextQuestion(sessionId, signal)
    } catch (error) {
      if (hasErrorCode(error, 'QUESTION_LIMIT_REACHED') && !signal.aborted) {
        // 서버 기준으로 더 출제할 문항이 없다 → 종료로
        void doFinish()
        return
      }
      if (hasErrorCode(error, 'PREVIOUS_ANSWER_REQUIRED') && !signal.aborted) {
        // 서버에 이미 미답변 문항이 있다 (next 응답을 받기 전에 새로고침·연결 끊김 등) → 그 문항으로 이어간다
        void adoptUnanswered(error, signal)
        return
      }
      fail('next', error, signal)
      return
    }
    if (signal.aborted) return
    showQuestion(next)
  }, [adoptUnanswered, doFinish, fail, newSignal, sessionId, showQuestion])

  const doSubmit = useCallback(async () => {
    const pending = pendingRef.current
    if (pending === null) return
    const signal = newSignal()
    setPhase({ kind: 'submitting' })
    try {
      await submitAnswer(sessionId, pending.request, signal)
    } catch (error) {
      // 이미 저장된 답변(재시도·새로고침 등) → 중복 제출로 보고 다음 단계로 진행
      if (!hasErrorCode(error, 'ANSWER_ALREADY_SUBMITTED')) {
        fail('submit', error, signal)
        return
      }
    }
    if (signal.aborted) return
    pendingRef.current = null
    // 마지막 문항이거나 사용자가 종료를 눌렀으면 202 이후 finish
    if (pending.thenFinish || questionRef.current.step >= maxQuestions) void doFinish()
    else void doNext()
  }, [doFinish, doNext, fail, maxQuestions, newSignal, sessionId])

  const startSubmit = useCallback(
    (answerText: string, answerTimeSec: number, thenFinish: boolean) => {
      const current = questionRef.current
      if (submittedRef.current.has(current.qaLogId)) return false
      submittedRef.current.add(current.qaLogId)
      setLastSubmittedId(current.qaLogId)
      pendingRef.current = {
        request: { qaLogId: current.qaLogId, ...clampAnswer(answerText, answerTimeSec) },
        thenFinish,
      }
      void doSubmit()
      return true
    },
    [doSubmit],
  )

  const submit = useCallback(
    (answerText: string, answerTimeSec: number) => {
      if (phase.kind !== 'answering') return
      startSubmit(answerText, answerTimeSec, false)
    },
    [phase.kind, startSubmit],
  )

  const finish = useCallback(
    (pendingAnswer?: { answerText: string; answerTimeSec: number }) => {
      if (phase.kind === 'answering' || (phase.kind === 'failed' && phase.step !== 'submit')) {
        const hasAnswer = pendingAnswer !== undefined && pendingAnswer.answerText.trim() !== ''
        if (
          phase.kind === 'answering' &&
          hasAnswer &&
          startSubmit(pendingAnswer.answerText, pendingAnswer.answerTimeSec, true)
        ) {
          return
        }
        // 입력한 답변이 없으면 바로 종료한다. 현재 문항은 서버가 SKIPPED로 남긴다.
        void doFinish()
        return
      }
      if (phase.kind === 'failed' && phase.step === 'submit' && pendingRef.current) {
        // 제출 실패 상태에서 종료: 같은 답변을 다시 보내고 202 후 종료한다
        pendingRef.current = { ...pendingRef.current, thenFinish: true }
        void doSubmit()
      }
    },
    [doFinish, doSubmit, phase, startSubmit],
  )

  const retry = useCallback(() => {
    if (phase.kind !== 'failed') return
    if (phase.step === 'submit') void doSubmit()
    else if (phase.step === 'next') void doNext()
    else void doFinish()
  }, [doFinish, doNext, doSubmit, phase])

  // 제출 실패는 답변으로 돌아가지 않는다 (같은 문항을 두 번 보내지 않도록 재시도만 허용)
  const canDismiss = phase.kind === 'failed' && phase.step === 'finish' && lastSubmittedId !== question.qaLogId

  const dismiss = useCallback(() => {
    if (canDismiss) setPhase({ kind: 'answering' })
  }, [canDismiss])

  return {
    question,
    maxQuestions,
    phase,
    isLast: question.step >= maxQuestions,
    submit,
    finish,
    retry,
    canDismiss,
    dismiss,
  }
}
