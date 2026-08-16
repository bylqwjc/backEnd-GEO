import { Engine } from "@prisma/client"

import { createDeepSeekAdapterFromEnv } from "@/platforms/deepseek"
import { createDoubaoAdapterFromEnv } from "@/platforms/doubao"
import { createKimiAdapterFromEnv } from "@/platforms/kimi"
import {
  getPlatformAdapter,
  registerPlatformAdapter,
} from "@/platforms/registry"

export function createConfiguredPlatformAdapter(engine: Engine) {
  if (engine === Engine.DEEPSEEK) return createDeepSeekAdapterFromEnv()
  if (engine === Engine.KIMI) return createKimiAdapterFromEnv()
  if (engine === Engine.DOUBAO) return createDoubaoAdapterFromEnv()
  return null
}

export function registerConfiguredPlatformAdapters() {
  const deepseek = createConfiguredPlatformAdapter(Engine.DEEPSEEK)
  const kimi = createConfiguredPlatformAdapter(Engine.KIMI)
  const doubao = createConfiguredPlatformAdapter(Engine.DOUBAO)

  for (const adapter of [deepseek, kimi, doubao]) {
    if (adapter && !getPlatformAdapter(adapter.engine)) {
      registerPlatformAdapter(adapter)
    }
  }

  return {
    deepseek: Boolean(deepseek),
    kimi: Boolean(kimi),
    doubao: Boolean(doubao),
  }
}
