import './Maintenance.css'
import { useState } from 'react'
import { api } from '../api'
import { useInterval, useLoad } from '../hooks'
import { PageHead, Segmented, Icon, ErrorNote, Empty } from '../components'
import { METRICS, METRIC_KEYS, ago, dateShort } from '../format'

const STATUS_LABEL = { overdue: 'Overdue', due: 'Due', ok: 'OK' }
const STATUS_BADGE = { overdue: 'critical', due: 'warning', ok: 'ok' }

const emptyTask = { name: '', intervalHours: '', intervalDays: '', useCondition: false, conditionMetric: 'vibration', windowHours: 6, abovePct: 30, enabled: true }

function toForm(task) {
  return {
    name: task.name,
    intervalHours: task.intervalHours ?? '',
    intervalDays: task.intervalDays ?? '',
    useCondition: !!task.condition,
    conditionMetric: task.condition?.metric || 'vibration',
    windowHours: task.condition?.windowHours ?? 6,
    abovePct: task.condition?.abovePct ?? 30,
    enabled: task.enabled,
  }
}

function TaskForm({ task, onClose, onSaved }) {
  const editing = !!task
  const [f, setF] = useState(() => (task ? toForm(task) : emptyTask))
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  const save = async e => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const body = {
        name: f.name,
        intervalHours: f.intervalHours === '' ? null : Number(f.intervalHours),
        intervalDays: f.intervalDays === '' ? null : Number(f.intervalDays),
        enabled: f.enabled,
        condition: f.useCondition ? { metric: f.conditionMetric, windowHours: Number(f.windowHours), abovePct: Number(f.abovePct) } : null,
      }
      const saved = editing ? await api.updateTask(task.id, body) : await api.createTask(body)
      onSaved(saved)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={save} role="dialog" aria-modal="true" aria-label={editing ? 'Edit task' : 'Add task'}>
        <div className="modal-head">
          <h2>{editing ? 'Edit task' : 'Add maintenance task'}</h2>
          <button type="button" className="btn small" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">
          <label className="field">
            <span>Task name</span>
            <input className="input" value={f.name} onChange={e => set('name', e.target.value)} maxLength={80} required autoFocus placeholder="For example, Check carbon brushes" />
          </label>

          <div className="th-row">
            <label className="field">
              <span>Every … running hours</span>
              <input className="input num" type="number" min="0" step="any" value={f.intervalHours} onChange={e => set('intervalHours', e.target.value)} placeholder="e.g. 500" />
            </label>
            <label className="field">
              <span>Every … days</span>
              <input className="input num" type="number" min="0" step="any" value={f.intervalDays} onChange={e => set('intervalDays', e.target.value)} placeholder="e.g. 30" />
            </label>
          </div>
          <p className="small muted">Set at least one. The task falls due whenever the first of these is reached.</p>

          <label className="switch">
            <span>
              <strong>Also trigger early from readings</strong>
              <br />
              <span className="muted small">Fall due before the timer if a reading drifts above the machine's normal.</span>
            </span>
            <input type="checkbox" checked={f.useCondition} onChange={e => set('useCondition', e.target.checked)} />
          </label>

          {f.useCondition && (
            <div className="th-block">
              <label className="field">
                <span>Reading to watch</span>
                <select className="input" value={f.conditionMetric} onChange={e => set('conditionMetric', e.target.value)}>
                  {METRIC_KEYS.map(k => (
                    <option key={k} value={k}>
                      {METRICS[k].label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="th-row">
                <label className="field">
                  <span>Averaged over (hours)</span>
                  <input className="input num" type="number" min="1" max="168" value={f.windowHours} onChange={e => set('windowHours', e.target.value)} required />
                </label>
                <label className="field">
                  <span>Above normal by (%)</span>
                  <input className="input num" type="number" min="1" value={f.abovePct} onChange={e => set('abovePct', e.target.value)} required />
                </label>
              </div>
              <p className="small muted">
                Due when the last {f.windowHours || '…'} h average of {METRICS[f.conditionMetric].label.toLowerCase()} is {f.abovePct || '…'}% above its 7-day normal.
              </p>
            </div>
          )}

          <label className="switch">
            <span>
              <strong>Active</strong>
              <br />
              <span className="muted small">Turn off to pause this task without deleting it.</span>
            </span>
            <input type="checkbox" checked={f.enabled} onChange={e => set('enabled', e.target.checked)} />
          </label>

          <ErrorNote error={error} />
        </div>
        <div className="modal-foot">
          <span />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save task' : 'Add task'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

function TemplateModal({ onClose, onApplied }) {
  const list = useLoad(() => api.templates(), [])
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const apply = async key => {
    setBusy(key)
    setError(null)
    try {
      const r = await api.applyTemplate(key)
      onApplied(r)
    } catch (e) {
      setError(e)
      setBusy(null)
    }
  }
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Add from template">
        <div className="modal-head">
          <h2>Add from a template</h2>
          <button type="button" className="btn small" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">
          <p className="muted small">Pick the machine type closest to yours. It adds a set of tasks you can then edit. Starting points only, not fixed standards.</p>
          <ErrorNote error={error} />
          <div className="tpl-grid">
            {list.data?.map(t => (
              <button key={t.key} type="button" className="tpl-card" disabled={busy} onClick={() => apply(t.key)}>
                <span className="tpl-name">{t.label}</span>
                <span className="tpl-desc">{t.description}</span>
                <span className="tpl-count">{busy === t.key ? 'Adding…' : `Add ${t.taskCount} tasks`}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="modal-foot">
          <span />
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

function DoneModal({ task, onClose, onDone }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const submit = async e => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.markTaskDone(task.id, note)
      onDone()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-label={`Mark ${task.name} done`}>
        <div className="modal-head">
          <h2>Mark done: {task.name}</h2>
          <button type="button" className="btn small" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">
          <p className="muted small">This resets the timer and adds an entry to the service history.</p>
          <label className="field">
            <span>Note (optional)</span>
            <textarea className="input" value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="For example, replaced brushes, cleaned commutator" />
          </label>
          <ErrorNote error={error} />
        </div>
        <div className="modal-foot">
          <span />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? 'Saving…' : 'Mark done'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

function TaskCard({ task, onEdit, onDone, onDelete, busy }) {
  const c = task.condition
  return (
    <section className={`card mtask ${task.status}`}>
      <div className="mtask-body">
        <div>
          <div className="mtask-name">
            <Icon name="wrench" />
            {task.name}
            <span className={`badge ${STATUS_BADGE[task.status]}`}>{STATUS_LABEL[task.status]}</span>
            {!task.enabled && <span className="badge neutral">Paused</span>}
          </div>
          <div className="mtask-desc">{task.description}</div>
          {task.enabled && <div className={`mtask-headline ${task.status}`}>{task.statusHeadline}</div>}
          {c && METRICS[c.metric] && (
            <div className="mtask-cond">
              <Icon name={c.metric} />
              <span>
                {METRICS[c.metric].label} now <span className="reads">{c.recent ?? '–'}</span> vs normal <span className="reads">{c.normal ?? '–'}</span>
                {c.overPct !== null && (
                  <>
                    {' '}
                    (<span className="reads" style={{ color: c.triggered ? 'var(--warn)' : undefined }}>{c.overPct > 0 ? '+' : ''}{c.overPct}%</span>)
                  </>
                )}
              </span>
            </div>
          )}
          <div className="mtask-meta">
            <span>Last done {ago(task.lastDoneAt)}</span>
            {task.intervalHours && <span>at {task.lastDoneHours} h</span>}
            <span>{dateShort(task.lastDoneAt)}</span>
          </div>
        </div>
        <div className="mtask-actions">
          <button className="btn small primary" disabled={busy} onClick={() => onDone(task)}>
            <Icon name="check" />
            Mark done
          </button>
          <button className="btn small" disabled={busy} onClick={() => onEdit(task)}>
            Edit
          </button>
          <button className="btn small danger" disabled={busy} onClick={() => onDelete(task)}>
            Delete
          </button>
        </div>
      </div>
    </section>
  )
}

export default function Maintenance() {
  const data = useLoad(() => api.maintenance(), [])
  useInterval(data.reload, 30_000)
  const [editing, setEditing] = useState(undefined) // undefined = closed, null = new, task = edit
  const [doneFor, setDoneFor] = useState(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [filter, setFilter] = useState('all')

  const remove = async task => {
    if (!window.confirm(`Delete "${task.name}"? Its history is removed too.`)) return
    setBusy(true)
    setActionError(null)
    try {
      await api.deleteTask(task.id)
      await data.reload()
    } catch (e) {
      setActionError(e)
    } finally {
      setBusy(false)
    }
  }

  const d = data.data
  const tasks = (d?.tasks || []).filter(t => filter === 'all' || t.status === filter || (filter === 'due' && t.status === 'overdue'))

  return (
    <main className="page">
      <PageHead title="Maintenance" subtitle="Routine jobs for this machine. Each falls due on its timer, or sooner if the readings drift above normal.">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => setShowTemplates(true)}>
            Add from template
          </button>
          <button className="btn primary" onClick={() => setEditing(null)}>
            <Icon name="plus" />
            Add task
          </button>
        </div>
      </PageHead>

      <div className="stack">
        <ErrorNote error={data.error || actionError} />

        {d && (
          <div className="m-summary">
            <div className="m-tile overdue">
              <span className="n">{d.summary.overdue}</span>
              <span className="l">Overdue</span>
            </div>
            <div className="m-tile due">
              <span className="n">{d.summary.due}</span>
              <span className="l">Due soon</span>
            </div>
            <div className="m-tile ok">
              <span className="n">{d.summary.ok}</span>
              <span className="l">On track</span>
            </div>
            <div className="m-tile">
              <span className="n">{d.runningHours.toLocaleString()}</span>
              <span className="l">Running hours {d.machineStatus === 'stopped' ? '(stopped)' : ''}</span>
            </div>
          </div>
        )}

        {d && d.tasks.length > 0 && (
          <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
            <Segmented
              label="Filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'due', label: 'Needs attention' },
                { value: 'ok', label: 'On track' },
              ]}
            />
          </div>
        )}

        {d && d.tasks.length === 0 && (
          <div className="card">
            <div className="empty">
              <h3>No maintenance tasks yet</h3>
              <p>Start with a template for your machine type, or add tasks one by one.</p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 16, flexWrap: 'wrap' }}>
                <button className="btn primary" onClick={() => setShowTemplates(true)}>
                  Add from template
                </button>
                <button className="btn" onClick={() => setEditing(null)}>
                  Add a task
                </button>
              </div>
            </div>
          </div>
        )}

        {tasks.map(t => (
          <TaskCard key={t.id} task={t} busy={busy} onEdit={setEditing} onDone={setDoneFor} onDelete={remove} />
        ))}
        {d && d.tasks.length > 0 && tasks.length === 0 && (
          <div className="card">
            <Empty title="Nothing here">No tasks match this filter.</Empty>
          </div>
        )}
      </div>

      {editing !== undefined && (
        <TaskForm
          task={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined)
            data.reload()
          }}
        />
      )}
      {doneFor && (
        <DoneModal
          task={doneFor}
          onClose={() => setDoneFor(null)}
          onDone={() => {
            setDoneFor(null)
            data.reload()
          }}
        />
      )}
      {showTemplates && (
        <TemplateModal
          onClose={() => setShowTemplates(false)}
          onApplied={() => {
            data.reload()
          }}
        />
      )}
    </main>
  )
}
