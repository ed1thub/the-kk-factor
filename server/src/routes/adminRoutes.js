const { Router } = require('express')
const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')
const validateOrigin = require('../middleware/validateOrigin')
const { validateStationId, validateFeaturedStation } = require('../middleware/validateRadio')
const {
  checkAdminAccess,
} = require('../controllers/adminController')
const { addFeaturedStation, removeFeaturedStation } = require('../controllers/radioController')
const {
  validateUserQuery, validateUserId, validateRoleChange, validateSuspension, refuseOwnAccount,
} = require('../middleware/validateUsers')
const {
  listUsers, updateUserRole, suspendUser, liftSuspension, deleteUser,
} = require('../controllers/userController')
const cmsRoutes = require('./cmsRoutes')

const router = Router()

// Only authenticated Admin and Editor users can access this endpoint.
router.get(
  '/access',
  authenticate,
  authorize('admin', 'editor'),
  checkAdminAccess,
)

// Featured radio stations (T2.01). Admin only; the Origin is checked first because
// these requests change data.
router.post(
  '/radio/stations',
  validateOrigin,
  authenticate,
  authorize('admin'),
  validateFeaturedStation,
  addFeaturedStation,
)

router.delete(
  '/radio/stations/:id',
  validateOrigin,
  authenticate,
  authorize('admin'),
  validateStationId,
  removeFeaturedStation,
)

// User accounts and roles (T2.28, US-16). Admin only.
router.get('/users', authenticate, authorize('admin'), validateUserQuery, listUsers)

const userWrite = [validateOrigin, authenticate, authorize('admin'), validateUserId]
router.patch('/users/:id', userWrite, validateRoleChange, updateUserRole)
router.put('/users/:id/suspension', userWrite, refuseOwnAccount, validateSuspension, suspendUser)
router.delete('/users/:id/suspension', userWrite, liftSuspension)
router.delete('/users/:id', userWrite, refuseOwnAccount, deleteUser)

router.use('/articles', cmsRoutes)

module.exports = router
