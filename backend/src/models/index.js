// One place to import every model from, plus two small ObjectId helpers.
import mongoose from 'mongoose'

export { Machine } from './Machine.js'
export { Reading } from './Reading.js'
export { Alert } from './Alert.js'
export { MaintenanceTask } from './MaintenanceTask.js'
export { Recipient } from './Recipient.js'
export { AuthConfig } from './AuthConfig.js'

// Turn a string id into a MongoDB ObjectId, and check a string is a valid id.
export const oid = id => new mongoose.Types.ObjectId(id)
export const isValidId = id => mongoose.isValidObjectId(id)
