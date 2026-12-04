import { Types } from 'mongoose'
import { PostModel, PostPrivacy, ReactionType, type ReactionValue } from '../../DB/model/post.model.js'
import { CommentModel } from '../../DB/model/comment.model.js'
import { deleteNotificationsByTargets } from '../notification/notification.service.js'
import { FriendRequestModel, FriendRequestStatus } from '../../DB/model/friend-request.model.js'
import { BadRequestException, NotFoundException, UnauthorizedException } from '../../common/exceptions/error.exception.js'
import { uploadAsset, deleteAssets } from '../../common/utils/s3.utils.js'

interface UploadFile {
    buffer: Buffer
    originalname: string
    mimetype: string
    size: number
}

export const createPostWithAttachments = async (userId: string, content: string, files: UploadFile[] = []) => {
    if (!content?.trim() && files.length === 0) throw new BadRequestException('Post must contain text or at least one attachment')
    if (files.length > 10) throw new BadRequestException('A post can contain at most 10 attachments')
    const uploaded: Array<{ key: string; originalName: string; mimeType: string; size: number }> = []
    try {
        for (const file of files) {
            const result = await uploadAsset({ file, folder: `posts/${userId}` })
            uploaded.push({ key: result.key, originalName: file.originalname, mimeType: file.mimetype, size: file.size })
        }
        return await PostModel.create({
            content: content?.trim() || ' ',
            userId: new Types.ObjectId(userId),
            attachments: uploaded,
            privacy: PostPrivacy.PUBLIC,
            reactions: []
        })
    } catch (error) {
        if (uploaded.length) {
            try { await deleteAssets(uploaded.map(item => item.key)) } catch { }
        }
        throw error
    }
}

export const getMyPosts = async (userId: string) =>
    PostModel.find({ userId: new Types.ObjectId(userId), isDeleted: false })
        .sort({ createdAt: -1 }).populate('userId', 'firstName lastName email').lean()

export const getPostById = async (postId: string, userId: string) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')

    const post = await PostModel.findOne({
        _id: postId,
        isDeleted: false
    })

    if (!post) throw new NotFoundException('Post not found')

    const isOwner = post.userId.toString() === userId
    let canView = isOwner || post.privacy === PostPrivacy.PUBLIC

    if (!canView && post.privacy === PostPrivacy.FRIENDS) {
        const friendship = await FriendRequestModel.exists({
            status: FriendRequestStatus.ACCEPTED,
            $or: [
                {
                    senderId: new Types.ObjectId(userId),
                    recipientId: post.userId
                },
                {
                    senderId: post.userId,
                    recipientId: new Types.ObjectId(userId)
                }
            ]
        })

        canView = Boolean(friendship)
    }

    if (!canView) throw new UnauthorizedException('You cannot view this post')

    return post.populate('userId', 'firstName lastName')
}

export const updatePostContent = async (postId: string, userId: string, content: string) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')
    if (!content?.trim()) throw new BadRequestException('Post content is required')
    const post = await PostModel.findOneAndUpdate(
        { _id: postId, userId: new Types.ObjectId(userId), isDeleted: false },
        { $set: { content: content.trim() } }, { new: true, runValidators: true }
    )
    if (!post) throw new NotFoundException('Post not found or you are not its owner')
    return post
}

export const updatePostPrivacy = async (postId: string, userId: string, privacy: PostPrivacy) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')
    const post = await PostModel.findOneAndUpdate(
        { _id: postId, userId: new Types.ObjectId(userId), isDeleted: false },
        { $set: { privacy } }, { new: true, runValidators: true }
    )
    if (!post) throw new NotFoundException('Post not found or you are not its owner')
    return post
}

export const softDeletePost = async (postId: string, userId: string) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')

    const post = await PostModel.findOneAndUpdate(
        {
            _id: postId,
            userId: new Types.ObjectId(userId),
            isDeleted: false
        },
        {
            $set: {
                isDeleted: true,
                deletedAt: new Date()
            }
        },
        { new: true }
    )

    if (!post) throw new NotFoundException('Post not found or you are not its owner')

    const comments = await CommentModel.find({
        postId: post._id
    }).select('_id').lean()

    const commentIds = comments.map(comment => comment._id)

    if (commentIds.length > 0) {
        await CommentModel.updateMany(
            {
                _id: { $in: commentIds },
                isDeleted: false
            },
            {
                $set: {
                    isDeleted: true,
                    deletedAt: new Date()
                }
            }
        )
    }

    await deleteNotificationsByTargets([
        post._id.toString(),
        ...commentIds.map(id => id.toString())
    ])

    return {
        id: post._id.toString(),
        isDeleted: true,
        deletedComments: commentIds.length
    }
}

export const getFriendsFeed = async (userId: string, page = 1, limit = 20) => {
    const safePage = Math.max(1, Number(page) || 1)
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20))
    const friendships = await FriendRequestModel.find({
        status: FriendRequestStatus.ACCEPTED,
        $or: [{ senderId: new Types.ObjectId(userId) }, { recipientId: new Types.ObjectId(userId) }]
    }).lean()
    const friendIds = friendships.map(item => item.senderId.toString() === userId ? item.recipientId : item.senderId)
    const visible = {
        isDeleted: false,
        $or: [
            { userId: new Types.ObjectId(userId) },
            { privacy: PostPrivacy.PUBLIC },
            { privacy: PostPrivacy.FRIENDS, userId: { $in: friendIds } }
        ]
    }
    const [posts, total] = await Promise.all([
        PostModel.find(visible).sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit)
            .limit(safeLimit).populate('userId', 'firstName lastName').lean(),
        PostModel.countDocuments(visible)
    ])
    return { posts, pagination: { page: safePage, limit: safeLimit, total, pages: Math.ceil(total / safeLimit) } }
}

export const removePostAttachment = async (postId: string, userId: string, key: string) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')
    const post = await PostModel.findOne({ _id: postId, userId: new Types.ObjectId(userId), isDeleted: false })
    if (!post) throw new NotFoundException('Post not found or you are not its owner')
    const attachment = post.attachments.find(item => item.key === key)
    if (!attachment) throw new NotFoundException('Attachment not found')
    await deleteAssets([key])
    post.attachments = post.attachments.filter(item => item.key !== key) as typeof post.attachments
    await post.save()
    return post
}

export const reactToPost = async (postId: string, userId: string, reaction: ReactionValue) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')
    if (!Object.values(ReactionType).includes(reaction)) throw new BadRequestException('Invalid reaction type')
    const post = await PostModel.findOne({ _id: postId, isDeleted: false })
    if (!post) throw new NotFoundException('Post not found')

    const ownerId = post.userId.toString()
    const actorId = new Types.ObjectId(userId)
    let canView = ownerId === userId || post.privacy === PostPrivacy.PUBLIC
    if (!canView && post.privacy === PostPrivacy.FRIENDS) {
        const friendship = await FriendRequestModel.exists({
            status: FriendRequestStatus.ACCEPTED,
            $or: [
                { senderId: actorId, recipientId: post.userId },
                { senderId: post.userId, recipientId: actorId }
            ]
        })
        canView = Boolean(friendship)
    }
    if (!canView) throw new UnauthorizedException('You cannot react to this post')

    const pipeline = [{
        $set: {
            reactions: {
                $let: {
                    vars: {
                        mine: {
                            $arrayElemAt: [{
                                $filter: {
                                    input: { $ifNull: ['$reactions', []] },
                                    as: 'item',
                                    cond: { $eq: ['$$item.userId', actorId] }
                                }
                            }, 0]
                        }
                    },
                    in: {
                        $cond: [
                            { $ne: ['$$mine', null] },
                            {
                                $cond: [
                                    { $eq: ['$$mine.reaction', reaction] },
                                    {
                                        $filter: {
                                            input: '$reactions',
                                            as: 'item',
                                            cond: { $ne: ['$$item.userId', actorId] }
                                        }
                                    },
                                    {
                                        $map: {
                                            input: '$reactions',
                                            as: 'item',
                                            in: {
                                                $cond: [
                                                    { $eq: ['$$item.userId', actorId] },
                                                    { $mergeObjects: ['$$item', { reaction, updatedAt: '$$NOW' }] },
                                                    '$$item'
                                                ]
                                            }
                                        }
                                    }
                                ]
                            },
                            {
                                $concatArrays: [
                                    { $ifNull: ['$reactions', []] },
                                    [{ userId: actorId, reaction, createdAt: '$$NOW', updatedAt: '$$NOW' }]
                                ]
                            }
                        ]
                    }
                }
            }
        }
    }]
    const updated = await PostModel.findOneAndUpdate(
        { _id: post._id, isDeleted: false },
        pipeline as never,
        { new: true }
    )
    if (!updated) throw new NotFoundException('Post not found')
    return updated
}

