import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({
  api: { POST: vi.fn(), GET: vi.fn() },
  apiBridge: { businessId: 'biz-1', onExpired: () => undefined },
  tokens: { accessToken: 'access', refreshToken: 'refresh' },
}))

import { api, apiBridge } from '@/lib/api'
import {
  discardAllRejected,
  discardRejected,
  flushOutbox,
  pendingCommands,
  pendingCount,
  queueSale,
  rejectedCommands,
  retryRejected,
} from '@/lib/offline'

const post = api.POST as unknown as ReturnType<typeof vi.fn>

function pushResponse(results: { id: string; status: string; code?: string; message?: string }[]) {
  return {
    data: { results },
    response: new Response(null, { status: 200 }),
  }
}

beforeEach(async () => {
  apiBridge.businessId = 'biz-1'
  post.mockReset()
  // Drain any leftovers from a previous test in the memory fallback stores.
  await discardAllRejected()
  const queued = await pendingCommands()
  if (queued.length > 0) {
    post.mockResolvedValueOnce(pushResponse(queued.map((command) => ({ id: command.id, status: 'applied' }))))
    await flushOutbox()
  }
  post.mockReset()
})

describe('web outbox rejected command handling', () => {
  it('moves rejected commands to durable review instead of retrying them forever', async () => {
    const id = await queueSale({ total: 1000 })
    expect(await pendingCount()).toBe(1)
    post.mockResolvedValueOnce(
      pushResponse([{ id, status: 'rejected', code: 'sale_rejected', message: 'stock insuffisant' }]),
    )

    const first = await flushOutbox()
    expect(first.rejected).toEqual([{ id, code: 'sale_rejected', message: 'stock insuffisant' }])
    expect(await pendingCount()).toBe(0)
    const rejected = await rejectedCommands()
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toMatchObject({ id, commandType: 'sale.create', code: 'sale_rejected' })

    // A later flush must not resend the rejected command.
    await flushOutbox()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('keeps commands queued on transient failures for backoff retries', async () => {
    const id = await queueSale({ total: 500 })
    post.mockRejectedValueOnce(new Error('network down'))
    const result = await flushOutbox()
    expect(result.retry).toEqual([id])
    expect(await pendingCount()).toBe(1)
    expect(await rejectedCommands()).toEqual([])
  })

  it('retries rejected commands and clears them once applied', async () => {
    const id = await queueSale({ total: 700 })
    post.mockResolvedValueOnce(pushResponse([{ id, status: 'rejected', code: 'conflict', message: 'bad' }]))
    await flushOutbox()

    expect(await retryRejected()).toBe(1)
    expect(await pendingCount()).toBe(1)
    expect(await rejectedCommands()).toEqual([])
    post.mockResolvedValueOnce(pushResponse([{ id, status: 'applied' }]))
    const retried = await flushOutbox()
    expect(retried.applied).toBe(1)
    expect(await pendingCount()).toBe(0)
  })

  it('supports discarding one or all rejected commands and tenant isolation', async () => {
    const a = await queueSale({ total: 100 })
    const b = await queueSale({ total: 200 })
    post.mockResolvedValueOnce(
      pushResponse([
        { id: a, status: 'rejected', code: 'x', message: 'no' },
        { id: b, status: 'rejected', code: 'y', message: 'no' },
      ]),
    )
    await flushOutbox()
    expect(await rejectedCommands()).toHaveLength(2)

    apiBridge.businessId = 'biz-2'
    expect(await rejectedCommands()).toEqual([])
    apiBridge.businessId = null
    await expect(queueSale({ total: 1 })).rejects.toThrow()
    apiBridge.businessId = 'biz-1'

    expect(await discardRejected([a])).toBe(1)
    expect((await rejectedCommands()).map((entry) => entry.id)).toEqual([b])
    expect(await discardAllRejected()).toBe(1)
    expect(await rejectedCommands()).toEqual([])
    expect(await pendingCount()).toBe(0)
  })
})
