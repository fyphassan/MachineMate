import mongoose from 'mongoose'
import { config } from '../config.js'

// Opens (and closes) the MongoDB connection. The models themselves live in src/models/.

let memoryServer = null

export async function connectDB() {
  mongoose.set('strictQuery', true)
  let uri = config.mongoUri

  if (!uri) {
    // No MONGO_URI: fall back to a throwaway in-memory MongoDB so the app runs with zero setup.
    // Data is lost when the server stops. Set MONGO_URI in .env for a real, persistent database.
    const { MongoMemoryServer } = await import('mongodb-memory-server')
    memoryServer = await MongoMemoryServer.create()
    uri = memoryServer.getUri('machinemate')
    console.warn('[db] MONGO_URI not set: using a temporary in-memory MongoDB. Data is lost on restart.')
  }

  await mongoose.connect(uri)
  const where = memoryServer ? 'in-memory MongoDB' : uri.replace(/\/\/[^@]*@/, '//***@')
  console.log(`[db] connected to ${where}`)
}

export async function disconnectDB() {
  await mongoose.disconnect()
  if (memoryServer) await memoryServer.stop()
}
