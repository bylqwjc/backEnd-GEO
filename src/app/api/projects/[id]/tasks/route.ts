import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { generateOptimizationTasksSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import {
  generateProjectOptimizationTasks,
  listProjectOptimizationTasks,
} from "@/services/project-optimization-tasks"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({
      data: await listProjectOptimizationTasks(id, user.id),
    })
  } catch (error) {
    return handleApiError(error, "Failed to list project optimization tasks")
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(
      request,
      generateOptimizationTasksSchema,
    )
    return apiJson(
      {
        data: await generateProjectOptimizationTasks(
          id,
          input.auditId,
          user.id,
        ),
      },
      { status: 201 },
    )
  } catch (error) {
    return handleApiError(error, "Failed to generate optimization tasks")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
