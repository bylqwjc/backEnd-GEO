import { Prisma, ProjectStatus } from "@prisma/client"

import type { ConfirmEntityProfileInput } from "@/lib/project-input"
import { prisma } from "@/lib/prisma"
import { getOwnedProject } from "@/services/projects"

function firstMeaningfulSentence(value: string | null | undefined) {
  if (!value) return undefined
  const compact = value.replace(/\s+/g, " ").trim()
  const match = compact.match(/^(.{20,500}?[。！？.!?])(?:\s|$)/)
  return (match?.[1] ?? compact.slice(0, 500)).trim() || undefined
}

export async function getEntityProfileWorkspace(brandId: string, userId: string) {
  const project = await getOwnedProject(brandId, userId)
  const pages = await prisma.sourcePage.findMany({
    where: { brandId },
    include: { snapshots: { orderBy: { crawledAt: "desc" }, take: 1 } },
    orderBy: [{ pageType: "asc" }, { updatedAt: "desc" }],
    take: 20,
  })
  const latest = await prisma.entityProfileVersion.findFirst({
    where: { brandId },
    orderBy: { version: "desc" },
  })

  const homepage = pages.find((page) => page.pageType === "HOME") ?? pages[0]
  const snapshot = homepage?.snapshots[0]
  const definition =
    firstMeaningfulSentence(snapshot?.description) ??
    firstMeaningfulSentence(snapshot?.body) ??
    project.description ??
    undefined
  const evidence = snapshot
    ? [
        {
          field: "definition",
          snapshotId: snapshot.id,
          sourceUrl: homepage.canonicalUrl,
          quote: definition,
        },
        ...(snapshot.h1
          ? [
              {
                field: "officialName",
                snapshotId: snapshot.id,
                sourceUrl: homepage.canonicalUrl,
                quote: snapshot.h1,
              },
            ]
          : []),
      ]
    : []

  return {
    latest,
    candidate: {
      officialName: project.name,
      companyName: undefined,
      aliases: [project.name],
      definition,
      audiences: project.audience ? [project.audience] : [],
      useCases: [],
      features: project.category ? [project.category] : [],
      supported: [],
      pricing: [],
      verifiedFacts: [],
      evidence,
    },
    sourcePageCount: pages.length,
  }
}

export async function confirmEntityProfile(
  brandId: string,
  userId: string,
  input: ConfirmEntityProfileInput,
) {
  await getOwnedProject(brandId, userId)

  return prisma.$transaction(async (transaction) => {
    const aggregate = await transaction.entityProfileVersion.aggregate({
      where: { brandId },
      _max: { version: true },
    })
    const profile = await transaction.entityProfileVersion.create({
      data: {
        brandId,
        version: (aggregate._max.version ?? 0) + 1,
        status: "CONFIRMED",
        officialName: input.officialName,
        companyName: input.companyName,
        aliases: input.aliases as Prisma.InputJsonValue,
        definition: input.definition,
        audiences: input.audiences as Prisma.InputJsonValue,
        useCases: input.useCases as Prisma.InputJsonValue,
        features: input.features as Prisma.InputJsonValue,
        supported: input.supported as Prisma.InputJsonValue,
        pricing: input.pricing as Prisma.InputJsonValue,
        verifiedFacts: input.verifiedFacts as Prisma.InputJsonValue,
        evidence: input.evidence as Prisma.InputJsonValue,
        confirmedById: userId,
        confirmedAt: new Date(),
      },
    })
    await transaction.brand.update({
      where: { id: brandId },
      data: { status: ProjectStatus.READY },
    })
    return profile
  })
}
