import type { Engine } from "@prisma/client"

export type PlatformRequest = {
  taskId: string
  prompt: string
  promptMode?: "monitoring" | "direct"
  country: string
  language: string
  searchEnabled: boolean
}

export type PlatformResult = {
  productOrModel: string
  answer: string
  citations: Array<{ url: string; title?: string }>
  raw?: unknown
  sampledAt: Date
}

export interface PlatformAdapter {
  readonly engine: Engine
  run(input: PlatformRequest): Promise<PlatformResult>
}
