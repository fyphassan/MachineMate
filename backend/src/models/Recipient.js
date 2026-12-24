import mongoose from 'mongoose'

const { Schema } = mongoose

// An email contact that receives alert and maintenance emails.
const recipientSchema = new Schema({
  email: { type: String, required: true },
  name: { type: String, default: '' },
  enabled: { type: Boolean, default: true },
  createdAt: { type: Number, default: () => Date.now() },
})

export const Recipient = mongoose.model('Recipient', recipientSchema)
