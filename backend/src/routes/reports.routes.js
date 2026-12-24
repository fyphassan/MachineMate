// Report downloads (PDF + CSV). Every route here needs a login. Each takes the period as
// ?range=24h|7d|30d or ?from=<ms>&to=<ms>.
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import {
  alertsReportCsv,
  alertsReportPdf,
  maintenanceReport,
  readingsReportCsv,
  summaryReport,
} from '../controllers/reportsController.js'

const router = Router()
router.use(requireAuth)

router.get('/reports/summary.pdf', summaryReport)
router.get('/reports/alerts.pdf', alertsReportPdf)
router.get('/reports/maintenance.pdf', maintenanceReport)
router.get('/reports/readings.csv', readingsReportCsv)
router.get('/reports/alerts.csv', alertsReportCsv)

export default router
