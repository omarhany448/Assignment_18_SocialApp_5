import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import { NotificationModel, NotificationType } from '../../DB/model/notification.model.js'
import { CommentModel } from '../../DB/model/comment.model.js'
import { PostModel } from '../../DB/model/post.model.js'
import { NotFoundException, BadRequestException } from '../../common/exceptions/error.exception.js'

const getVisibleNotifications = async (userId: string) => {
    const notifications = await NotificationModel.find({
        recipient_id: new Types.ObjectId(userId)
    }).sort({ created_at: -1 }).populate('sender_id', 'firstName lastName').lean()

    const postNotifications = notifications.filter(
        notification => notification.type === NotificationType.POST
    )

    const commentNotifications = notifications.filter(
        notification =>
            notification.type === NotificationType.COMMENT ||
            notification.type === NotificationType.REPLY
    )

    const postIds = postNotifications
        .map(notification => notification.target_id)
        .filter(id => Types.ObjectId.isValid(id))

    const commentIds = commentNotifications
        .map(notification => notification.target_id)
        .filter(id => Types.ObjectId.isValid(id))

    const [activePosts, activeComments] = await Promise.all([
        postIds.length
            ? PostModel.find({
                _id: { $in: postIds },
                isDeleted: false
            }).select('_id').lean()
            : [],
        commentIds.length
            ? CommentModel.find({
                _id: { $in: commentIds },
                isDeleted: false
            }).select('_id postId').lean()
            : []
    ])

    const activePostIds = new Set(
        activePosts.map(post => post._id.toString())
    )

    const activeCommentPostIds = [
        ...new Set(activeComments.map(comment => comment.postId.toString()))
    ]

    const activeCommentPosts = activeCommentPostIds.length
        ? await PostModel.find({
            _id: { $in: activeCommentPostIds },
            isDeleted: false
        }).select('_id').lean()
        : []

    const postsContainingActiveComments = new Set(
        activeCommentPosts.map(post => post._id.toString())
    )

    const activeCommentIds = new Set(
        activeComments
            .filter(comment => postsContainingActiveComments.has(comment.postId.toString()))
            .map(comment => comment._id.toString())
    )

    return notifications.filter(notification => {
        if (notification.type === NotificationType.POST) {
            return activePostIds.has(notification.target_id)
        }

        if (
            notification.type === NotificationType.COMMENT ||
            notification.type === NotificationType.REPLY
        ) {
            return activeCommentIds.has(notification.target_id)
        }

        // Other notification types, such as friend requests, are unaffected.
        return true
    })
}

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
    getVisibleNotifications(userId)

export const getUnreadCount = async (userId: string) => {
    const notifications = await getVisibleNotifications(userId)

    return notifications.filter(
        notification => notification.is_seen !== true &&
            notification.is_read !== true
    ).length
}

export const markNotificationAsSeen = async (
    notificationId: string,
    userId: string
) => {
    if (!notificationId) {
        throw new BadRequestException('Notification id is required')
    }

    const visibleNotifications = await getVisibleNotifications(userId)
    const isVisible = visibleNotifications.some(
        notification => notification.notification_id === notificationId
    )

    if (!isVisible) throw new NotFoundException('Notification not found')

    const notification = await NotificationModel.findOneAndUpdate(
        {
            notification_id: notificationId,
            recipient_id: new Types.ObjectId(userId)
        },
        { $set: { is_seen: true, is_read: true } },
        { new: true }
    )

    if (!notification) throw new NotFoundException('Notification not found')

    return notification
}

export const markAllNotificationsAsSeen = async (userId: string) => {
    const notifications = await getVisibleNotifications(userId)

    const unreadIds = notifications
        .filter(notification =>
            notification.is_seen !== true && notification.is_read !== true
        )
        .map(notification => notification.notification_id)

    if (unreadIds.length === 0) {
        return { acknowledged: true, modifiedCount: 0 }
    }

    return NotificationModel.updateMany(
        {
            notification_id: { $in: unreadIds },
            recipient_id: new Types.ObjectId(userId)
        },
        { $set: { is_seen: true, is_read: true } }
    )
}

export const deleteMyNotification = async (
    notificationId: string,
    userId: string
) => {
    const deleted = await NotificationModel.findOneAndDelete({
        notification_id: notificationId,
        recipient_id: new Types.ObjectId(userId)
    })

    if (!deleted) throw new NotFoundException('Notification not found')

    return { notificationId, deleted: true }
}

export const deleteNotificationsByTargets = async (targetIds: string[]) => {
    if (targetIds.length === 0) return { deletedCount: 0 }

    return NotificationModel.deleteMany({
        target_id: { $in: targetIds }
    })
}
