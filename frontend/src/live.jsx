import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { streamUrl } from './api'

// One Server-Sent Events connection for the whole app: the latest reading, a counter that bumps
// whenever an alert changes (so pages can refetch), and the newest alert for the toast.
const LiveContext = createContext(null)

export function LiveProvider({ children }) {
  const [latest, setLatest] = useState(null)
  const [alertTick, setAlertTick] = useState(0)
  const [lastAlert, setLastAlert] = useState(null)
  const [connected, setConnected] = useState(false)
  const listeners = useRef(new Set())

  useEffect(() => {
    const es = new EventSource(streamUrl())
    es.addEventListener('hello', () => setConnected(true))
    es.onerror = () => setConnected(false)
    es.addEventListener('reading', e => {
      const d = JSON.parse(e.data)
      const reading = { ...d.reading, state: d.state }
      setLatest(reading)
      listeners.current.forEach(fn => fn(reading))
    })
    es.addEventListener('alert', e => {
      const d = JSON.parse(e.data)
      setAlertTick(t => t + 1)
      if (d.type === 'alert:new' || d.type === 'alert:updated') setLastAlert(d.alert)
    })
    return () => es.close()
  }, [])

  const onReading = fn => {
    listeners.current.add(fn)
    return () => listeners.current.delete(fn)
  }

  return (
    <LiveContext.Provider value={{ latest, alertTick, lastAlert, connected, onReading, dismissAlert: () => setLastAlert(null) }}>
      {children}
    </LiveContext.Provider>
  )
}

export const useLive = () => useContext(LiveContext)
