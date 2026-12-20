export interface SyncSchedulerOptions {
  /** Attempt a sync. Resolve true when the queue was processed normally, false on transient failure. */
  run: () => Promise<boolean>
  isOnline: () => boolean
  /** Idle polling interval once sync is healthy. */
  idleMs?: number
  /** Initial backoff after failures; doubles up to maxMs. */
  baseMs?: number
  maxMs?: number
}

/**
 * Drives outbox flushing on startup, on manual/network triggers and periodically with exponential backoff.
 * A failure backs off (baseMs, 2x, ... maxMs); a success resets the backoff.
 */
export function createSyncScheduler(options: SyncSchedulerOptions) {
  const idleMs = options.idleMs ?? 15_000
  const baseMs = options.baseMs ?? 5_000
  const maxMs = options.maxMs ?? 60_000
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = true
  let running = false
  let rerun = false
  let delay = baseMs

  const schedule = (ms: number) => {
    if (stopped) return
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void tick()
    }, ms)
  }

  async function tick(): Promise<void> {
    if (stopped) return
    if (!options.isOnline()) {
      schedule(idleMs)
      return
    }
    if (running) {
      rerun = true
      return
    }
    running = true
    let ok = false
    try {
      ok = await options.run()
    } catch {
      ok = false
    } finally {
      running = false
    }
    if (stopped) return
    if (ok) {
      delay = baseMs
      schedule(idleMs)
    } else {
      schedule(delay)
      delay = Math.min(delay * 2, maxMs)
    }
    if (rerun) {
      rerun = false
      delay = baseMs
      schedule(0)
    }
  }

  return {
    start(): void {
      if (!stopped) return
      stopped = false
      delay = baseMs
      schedule(0)
    },
    stop(): void {
      stopped = true
      rerun = false
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    },
    /** Request an immediate attempt and reset backoff (online event, new command, manual retry). */
    trigger(): void {
      if (stopped) return
      delay = baseMs
      schedule(0)
    },
  }
}
