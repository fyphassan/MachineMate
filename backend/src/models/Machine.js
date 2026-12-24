import mongoose from 'mongoose'

const { Schema } = mongoose

// A warning/critical pair of limits for one reading type.
const limitSchema = new Schema(
  { warning: { type: Number, required: true }, critical: { type: Number, required: true } },
  { _id: false },
)

// The three reading types each have their own limits.
const thresholdsSchema = new Schema(
  {
    temperature: { type: limitSchema, required: true },
    vibration: { type: limitSchema, required: true },
    current: { type: limitSchema, required: true },
  },
  { _id: false },
)

// Email-notification settings carried on the machine.
const notifySchema = new Schema(
  {
    enabled: { type: Boolean, default: true },
    email: { type: String, default: '' },
    level: { type: String, enum: ['warning', 'critical'], default: 'critical' },
  },
  { _id: false },
)

// The single monitored machine.
const machineSchema = new Schema({
  name: { type: String, required: true },
  location: { type: String, default: '' },
  status: { type: String, enum: ['running', 'stopped'], default: 'running' },
  simulate: { type: Boolean, default: true },
  thresholds: { type: thresholdsSchema, required: true },
  notify: { type: notifySchema, default: () => ({}) },
  // Running-hours tracking: runtimeMs is accumulated run time; runSince is when the current run began.
  runtimeMs: { type: Number, default: 0 },
  runSince: { type: Number, default: null },
  createdAt: { type: Number, default: () => Date.now() },
})

export const Machine = mongoose.model('Machine', machineSchema)
