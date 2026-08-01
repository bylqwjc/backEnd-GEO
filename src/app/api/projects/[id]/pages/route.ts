import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { createManualPageSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { createManualPage, listProjectPages } from "@/services/crawls"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({ data: await listProjectPages(id, user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to list project pages")
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(request, createManualPageSchema)
    return apiJson({ data: await createManualPage(id, user.id, input) }, { status: 201 })
  } catch (error) {
    return handleApiError(error, "Failed to create manual page")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
