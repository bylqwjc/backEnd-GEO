import type { NextRequest } from "next/server"

import { handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { createProjectSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import { createProject, listProjects } from "@/services/projects"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const user = await requireRequestUser(request)
    const includeArchived = request.nextUrl.searchParams.get("includeArchived") === "true"
    return apiJson({ data: await listProjects(user.id, includeArchived) })
  } catch (error) {
    return handleApiError(error, "Failed to list projects")
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireRequestUser(request)
    const input = await parseRequestBody(request, createProjectSchema)
    return apiJson({ data: await createProject(input, user.id) }, { status: 201 })
  } catch (error) {
    return handleApiError(error, "Failed to create project")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
