import type { NextRequest, NextResponse } from "next/server"

import { getUserBySessionToken } from "@/lib/auth"

export const SESSION_COOKIE_NAME = "geo_session"

function shouldUseSecureCookies() {
  const configured = process.env.COOKIE_SECURE?.trim().toLowerCase()
  if (configured === "true") return true
  if (configured === "false") return false
  return process.env.NODE_ENV === "production"
}

export function getSessionToken(request: NextRequest) {
  return request.cookies.get(SESSION_COOKIE_NAME)?.value
}

export function setSessionCookie(response: NextResponse, token: string, expiresAt: Date) {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  })
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  })
}

export function getRequestUser(request: NextRequest) {
  return getUserBySessionToken(getSessionToken(request))
}
