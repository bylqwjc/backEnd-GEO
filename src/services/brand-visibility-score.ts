export const BRAND_VISIBILITY_SCORE_VERSION = "brand-visibility-v1"

export type VisibilityDimensionKey =
  | "MENTION"
  | "RECOMMENDATION"
  | "PROMINENCE"
  | "DESCRIPTION"
  | "SENTIMENT"
  | "CITATION"

export type VisibilityScoreDimension = {
  key: VisibilityDimensionKey
  label: string
  score: number
  maxScore: number
  reason: string
}

export type BrandVisibilityScore = {
  total: number
  level: "NO_VISIBILITY" | "WEAK" | "LIMITED" | "GOOD" | "STRONG" | "EXCELLENT"
  version: typeof BRAND_VISIBILITY_SCORE_VERSION
  labels: {
    mentionLevel: string
    recommendationLevel: string
    prominence: string
    descriptionLevel: string
    sentiment: string
    citationLevel: string
  }
  breakdown: VisibilityScoreDimension[]
}

type ScoreCitation = {
  url: string
  title?: string
}

type ScoreInput = {
  content: string
  aliases: string[]
  matchedFacts?: string[]
  citations?: ScoreCitation[]
}

function normalize(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim()
}

function compact(value: string) {
  return normalize(value).replace(/[^\p{L}\p{N}]+/gu, "")
}

function uniqueAliases(aliases: string[]) {
  return [...new Set(aliases.map(normalize).filter((alias) => alias.length >= 2))]
    .sort((left, right) => right.length - left.length)
}

function dimension(
  key: VisibilityDimensionKey,
  label: string,
  score: number,
  maxScore: number,
  reason: string,
): VisibilityScoreDimension {
  return { key, label, score, maxScore, reason }
}

function scoreLevel(total: number): BrandVisibilityScore["level"] {
  if (total === 0) return "NO_VISIBILITY"
  if (total <= 24) return "WEAK"
  if (total <= 49) return "LIMITED"
  if (total <= 74) return "GOOD"
  if (total <= 89) return "STRONG"
  return "EXCELLENT"
}

export function calculateBrandVisibilityScore({
  content,
  aliases,
  matchedFacts = [],
  citations = [],
}: ScoreInput): BrandVisibilityScore {
  const normalizedContent = normalize(content)
  const normalizedAliases = uniqueAliases(aliases)
  const mentionPositions: number[] = []

  for (const alias of normalizedAliases) {
    let offset = 0
    while (offset < normalizedContent.length) {
      const position = normalizedContent.indexOf(alias, offset)
      if (position < 0) break
      mentionPositions.push(position)
      offset = position + alias.length
    }
  }

  mentionPositions.sort((left, right) => left - right)
  const targetMentioned = mentionPositions.length > 0
  const firstMention = mentionPositions[0] ?? -1
  const mentionRatio = targetMentioned
    ? firstMention / Math.max(normalizedContent.length, 1)
    : 1

  const contentSegments = content
    .split(/[\r\n\u3002\uFF01\uFF1F!?]+/)
    .map((segment) => segment.trim())
    .filter(Boolean)
  const mentionSegments = contentSegments.filter((segment) => {
    const normalizedSegment = normalize(segment)
    return normalizedAliases.some((alias) => normalizedSegment.includes(alias))
  })
  const mentionContext = normalize(mentionSegments.join(" "))
  const mentionLine = content
    .split(/\r?\n/)
    .find((line) => {
      const normalizedLine = normalize(line)
      return normalizedAliases.some((alias) => normalizedLine.includes(alias))
    }) ?? ""

  const incidentalCue =
    /(?:\u5982|\u4f8b\u5982|\u6bd4\u5982|\u5305\u62ec|such as|for example|e\.?g\.?)/i.test(
      mentionContext,
    )
  const listOrTableItem =
    /^\s*(?:[-*+]\s+|\d+[.)\u3001]\s*|#{1,6}\s+|\|)/.test(mentionLine)
  const caveatCue =
    /\u4e0d\u786e\u5b9a\u4fe1\u606f|\u8865\u5145|\u53e6\u5916|\u6709\u5f85|\u5f85\u89c2\u5bdf|\u5f85\u9a8c\u8bc1|uncertain|caveat|unverified/i.test(
      mentionContext,
    )

  let mentionLevel = "NONE"
  let mentionDimension = dimension(
    "MENTION",
    mentionLevel,
    0,
    20,
    "\u7b54\u6848\u4e2d\u6ca1\u6709\u51fa\u73b0\u54c1\u724c\u540d\u6216\u5df2\u77e5\u522b\u540d\u3002",
  )
  if (targetMentioned) {
    if (incidentalCue && mentionPositions.length === 1) {
      mentionLevel = "INCIDENTAL"
      mentionDimension = dimension(
        "MENTION",
        mentionLevel,
        5,
        20,
        "\u54c1\u724c\u4ec5\u5728\u201c\u5982/\u4f8b\u5982\u201d\u7b49\u8865\u5145\u8bed\u5883\u4e2d\u51fa\u73b0 1 \u6b21\u3002",
      )
    } else if (mentionPositions.length >= 3 || (mentionPositions.length >= 2 && listOrTableItem)) {
      mentionLevel = "FOCUSED"
      mentionDimension = dimension(
        "MENTION",
        mentionLevel,
        20,
        20,
        `\u54c1\u724c\u5728\u72ec\u7acb\u6761\u76ee\u6216\u6b63\u6587\u4e2d\u51fa\u73b0 ${mentionPositions.length} \u6b21\uff0c\u662f\u91cd\u70b9\u5bf9\u8c61\u3002`,
      )
    } else if (mentionPositions.length >= 2) {
      mentionLevel = "REPEATED"
      mentionDimension = dimension(
        "MENTION",
        mentionLevel,
        16,
        20,
        `\u54c1\u724c\u5728\u7b54\u6848\u4e2d\u660e\u786e\u51fa\u73b0 ${mentionPositions.length} \u6b21\u3002`,
      )
    } else {
      mentionLevel = "DIRECT"
      mentionDimension = dimension(
        "MENTION",
        mentionLevel,
        12,
        20,
        "\u54c1\u724c\u88ab\u76f4\u63a5\u70b9\u540d 1 \u6b21\uff0c\u4f46\u6ca1\u6709\u91cd\u590d\u5f3a\u5316\u3002",
      )
    }
  }

  const rejectionCue =
    /\u4e0d\u63a8\u8350|\u4e0d\u5efa\u8bae|\u907f\u514d|do not recommend|not recommended|avoid/i
  const strongRecommendationCue =
    /\u5f3a\u70c8\u63a8\u8350|\u9996\u9009|\u6700\u4f73|\u4f18\u5148\u9009\u62e9|top pick|best choice|highly recommend/i
  const recommendationCue =
    /\u63a8\u8350|\u9002\u5408|\u503c\u5f97|\u53ef\u4ee5\u9009\u62e9|\u53ef\u4ee5\u4f7f\u7528|recommend|recommended|suitable|worth considering|good choice/i
  const considerationCue =
    /\u53ef\u8003\u8651|\u5019\u9009|\u53ef\u5bf9\u6bd4|consider|an option|candidate/i
  let recommendationLevel = "NONE"
  let recommendationDimension = dimension(
    "RECOMMENDATION",
    recommendationLevel,
    0,
    25,
    targetMentioned
      ? "\u54c1\u724c\u6240\u5728\u8bed\u5883\u6ca1\u6709\u660e\u786e\u7684\u63a8\u8350\u6216\u9009\u62e9\u4fe1\u53f7\u3002"
      : "\u672a\u63d0\u53ca\u54c1\u724c\uff0c\u56e0\u6b64\u65e0\u6cd5\u5f62\u6210\u63a8\u8350\u3002",
  )
  if (targetMentioned && !rejectionCue.test(mentionContext)) {
    if (strongRecommendationCue.test(mentionContext)) {
      recommendationLevel = "STRONG"
      recommendationDimension = dimension(
        "RECOMMENDATION",
        recommendationLevel,
        25,
        25,
        "\u54c1\u724c\u6240\u5728\u8bed\u5883\u5c06\u5176\u8868\u8ff0\u4e3a\u9996\u9009\u3001\u6700\u4f73\u6216\u5f3a\u70c8\u63a8\u8350\u5bf9\u8c61\u3002",
      )
    } else if (recommendationCue.test(mentionContext)) {
      recommendationLevel = "RECOMMENDED"
      recommendationDimension = dimension(
        "RECOMMENDATION",
        recommendationLevel,
        18,
        25,
        "\u54c1\u724c\u6240\u5728\u8bed\u5883\u51fa\u73b0\u660e\u786e\u7684\u63a8\u8350\u3001\u9002\u7528\u6216\u9009\u62e9\u4fe1\u53f7\u3002",
      )
    } else if (considerationCue.test(mentionContext)) {
      recommendationLevel = "CONSIDERED"
      recommendationDimension = dimension(
        "RECOMMENDATION",
        recommendationLevel,
        8,
        25,
        "\u54c1\u724c\u88ab\u5217\u4e3a\u53ef\u8003\u8651\u6216\u53ef\u5bf9\u6bd4\u7684\u5019\u9009\u9879\uff0c\u4f46\u5c1a\u672a\u660e\u786e\u63a8\u8350\u3002",
      )
    }
  }

  let prominence = "NONE"
  let prominenceDimension = dimension(
    "PROMINENCE",
    prominence,
    0,
    15,
    "\u672a\u63d0\u53ca\u54c1\u724c\uff0c\u6ca1\u6709\u53ef\u8bc4\u4f30\u7684\u51fa\u73b0\u4f4d\u7f6e\u3002",
  )
  if (targetMentioned) {
    if (/^\s*#{1,6}\s+/.test(mentionLine) || (mentionRatio <= 0.15 && !incidentalCue)) {
      prominence = "LEAD"
      prominenceDimension = dimension(
        "PROMINENCE",
        prominence,
        15,
        15,
        "\u54c1\u724c\u51fa\u73b0\u5728\u6807\u9898\u6216\u7b54\u6848\u524d 15% \u7684\u663e\u8457\u4f4d\u7f6e\u3002",
      )
    } else if (listOrTableItem) {
      prominence = "LIST_OR_TABLE"
      prominenceDimension = dimension(
        "PROMINENCE",
        prominence,
        12,
        15,
        "\u54c1\u724c\u8fdb\u5165\u4e86\u6b63\u6587\u5217\u8868\u3001\u8868\u683c\u6216\u72ec\u7acb\u6761\u76ee\u3002",
      )
    } else if ((incidentalCue && caveatCue) || (mentionRatio >= 0.75 && (incidentalCue || caveatCue))) {
      prominence = "FOOTNOTE"
      prominenceDimension = dimension(
        "PROMINENCE",
        prominence,
        3,
        15,
        "\u54c1\u724c\u4ec5\u5728\u7b54\u6848\u672b\u6bb5\u6216\u8865\u5145\u8bf4\u660e\u4e2d\u51fa\u73b0\u3002",
      )
    } else {
      prominence = "BODY"
      prominenceDimension = dimension(
        "PROMINENCE",
        prominence,
        8,
        15,
        "\u54c1\u724c\u51fa\u73b0\u5728\u6b63\u6587\u4e2d\uff0c\u4f46\u4e0d\u5728\u6807\u9898\u6216\u72ec\u7acb\u63a8\u8350\u4f4d\u7f6e\u3002",
      )
    }
  }

  const distinctFacts = [...new Set(matchedFacts.map(normalize).filter(Boolean))]
  const categoryCue =
    /\u5de5\u5177|\u5e73\u53f0|\u8f6f\u4ef6|\u7cfb\u7edf|\u670d\u52a1|\u4ea7\u54c1|tool|platform|software|service|solution/i
  let descriptionLevel = "NONE"
  let descriptionDimension = dimension(
    "DESCRIPTION",
    descriptionLevel,
    0,
    15,
    targetMentioned
      ? "\u53ea\u51fa\u73b0\u4e86\u54c1\u724c\u540d\uff0c\u6ca1\u6709\u8bf4\u660e\u7c7b\u522b\u3001\u80fd\u529b\u6216\u5dee\u5f02\u70b9\u3002"
      : "\u672a\u63d0\u53ca\u54c1\u724c\uff0c\u6ca1\u6709\u5f62\u6210\u54c1\u724c\u63cf\u8ff0\u3002",
  )
  if (targetMentioned) {
    if (distinctFacts.length >= 3) {
      descriptionLevel = "DETAILED"
      descriptionDimension = dimension(
        "DESCRIPTION",
        descriptionLevel,
        15,
        15,
        `\u54c1\u724c\u63cf\u8ff0\u5339\u914d ${distinctFacts.length} \u9879\u5df2\u786e\u8ba4\u4e8b\u5b9e\uff0c\u8986\u76d6\u591a\u4e2a\u80fd\u529b\u6216\u5dee\u5f02\u70b9\u3002`,
      )
    } else if (distinctFacts.length === 2) {
      descriptionLevel = "MULTI_ATTRIBUTE"
      descriptionDimension = dimension(
        "DESCRIPTION",
        descriptionLevel,
        12,
        15,
        "\u54c1\u724c\u63cf\u8ff0\u5339\u914d 2 \u9879\u5df2\u786e\u8ba4\u4e8b\u5b9e\uff0c\u4fe1\u606f\u8f83\u5b8c\u6574\u3002",
      )
    } else if (distinctFacts.length === 1) {
      descriptionLevel = "CAPABILITY"
      descriptionDimension = dimension(
        "DESCRIPTION",
        descriptionLevel,
        8,
        15,
        "\u54c1\u724c\u63cf\u8ff0\u5339\u914d 1 \u9879\u5df2\u786e\u8ba4\u7684\u80fd\u529b\u6216\u9002\u7528\u573a\u666f\u3002",
      )
    } else if (categoryCue.test(mentionContext)) {
      descriptionLevel = "CATEGORY_ONLY"
      descriptionDimension = dimension(
        "DESCRIPTION",
        descriptionLevel,
        3,
        15,
        "\u53ea\u8bf4\u660e\u4e86\u6240\u5c5e\u5de5\u5177/\u5e73\u53f0\u7c7b\u522b\uff0c\u6ca1\u6709\u5177\u4f53\u80fd\u529b\u6216\u5dee\u5f02\u70b9\u3002",
      )
    }
  }

  const strongNegativeCue =
    /\u4e0d\u53ef\u4fe1|\u865a\u5047|\u4e25\u91cd\u98ce\u9669|\u9a97\u5c40|untrustworthy|fraud|scam|serious risk/i
  const cautiousNegativeCue =
    /\u6709\u5f85\u89c2\u5bdf|\u6709\u5f85\u9a8c\u8bc1|\u5c1a\u5f85\u9a8c\u8bc1|\u5e02\u573a\u9a8c\u8bc1\u5ea6|\u7a33\u5b9a\u6027.*\u89c2\u5bdf|\u8d44\u6599\u6765\u81ea.*\u63a8\u5e7f|\u4e0d\u786e\u5b9a|limited evidence|unverified|not independently verified/i
  const strongPositiveCue =
    /\u9886\u5bfc\u8005|\u5e02\u573a\u9886\u5148|\u9ad8\u5ea6\u53ef\u4fe1|\u5f3a\u70c8\u63a8\u8350|\u9996\u9009|market leader|highly trusted|highly recommend/i
  const positiveCue =
    /\u4f18\u52bf|\u64c5\u957f|\u5f3a\u9879|\u503c\u5f97|\u63a8\u8350|\u9002\u5408|advantage|strong at|recommended|suitable/i
  let sentiment = "NONE"
  let sentimentDimension = dimension(
    "SENTIMENT",
    sentiment,
    0,
    15,
    "\u672a\u63d0\u53ca\u54c1\u724c\uff0c\u6ca1\u6709\u53ef\u8bc4\u4f30\u7684\u6001\u5ea6\u6216\u4fe1\u4efb\u4fe1\u53f7\u3002",
  )
  if (targetMentioned) {
    if (strongNegativeCue.test(mentionContext) || rejectionCue.test(mentionContext)) {
      sentiment = "NEGATIVE"
      sentimentDimension = dimension(
        "SENTIMENT",
        sentiment,
        0,
        15,
        "\u54c1\u724c\u9644\u8fd1\u51fa\u73b0\u660e\u786e\u7684\u5426\u5b9a\u3001\u4e0d\u63a8\u8350\u6216\u4fe1\u4efb\u98ce\u9669\u8868\u8ff0\u3002",
      )
    } else if (cautiousNegativeCue.test(mentionContext)) {
      sentiment = "CAUTIOUS_NEGATIVE"
      sentimentDimension = dimension(
        "SENTIMENT",
        sentiment,
        4,
        15,
        "\u54c1\u724c\u9644\u8fd1\u51fa\u73b0\u201c\u6709\u5f85\u89c2\u5bdf/\u9a8c\u8bc1\u201d\u7b49\u4fdd\u7559\u610f\u89c1\u3002",
      )
    } else if (strongPositiveCue.test(mentionContext)) {
      sentiment = "STRONG_POSITIVE"
      sentimentDimension = dimension(
        "SENTIMENT",
        sentiment,
        15,
        15,
        "\u54c1\u724c\u9644\u8fd1\u51fa\u73b0\u9886\u5148\u3001\u9ad8\u5ea6\u53ef\u4fe1\u6216\u5f3a\u70c8\u80af\u5b9a\u7684\u8868\u8ff0\u3002",
      )
    } else if (positiveCue.test(mentionContext) || recommendationLevel === "RECOMMENDED") {
      sentiment = "POSITIVE"
      sentimentDimension = dimension(
        "SENTIMENT",
        sentiment,
        12,
        15,
        "\u54c1\u724c\u9644\u8fd1\u51fa\u73b0\u4f18\u52bf\u3001\u9002\u7528\u6216\u63a8\u8350\u7b49\u80af\u5b9a\u8868\u8ff0\u3002",
      )
    } else {
      sentiment = "NEUTRAL"
      sentimentDimension = dimension(
        "SENTIMENT",
        sentiment,
        8,
        15,
        "\u7b54\u6848\u5bf9\u54c1\u724c\u7684\u8868\u8ff0\u4e3a\u4e2d\u6027\uff0c\u6ca1\u6709\u660e\u663e\u80af\u5b9a\u6216\u8d1f\u9762\u5224\u65ad\u3002",
      )
    }
  }

  const compactAliases = normalizedAliases.map(compact).filter(Boolean)
  const brandCitations = citations.filter((citation) => {
    const source = compact(`${citation.title ?? ""} ${citation.url}`)
    return compactAliases.some((alias) => source.includes(alias))
  })
  let citationLevel = "NONE"
  let citationDimension = dimension(
    "CITATION",
    citationLevel,
    0,
    10,
    targetMentioned
      ? "\u6ca1\u6709\u4e0e\u54c1\u724c\u76f4\u63a5\u5173\u8054\u7684\u53ef\u6838\u9a8c\u5f15\u7528\u3002"
      : "\u672a\u63d0\u53ca\u54c1\u724c\uff0c\u4e5f\u6ca1\u6709\u54c1\u724c\u8bc1\u636e\u3002",
  )
  if (targetMentioned && brandCitations.length >= 2) {
    citationLevel = "MULTIPLE_BRAND_SOURCES"
    citationDimension = dimension(
      "CITATION",
      citationLevel,
      10,
      10,
      `\u627e\u5230 ${brandCitations.length} \u6761\u4e0e\u54c1\u724c\u76f4\u63a5\u5173\u8054\u7684\u5f15\u7528\u3002`,
    )
  } else if (targetMentioned && brandCitations.length === 1) {
    citationLevel = "BRAND_SOURCE"
    citationDimension = dimension(
      "CITATION",
      citationLevel,
      7,
      10,
      "\u627e\u5230 1 \u6761\u4e0e\u54c1\u724c\u76f4\u63a5\u5173\u8054\u7684\u5f15\u7528\u3002",
    )
  } else if (targetMentioned && citations.length > 0) {
    citationLevel = "GENERAL_SOURCES"
    citationDimension = dimension(
      "CITATION",
      citationLevel,
      3,
      10,
      `\u7b54\u6848\u6709 ${citations.length} \u6761\u5f15\u7528\uff0c\u4f46\u6807\u9898\u548c\u94fe\u63a5\u65e0\u6cd5\u786e\u8ba4\u5176\u4e0e\u54c1\u724c\u76f4\u63a5\u76f8\u5173\u3002`,
    )
  }

  const breakdown = [
    mentionDimension,
    recommendationDimension,
    prominenceDimension,
    descriptionDimension,
    sentimentDimension,
    citationDimension,
  ]
  const total = breakdown.reduce((sum, item) => sum + item.score, 0)

  return {
    total,
    level: scoreLevel(total),
    version: BRAND_VISIBILITY_SCORE_VERSION,
    labels: {
      mentionLevel,
      recommendationLevel,
      prominence,
      descriptionLevel,
      sentiment,
      citationLevel,
    },
    breakdown,
  }
}
