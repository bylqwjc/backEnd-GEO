import type { NextRequest } from "next/server"

import { deleteSession } from "@/lib/auth"
import { apiJson, preflightResponse } from "@/lib/cors"
import { clearSessionCookie, getSessionToken } from "@/lib/session-cookie"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  try {
    await deleteSession(getSessionToken(request))
  } catch (error) {
    console.error("Failed to delete session", error)
  }

  const response = apiJson({ success: true })
  clearSessionCookie(response)
  return response
}

export function OPTIONS() {
  return preflightResponse()
}
