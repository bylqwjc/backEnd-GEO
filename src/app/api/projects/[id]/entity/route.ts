import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { confirmEntityProfileSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import {
  confirmEntityProfile,
  getEntityProfileWorkspace,
} from "@/services/entity-profiles"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({ data: await getEntityProfileWorkspace(id, user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to load entity profile")
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(request, confirmEntityProfileSchema)
    return apiJson({ data: await confirmEntityProfile(id, user.id, input) }, { status: 201 })
  } catch (error) {
    return handleApiError(error, "Failed to confirm entity profile")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
