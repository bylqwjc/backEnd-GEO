import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { submitManualAnswerSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { submitProjectManualAnswer } from "@/services/project-manual-audits"

export const runtime = "nodejs"

type Context = {
  params: Promise<{ id: string; auditId: string; taskId: string }>
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, auditId, taskId } = await context.params
    const input = await parseRequestBody(request, submitManualAnswerSchema)
    return apiJson({
      data: await submitProjectManualAnswer(
        id,
        auditId,
        taskId,
        user.id,
        input,
      ),
    })
  } catch (error) {
    return handleApiError(error, "Failed to submit project manual answer")
  }
}

export function OPTIONS() {
  return preflightResponse()
}

