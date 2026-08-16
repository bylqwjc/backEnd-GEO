import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { addAuditPlatformsSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { addProjectManualAuditPlatforms } from "@/services/project-manual-audits"

export const runtime = "nodejs"

type Context = {
  params: Promise<{ id: string; auditId: string }>
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, auditId } = await context.params
    const input = await parseRequestBody(request, addAuditPlatformsSchema)

    return apiJson(
      {
        data: await addProjectManualAuditPlatforms(
          id,
          auditId,
          user.id,
          input,
        ),
      },
      { status: 201 },
    )
  } catch (error) {
    return handleApiError(
      error,
      "Failed to add platforms to project manual audit",
    )
  }
}

export function OPTIONS() {
  return preflightResponse()
}
