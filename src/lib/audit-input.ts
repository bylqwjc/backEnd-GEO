import { z } from "zod"

import { platformIdSchema } from "@/domain/platforms"

export const engineSchema = platformIdSchema

export const createAuditSchema = z.object({
  brand: z.string().trim().min(1).max(191),
  domain: z.string().trim().url().max(255),
  description: z.string().trim().max(5000).optional().default(""),
  competitors: z.array(z.string().trim().min(1).max(191)).max(20).optional().default([]),
  prompts: z.array(z.string().trim().min(1).max(5000)).min(1).max(100),
  engines: z.array(engineSchema).min(1).max(7),
  country: z.string().trim().min(2).max(10).optional().default("us"),
  language: z.string().trim().min(2).max(10).optional().default("en"),
  repeatCount: z.number().int().min(1).max(5).optional().default(2),
})

export type CreateAuditInput = z.infer<typeof createAuditSchema>
