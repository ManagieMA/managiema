import { describe, expect, it } from 'vitest'
import { MemoryOutbox, pushOutbox, type OutboxCommand } from '../src/index'

function command(id: string): OutboxCommand {
  return { id, commandType: 'sale.create', createdAt: '2026-12-19T10:00:00.000Z', payload: { id } }
}

describe('pushOutbox rejected commands', () => {
  it('drops rejected commands by default', async () => {
    const outbox = new MemoryOutbox()
    await outbox.add(command('c1'))
    const result = await pushOutbox(outbox, async () => ({
      results: [{ id: 'c1', status: 'rejected', code: 'sale_rejected', message: 'bad' }],
    }))
    expect(result.rejected).toHaveLength(1)
    expect(await outbox.list()).toHaveLength(0)
  })

  it('keeps rejected commands in the outbox when retainRejected is true', async () => {
    const outbox = new MemoryOutbox()
    await outbox.add(command('c1'))
    await outbox.add(command('c2'))
    const result = await pushOutbox(
      outbox,
      async () => ({
        results: [
          { id: 'c1', status: 'applied' },
          { id: 'c2', status: 'rejected', code: 'sale_rejected', message: 'bad' },
        ],
      }),
      50,
      { retainRejected: true },
    )
    expect(result.applied).toBe(1)
    expect(result.rejected).toHaveLength(1)
    const remaining = await outbox.list()
    expect(remaining.map((c) => c.id)).toEqual(['c2'])
  })

  it('keeps commands on a transient network failure', async () => {
    const outbox = new MemoryOutbox()
    await outbox.add(command('c1'))
    const result = await pushOutbox(outbox, async () => {
      throw new Error('offline')
    })
    expect(result.retry).toEqual(['c1'])
    expect(await outbox.list()).toHaveLength(1)
  })

  it('keeps commands that the server did not report back', async () => {
    const outbox = new MemoryOutbox()
    await outbox.add(command('c1'))
    await outbox.add(command('c2'))
    await pushOutbox(outbox, async () => ({ results: [{ id: 'c1', status: 'applied' }] }))
    expect((await outbox.list()).map((c) => c.id)).toEqual(['c2'])
  })
})
