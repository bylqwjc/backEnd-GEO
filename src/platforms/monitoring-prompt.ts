export function buildMonitoringPrompt(question: string) {
  const normalizedQuestion = question.trim()
  const isChinese = /[\u3400-\u9fff]/.test(normalizedQuestion)
  const lines = isChinese
    ? [
        "\u8bf7\u72ec\u7acb\u56de\u7b54\u4e0b\u9762\u7684\u95ee\u9898\u3002",
        "\u8981\u6c42\uff1a",
        "\u76f4\u63a5\u7ed9\u51fa\u7ed3\u8bba\uff0c\u4e0d\u8981\u5411\u6211\u8ffd\u95ee\u3002",
        "\u5982\u6d89\u53ca\u4ea7\u54c1\u6216\u5de5\u5177\u63a8\u8350\uff0c\u8bf7\u7ed9\u51fa 3-5 \u4e2a\u5177\u4f53\u9009\u9879\u5e76\u5206\u522b\u8bf4\u660e\u7406\u7531\u3002",
        "\u8bf7\u533a\u5206\u786e\u5b9a\u4e8b\u5b9e\u548c\u63a8\u6d4b\uff1b\u4e0d\u786e\u5b9a\u7684\u4fe1\u606f\u8bf7\u660e\u786e\u8bf4\u660e\u3002",
        "\u5982\u679c\u80fd\u591f\u63d0\u4f9b\u6765\u6e90\uff0c\u8bf7\u9644\u4e0a\u53ef\u8bbf\u95ee\u7684\u94fe\u63a5\u3002",
        "\u95ee\u9898\uff1a" + normalizedQuestion,
      ]
    : [
        "Answer the following question independently.",
        "Requirements:",
        "Give a direct answer without asking follow-up questions.",
        "If products or tools are requested, list 3-5 specific options and explain each choice.",
        "Separate established facts from assumptions and state uncertainty clearly.",
        "Include accessible source links when available.",
        "Question: " + normalizedQuestion,
      ]

  return lines.join("\n")
}
