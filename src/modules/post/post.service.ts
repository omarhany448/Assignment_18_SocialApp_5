import { Types } from 'mongoose'
import { BaseRepository } from '../../common/repository/index.js'
import { BadRequestException, NotFoundException } from '../../common/exceptions/error.exception.js'
import { PostModel, PostPrivacy } from '../../DB/model/post.model.js'
import { FriendRequestModel, FriendRequestStatus } from '../../DB/model/friend-request.model.js'
import type { CreatePostDTO, UpdatePostDTO } from './post.dto.js'

const postRepository = new BaseRepository(PostModel)

const getFriendIds = async (userId: string): Promise<Types.ObjectId[]> => {
    const friendships = await FriendRequestModel.find({
        status: FriendRequestStatus.ACCEPTED,
        $or: [{ senderId: new Types.ObjectId(userId) }, { recipientId: new Types.ObjectId(userId) }]
    }).lean()
    return friendships.map(item =>
        item.senderId.toString() === userId ? item.recipientId : item.senderId
    )
}

export const createPost = async (data: CreatePostDTO, userId: string) =>
    postRepository.create({
        content: data.content,
        userId: new Types.ObjectId(userId),
        privacy: data.privacy ?? PostPrivacy.PUBLIC,
        attachments: [],
        reactions: []
    })

export const getAllPosts = async (userId: string) => {
    const friendIds = await getFriendIds(userId)
    return PostModel.find({
        isDeleted: false,
        $or: [
            { userId: new Types.ObjectId(userId) },
            { privacy: PostPrivacy.PUBLIC },
            { privacy: PostPrivacy.FRIENDS, userId: { $in: friendIds } }
        ]
    }).sort({ createdAt: -1 }).populate('userId', 'firstName lastName').lean()
}

export const getPostById = async (postId: string) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')
    const post = await postRepository.findOne({ _id: new Types.ObjectId(postId), isDeleted: false })
    if (!post) throw new NotFoundException('Post not found')
    return post
}

export const updatePost = async (postId: string, userId: string, data: UpdatePostDTO) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')
    const update: Record<string, unknown> = { content: data.content }
    if (data.privacy) update.privacy = data.privacy
    const post = await PostModel.findOneAndUpdate(
        { _id: new Types.ObjectId(postId), userId: new Types.ObjectId(userId), isDeleted: false },
        { $set: update },
        { new: true, runValidators: true }
    )
    if (!post) throw new NotFoundException('Post not found or you are not the owner')
    return post
}

export const deletePost = async (postId: string, userId: string) => {
    if (!Types.ObjectId.isValid(postId)) throw new BadRequestException('Invalid post id')
    const post = await postRepository.findOneAndUpdate(
        { _id: new Types.ObjectId(postId), userId: new Types.ObjectId(userId), isDeleted: false },
        { $set: { isDeleted: true, deletedAt: new Date() } }
    )
    if (!post) throw new NotFoundException('Post not found or you are not the owner')
    return { id: post._id.toString(), isDeleted: true }
}
