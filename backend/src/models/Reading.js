import mongoose from 'mongoose'

const { Schema } = mongoose

// One sensor sample for a machine at a point in time.
const readingSchema = new Schema({
  machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
  ts: { type: Number, required: true },
  temperature: { type: Number, required: true },
  vibration: { type: Number, required: true },
  current: { type: Number, required: true },
})
readingSchema.index({ machineId: 1, ts: 1 })

export const Reading = mongoose.model('Reading', readingSchema)
