import assert from "node:assert/strict"
import test from "node:test"

import { analyzeManualAnswer } from "@/services/project-manual-audits"

const profile = {
  officialName: "SocialEcho",
  companyName: null,
  aliases: ["Social Echo"],
  definition: "\u793e\u4ea4\u5a92\u4f53\u6d1e\u5bdf\u5e73\u53f0",
  audiences: ["\u54c1\u724c\u56e2\u961f"],
  useCases: ["\u8206\u60c5\u5206\u6790"],
  features: ["\u8206\u60c5\u76d1\u6d4b"],
  supported: [],
  pricing: [],
  verifiedFacts: [],
}

test("detects brand mentions, recommendation cues, and matching facts", () => {
  const analysis = analyzeManualAnswer(
    "\u6211\u63a8\u8350 SocialEcho\uff0c\u5b83\u9002\u5408\u54c1\u724c\u56e2\u961f\uff0c\u5e76\u652f\u6301\u8206\u60c5\u76d1\u6d4b\u3002",
    profile,
  )

  assert.equal(analysis.targetMentioned, true)
  assert.equal(analysis.targetRecommended, true)
  assert.equal(analysis.factRisk, false)
  assert.deepEqual(analysis.evidenceQuotes.matchedFacts, [
    "\u54c1\u724c\u56e2\u961f",
    "\u8206\u60c5\u76d1\u6d4b",
  ])
})

test("flags a direct contradiction with a confirmed feature", () => {
  const analysis = analyzeManualAnswer(
    "SocialEcho \u4e0d\u652f\u6301\u8206\u60c5\u76d1\u6d4b\u3002",
    profile,
  )

  assert.equal(analysis.targetMentioned, true)
  assert.equal(analysis.factRisk, true)
  assert.deepEqual(analysis.evidenceQuotes.contradictions, [
    "\u8206\u60c5\u76d1\u6d4b",
  ])
})

test("does not infer a mention from unrelated answers", () => {
  const analysis = analyzeManualAnswer(
    "\u53ef\u4ee5\u5bf9\u6bd4\u591a\u4e2a\u540c\u7c7b\u4ea7\u54c1\u7684\u529f\u80fd\u548c\u4ef7\u683c\u3002",
    profile,
  )

  assert.equal(analysis.targetMentioned, false)
  assert.equal(analysis.targetRecommended, false)
  assert.equal(analysis.factRisk, false)
})

