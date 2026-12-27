const { Router } = require('express')
const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')
const {
  validateLiveId, validateStoryQuery, validateUpdateQuery, validateCreateStory, validateUpdateStory, validatePostUpdate,
} = require('../middleware/validateLive')
const {
  listStories, getStory, listUpdates, createLiveStory, updateLiveStory, createLiveUpdate,
} = require('../controllers/liveController')

// Live stories and updates (T3.01, US-11). Reading is public; only Editors and Admins write.
const liveRouter = Router()
liveRouter.get('/', validateStoryQuery, listStories)
liveRouter.get('/:id', validateLiveId, getStory)
liveRouter.get('/:id/updates', validateLiveId, validateUpdateQuery, listUpdates)

const liveAdminRouter = Router()
liveAdminRouter.use(authenticate, authorize('admin', 'editor'))
liveAdminRouter.post('/', validateCreateStory, createLiveStory)
liveAdminRouter.patch('/:id', validateLiveId, validateUpdateStory, updateLiveStory)
liveAdminRouter.post('/:id/updates', validateLiveId, validatePostUpdate, createLiveUpdate)

module.exports = { liveRouter, liveAdminRouter }
