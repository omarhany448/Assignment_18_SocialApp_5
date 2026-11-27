import { Router } from 'express'
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js'
import * as controller from './notification.controller.js'

const router = Router()
router.use(authenticationMiddleware)
router.get('/', controller.getMine)
router.get('/unread-count', controller.unreadCount)
router.patch('/seen-all', controller.markAllSeen)
router.patch('/:notificationId/seen', controller.markSeen)
router.patch('/:notificationId/read', controller.markSeen)
router.delete('/:notificationId', controller.remove)
export default router
