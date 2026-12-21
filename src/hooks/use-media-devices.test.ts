import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useMediaDevices } from '@/hooks/use-media-devices'
import { createFakeStream, deferred, domError, endTrack, installMediaDevices } from '@/test/media'

describe('useMediaDevices', () => {
  it('getUserMedia가 없으면 unsupported', () => {
    installMediaDevices(undefined)
    const { result } = renderHook(() => useMediaDevices())
    expect(result.current.status).toBe('unsupported')
  })

  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'not-found'],
    ['NotReadableError', 'in-use'],
    ['SomethingElse', 'error'],
  ] as const)('%s 이면 %s 상태가 된다', async (name, status) => {
    installMediaDevices(vi.fn().mockRejectedValue(domError(name)))
    const { result } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe(status))
    expect(result.current.stream).toBeNull()
  })

  it('장치 없음이면 enumerateDevices로 없는 종류를 알려준다', async () => {
    installMediaDevices(vi.fn().mockRejectedValue(domError('NotFoundError')), [
      { kind: 'videoinput' } as MediaDeviceInfo,
    ])
    const { result } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe('not-found'))
    expect(result.current.missingKinds).toEqual(['audio'])
  })

  it('성공하면 ready이고 영상·음성 트랙이 있다', async () => {
    const stream = createFakeStream()
    installMediaDevices(vi.fn().mockResolvedValue(stream))
    const { result } = renderHook(() => useMediaDevices())
    expect(result.current.status).toBe('requesting')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.stream).toBe(stream)
    expect(result.current.hasVideo).toBe(true)
    expect(result.current.hasAudio).toBe(true)
  })

  it('마이크만 있는 스트림이면 hasVideo가 false다', async () => {
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream(['audio'])))
    const { result } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.hasVideo).toBe(false)
    expect(result.current.hasAudio).toBe(true)
  })

  it('언마운트하면 모든 트랙을 stop한다', async () => {
    const stream = createFakeStream()
    installMediaDevices(vi.fn().mockResolvedValue(stream))
    const { result, unmount } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe('ready'))
    unmount()
    for (const track of stream.tracks) expect(track.stop).toHaveBeenCalled()
  })

  it('언마운트 후에 resolve된 스트림도 즉시 stop한다', async () => {
    const stream = createFakeStream()
    const pending = deferred<MediaStream>()
    installMediaDevices(vi.fn().mockReturnValue(pending.promise))
    const { unmount } = renderHook(() => useMediaDevices())
    unmount()
    pending.resolve(stream)
    await waitFor(() => {
      for (const track of stream.tracks) expect(track.stop).toHaveBeenCalled()
    })
  })

  it('retry는 기존 스트림을 정지하고 다시 요청한다', async () => {
    const first = createFakeStream()
    const second = createFakeStream()
    const getUserMedia = vi.fn().mockRejectedValueOnce(domError('NotAllowedError')).mockResolvedValueOnce(first)
    getUserMedia.mockResolvedValueOnce(second)
    installMediaDevices(getUserMedia)
    const { result } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe('denied'))
    result.current.retry()
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.stream).toBe(first)
    result.current.retry()
    await waitFor(() => expect(result.current.stream).toBe(second))
    for (const track of first.tracks) expect(track.stop).toHaveBeenCalled()
  })

  it('사용 중 트랙이 ended 되면 disconnected가 된다', async () => {
    const stream = createFakeStream()
    installMediaDevices(vi.fn().mockResolvedValue(stream))
    const { result } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe('ready'))
    endTrack(stream, 'video')
    await waitFor(() => expect(result.current.status).toBe('disconnected'))
    expect(result.current.hasVideo).toBe(false)
    expect(result.current.hasAudio).toBe(true)
  })

  it('reconnect는 끊긴 종류만 요청해 합치고 살아 있는 트랙은 그대로 둔다', async () => {
    const first = createFakeStream()
    const camera = createFakeStream(['video'])
    const getUserMedia = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(camera)
    installMediaDevices(getUserMedia)
    const { result, unmount } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe('ready'))
    act(() => endTrack(first, 'video'))

    act(() => result.current.reconnect())
    expect(result.current).toMatchObject({ status: 'requesting', hasAudio: true })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(getUserMedia).toHaveBeenLastCalledWith({ video: true, audio: false })
    const mic = first.tracks[1]
    expect(mic.stop).not.toHaveBeenCalled()
    expect(result.current.stream!.getTracks()).toEqual([mic, camera.tracks[0]])
    expect(result.current).toMatchObject({ hasVideo: true, hasAudio: true })

    // 유지한 트랙이 나중에 끊겨도 감지하고, 언마운트하면 모두 정지한다
    act(() => endTrack(first, 'audio'))
    expect(result.current).toMatchObject({ status: 'disconnected', hasVideo: true, hasAudio: false })
    unmount()
    expect(camera.tracks[0].stop).toHaveBeenCalled()
  })

  it('reconnect가 실패해도 살아 있는 트랙은 유지하고, 그 뒤 끊기는 것도 감지한다', async () => {
    const first = createFakeStream()
    installMediaDevices(vi.fn().mockResolvedValueOnce(first).mockRejectedValue(domError('NotAllowedError')))
    const { result } = renderHook(() => useMediaDevices())
    await waitFor(() => expect(result.current.status).toBe('ready'))
    act(() => endTrack(first, 'video'))
    act(() => result.current.reconnect())
    await waitFor(() => expect(result.current.status).toBe('denied'))
    expect(result.current).toMatchObject({ stream: first, hasVideo: false, hasAudio: true })
    expect(first.tracks[1].stop).not.toHaveBeenCalled()
    act(() => endTrack(first, 'audio'))
    expect(result.current).toMatchObject({ status: 'disconnected', hasAudio: false })
  })
})
