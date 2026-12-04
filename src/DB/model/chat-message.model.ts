import mongoose, { Schema, model, Types, type HydratedDocument, type Model } from 'mongoose'

export interface IChatMessage {
    senderId: Types.ObjectId
    recipientId: Types.ObjectId
    content: string
    isRead: boolean
    readAt: Date | null
    createdAt?: Date
    updatedAt?: Date
}

const chatMessageSchema = new Schema<IChatMessage>({
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    content: { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null }
}, { timestamps: true })

chatMessageSchema.index({ senderId: 1, recipientId: 1, createdAt: -1 })
chatMessageSchema.index({ recipientId: 1, isRead: 1 })

export type ChatMessageDocument = HydratedDocument<IChatMessage>

export const ChatMessageModel: Model<IChatMessage> =
    (mongoose.models.ChatMessage as Model<IChatMessage> | undefined) ??
    model<IChatMessage>('ChatMessage', chatMessageSchema)
