import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import { NotificationModel, NotificationType } from '../../DB/model/notification.model.js'
import { NotFoundException, BadRequestException } from '../../common/exceptions/error.exception.js'

export const createNotification = async (data: {
    recipientId: string
    senderId: string
    type: NotificationType
    targetId: string
}) => {
    if (data.recipientId === data.senderId) return null
    return NotificationModel.create({
        notification_id: randomUUID(),
        recipient_id: new Types.ObjectId(data.recipientId),
        sender_id: new Types.ObjectId(data.senderId),
        type: data.type,
        target_id: data.targetId,
        is_seen: false,
        created_at: new Date()
    })
}

export const getMyNotifications = async (userId: string) =>
    NotificationModel.find({ recipient_id: new Types.ObjectId(userId) })
        .sort({ created_at: -1 }).populate('sender_id', 'firstName lastName').lean()

export const getUnreadCount = async (userId: string) =>
    NotificationModel.countDocuments({
        recipient_id: new Types.ObjectId(userId),
        is_seen: { $ne: true },
        is_read: { $ne: true }
    })

export const markNotificationAsSeen = async (notificationId: string, userId: string) => {
    if (!notificationId) throw new BadRequestException('Notification id is required')
    const notification = await NotificationModel.findOneAndUpdate(
        { notification_id: notificationId, recipient_id: new Types.ObjectId(userId) },
        { $set: { is_seen: true, is_read: true } },
        { new: true }
    )
    if (!notification) throw new NotFoundException('Notification not found')
    return notification
}

export const markAllNotificationsAsSeen = async (userId: string) =>
    NotificationModel.updateMany(
        { recipient_id: new Types.ObjectId(userId), is_seen: { $ne: true }, is_read: { $ne: true } },
        { $set: { is_seen: true, is_read: true } }
    )

export const deleteMyNotification = async (notificationId: string, userId: string) => {
    const deleted = await NotificationModel.findOneAndDelete({
        notification_id: notificationId,
        recipient_id: new Types.ObjectId(userId)
    })
    if (!deleted) throw new NotFoundException('Notification not found')
    return { notificationId, deleted: true }
}

export const deleteNotificationsByTargets = async (targetIds: string[]) => {
    if (targetIds.length === 0) return { deletedCount: 0 }
    return NotificationModel.deleteMany({ target_id: { $in: targetIds } })
}
