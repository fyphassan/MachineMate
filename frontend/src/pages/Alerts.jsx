import { useEffect, useState } from 'react'
import { api } from '../api'
import { useLive } from '../live'
import { useLoad } from '../hooks'
import { Segmented, ErrorNote, Empty, PageHead, Icon } from '../components'
import { METRICS, ago, dayClock } from '../format'

const PAGE = 25

export default function Alerts() {
  const { alertTick } = useLive()
  const [status, setStatus] = useState('open')
  const [kind, setKind] = useState('')
  const [offset, setOffset] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)

  const list = useLoad(() => api.alerts({ status, offset, limit: PAGE, ...(kind && { kind }) }), [status, kind, offset])

  useEffect(() => {
    if (alertTick) list.reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertTick])

  const act = async fn => {
    setBusy(true)
    setActionError(null)
    try {
      await fn()
      await list.reload()
    } catch (e) {
      setActionError(e)
    } finally {
      setBusy(false)
    }
  }

  const data = list.data
  const openOnScreen = data?.items.some(a => !a.resolvedAt)

  return (
    <main className="page">
      <PageHead
        title="Alerts"
        subtitle="A live alert means a reading crossed a limit. A forecast alert means the forecast expects it to within 30 minutes."
      />

      <div className="stack">
        <ErrorNote error={list.error || actionError} />
        <section className="card">
          <div className="card-head">
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Segmented
                label="Status"
                value={status}
                onChange={v => {
                  setStatus(v)
                  setOffset(0)
                }}
                options={[
                  { value: 'open', label: 'Open' },
                  { value: 'resolved', label: 'Resolved' },
                  { value: 'all', label: 'All' },
                ]}
              />
              <Segmented
                label="Type"
                value={kind}
                onChange={v => {
                  setKind(v)
                  setOffset(0)
                }}
                options={[
                  { value: '', label: 'Any type' },
                  { value: 'live', label: 'Live' },
                  { value: 'forecast', label: 'Forecast' },
                ]}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {status !== 'resolved' && openOnScreen && (
                <button className="btn" disabled={busy} onClick={() => act(api.resolveAll)}>
                  <Icon name="check" />
                  Resolve all
                </button>
              )}
              {status === 'resolved' && data?.total > 0 && (
                <button
                  className="btn danger"
                  disabled={busy}
                  onClick={() => window.confirm('Delete every resolved alert? This cannot be undone.') && act(api.clearResolved)}
                >
                  Delete resolved
                </button>
              )}
            </div>
          </div>

          {data && data.items.length === 0 && (
            <Empty title={status === 'open' ? 'No open alerts' : 'No alerts here'}>
              {status === 'open' ? 'Every reading is inside its limits.' : 'Try a different filter.'}
            </Empty>
          )}
          {data && data.items.length > 0 && (
            <>
              <ul className="alert-list">
                {data.items.map(a => (
                  <li key={a.id} className={`alert-item ${a.resolvedAt ? 'resolved' : ''}`}>
                    <span className={`alert-ic ${a.level}`}>
                      <Icon name={a.kind === 'forecast' ? 'trend' : 'warning'} />
                    </span>
                    <div>
                      <div className="alert-msg">{a.message}</div>
                      <div className="alert-meta">
                        <span className={`badge ${a.level}`}>{a.level === 'critical' ? 'Critical' : 'Warning'}</span>
                        {a.kind === 'forecast' && <span className="badge forecast">Forecast</span>}
                        <span>{METRICS[a.metric].label}</span>
                        <span title={dayClock(a.createdAt)}>Raised {ago(a.createdAt)}</span>
                        {a.updatedAt !== a.createdAt && !a.resolvedAt && <span>last seen {ago(a.updatedAt)}</span>}
                        {a.resolvedAt && <span>Resolved {ago(a.resolvedAt)}</span>}
                      </div>
                    </div>
                    {!a.resolvedAt ? (
                      <button className="btn small" disabled={busy} onClick={() => act(() => api.resolveAlert(a.id))}>
                        Resolve
                      </button>
                    ) : (
                      <span />
                    )}
                  </li>
                ))}
              </ul>
              {data.total > PAGE && (
                <div className="pager">
                  <span className="muted num">
                    {offset + 1} to {Math.min(offset + PAGE, data.total)} of {data.total}
                  </span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button className="btn small" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                      Newer
                    </button>
                    <button className="btn small" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>
                      Older
                    </button>
                  </span>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}
