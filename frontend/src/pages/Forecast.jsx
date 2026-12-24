import './Forecast.css'
import { api } from '../api'
import { useMachine } from '../machine'
import { useInterval, useLoad } from '../hooks'
import { ErrorNote, Empty, PageHead, Icon } from '../components'
import { ForecastChart } from '../charts'
import { METRIC_KEYS, METRICS, clock, fmt, levelOf } from '../format'

function verdict(f, t) {
  const now = levelOf(f.now, t)
  if (now === 'critical') return { tone: 'critical', text: 'Already above the critical limit.' }
  if (f.criticalInMinutes) return { tone: 'critical', text: `Expected to pass the critical limit in about ${f.criticalInMinutes} min.` }
  if (now === 'warning') return { tone: 'warning', text: 'Above the warning limit, but not expected to reach critical this hour.' }
  if (f.warningInMinutes) return { tone: 'warning', text: `Expected to pass the warning limit in about ${f.warningInMinutes} min.` }
  return { tone: 'ok', text: 'Stays inside its limits for the next hour.' }
}

const trendWord = (v, metric) => {
  if (Math.abs(v) < (metric === 'vibration' ? 0.2 : 1)) return 'Flat'
  return `${v > 0 ? '+' : '−'}${fmt(metric, Math.abs(v))} per hour`
}

export default function Forecast() {
  const { machine } = useMachine()
  const fc = useLoad(() => api.forecast(), [])
  useInterval(fc.reload, 15_000) // re-fetch the prediction every 15s so the numbers visibly move
  const f = fc.data

  return (
    <main className="page">
      <PageHead
        title="Forecast"
        subtitle="Where each reading is heading over the next hour, predicted by the model from the machine's recent readings. Updated every minute."
      >
        {f?.available && (
          <span className="head-meta">
            <span className="live"><span className="dot ok pulse" />{f.modelName || 'Prediction model'}</span>
            <span className="num">Updated {clock(f.generatedAt)}</span>
          </span>
        )}
      </PageHead>

      <div className="stack">
        <ErrorNote error={fc.error} />
        {machine.status === 'stopped' && <div className="notice info">The machine is stopped, so this forecast uses its last readings before it stopped.</div>}

        {f && !f.available && (
          <div className="card">
            <Empty title="Not enough data yet">{f.reason}</Empty>
          </div>
        )}

        {f?.available && (
          <>
            <div className="legend">
              <span><i />Measured</span>
              <span><i className="dash" />Forecast</span>
              <span><i className="band" />Likely range</span>
              <span><i className="warn" />Warning limit</span>
              <span><i className="crit" />Critical limit</span>
            </div>
            {METRIC_KEYS.map(k => {
              const m = f.metrics[k]
              const t = machine.thresholds[k]
              const v = verdict(m, t)
              const unit = METRICS[k].unit
              return (
                <section key={k} className="card fc-card">
                  <div className="fc-side">
                    <span className="kpi-label">
                      <Icon name={k} />
                      {METRICS[k].label}
                    </span>
                    <p className={`fc-verdict ${v.tone}`}>{v.text}</p>
                    <dl className="facts num">
                      <dt>Now</dt>
                      <dd>{fmt(k, m.now)} {unit}</dd>
                      <dt>In 15 min</dt>
                      <dd>{fmt(k, m.points[14].value)} {unit}</dd>
                      <dt>In 60 min</dt>
                      <dd>{fmt(k, m.points[59].value)} {unit}</dd>
                      <dt>Highest</dt>
                      <dd>{fmt(k, m.peak)} {unit}</dd>
                      <dt>Trend</dt>
                      <dd>{trendWord(m.trendPerHour, k)}</dd>
                    </dl>
                  </div>
                  <div className="chart-pad">
                    <ForecastChart metric={k} forecast={f} thresholds={t} />
                  </div>
                </section>
              )
            })}
            <p className="small muted">
              The model predicts from the machine's recent behaviour, so a gradual drift is flagged early; a sudden fault still shows up the moment it starts, through the live alerts.
            </p>
          </>
        )}
      </div>
    </main>
  )
}
