import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSyncScheduler } from '@/lib/sync-scheduler'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('sync scheduler', () => {
  it('flushes on startup and backs off exponentially after failures up to maxMs', async () => {
    const run = vi.fn(async () => false)
    const scheduler = createSyncScheduler({ run, isOnline: () => true, baseMs: 1000, maxMs: 4000, idleMs: 10_000 })
    scheduler.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(999)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(2000)
    expect(run).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(4000)
    expect(run).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(4000)
    expect(run).toHaveBeenCalledTimes(5)
    scheduler.stop()
  })

  it('resets backoff after success and triggers immediately on demand', async () => {
    const run = vi.fn(async () => false)
    const scheduler = createSyncScheduler({ run, isOnline: () => true, baseMs: 1000, maxMs: 8000, idleMs: 5000 })
    scheduler.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(1000)
    expect(run).toHaveBeenCalledTimes(2)

    run.mockResolvedValue(true)
    scheduler.trigger()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(3)

    // Healthy queue polls at the idle interval.
    await vi.advanceTimersByTimeAsync(4999)
    expect(run).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(4)

    // After a failure the next trigger resets to an immediate attempt.
    run.mockResolvedValue(false)
    scheduler.trigger()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(5)
    scheduler.trigger()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(6)
    scheduler.stop()
  })

  it('waits while offline and stops all timers on cleanup', async () => {
    let online = false
    const run = vi.fn(async () => true)
    const scheduler = createSyncScheduler({ run, isOnline: () => online, idleMs: 5000 })
    scheduler.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(run).not.toHaveBeenCalled()

    online = true
    scheduler.trigger()
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(1)

    scheduler.stop()
    scheduler.trigger()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(run).toHaveBeenCalledTimes(1)
  })
})
