export const MEMORY_TYPES = ["user", "feedback", "project", "reference"] as const

export type MemoryType = (typeof MEMORY_TYPES)[number]

export const MEMORY_SCOPES = ["project", "global"] as const

export type MemoryScope = (typeof MEMORY_SCOPES)[number]

export const MEMORY_NAME_MAX_CHARS = 64
export const MEMORY_DESCRIPTION_MAX_CHARS = 200
export const MEMORY_CONTENT_MAX_CHARS = 8000
export const MEMORY_STORE_MAX_NOTES = 200
export const MEMORY_INDEX_MAX_CHARS = 12_000
export const MEMORY_SEARCH_DEFAULT_LIMIT = 5
export const MEMORY_SEARCH_MAX_LIMIT = 20

export const MEMORY_SAVE_TOOL = "memory_save"
export const MEMORY_FORGET_TOOL = "memory_forget"
export const MEMORY_READ_TOOL = "memory_read"
export const MEMORY_SEARCH_TOOL = "memory_search"

export const MEMORY_READ_TOOLS = [MEMORY_READ_TOOL, MEMORY_SEARCH_TOOL] as const
export const MEMORY_WRITE_TOOLS = [MEMORY_SAVE_TOOL, MEMORY_FORGET_TOOL] as const
