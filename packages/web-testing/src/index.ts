export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

export function testClock(start = Date.UTC(2026, 8, 17, 12)) {
  let now = start
  let ordinal = 0
  return {
    now: () => now,
    advance(ms: number) { now += ms },
    id: () => `00000000-0000-4000-8000-${String(++ordinal).padStart(12, '0')}` as const,
  }
}

export function fixture<T extends object>(defaults: T) {
  return (overrides: Partial<T> = {}): T => structuredClone({ ...defaults, ...overrides })
}

export function fakePort<T extends object>(methods: Partial<T>): T {
  return new Proxy(methods, {
    get(target, key) {
      if (!Reflect.has(target, key))
        throw new Error(`Unexpected port member ${String(key)}`)
      return Reflect.get(target, key)
    },
  }) as T
}

export function recorder<T>() {
  const calls: T[] = []
  return { calls, record: (value: T) => calls.push(value) }
}

export function browserEffects() {
  const navigation = recorder<string>()
  const feedback = recorder<{ kind: 'error' | 'success', message: string }>()
  return {
    navigation,
    feedback,
    goto: async (url: string) => navigation.record(url),
    error: (message: string) => feedback.record({ kind: 'error', message }),
    success: (message: string) => feedback.record({ kind: 'success', message }),
  }
}

export interface RecordedRequest { method: string, path: string, body?: unknown, signal?: AbortSignal }
export function recordingTransport(responses: readonly unknown[]) {
  const requests: RecordedRequest[] = []
  const queue = [...responses]
  return {
    requests,
    async request<T>(method: string, path: string, options?: Pick<RecordedRequest, 'body' | 'signal'>): Promise<T> {
      options?.signal?.throwIfAborted()
      requests.push({ method, path, ...options })
      if (!queue.length)
        throw new Error(`Unexpected request ${method} ${path}`)
      const next = queue.shift()
      if (next instanceof Error)
        throw next
      return next as T
    },
  }
}
