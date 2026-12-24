import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { METRICS, clock, dayClock, fmt } from './format'
import { useTheme } from './theme'

function useChartStyle() {
  const { palette: p } = useTheme()
  return {
    p,
    axis: { fontSize: 12, fill: p.axis, fontFamily: 'inherit' },
    tooltip: { background: p.tooltipBg, border: 0, borderRadius: 6, color: p.tooltipInk, fontSize: 13 },
    tooltipItem: { color: p.tooltipInk },
  }
}

function yDomain(values, t) {
  const finite = values.filter(v => Number.isFinite(v))
  const lo = finite.length ? Math.min(...finite) : 0
  const hi = finite.length ? Math.max(...finite) : t.critical
  return [Math.max(0, Math.floor(lo * 0.85)), Math.ceil(Math.max(t.critical * 1.08, hi * 1.05))]
}

function limits(t, p) {
  return [
    <ReferenceLine key="w" y={t.warning} stroke={p.warn} strokeDasharray="4 4" ifOverflow="extendDomain" />,
    <ReferenceLine key="c" y={t.critical} stroke={p.crit} strokeDasharray="4 4" ifOverflow="extendDomain" />,
  ]
}

export function ForecastChart({ metric, forecast, thresholds }) {
  const { p, axis, tooltip, tooltipItem } = useChartStyle()
  const f = forecast.metrics[metric]
  const lastActual = forecast.history.at(-1)
  const data = [
    ...forecast.history.map(h => ({ t: h.t, actual: h[metric] })),
    // join the two lines at "now"
    ...(lastActual ? [{ t: lastActual.t, predicted: lastActual[metric], band: [lastActual[metric], lastActual[metric]] }] : []),
    ...f.points.map(pt => ({ t: pt.t, predicted: pt.value, band: [pt.low, pt.high] })),
  ]
  const domain = yDomain([...forecast.history.map(h => h[metric]), ...f.points.map(pt => pt.value)], thresholds)
  const unit = METRICS[metric].unit
  return (
    <ResponsiveContainer width="100%" height={230}>
      <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={p.grid} vertical={false} />
        <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={clock} tick={axis} tickLine={false} axisLine={{ stroke: p.grid }} minTickGap={40} />
        <YAxis domain={domain} allowDataOverflow tick={axis} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          contentStyle={tooltip}
          itemStyle={tooltipItem}
          labelFormatter={clock}
          formatter={(v, name) =>
            name === 'band' ? [`${fmt(metric, v[0])} to ${fmt(metric, v[1])} ${unit}`, 'Likely range'] : [`${fmt(metric, v)} ${unit}`, name === 'actual' ? 'Measured' : 'Forecast']
          }
        />
        {limits(thresholds, p)}
        {lastActual && <ReferenceLine x={lastActual.t} stroke={p.now} label={{ value: 'now', position: 'insideTopLeft', fontSize: 11, fill: p.axis }} />}
        <Area dataKey="band" stroke="none" fill={p.band} isAnimationActive={false} />
        <Line dataKey="actual" stroke={p.ink} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line dataKey="predicted" stroke={p.accent} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function HistoryChart({ metric, series, thresholds, range, height = 200 }) {
  const { p, axis, tooltip, tooltipItem } = useChartStyle()
  const unit = METRICS[metric].unit
  const fmtX = range === '7d' ? dayClock : clock
  const domain = yDomain(series.points.map(pt => pt[metric]), thresholds)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={series.points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={`fill-${metric}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.accent} stopOpacity={0.22} />
            <stop offset="100%" stopColor={p.accent} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={p.grid} vertical={false} />
        <XAxis dataKey="t" type="number" scale="time" domain={[series.from, series.to]} tickFormatter={fmtX} tick={axis} tickLine={false} axisLine={{ stroke: p.grid }} minTickGap={50} />
        <YAxis domain={domain} allowDataOverflow tick={axis} tickLine={false} axisLine={false} width={44} />
        <Tooltip contentStyle={tooltip} itemStyle={tooltipItem} labelFormatter={dayClock} formatter={v => [`${fmt(metric, v)} ${unit}`, METRICS[metric].label]} />
        {limits(thresholds, p)}
        <Area dataKey={metric} stroke={p.accent} strokeWidth={1.8} fill={`url(#fill-${metric})`} baseValue="dataMin" dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function HourlyChart({ data, metric }) {
  const { p, axis, tooltip, tooltipItem } = useChartStyle()
  const unit = METRICS[metric].unit
  const full = Array.from({ length: 24 }, (_, h) => data.find(d => d.hour === h) || { hour: h })
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={full} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={p.grid} vertical={false} />
        <XAxis dataKey="hour" tickFormatter={h => `${String(h).padStart(2, '0')}:00`} tick={axis} tickLine={false} axisLine={{ stroke: p.grid }} interval={2} />
        <YAxis tick={axis} tickLine={false} axisLine={false} width={44} domain={[0, 'auto']} />
        <Tooltip
          contentStyle={tooltip}
          itemStyle={tooltipItem}
          cursor={{ fill: p.cursor }}
          labelFormatter={h => `${String(h).padStart(2, '0')}:00 to ${String((h + 1) % 24).padStart(2, '0')}:00`}
          formatter={v => [`${fmt(metric, v)} ${unit}`, `Average ${METRICS[metric].label.toLowerCase()}`]}
        />
        <Bar dataKey={metric} fill={p.accent} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}
