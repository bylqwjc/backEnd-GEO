import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { updateProjectSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { archiveProject, getOwnedProject, updateProject } from "@/services/projects"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({ data: await getOwnedProject(id, user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to load project")
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(request, updateProjectSchema)
    return apiJson({ data: await updateProject(id, user.id, input) })
  } catch (error) {
    return handleApiError(error, "Failed to update project")
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({ data: await archiveProject(id, user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to archive project")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
