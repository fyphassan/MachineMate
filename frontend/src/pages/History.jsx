import './History.css'
import { useState } from 'react'
import { api } from '../api'
import { useMachine } from '../machine'
import { useInterval, useLoad } from '../hooks'
import { Segmented, ErrorNote, Empty, PageHead, Icon } from '../components'
import { HistoryChart, HourlyChart } from '../charts'
import { METRIC_KEYS, METRICS, fmt } from '../format'

const RANGES = [
  { value: '1h', label: 'Hour' },
  { value: '6h', label: '6 hours' },
  { value: '24h', label: 'Day' },
  { value: '7d', label: 'Week' },
]

export default function History() {
  const { machine } = useMachine()
  const [range, setRange] = useState('24h')
  const [hourMetric, setHourMetric] = useState('current')
  const series = useLoad(() => api.readings(range), [range])
  const hourly = useLoad(() => api.hourly(), [])
  useInterval(series.reload, range === '1h' ? 15_000 : 60_000)
  const s = series.data

  return (
    <main className="page">
      <PageHead title="History" subtitle="How each reading moved over time, with the lowest, average and highest value in the period.">
        <Segmented label="Period" options={RANGES} value={range} onChange={setRange} />
      </PageHead>

      <div className="stack">
        <ErrorNote error={series.error} />
        {s && s.count === 0 && (
          <div className="card">
            <Empty title="No readings in this period">Pick a longer period, or check that the sensor is sending data.</Empty>
          </div>
        )}

        {s && s.count > 0 &&
          METRIC_KEYS.map(k => (
            <section key={k} className="card hist-card">
              <div>
                <div className="card-head" style={{ borderBottom: 0, paddingBottom: 0 }}>
                  <span className="kpi-label" style={{ color: 'var(--ink)', fontWeight: 600 }}>
                    <Icon name={k} />
                    {METRICS[k].label} <span className="muted small">({METRICS[k].unit})</span>
                  </span>
                </div>
                <div className="chart-pad">
                  <HistoryChart metric={k} series={s} thresholds={machine.thresholds[k]} range={range} />
                </div>
              </div>
              <div className="hist-stats num">
                <div><span className="muted">Lowest</span><b>{fmt(k, s.stats[k]?.min)}</b></div>
                <div><span className="muted">Average</span><b>{fmt(k, s.stats[k]?.avg)}</b></div>
                <div><span className="muted">Highest</span><b>{fmt(k, s.stats[k]?.max)}</b></div>
              </div>
            </section>
          ))}

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Busiest hours</h2>
              <p>Average reading for each hour of the day over the last 7 days</p>
            </div>
            <Segmented label="Reading" options={METRIC_KEYS.map(k => ({ value: k, label: METRICS[k].label }))} value={hourMetric} onChange={setHourMetric} />
          </div>
          <div className="chart-pad">
            {hourly.data?.length ? <HourlyChart data={hourly.data} metric={hourMetric} /> : <Empty title="Not enough history">This fills in after a few hours of readings.</Empty>}
          </div>
        </section>
        {s && <p className="small muted">{s.count.toLocaleString()} readings in this period.</p>}
      </div>
    </main>
  )
}
