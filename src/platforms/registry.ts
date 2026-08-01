import type { Engine } from "@prisma/client"

import type { PlatformAdapter } from "@/platforms/adapter"

const adapters = new Map<Engine, PlatformAdapter>()

export function registerPlatformAdapter(adapter: PlatformAdapter) {
  if (adapters.has(adapter.engine)) {
    throw new Error(`Adapter already registered for ${adapter.engine}.`)
  }
  adapters.set(adapter.engine, adapter)
}

export function getPlatformAdapter(engine: Engine) {
  return adapters.get(engine)
}

export function listRegisteredAdapters() {
  return [...adapters.keys()]
}
