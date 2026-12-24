import { EventEmitter } from 'node:events'

// In-process event bus. Ingestion and alerting publish here; the /api/stream route relays to browsers.
export const bus = new EventEmitter()
bus.setMaxListeners(100)
