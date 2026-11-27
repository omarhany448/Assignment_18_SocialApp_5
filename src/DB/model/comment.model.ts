import mongoose, { Schema, model, Types, type HydratedDocument, type Model } from 'mongoose'

export interface IComment {
    content: string
    postId: Types.ObjectId
    userId: Types.ObjectId
    parentId: Types.ObjectId | null
    isDeleted: boolean
    deletedAt?: Date | null
    createdAt?: Date
    updatedAt?: Date
}

const commentSchema = new Schema<IComment>({
    content: { type: String, required: true, trim: true, minlength: 1, maxlength: 3000 },
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    parentId: { type: Schema.Types.ObjectId, ref: 'Comment', default: null, index: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null }
}, { timestamps: true })

commentSchema.index({ postId: 1, parentId: 1, createdAt: -1 })
commentSchema.index({ userId: 1 })

export type CommentDocument = HydratedDocument<IComment>
export const CommentModel: Model<IComment> = (mongoose.models.Comment as Model<IComment> | undefined) ?? model<IComment>('Comment', commentSchema)

