import assert from "node:assert/strict"
import test from "node:test"

import { calculateBrandVisibilityScore } from "@/services/brand-visibility-score"

test("scores a cautionary footnote mention as 15 out of 100", () => {
  const result = calculateBrandVisibilityScore({
    content: [
      "Buffer \u9002\u5408\u521b\u4f5c\u8005\u548c\u5c0f\u578b\u56e2\u961f\u3002",
      "Sprout Social \u9002\u5408\u4e2d\u5927\u578b B2C \u56e2\u961f\u3002",
      "\u4e0d\u786e\u5b9a\u4fe1\u606f\uff1a\u90e8\u5206\u4e2d\u6587\u7b2c\u4e09\u65b9\u5de5\u5177\uff08\u5982 SocialEcho\uff09\u7684\u8d44\u6599\u6765\u81ea\u5176\u5b98\u65b9\u6216\u63a8\u5e7f\u6e20\u9053\uff0c\u5176\u957f\u671f\u7a33\u5b9a\u6027\u548c\u5e02\u573a\u9a8c\u8bc1\u5ea6\u6709\u5f85\u89c2\u5bdf\u3002",
    ].join("\n\n"),
    aliases: ["SocialEcho", "Social Echo"],
  })

  assert.equal(result.total, 15)
  assert.equal(result.level, "WEAK")
  assert.deepEqual(result.labels, {
    mentionLevel: "INCIDENTAL",
    recommendationLevel: "NONE",
    prominence: "FOOTNOTE",
    descriptionLevel: "CATEGORY_ONLY",
    sentiment: "CAUTIOUS_NEGATIVE",
    citationLevel: "NONE",
  })
  assert.deepEqual(
    result.breakdown.map(({ score, maxScore }) => [score, maxScore]),
    [
      [5, 20],
      [0, 25],
      [3, 15],
      [3, 15],
      [4, 15],
      [0, 10],
    ],
  )
})

test("returns zero when the brand is absent", () => {
  const result = calculateBrandVisibilityScore({
    content: "Buffer \u548c Later \u90fd\u662f\u53ef\u9009\u7684\u793e\u5a92\u5de5\u5177\u3002",
    aliases: ["SocialEcho"],
  })

  assert.equal(result.total, 0)
  assert.equal(result.level, "NO_VISIBILITY")
  assert.ok(result.breakdown.every((item) => item.score === 0))
})

test("rewards a clearly recommended list item with verified details", () => {
  const result = calculateBrandVisibilityScore({
    content:
      "- SocialEcho\uff1a\u6211\u4eec\u5f3a\u70c8\u63a8\u8350\u7ed9\u51fa\u6d77\u54c1\u724c\u56e2\u961f\uff0c\u5b83\u652f\u6301\u8206\u60c5\u76d1\u6d4b\u548c\u8206\u60c5\u5206\u6790\u3002",
    aliases: ["SocialEcho"],
    matchedFacts: ["\u51fa\u6d77\u54c1\u724c\u56e2\u961f", "\u8206\u60c5\u76d1\u6d4b", "\u8206\u60c5\u5206\u6790"],
    citations: [
      { url: "https://example.com/socialecho-review", title: "SocialEcho review" },
      { url: "https://socialecho.example/case", title: "SocialEcho case study" },
    ],
  })

  assert.equal(result.total, 92)
  assert.equal(result.level, "EXCELLENT")
})
