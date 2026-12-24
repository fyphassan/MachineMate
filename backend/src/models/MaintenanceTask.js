import mongoose from 'mongoose'

const { Schema } = mongoose

// An optional condition: the task falls due early when a reading's recent average drifts
// a set percentage above the machine's normal (predictive maintenance).
const conditionSchema = new Schema(
  {
    metric: { type: String, enum: ['temperature', 'vibration', 'current'], required: true },
    windowHours: { type: Number, required: true },
    abovePct: { type: Number, required: true },
  },
  { _id: false },
)

// A recurring maintenance job. It falls due when its timer runs out (running hours or calendar
// days) or, if it has a condition, when the chosen reading drifts above normal.
const maintenanceSchema = new Schema({
  machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
  name: { type: String, required: true },
  intervalHours: { type: Number, default: null },
  intervalDays: { type: Number, default: null },
  condition: { type: conditionSchema, default: null },
  lastDoneAt: { type: Number, required: true },
  lastDoneHours: { type: Number, default: 0 },
  enabled: { type: Boolean, default: true },
  // The status we last emailed about ('due' or 'overdue'), so we don't email the same state twice.
  notifiedStatus: { type: String, enum: ['due', 'overdue', null], default: null },
  history: { type: [{ _id: false, doneAt: Number, atHours: Number, note: String }], default: [] },
  createdAt: { type: Number, default: () => Date.now() },
})

export const MaintenanceTask = mongoose.model('MaintenanceTask', maintenanceSchema)
