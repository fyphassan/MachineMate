import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'
import { useLive } from './live'

// The one machine this app watches, shared by every page.
const MachineContext = createContext(null)

export function MachineProvider({ children }) {
  const { alertTick } = useLive()
  const [machine, setMachine] = useState(null)
  const [error, setError] = useState(null)

  const reload = useCallback(async () => {
    try {
      setMachine(await api.machine())
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload, alertTick])

  return <MachineContext.Provider value={{ machine, error, reload, setMachine }}>{children}</MachineContext.Provider>
}

export const useMachine = () => useContext(MachineContext)
