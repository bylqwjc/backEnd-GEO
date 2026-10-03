import { Prisma } from "@prisma/client"
import type { NextRequest } from "next/server"

import { createAuditSchema } from "@/lib/audit-input"
import { createAudit, listAudits } from "@/lib/audits"
import { apiJson, preflightResponse } from "@/lib/cors"
import { getRequestUser } from "@/lib/session-cookie"
import { ApiError } from "@/lib/api-error"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const user = await getRequestUser(request)
    if (!user) return apiJson({ error: "未登录。" }, { status: 401 })
    return apiJson({ data: await listAudits(user.id) })
  } catch (error) {
    console.error("Failed to list audits", error)
    return apiJson({ error: "Database is unavailable." }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  let user
  try {
    user = await getRequestUser(request)
  } catch (error) {
    console.error("Failed to load session", error)
    return apiJson({ error: "数据库暂时不可用。" }, { status: 503 })
  }
  if (!user) return apiJson({ error: "未登录。" }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiJson({ error: "Request body must be valid JSON." }, { status: 400 })
  }

  const parsed = createAuditSchema.safeParse(body)
  if (!parsed.success) {
    return apiJson(
      { error: "Invalid audit configuration.", details: parsed.error.flatten() },
      { status: 400 },
    )
  }

  try {
    const audit = await createAudit(parsed.data, user.id)
    return apiJson(
      {
        id: audit.id,
        status: audit.status.toLowerCase(),
        responseCount: audit.responseCount,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error("Failed to create audit", error)
    if (error instanceof ApiError) {
      return apiJson({ error: error.message, code: error.code, details: error.details }, { status: error.status })
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return apiJson({ error: "Audit data could not be saved." }, { status: 409 })
    }
    return apiJson({ error: "Database is unavailable." }, { status: 503 })
  }
}

export function OPTIONS() {
  return preflightResponse()
}
