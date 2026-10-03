import { CreditLedgerType, Prisma } from "@prisma/client"

import { ApiError } from "@/lib/api-error"
import { prisma } from "@/lib/prisma"

/** Internal program costs. Keep these in one place so they can be changed without touching business flows. */
export const CREDIT_COSTS = {
  CHECK: 10,
  RETEST: 10,
  ARTICLE: 5,
} as const

type Db = Prisma.TransactionClient | typeof prisma

export async function chargeCredits(
  db: Db,
  input: {
    userId: string
    amount: number
    operation: "CHECK" | "RETEST" | "ARTICLE"
    idempotencyKey: string
    auditId?: string
  },
) {
  const configured = await db.creditCost.upsert({
    where: { code: input.operation },
    update: {},
    create: { code: input.operation, name: input.operation === "ARTICLE" ? "生成文章" : input.operation === "RETEST" ? "复查" : "检查", amount: input.amount },
  })
  const amount = configured.amount
  if (amount <= 0 || !configured.enabled) throw new ApiError(409, "CREDIT_OPERATION_DISABLED", "该积分操作当前不可用。")
  const existing = await db.creditLedger.findUnique({ where: { idempotencyKey: input.idempotencyKey } })
  if (existing) return existing

  const aggregate = await db.creditLedger.aggregate({ where: { userId: input.userId }, _sum: { amount: true } })
  const balance = aggregate._sum.amount ?? 0
  if (balance < amount) {
    throw new ApiError(402, "INSUFFICIENT_CREDITS", `积分不足，本次${input.operation === "ARTICLE" ? "生成文章" : input.operation === "RETEST" ? "复查" : "检查"}需要 ${amount} 积分，当前余额 ${balance}。`)
  }

  return db.creditLedger.create({
    data: {
      userId: input.userId,
      auditId: input.auditId,
      type: CreditLedgerType.CONSUME,
      amount: -amount,
      balanceAfter: balance - amount,
      idempotencyKey: input.idempotencyKey,
      reason: `${input.operation} 消耗积分`,
    },
  })
}

export function grantCredits(userId: string, amount: number, reason = "程序发放") {
  if (amount <= 0) throw new Error("Grant amount must be positive")
  return prisma.$transaction(async (tx) => {
    const current = await tx.creditLedger.aggregate({ where: { userId }, _sum: { amount: true } })
    const balance = current._sum.amount ?? 0
    return tx.creditLedger.create({
      data: { userId, type: CreditLedgerType.GRANT, amount, balanceAfter: balance + amount, idempotencyKey: `grant:${userId}:${Date.now()}:${Math.random()}`, reason },
    })
  })
}
