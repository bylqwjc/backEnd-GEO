import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { updateOptimizationTaskSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { updateProjectOptimizationTask } from "@/services/project-optimization-tasks"

export const runtime = "nodejs"

type Context = {
  params: Promise<{ id: string; taskId: string }>
}

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, taskId } = await context.params
    const input = await parseRequestBody(request, updateOptimizationTaskSchema)
    return apiJson({
      data: await updateProjectOptimizationTask(
        id,
        taskId,
        user.id,
        input,
      ),
    })
  } catch (error) {
    return handleApiError(error, "Failed to update optimization task")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
