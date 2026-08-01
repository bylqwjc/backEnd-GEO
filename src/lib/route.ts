import type { NextRequest } from "next/server"
import type { ZodType } from "zod"

import { ApiError } from "@/lib/api-error"
import { getRequestUser } from "@/lib/session-cookie"

export async function requireRequestUser(request: NextRequest) {
  const user = await getRequestUser(request)
  if (!user) throw new ApiError(401, "UNAUTHENTICATED", "未登录。")
  return user
}

export async function parseRequestBody<T>(request: NextRequest, schema: ZodType<T>) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new ApiError(400, "INVALID_JSON", "请求内容不是有效的 JSON。")
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "请求字段不完整或格式错误。",
      parsed.error.flatten(),
    )
  }
  return parsed.data
}
