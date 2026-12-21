import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearAnswerDrafts, loadAnswerDraft, saveAnswerDraft } from '@/lib/answer-draft'

describe('답변 임시 보관', () => {
  afterEach(() => vi.restoreAllMocks())

  it('세션·문항별로 보관하고, 세션 단위로 지우거나 모두 지운다', () => {
    saveAnswerDraft(4, 1, 'a')
    saveAnswerDraft(4, 2, 'b')
    saveAnswerDraft(42, 1, 'c')
    window.sessionStorage.setItem('other', 'keep')
    clearAnswerDrafts(4)
    expect([loadAnswerDraft(4, 1), loadAnswerDraft(4, 2), loadAnswerDraft(42, 1)]).toEqual(['', '', 'c'])
    clearAnswerDrafts()
    expect(loadAnswerDraft(42, 1)).toBe('')
    expect(window.sessionStorage.getItem('other')).toBe('keep')
  })

  it('저장소를 쓸 수 없으면 조용히 무시한다', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(blocked)
    expect(() => saveAnswerDraft(1, 1, 'a')).not.toThrow()
    expect(loadAnswerDraft(1, 1)).toBe('')
    expect(() => clearAnswerDrafts()).not.toThrow()
  })
})
