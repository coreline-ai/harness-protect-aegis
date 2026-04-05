import fs from 'node:fs'

export interface Disposable {
  dispose(): void
}

export function watchSettings(
  paths: string[],
  onChange: () => void,
  debounceMs: number = 300,
): Disposable {
  let timer: ReturnType<typeof setTimeout> | null = null
  const watchers: fs.FSWatcher[] = []

  const debouncedOnChange = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      onChange()
    }, debounceMs)
  }

  for (const path of paths) {
    try {
      const watcher = fs.watch(path, () => {
        debouncedOnChange()
      })
      watcher.on('error', () => {
        // Ignore errors for non-existent or inaccessible files
      })
      watchers.push(watcher)
    } catch {
      // Ignore errors for non-existent files
    }
  }

  return {
    dispose() {
      if (timer) clearTimeout(timer)
      for (const watcher of watchers) {
        watcher.close()
      }
      watchers.length = 0
    },
  }
}
