import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { generateQueriesSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { generateQueries } from "@/services/query-opportunities"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(request, generateQueriesSchema)
    return apiJson({ data: await generateQueries(id, user.id, input.count) }, { status: 201 })
  } catch (error) {
    return handleApiError(error, "Failed to generate query opportunities")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
