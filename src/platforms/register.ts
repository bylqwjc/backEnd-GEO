import { createDoubaoAdapterFromEnv } from '@/platforms/doubao'
import {
  getPlatformAdapter,
  registerPlatformAdapter,
} from '@/platforms/registry'

export function registerConfiguredPlatformAdapters() {
  const doubao = createDoubaoAdapterFromEnv()
  if (doubao && !getPlatformAdapter(doubao.engine)) {
    registerPlatformAdapter(doubao)
  }

  return { doubao: Boolean(doubao) }
}
