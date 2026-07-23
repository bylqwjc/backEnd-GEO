import { z } from "zod"

const passwordSchema = z
  .string()
  .min(8, "密码至少需要 8 个字符。")
  .max(72, "密码不能超过 72 个字符。")
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: "密码的 UTF-8 长度不能超过 72 字节。",
  })

export const registerSchema = z
  .object({
    email: z.string().trim().email("请输入有效的邮箱地址。").max(191).transform((value) => value.toLowerCase()),
    password: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "两次输入的密码不一致。",
    path: ["confirmPassword"],
  })

export const loginSchema = z.object({
  email: z.string().trim().email("请输入有效的邮箱地址。").max(191).transform((value) => value.toLowerCase()),
  password: z.string().min(1, "请输入密码。").max(72),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
