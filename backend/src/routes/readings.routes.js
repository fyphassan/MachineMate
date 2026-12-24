// Readings and the analytics derived from them. POST /readings accepts a login token OR a
// device key (so hardware can post). The rest need a login.
import { Router } from 'express'
import { requireAuth, requireAuthOrDevice } from '../middleware/auth.js'
import { getForecast, getHourly, getReadings, postReading } from '../controllers/readingsController.js'

const router = Router()

router.post('/readings', requireAuthOrDevice, postReading)
router.get('/readings', requireAuth, getReadings)
router.get('/hourly', requireAuth, getHourly)
router.get('/forecast', requireAuth, getForecast)

export default router
