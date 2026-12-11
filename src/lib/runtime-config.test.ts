import { describe, expect, it } from 'vitest'
import { DEFAULT_API_BASE_URL, normalizeBaseUrl, resolveApiBaseUrl } from '@/lib/runtime-config'

describe('resolveApiBaseUrl 우선순위', () => {
  it('런타임 config.js 값을 먼저 쓴다', () => {
    expect(resolveApiBaseUrl({ apiBaseUrl: 'https://api.example.com' }, 'http://build:8080')).toBe(
      'https://api.example.com',
    )
  })

  it('런타임 값이 없거나 비어 있으면 빌드 시점 값을 쓴다', () => {
    expect(resolveApiBaseUrl(undefined, 'http://build:8080')).toBe('http://build:8080')
    expect(resolveApiBaseUrl({}, 'http://build:8080')).toBe('http://build:8080')
    expect(resolveApiBaseUrl({ apiBaseUrl: '' }, 'http://build:8080')).toBe('http://build:8080')
    expect(resolveApiBaseUrl({ apiBaseUrl: '   ' }, 'http://build:8080')).toBe('http://build:8080')
  })

  it('둘 다 없으면 기본값 http://localhost:8080을 쓴다', () => {
    expect(resolveApiBaseUrl(undefined, undefined)).toBe(DEFAULT_API_BASE_URL)
    expect(resolveApiBaseUrl(null, '')).toBe(DEFAULT_API_BASE_URL)
  })

  it('런타임 값이 잘못됐으면 무시하고 다음 값으로 넘어간다', () => {
    expect(resolveApiBaseUrl({ apiBaseUrl: 'javascript:alert(1)' }, 'http://build:8080')).toBe('http://build:8080')
    expect(resolveApiBaseUrl({ apiBaseUrl: 42 }, undefined)).toBe(DEFAULT_API_BASE_URL)
    expect(resolveApiBaseUrl('https://api.example.com', undefined)).toBe(DEFAULT_API_BASE_URL)
  })
})

describe('normalizeBaseUrl', () => {
  it('끝 슬래시를 빼고 경로는 남긴다', () => {
    expect(normalizeBaseUrl('http://localhost:8080/')).toBe('http://localhost:8080')
    expect(normalizeBaseUrl('https://example.com/core-api//')).toBe('https://example.com/core-api')
  })

  it('http(s)가 아닌 주소, 상대 경로, 인증 정보·쿼리·해시가 있는 주소는 거부한다', () => {
    expect(normalizeBaseUrl('ftp://example.com')).toBeUndefined()
    expect(normalizeBaseUrl('/api')).toBeUndefined()
    expect(normalizeBaseUrl('https://user:pw@example.com')).toBeUndefined()
    expect(normalizeBaseUrl('https://example.com?x=1')).toBeUndefined()
    expect(normalizeBaseUrl('https://example.com#x')).toBeUndefined()
    expect(normalizeBaseUrl(undefined)).toBeUndefined()
  })
})
