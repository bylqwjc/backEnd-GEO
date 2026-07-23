import type { NextRequest } from "next/server"

import { getAudit } from "@/lib/audits"
import { apiJson, preflightResponse } from "@/lib/cors"
import { getRequestUser } from "@/lib/session-cookie"

export const runtime = "nodejs"

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params

  try {
    const user = await getRequestUser(request)
    if (!user) return apiJson({ error: "未登录。" }, { status: 401 })
    const audit = await getAudit(id, user.id)
    if (!audit) {
      return apiJson({ error: "Audit not found." }, { status: 404 })
    }
    return apiJson({ data: audit })
  } catch (error) {
    console.error("Failed to load audit", error)
    return apiJson({ error: "Database is unavailable." }, { status: 503 })
  }
}

export function OPTIONS() {
  return preflightResponse()
}
