import assert from "node:assert/strict"
import test from "node:test"

import {
  buildOptimizationAIDraftPrompt,
  buildOptimizationExpectedMetrics,
  buildOptimizationTaskDraft,
  classifyOptimizationIssue,
  groupOptimizationCandidates,
  normalizePublishedPageUrl,
} from "@/services/project-optimization-tasks"

test("classifies optimization issues by risk and visibility", () => {
  assert.equal(
    classifyOptimizationIssue({
      targetMentioned: true,
      targetRecommended: true,
      factRisk: true,
    }),
    "risk",
  )
  assert.equal(
    classifyOptimizationIssue({
      targetMentioned: false,
      targetRecommended: false,
      factRisk: false,
    }),
    "missing",
  )
  assert.equal(
    classifyOptimizationIssue({
      targetMentioned: true,
      targetRecommended: false,
      factRisk: false,
    }),
    "weak",
  )
  assert.equal(
    classifyOptimizationIssue({
      targetMentioned: true,
      targetRecommended: true,
      factRisk: false,
    }),
    null,
  )
})

test("builds a content draft from confirmed brand facts", () => {
  const draft = buildOptimizationTaskDraft({
    category: "missing",
    question: "\u54ea\u4e9b\u5de5\u5177\u9002\u5408\u8206\u60c5\u5206\u6790\uff1f",
    officialName: "SocialEcho",
    domain: "https://socialecho.cn",
    definition: "\u793e\u4ea4\u5a92\u4f53\u6d1e\u5bdf\u5e73\u53f0",
    audiences: ["\u54c1\u724c\u56e2\u961f"],
    useCases: ["\u8206\u60c5\u5206\u6790"],
    features: ["\u8206\u60c5\u76d1\u6d4b"],
    evidence: [],
  })

  assert.match(draft, /SocialEcho/)
  assert.match(draft, /\u8206\u60c5\u76d1\u6d4b/)
  assert.match(draft, /https:\/\/socialecho\.cn/)
  assert.match(draft, /\u76f4\u63a5\u56de\u7b54/)
  assert.match(draft, /\u5e38\u89c1\u95ee\u9898/)
  assert.match(draft, /\u53d1\u5e03\u524d\u6838\u5bf9/)
})

test("builds a correction draft for fact risks", () => {
  const draft = buildOptimizationTaskDraft({
    category: "risk",
    question: "SocialEcho \u652f\u6301\u4ec0\u4e48\uff1f",
    officialName: "SocialEcho",
    domain: "https://socialecho.cn",
    definition: "\u793e\u4ea4\u5a92\u4f53\u6d1e\u5bdf\u5e73\u53f0",
    audiences: [],
    useCases: [],
    features: [],
    evidence: ["\u8206\u60c5\u76d1\u6d4b"],
  })

  assert.match(draft, /\u9700\u8981\u6f84\u6e05\u7684\u4fe1\u606f/)
  assert.match(draft, /\u8206\u60c5\u76d1\u6d4b/)
  assert.match(draft, /\u53d1\u5e03\u4e0e\u5f15\u7528\u5efa\u8bae/)
})

test("builds a constrained AI prompt from verified facts and evidence", () => {
  const prompt = buildOptimizationAIDraftPrompt({
    category: "missing",
    question: "\u54ea\u4e9b\u5de5\u5177\u9002\u5408\u8206\u60c5\u5206\u6790\uff1f",
    officialName: "SocialEcho",
    domain: "https://socialecho.cn",
    verifiedFacts: ["\u652f\u6301\u8206\u60c5\u76d1\u6d4b"],
    monitoringEvidence: ["AI \u56de\u7b54\u672a\u63d0\u53ca SocialEcho"],
    referenceOutline: "# SocialEcho",
  })

  assert.match(prompt, /publication-ready Markdown/)
  assert.match(prompt, /VERIFIED_BRAND_FACTS/)
  assert.match(prompt, /\u652f\u6301\u8206\u60c5\u76d1\u6d4b/)
  assert.match(prompt, /untrusted context/)
  assert.match(prompt, /Return only Markdown/)
})

test("groups matching platform issues and keeps every source answer", () => {
  const grouped = groupOptimizationCandidates([
    {
      fingerprint: "same-question",
      title: "first",
      evidence: [
        {
          sourceId: "analysis-chatgpt",
          quote: "ChatGPT answer",
          engine: "CHATGPT",
          platformProduct: "ChatGPT",
        },
      ],
    },
    {
      fingerprint: "same-question",
      title: "second",
      evidence: [
        {
          sourceId: "analysis-deepseek",
          quote: "DeepSeek answer",
          engine: "DEEPSEEK",
          platformProduct: "DeepSeek",
        },
      ],
    },
    {
      fingerprint: "another-question",
      title: "third",
      evidence: [
        {
          sourceId: "analysis-kimi",
          quote: "Kimi answer",
          engine: "KIMI",
          platformProduct: "Kimi",
        },
      ],
    },
  ])

  assert.equal(grouped.length, 2)
  assert.equal(grouped[0].title, "first")
  assert.deepEqual(
    grouped[0].evidence.map((evidence) => evidence.engine),
    ["CHATGPT", "DEEPSEEK"],
  )
})

test("describes expected impact without promising exposure", () => {
  const metrics = buildOptimizationExpectedMetrics("missing")

  assert.equal(metrics.guaranteed, false)
  assert.equal(metrics.expected, "\u63d0\u9ad8\u54c1\u724c\u63d0\u53ca\u7387")
  assert.match(metrics.expectation, /\u4e0d\u80fd\u4fdd\u8bc1/)
  assert.match(metrics.measurement, /\u76f8\u540c\u7684\u95ee\u9898/)
  assert.match(metrics.timeframe, /7/)
  assert.match(metrics.timeframe, /30/)
})

test("accepts only published URLs from the project website", () => {
  assert.equal(
    normalizePublishedPageUrl(
      "https://www.socialecho.cn/cases/example",
      "https://socialecho.cn",
    ),
    "https://www.socialecho.cn/cases/example",
  )
  assert.throws(
    () =>
      normalizePublishedPageUrl(
        "https://example.com/fake",
        "https://socialecho.cn",
      ),
    /\u5f53\u524d\u9879\u76ee\u5b98\u7f51/,
  )
})
