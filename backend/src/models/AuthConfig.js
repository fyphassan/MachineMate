import mongoose from 'mongoose'

const { Schema } = mongoose

// Single admin login, kept in the database so the password can be changed/reset at runtime.
// Seeded from .env (APP_USERNAME / APP_PASSWORD) on first start.
const authSchema = new Schema({
  key: { type: String, default: 'admin', unique: true },
  username: { type: String, required: true },
  passwordHash: { type: String, required: true },
  resetCodeHash: { type: String, default: null },
  resetExpires: { type: Number, default: null },
  resetAttempts: { type: Number, default: 0 },
  updatedAt: { type: Number, default: () => Date.now() },
})

export const AuthConfig = mongoose.model('AuthConfig', authSchema)
