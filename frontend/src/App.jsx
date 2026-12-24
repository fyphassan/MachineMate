import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { api, getToken, handleUnauthorized, setToken } from './api'
import { LiveProvider, useLive } from './live'
import { MachineProvider, useMachine } from './machine'
import { AlertToast, ErrorNote, Sidebar, Topbar } from './components'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Forecast from './pages/Forecast'
import History from './pages/History'
import Alerts from './pages/Alerts'
import Settings from './pages/Settings'
import Maintenance from './pages/Maintenance'
import Reports from './pages/Reports'

function Shell({ onSignOut }) {
  const { alertTick } = useLive()
  const { machine, error } = useMachine()
  const [openAlerts, setOpenAlerts] = useState(0)
  const [maintenanceDue, setMaintenanceDue] = useState(0)
  const [navOpen, setNavOpen] = useState(false)

  useEffect(() => {
    api
      .alerts({ status: 'open', limit: 1 })
      .then(r => setOpenAlerts(r.total))
      .catch(() => {})
  }, [alertTick])

  useEffect(() => {
    const load = () =>
      api
        .maintenance()
        .then(r => setMaintenanceDue(r.summary.due + r.summary.overdue))
        .catch(() => {})
    load()
    const id = setInterval(load, 20_000)
    return () => clearInterval(id)
  }, [])

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''}`}>
      <Sidebar onSignOut={onSignOut} openAlerts={openAlerts} maintenanceDue={maintenanceDue} onNavigate={() => setNavOpen(false)} />
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <div className="main">
        <Topbar onMenu={() => setNavOpen(true)} />
        {!machine ? (
          <main className="page">{error ? <ErrorNote error={error} /> : <p className="muted">Loading…</p>}</main>
        ) : (
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/forecast" element={<Forecast />} />
            <Route path="/history" element={<History />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/maintenance" element={<Maintenance />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </div>
      <AlertToast />
    </div>
  )
}

export default function App() {
  const [signedIn, setSignedIn] = useState(() => !!getToken())

  const signOut = useCallback(() => {
    setToken(null)
    setSignedIn(false)
  }, [])

  useEffect(() => {
    handleUnauthorized(signOut)
    if (getToken()) api.session().catch(() => {})
  }, [signOut])

  return (
    <BrowserRouter>
      {signedIn ? (
        <LiveProvider>
          <MachineProvider>
            <Shell onSignOut={signOut} />
          </MachineProvider>
        </LiveProvider>
      ) : (
        <Login
          onSignedIn={token => {
            setToken(token)
            setSignedIn(true)
          }}
        />
      )}
    </BrowserRouter>
  )
}
