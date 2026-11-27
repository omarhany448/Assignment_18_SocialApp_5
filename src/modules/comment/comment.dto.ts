export interface CreateCommentDTO {
    content: string
    parentId?: string | null
}

export interface UpdateCommentDTO {
    content: string
}
