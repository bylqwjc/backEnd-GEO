import assert from "node:assert/strict"
import test from "node:test"

import { createManualAuditSchema } from "@/lib/project-input"

test("audits default to five Doubao questions", () => {
  const parsed = createManualAuditSchema.parse({})

  assert.equal(parsed.count, 5)
  assert.deepEqual(parsed.platforms, ["doubao"])
})

test("audits allow one platform and reject duplicates", () => {
  assert.deepEqual(
    createManualAuditSchema.parse({ count: 5, platforms: ["doubao"] }),
    { count: 5, platforms: ["doubao"] },
  )
  assert.throws(() =>
    createManualAuditSchema.parse({
      count: 5,
      platforms: ["chatgpt", "chatgpt"],
    }),
  )
})
