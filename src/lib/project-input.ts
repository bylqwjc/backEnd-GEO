import { z } from "zod"

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((value) => value || undefined)

const httpUrl = z
  .string()
  .trim()
  .max(1000)
  .url("请输入有效的网址。")
  .refine((value) => {
    const protocol = new URL(value).protocol
    return protocol === "http:" || protocol === "https:"
  }, "网址仅支持 HTTP 或 HTTPS。")

const projectFields = {
  name: z.string().trim().min(2, "产品名称至少需要 2 个字符。").max(191),
  websiteUrl: httpUrl,
  description: optionalText(5000),
  category: optionalText(191),
  audience: optionalText(5000),
  market: z.string().trim().min(2).max(30).default("global"),
  countries: z.array(z.string().trim().min(2).max(20)).min(1).max(20).default(["cn"]),
  languages: z.array(z.string().trim().min(2).max(20)).min(1).max(10).default(["zh"]),
  conversionGoal: optionalText(100),
  competitors: z.array(z.string().trim().min(1).max(191)).max(20).default([]),
}

export const createProjectSchema = z.object(projectFields)

export const updateProjectSchema = z
  .object({
    ...projectFields,
    archived: z.boolean().optional(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "至少需要修改一个字段。")

export const createCrawlSchema = z.object({
  url: httpUrl.optional(),
  maxPages: z.number().int().min(1).max(20).default(20),
})

export const createManualPageSchema = z.object({
  url: httpUrl,
  title: optionalText(1000),
  description: optionalText(3000),
  h1: optionalText(1000),
  body: z.string().trim().min(1, "请填写可验证的页面正文。").max(200_000),
  language: z.string().trim().min(2).max(20).default("zh"),
})

const stringList = z.array(z.string().trim().min(1).max(500)).max(100).default([])

export const confirmEntityProfileSchema = z.object({
  officialName: z.string().trim().min(1).max(191),
  companyName: optionalText(191),
  aliases: stringList,
  definition: optionalText(5000),
  audiences: stringList,
  useCases: stringList,
  features: stringList,
  supported: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
  pricing: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
  verifiedFacts: z.array(z.record(z.string(), z.unknown())).max(200).default([]),
  evidence: z.array(z.record(z.string(), z.unknown())).max(300).default([]),
})

const queryIntent = z.enum([
  "CATEGORY_DISCOVERY",
  "SCENARIO_SOLUTION",
  "PAIN_SOLUTION",
  "PRODUCT_COMPARISON",
  "PURCHASE_DECISION",
  "BRAND_VERIFICATION",
])
const funnelStage = z.enum(["AWARENESS", "CONSIDERATION", "DECISION"])
const businessValue = z.enum(["HIGH", "MEDIUM", "LOW"])

export const createQuerySchema = z.object({
  text: z.string().trim().min(5).max(1000),
  language: z.string().trim().min(2).max(20),
  country: z.string().trim().min(2).max(20),
  intent: queryIntent,
  funnelStage,
  businessValue,
  valueReason: optionalText(3000),
  targetAudience: optionalText(500),
  isBranded: z.boolean().default(false),
  enabled: z.boolean().default(true),
})

export const updateQuerySchema = createQuerySchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, "至少需要修改一个字段。")

export const generateQueriesSchema = z.object({
  count: z.number().int().min(20).max(30).default(24),
})

export type CreateProjectInput = z.infer<typeof createProjectSchema>
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>
export type ConfirmEntityProfileInput = z.infer<typeof confirmEntityProfileSchema>
export type CreateQueryInput = z.infer<typeof createQuerySchema>
export type UpdateQueryInput = z.infer<typeof updateQuerySchema>

export const manualAuditPlatformSchema = z.enum([
  "chatgpt",
  "deepseek",
  "kimi",
  "doubao",
])

export const automaticCollectionPlatformSchema = z.enum([
  "deepseek",
  "kimi",
  "doubao",
])


export const createManualAuditSchema = z.object({
  count: z.number().int().min(1).max(20).default(5),
  platforms: z
    .array(manualAuditPlatformSchema)
    .min(1)
    .max(4)
    .refine(
      (platforms) => new Set(platforms).size === platforms.length,
      "\u68c0\u6d4b\u5e73\u53f0\u4e0d\u80fd\u91cd\u590d\u3002",
    )
    .default(["doubao"]),
})

export const addAuditPlatformsSchema = z.object({
  platforms: z
    .array(manualAuditPlatformSchema)
    .min(1)
    .max(4)
    .refine(
      (platforms) => new Set(platforms).size === platforms.length,
      "\u68c0\u6d4b\u5e73\u53f0\u4e0d\u80fd\u91cd\u590d\u3002",
    ),
})

export const submitManualAnswerSchema = z.object({
  content: z.string().trim().min(10).max(100000),
})

export type CreateManualAuditInput = z.infer<typeof createManualAuditSchema>
export type AddAuditPlatformsInput = z.infer<typeof addAuditPlatformsSchema>
export type SubmitManualAnswerInput = z.infer<typeof submitManualAnswerSchema>

export const generateOptimizationTasksSchema = z.object({
  auditId: z.string().trim().min(1).max(30),
})

export const updateOptimizationTaskSchema = z
  .object({
    status: z
      .enum([
        "TODO",
        "IN_PROGRESS",
        "BLOCKED",
        "READY_TO_VERIFY",
        "VERIFIED",
        "REJECTED",
        "DISMISSED",
      ])
      .optional(),
    note: optionalText(5000),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    "\u81f3\u5c11\u9700\u8981\u4fee\u6539\u4e00\u4e2a\u5b57\u6bb5\u3002",
  )

export type UpdateOptimizationTaskInput = z.infer<
  typeof updateOptimizationTaskSchema
>

export const submitTaskVerificationSchema = z.object({
  submittedUrl: httpUrl,
  submittedNote: optionalText(5000),
})

export type SubmitTaskVerificationInput = z.infer<
  typeof submitTaskVerificationSchema
>
