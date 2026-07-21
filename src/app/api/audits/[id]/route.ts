import { getAudit } from "@/lib/audits"
import { apiJson, preflightResponse } from "@/lib/cors"

export const runtime = "nodejs"

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params

  try {
    const audit = await getAudit(id)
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
