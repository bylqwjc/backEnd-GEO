import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { requireRequestUser } from "@/lib/route"
import { getBillingSummary } from "@/services/projects"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const user = await requireRequestUser(request)
    return apiJson({ data: await getBillingSummary(user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to load billing summary")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
