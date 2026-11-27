import type { PostPrivacy } from '../../DB/model/post.model.js'

export type PostPrivacyDTO = PostPrivacy

export interface CreatePostDTO {
    content: string
    privacy?: PostPrivacyDTO
}

export interface UpdatePostDTO {
    content: string
    privacy?: PostPrivacyDTO
}

