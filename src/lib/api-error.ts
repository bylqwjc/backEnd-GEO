import { Prisma } from "@prisma/client"

import { apiJson } from "@/lib/cors"

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

export function handleApiError(error: unknown, context: string) {
  if (error instanceof ApiError) {
    return apiJson(
      { error: error.message, code: error.code, details: error.details },
      { status: error.status },
    )
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return apiJson(
      { error: "相同数据已经存在。", code: "CONFLICT" },
      { status: 409 },
    )
  }

  console.error(context, error)
  return apiJson(
    { error: "服务暂时不可用，请稍后重试。", code: "SERVICE_UNAVAILABLE" },
    { status: 503 },
  )
}
