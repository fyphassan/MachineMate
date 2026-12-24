import { isValidId } from '../models/index.js'

// Read :id from the URL and make sure it is a valid MongoDB id, or throw a 400.
// Used by controllers that act on a single record (an alert, a task, a contact).
export function idParam(req, what) {
  if (!isValidId(req.params.id)) {
    const e = new Error(`Invalid ${what} id`)
    e.status = 400
    throw e
  }
  return req.params.id
}
