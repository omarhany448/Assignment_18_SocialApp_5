import { createServer } from 'node:http'
import app from './index.js'
import { env } from './config/env.js'
import { connectDB } from './DB/connection.db.js'
import { connectRedis } from './common/redis/redis.client.js'
import { initializeSocket } from './modules/chat/socket.js'

const bootstrap = async (): Promise<void> => {
    await connectDB()
    await connectRedis()

    const httpServer = createServer(app)
    initializeSocket(httpServer)

    httpServer.listen(env.PORT, () => {
        console.log(`Server is running on port ${env.PORT}`)
        console.log('Socket.IO server is ready')
    })
}

bootstrap().catch((error: unknown) => {
    console.error('Application failed to start:', error)
    process.exit(1)
})
