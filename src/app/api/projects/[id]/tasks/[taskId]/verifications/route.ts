import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { submitTaskVerificationSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import {
  submitProjectOptimizationTaskVerification,
} from "@/services/project-optimization-tasks"

export const runtime = "nodejs"

type Context = {
  params: Promise<{ id: string; taskId: string }>
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, taskId } = await context.params
    const input = await parseRequestBody(
      request,
      submitTaskVerificationSchema,
    )
    return apiJson(
      {
        data: await submitProjectOptimizationTaskVerification(
          id,
          taskId,
          user.id,
          input,
        ),
      },
      { status: 201 },
    )
  } catch (error) {
    return handleApiError(error, "Failed to submit task verification")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
