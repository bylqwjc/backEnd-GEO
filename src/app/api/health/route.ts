import { apiJson, preflightResponse } from "@/lib/cors"

export const runtime = "nodejs"

export function GET() {
  return apiJson({
    service: "geo-pulse-backend",
    status: "ok",
    timestamp: new Date().toISOString(),
  })
}

export function OPTIONS() {
  return preflightResponse()
}
