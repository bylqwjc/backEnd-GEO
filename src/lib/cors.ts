import { NextResponse } from "next/server"

function corsHeaders() {
  return {
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Origin": process.env.FRONTEND_ORIGIN ?? "http://localhost:3000",
    Vary: "Origin",
  }
}

export function apiJson(data: unknown, init: ResponseInit = {}) {
  return NextResponse.json(data, {
    ...init,
    headers: {
      ...corsHeaders(),
      ...init.headers,
    },
  })
}

export function preflightResponse() {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(),
  })
}
