import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { createQuerySchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { createQuery, listQueries } from "@/services/query-opportunities"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({ data: await listQueries(id, user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to list query opportunities")
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(request, createQuerySchema)
    return apiJson({ data: await createQuery(id, user.id, input) }, { status: 201 })
  } catch (error) {
    return handleApiError(error, "Failed to create query opportunity")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
