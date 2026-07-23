import type { NextRequest } from "next/server"

import { apiJson, preflightResponse } from "@/lib/cors"
import { getRequestUser } from "@/lib/session-cookie"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  try {
    const user = await getRequestUser(request)
    if (!user) return apiJson({ error: "未登录。" }, { status: 401 })
    return apiJson({ user })
  } catch (error) {
    console.error("Failed to load session", error)
    return apiJson({ error: "数据库暂时不可用。" }, { status: 503 })
  }
}

export function OPTIONS() {
  return preflightResponse()
}
