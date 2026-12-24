import mongoose from 'mongoose'

const { Schema } = mongoose

// A raised alert. There is at most one open alert per machine + metric + kind (see services/alerts.js).
const alertSchema = new Schema({
  machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
  metric: { type: String, enum: ['temperature', 'vibration', 'current'], required: true },
  level: { type: String, enum: ['warning', 'critical'], required: true },
  kind: { type: String, enum: ['live', 'forecast'], required: true },
  value: { type: Number, required: true },
  threshold: { type: Number, required: true },
  message: { type: String, required: true },
  createdAt: { type: Number, required: true },
  updatedAt: { type: Number, required: true },
  resolvedAt: { type: Number, default: null },
})
alertSchema.index({ machineId: 1, resolvedAt: 1, updatedAt: -1 })

export const Alert = mongoose.model('Alert', alertSchema)
