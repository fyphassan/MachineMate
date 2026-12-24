import { useCallback, useEffect, useRef, useState } from 'react'

// Runs an async loader and re-runs it when deps change. `reload` refetches without clearing data.
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const seq = useRef(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(loader, deps)

  const run = useCallback(async () => {
    const my = ++seq.current
    setState(s => ({ ...s, loading: true }))
    try {
      const data = await load()
      if (my === seq.current) setState({ data, error: null, loading: false })
    } catch (error) {
      if (my === seq.current) setState(s => ({ ...s, error, loading: false }))
    }
  }, [load])

  useEffect(() => {
    run()
  }, [run])

  return { ...state, reload: run }
}

export function useInterval(fn, ms) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!ms) return
    const id = setInterval(() => ref.current(), ms)
    return () => clearInterval(id)
  }, [ms])
}
