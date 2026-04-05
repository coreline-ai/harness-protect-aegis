import { spawn } from 'child_process'

export async function executeCommand(options: {
  command: string
  env?: Record<string, string>
  cwd?: string
  timeout?: number // ms, default 10000
  signal?: AbortSignal
  shell?: string
}): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const {
    command,
    env,
    cwd,
    timeout = 10_000,
    signal,
    shell = process.env.SHELL || '/bin/sh',
  } = options

  return new Promise((resolve) => {
    let stdoutBuf = ''
    let stderrBuf = ''
    let resolved = false
    let timedOut = false

    const done = (exitCode: number) => {
      if (resolved) return
      resolved = true
      clearTimeout(timer)
      resolve({ exitCode, stdout: stdoutBuf, stderr: stderrBuf })
    }

    let child: ReturnType<typeof spawn>

    try {
      child = spawn(shell, ['-c', command], {
        env: env ? { ...process.env, ...env } : process.env,
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      resolve({ exitCode: -1, stdout: '', stderr: `spawn error: ${msg}` })
      return
    }

    child.stdout!.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString()
    })

    child.stderr!.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString()
    })

    child.on('error', (err: Error) => {
      stderrBuf += `\nerror: ${err.message}`
      done(-1)
    })

    child.on('close', (code: number | null) => {
      if (timedOut) return // already resolved by timeout
      done(code ?? -1)
    })

    // Timeout handling
    const timer = setTimeout(() => {
      timedOut = true
      stderrBuf += '\ntimeout: process killed'
      try {
        child.kill('SIGKILL')
      } catch {
        // ignore kill errors
      }
      done(-1)
    }, timeout)

    // AbortSignal handling
    if (signal) {
      if (signal.aborted) {
        timedOut = true
        stderrBuf += '\naborted'
        try {
          child.kill('SIGKILL')
        } catch {
          // ignore
        }
        done(-1)
        return
      }
      const onAbort = () => {
        if (resolved) return
        timedOut = true
        stderrBuf += '\naborted'
        try {
          child.kill('SIGKILL')
        } catch {
          // ignore
        }
        done(-1)
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }
  })
}
