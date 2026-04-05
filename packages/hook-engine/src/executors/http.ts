export async function executeHttp(options: {
  url: string
  input: unknown // JSON body to POST
  headers?: Record<string, string>
  timeout?: number // ms, default 10000
  signal?: AbortSignal
}): Promise<{ statusCode: number; response: unknown; error?: string }> {
  const { url, input, headers, timeout = 10_000, signal } = options

  try {
    // Compose abort signals: merge external signal with timeout
    const timeoutSignal = AbortSignal.timeout(timeout)
    const combinedController = new AbortController()

    const onTimeout = () => combinedController.abort(timeoutSignal.reason)
    const onExternal = () => combinedController.abort(signal?.reason)

    timeoutSignal.addEventListener('abort', onTimeout, { once: true })
    if (signal) {
      if (signal.aborted) {
        return { statusCode: 0, response: null, error: 'aborted' }
      }
      signal.addEventListener('abort', onExternal, { once: true })
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(input),
      signal: combinedController.signal,
    })

    let response: unknown
    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      response = await res.json()
    } else {
      const text = await res.text()
      // Try to parse as JSON anyway
      try {
        response = JSON.parse(text)
      } catch {
        response = text
      }
    }

    return { statusCode: res.status, response }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { statusCode: 0, response: null, error: msg }
  }
}
