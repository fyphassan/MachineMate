// Mounts every resource's routes onto one `/api` router. Each file below owns one area of the
// app and points at its controller. To find an endpoint, open the matching *.routes.js file.
import { Router } from 'express'
import authRoutes from './auth.routes.js'
import systemRoutes from './system.routes.js'
import machineRoutes from './machine.routes.js'
import readingsRoutes from './readings.routes.js'
import alertsRoutes from './alerts.routes.js'
import maintenanceRoutes from './maintenance.routes.js'
import reportsRoutes from './reports.routes.js'
import recipientsRoutes from './recipients.routes.js'

export const api = Router()

api.use(authRoutes)
api.use(systemRoutes)
api.use(machineRoutes)
api.use(readingsRoutes)
api.use(alertsRoutes)
api.use(maintenanceRoutes)
api.use(reportsRoutes)
api.use(recipientsRoutes)
