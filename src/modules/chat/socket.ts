import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import { Types } from 'mongoose'
import { verifyAccessToken } from '../../common/security/token.security.js'
import { LoginSessionModel } from '../../DB/model/login-session.model.js'
import { UserModel } from '../../DB/model/user.model.js'
import { ChatMessageModel } from '../../DB/model/chat-message.model.js'

interface SocketData {
    userId?: string
    sessionId?: string
}

interface AckResponse {
    success: boolean
    message?: string
    data?: unknown
}

type AckCallback = (response: AckResponse) => void

const userModel: any = UserModel

let io: Server | null = null

export const initializeSocket = (httpServer: HttpServer): Server => {
    io = new Server(httpServer)

    io.use(async (socket: Socket, next) => {
        try {
            const auth = socket.handshake.auth as {
                token?: string
                sessionId?: string
            }

            const rawToken = auth?.token
            const sessionId = auth?.sessionId

            if (!rawToken || !sessionId) {
                return next(new Error('Access token and session ID are required'))
            }

            const token = rawToken.startsWith('Bearer ')
                ? rawToken.slice(7)
                : rawToken

            const payload = verifyAccessToken(token)

            if (!Types.ObjectId.isValid(payload.sub) ||
                !Types.ObjectId.isValid(sessionId)) {
                return next(new Error('Invalid authentication data'))
            }

            const [user, session] = await Promise.all([
                userModel.findById(payload.sub).select('_id'),
                LoginSessionModel.findOne({
                    _id: sessionId,
                    userId: new Types.ObjectId(payload.sub),
                    isActive: true
                })
            ])

            if (!user || !session) {
                return next(new Error('User or active session not found'))
            }

            socket.data.userId = payload.sub
            socket.data.sessionId = sessionId

            await LoginSessionModel.updateOne(
                { _id: sessionId, isActive: true },
                { $set: { lastSeenAt: new Date() } }
            )

            next()
        } catch {
            next(new Error('Socket authentication failed'))
        }
    })

    io.on('connection', (socket: Socket) => {
        const userId = (socket.data as SocketData).userId
        const sessionId = (socket.data as SocketData).sessionId

        if (!userId || !sessionId) {
            socket.disconnect(true)
            return
        }

        socket.join(`user:${userId}`)

        socket.emit('socket:connected', {
            success: true,
            userId
        })

        socket.on(
            'message:send',
            async (payload: unknown, ack?: AckCallback) => {
                try {
                    const data = payload as {
                        recipientId?: unknown
                        content?: unknown
                    }

                    if (
                        typeof data?.recipientId !== 'string' ||
                        !Types.ObjectId.isValid(data.recipientId)
                    ) {
                        throw new Error('Valid recipientId is required')
                    }

                    if (
                        typeof data.content !== 'string' ||
                        !data.content.trim() ||
                        data.content.trim().length > 5000
                    ) {
                        throw new Error('Message content must be between 1 and 5000 characters')
                    }

                    if (data.recipientId === userId) {
                        throw new Error('You cannot send a message to yourself')
                    }

                    const recipient = await userModel.findById(data.recipientId).select('_id')

                    if (!recipient) {
                        throw new Error('Recipient not found')
                    }

                    const message = await ChatMessageModel.create({
                        senderId: new Types.ObjectId(userId),
                        recipientId: new Types.ObjectId(data.recipientId),
                        content: data.content.trim(),
                        isRead: false,
                        readAt: null
                    })

                    const result = {
                        id: message._id.toString(),
                        senderId: userId,
                        recipientId: data.recipientId,
                        content: message.content,
                        isRead: message.isRead,
                        createdAt: message.createdAt
                    }

                    io?.to(`user:${data.recipientId}`).emit('message:received', result)
                    socket.emit('message:sent', result)

                    ack?.({ success: true, data: result })
                } catch (error) {
                    ack?.({
                        success: false,
                        message: error instanceof Error ? error.message : 'Message sending failed'
                    })
                }
            }
        )

        socket.on(
            'chat:history',
            async (payload: unknown, ack?: AckCallback) => {
                try {
                    const data = payload as { userId?: unknown }

                    if (
                        typeof data?.userId !== 'string' ||
                        !Types.ObjectId.isValid(data.userId)
                    ) {
                        throw new Error('Valid userId is required')
                    }

                    const messages = await ChatMessageModel.find({
                        $or: [
                            {
                                senderId: new Types.ObjectId(userId),
                                recipientId: new Types.ObjectId(data.userId)
                            },
                            {
                                senderId: new Types.ObjectId(data.userId),
                                recipientId: new Types.ObjectId(userId)
                            }
                        ]
                    })
                        .sort({ createdAt: 1 })
                        .limit(100)
                        .lean()

                    ack?.({ success: true, data: messages })
                } catch (error) {
                    ack?.({
                        success: false,
                        message: error instanceof Error ? error.message : 'Could not load chat history'
                    })
                }
            }
        )

        socket.on('disconnect', async () => {
            await LoginSessionModel.updateOne(
                { _id: sessionId },
                { $set: { lastSeenAt: new Date() } }
            )
        })
    })

    return io
}

export const getSocketServer = (): Server => {
    if (!io) {
        throw new Error('Socket.IO has not been initialized')
    }

    return io
}

