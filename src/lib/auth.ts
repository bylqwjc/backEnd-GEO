import { createHash, randomBytes } from "node:crypto"

import bcrypt from "bcryptjs"

import type { LoginInput, RegisterInput } from "@/lib/auth-input"
import { prisma } from "@/lib/prisma"

const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000
const DUMMY_PASSWORD_HASH = "$2b$12$nbbQGPIxSNUcXcWjhIfvg.AS/3SsXviYfOAqqzw399hZAgRGVkHsS"

export type PublicUser = {
  id: string
  name: string
  email: string
  createdAt: Date
}

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

function newSession() {
  return {
    token: randomBytes(32).toString("base64url"),
    expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
  }
}

function toPublicUser(user: PublicUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  }
}

export async function registerUser(input: RegisterInput) {
  const passwordHash = await bcrypt.hash(input.password, 12)
  const session = newSession()

  const user = await prisma.$transaction(async (transaction) => {
    const createdUser = await transaction.user.create({
      data: {
        name: input.email.slice(0, input.email.indexOf("@")).slice(0, 100),
        email: input.email,
        passwordHash,
      },
    })
    await transaction.session.create({
      data: {
        userId: createdUser.id,
        tokenHash: hashSessionToken(session.token),
        expiresAt: session.expiresAt,
      },
    })
    return createdUser
  })

  return { user: toPublicUser(user), ...session }
}

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  const passwordMatches = await bcrypt.compare(
    input.password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
  )

  if (!user || !passwordMatches) return null

  const session = newSession()
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: hashSessionToken(session.token),
      expiresAt: session.expiresAt,
    },
  })

  return { user: toPublicUser(user), ...session }
}

export async function getUserBySessionToken(token: string | undefined) {
  if (!token) return null

  const session = await prisma.session.findFirst({
    where: {
      tokenHash: hashSessionToken(token),
      expiresAt: { gt: new Date() },
    },
    include: { user: true },
  })

  return session ? toPublicUser(session.user) : null
}

export async function deleteSession(token: string | undefined) {
  if (!token) return
  await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } })
}
