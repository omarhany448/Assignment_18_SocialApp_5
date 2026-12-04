import { Types } from 'mongoose'
import { NotFoundException, UnauthorizedException, BadRequestException } from '../../common/exceptions/error.exception.js'
import { PostModel } from '../../DB/model/post.model.js'
import { CommentModel } from '../../DB/model/comment.model.js'
import { NotificationType } from '../../DB/model/notification.model.js'
import { createNotification, deleteNotificationsByTargets } from '../notification/notification.service.js'
import type { CreateCommentDTO, UpdateCommentDTO } from './comment.dto.js'

export const createComment = async (postId: string, userId: string, data: CreateCommentDTO) => {
    if (!Types.ObjectId.isValid(postId)) {
        throw new BadRequestException('Invalid post id')
    }

    const post = await PostModel.findOne({ _id: postId, isDeleted: false })
    if (!post) throw new NotFoundException('Post not found')

    let recipientId = post.userId.toString()
    let type = NotificationType.COMMENT
    let parentId: Types.ObjectId | null = null

    if (data.parentId) {
        if (!Types.ObjectId.isValid(data.parentId)) {
            throw new BadRequestException('Invalid parent comment id')
        }

        const parent = await CommentModel.findOne({
            _id: new Types.ObjectId(data.parentId),
            postId: post._id,
            isDeleted: false,
            parentId: null
        })

        if (!parent) throw new NotFoundException('Parent comment not found')

        parentId = parent._id
        recipientId = parent.userId.toString()
        type = NotificationType.REPLY
    }

    const comment = await CommentModel.create({
        content: data.content.trim(),
        postId: post._id,
        userId: new Types.ObjectId(userId),
        parentId
    })

    if (recipientId !== userId) {
        await createNotification({
            recipientId,
            senderId: userId,
            type,
            targetId: comment._id.toString()
        })
    }

    return comment
}

export const getPostComments = async (postId: string) => {
    if (!Types.ObjectId.isValid(postId)) {
        throw new BadRequestException('Invalid post id')
    }

    const post = await PostModel.findOne({ _id: postId, isDeleted: false })
    if (!post) throw new NotFoundException('Post not found')

    const comments = await CommentModel.find({
        postId: post._id,
        parentId: null,
        isDeleted: false
    }).sort({ createdAt: 1 }).populate('userId', 'firstName lastName').lean()

    const commentIds = comments.map(comment => comment._id)

    const replies = commentIds.length
        ? await CommentModel.find({
            postId: post._id,
            parentId: { $in: commentIds },
            isDeleted: false
        }).sort({ createdAt: 1 }).populate('userId', 'firstName lastName').lean()
        : []

    return comments.map(comment => ({
        ...comment,
        replies: replies.filter(
            reply => reply.parentId?.toString() === comment._id.toString()
        )
    }))
}

export const getCommentById = async (commentId: string) => {
    if (!Types.ObjectId.isValid(commentId)) {
        throw new BadRequestException('Invalid comment id')
    }

    const comment = await CommentModel.findOne({
        _id: commentId,
        isDeleted: false
    })

    if (!comment) throw new NotFoundException('Comment not found')

    const post = await PostModel.findOne({
        _id: comment.postId,
        isDeleted: false
    })

    if (!post) throw new NotFoundException('Comment not found')

    return comment
}

export const updateComment = async (
    commentId: string,
    userId: string,
    data: UpdateCommentDTO
) => {
    if (!Types.ObjectId.isValid(commentId)) {
        throw new BadRequestException('Invalid comment id')
    }

    const existingComment = await CommentModel.findOne({
        _id: commentId,
        isDeleted: false
    })

    if (!existingComment) throw new NotFoundException('Comment not found')

    const post = await PostModel.findOne({
        _id: existingComment.postId,
        isDeleted: false
    })

    if (!post) throw new NotFoundException('Comment not found')

    if (existingComment.userId.toString() !== userId) {
        throw new UnauthorizedException('Only the comment owner can update this comment')
    }

    const updatedComment = await CommentModel.findOneAndUpdate(
        { _id: commentId, isDeleted: false },
        { $set: { content: data.content.trim() } },
        { new: true, runValidators: true }
    )

    if (!updatedComment) throw new NotFoundException('Comment not found')

    return updatedComment
}

export const deleteComment = async (commentId: string, userId: string) => {
    if (!Types.ObjectId.isValid(commentId)) {
        throw new BadRequestException('Invalid comment id')
    }

    const comment = await CommentModel.findOne({
        _id: commentId,
        isDeleted: false
    })

    if (!comment) throw new NotFoundException('Comment not found')

    const post = await PostModel.findOne({
        _id: comment.postId,
        isDeleted: false
    })

    if (!post) throw new NotFoundException('Comment not found')

    const isCommentOwner = comment.userId.toString() === userId
    const isPostOwner = post.userId.toString() === userId

    if (!isCommentOwner && !isPostOwner) {
        throw new UnauthorizedException(
            'Only the comment owner or post owner can delete this comment'
        )
    }

    const ids: Types.ObjectId[] = [comment._id]

    if (comment.parentId === null) {
        const replies = await CommentModel.find({
            parentId: comment._id,
            postId: comment.postId,
            isDeleted: false
        }).select('_id').lean()

        ids.push(...replies.map(reply => reply._id))
    }

    const deletedAt = new Date()

    await CommentModel.updateMany(
        { _id: { $in: ids }, isDeleted: false },
        { $set: { isDeleted: true, deletedAt } }
    )

    await deleteNotificationsByTargets(ids.map(id => id.toString()))

    return {
        id: comment._id.toString(),
        deletedComments: ids.length,
        isDeleted: true
    }
}
