import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { createManualAuditSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import {
  createProjectManualAudit,
  listProjectManualAudits,
} from "@/services/project-manual-audits"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({ data: await listProjectManualAudits(id, user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to list project manual audits")
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(request, createManualAuditSchema)
    return apiJson(
      { data: await createProjectManualAudit(id, user.id, input) },
      { status: 201 },
    )
  } catch (error) {
    return handleApiError(error, "Failed to create project manual audit")
  }
}

export function OPTIONS() {
  return preflightResponse()
}

