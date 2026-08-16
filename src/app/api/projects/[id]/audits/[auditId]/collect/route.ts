import type { NextRequest } from "next/server"

import { getPlatformDefinition } from "@/domain/platforms"
import { ApiError, handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { automaticCollectionPlatformSchema } from "@/lib/project-input"
import { requireRequestUser } from "@/lib/route"
import { startProjectAutomaticCollection } from "@/services/project-manual-audits"

export const runtime = "nodejs"

type Context = {
  params: Promise<{ id: string; auditId: string }>
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, auditId } = await context.params
    const parsedPlatform = automaticCollectionPlatformSchema.safeParse(
      request.nextUrl.searchParams.get("platform") ?? "doubao",
    )
    if (!parsedPlatform.success) {
      throw new ApiError(
        400,
        "UNSUPPORTED_AUTOMATIC_COLLECTION_PLATFORM",
        "Automatic collection supports DeepSeek, Kimi, and Doubao only.",
      )
    }
    const engine = getPlatformDefinition(parsedPlatform.data).engine

    return apiJson({
      data: await startProjectAutomaticCollection(
        id,
        auditId,
        user.id,
        engine,
      ),
    })
  } catch (error) {
    return handleApiError(error, "Failed to start automatic collection")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
