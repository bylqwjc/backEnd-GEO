import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { updateQuerySchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { deleteQuery, updateQuery } from "@/services/query-opportunities"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string; queryId: string }> }

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, queryId } = await context.params
    const input = await parseRequestBody(request, updateQuerySchema)
    return apiJson({ data: await updateQuery(id, queryId, user.id, input) })
  } catch (error) {
    return handleApiError(error, "Failed to update query opportunity")
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, queryId } = await context.params
    await deleteQuery(id, queryId, user.id)
    return apiJson({ data: null })
  } catch (error) {
    return handleApiError(error, "Failed to delete query opportunity")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
