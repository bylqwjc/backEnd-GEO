import { Engine } from "@prisma/client"

import { createDeepSeekAdapterFromEnv } from "@/platforms/deepseek"
import { createDoubaoAdapterFromEnv } from "@/platforms/doubao"
import {
  getPlatformAdapter,
  registerPlatformAdapter,
} from "@/platforms/registry"

export function createConfiguredPlatformAdapter(engine: Engine) {
  if (engine === Engine.DEEPSEEK) return createDeepSeekAdapterFromEnv()
  if (engine === Engine.DOUBAO) return createDoubaoAdapterFromEnv()
  return null
}

export function registerConfiguredPlatformAdapters() {
  const deepseek = createConfiguredPlatformAdapter(Engine.DEEPSEEK)
  const doubao = createConfiguredPlatformAdapter(Engine.DOUBAO)

  for (const adapter of [deepseek, doubao]) {
    if (adapter && !getPlatformAdapter(adapter.engine)) {
      registerPlatformAdapter(adapter)
    }
  }

  return {
    deepseek: Boolean(deepseek),
    doubao: Boolean(doubao),
  }
}
