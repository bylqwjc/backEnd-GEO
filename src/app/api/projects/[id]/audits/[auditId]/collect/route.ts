import type { NextRequest } from 'next/server'

import { handleApiError } from '@/lib/api-error'
import { apiJson, preflightResponse } from '@/lib/cors'
import { requireRequestUser } from '@/lib/route'
import { startProjectDoubaoAutomaticCollection } from '@/services/project-manual-audits'

export const runtime = 'nodejs'

type Context = {
  params: Promise<{ id: string; auditId: string }>
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id, auditId } = await context.params
    return apiJson({
      data: await startProjectDoubaoAutomaticCollection(id, auditId, user.id),
    })
  } catch (error) {
    return handleApiError(error, 'Failed to start Doubao automatic collection')
  }
}

export function OPTIONS() {
  return preflightResponse()
}
