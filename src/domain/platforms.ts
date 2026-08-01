import { CollectionMethod, Engine } from "@prisma/client"
import { z } from "zod"

export const platformIds = [
  "chatgpt",
  "perplexity",
  "gemini",
  "deepseek",
  "kimi",
  "doubao",
  "yuanbao",
] as const

export const platformIdSchema = z.enum(platformIds)

export type PlatformId = z.infer<typeof platformIdSchema>

export type PlatformDefinition = {
  id: PlatformId
  engine: Engine
  label: string
  apiCapable: boolean
  defaultCollectionMethod: CollectionMethod
}

export const platformDefinitions: Record<PlatformId, PlatformDefinition> = {
  chatgpt: {
    id: "chatgpt",
    engine: Engine.CHATGPT,
    label: "ChatGPT",
    apiCapable: true,
    defaultCollectionMethod: CollectionMethod.MANUAL,
  },
  perplexity: {
    id: "perplexity",
    engine: Engine.PERPLEXITY,
    label: "Perplexity",
    apiCapable: true,
    defaultCollectionMethod: CollectionMethod.MANUAL,
  },
  gemini: {
    id: "gemini",
    engine: Engine.GEMINI,
    label: "Gemini",
    apiCapable: true,
    defaultCollectionMethod: CollectionMethod.MANUAL,
  },
  deepseek: {
    id: "deepseek",
    engine: Engine.DEEPSEEK,
    label: "DeepSeek",
    apiCapable: true,
    defaultCollectionMethod: CollectionMethod.MANUAL,
  },
  kimi: {
    id: "kimi",
    engine: Engine.KIMI,
    label: "Kimi",
    apiCapable: false,
    defaultCollectionMethod: CollectionMethod.MANUAL,
  },
  doubao: {
    id: "doubao",
    engine: Engine.DOUBAO,
    label: "豆包",
    apiCapable: true,
    defaultCollectionMethod: CollectionMethod.API,
  },
  yuanbao: {
    id: "yuanbao",
    engine: Engine.YUANBAO,
    label: "腾讯元宝",
    apiCapable: false,
    defaultCollectionMethod: CollectionMethod.MANUAL,
  },
}

export function getPlatformDefinition(platformId: PlatformId) {
  return platformDefinitions[platformId]
}
