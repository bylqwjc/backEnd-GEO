import { Prisma } from "@prisma/client"

import { registerUser } from "@/lib/auth"
import { registerSchema } from "@/lib/auth-input"
import { apiJson, preflightResponse } from "@/lib/cors"
import { setSessionCookie } from "@/lib/session-cookie"

export const runtime = "nodejs"

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiJson({ error: "请求内容不是有效的 JSON。" }, { status: 400 })
  }

  const parsed = registerSchema.safeParse(body)
  if (!parsed.success) {
    return apiJson(
      { error: "注册信息不完整。", details: parsed.error.flatten() },
      { status: 400 },
    )
  }

  try {
    const result = await registerUser(parsed.data)
    const response = apiJson({ user: result.user }, { status: 201 })
    setSessionCookie(response, result.token, result.expiresAt)
    return response
  } catch (error) {
    console.error("Failed to register user", error)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return apiJson({ error: "该邮箱已经注册。" }, { status: 409 })
    }
    return apiJson({ error: "数据库暂时不可用。" }, { status: 503 })
  }
}

export function OPTIONS() {
  return preflightResponse()
}
