import assert from "node:assert/strict"
import test from "node:test"

import { isSameOrigin, isSameSite, resolvePublicUrl, UnsafeUrlError } from "@/crawler/url-safety"

for (const value of [
  "http://127.0.0.1/admin",
  "http://10.0.0.8/",
  "http://169.254.169.254/latest/meta-data/",
  "http://[::1]/",
  "http://[fc00::1]/",
]) {
  test(`rejects non-public target ${value}`, async () => {
    await assert.rejects(() => resolvePublicUrl(value), UnsafeUrlError)
  })
}

test("rejects non-http protocols and URL credentials", async () => {
  await assert.rejects(() => resolvePublicUrl("file:///etc/passwd"), UnsafeUrlError)
  await assert.rejects(
    () => resolvePublicUrl("https://user:password@1.1.1.1/"),
    UnsafeUrlError,
  )
})

test("accepts a public literal without performing DNS", async () => {
  const target = await resolvePublicUrl("https://1.1.1.1/")
  assert.equal(target.address, "1.1.1.1")
  assert.equal(target.family, 4)
})

test("treats http/https and www aliases as the same site", () => {
  assert.equal(isSameOrigin("https://socialecho.cn", "https://www.socialecho.cn"), false)
  assert.equal(isSameSite("https://socialecho.cn", "https://www.socialecho.cn/pricing"), true)
  assert.equal(isSameSite("http://socialecho.cn", "https://www.socialecho.cn"), true)
  assert.equal(isSameSite("https://app.socialecho.cn", "https://socialecho.cn"), false)
  assert.equal(isSameSite("https://socialecho.net", "https://socialecho.cn"), false)
})
