import { loginUser } from "@/lib/auth"
import { loginSchema } from "@/lib/auth-input"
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

  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    return apiJson(
      { error: "请输入有效的邮箱和密码。", details: parsed.error.flatten() },
      { status: 400 },
    )
  }

  try {
    const result = await loginUser(parsed.data)
    if (!result) {
      return apiJson({ error: "邮箱或密码不正确。" }, { status: 401 })
    }
    const response = apiJson({ user: result.user })
    setSessionCookie(response, result.token, result.expiresAt)
    return response
  } catch (error) {
    console.error("Failed to log in", error)
    return apiJson({ error: "数据库暂时不可用。" }, { status: 503 })
  }
}

export function OPTIONS() {
  return preflightResponse()
}
