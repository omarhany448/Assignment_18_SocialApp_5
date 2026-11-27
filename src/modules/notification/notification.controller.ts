import type { Request, Response, NextFunction } from 'express'
import * as service from './notification.service.js'
import { successResponse } from '../../common/utils/success.response.js'

export const getMine = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const data = await service.getMyNotifications(req.user!.id)
        res.status(200).json(successResponse({ message: 'Notifications retrieved successfully', data }))
    } catch (error) { next(error) }
}

export const unreadCount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const data = await service.getUnreadCount(req.user!.id)
        res.status(200).json(successResponse({ message: 'Unread notifications count retrieved', data: { count: data } }))
    } catch (error) { next(error) }
}

export const markSeen = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const data = await service.markNotificationAsSeen(String(req.params.notificationId), req.user!.id)
        res.status(200).json(successResponse({ message: 'Notification marked as seen', data }))
    } catch (error) { next(error) }
}

export const markAllSeen = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const data = await service.markAllNotificationsAsSeen(req.user!.id)
        res.status(200).json(successResponse({ message: 'All notifications marked as seen', data }))
    } catch (error) { next(error) }
}

export const remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const data = await service.deleteMyNotification(String(req.params.notificationId), req.user!.id)
        res.status(200).json(successResponse({ message: 'Notification deleted successfully', data }))
    } catch (error) { next(error) }
}
