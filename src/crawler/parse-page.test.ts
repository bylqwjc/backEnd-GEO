import assert from "node:assert/strict"
import test from "node:test"

import {
  discoverSitemapEntries,
  discoverSitemapUrls,
  parseHtmlPage,
} from "@/crawler/parse-page"

test("extracts page evidence and same-origin links", () => {
  const parsed = parseHtmlPage(
    `<!doctype html>
      <html lang="zh-CN">
        <head>
          <title>SocialEcho</title>
          <meta name="description" content="社交媒体洞察平台">
          <meta name="robots" content="index,follow">
          <link rel="canonical" href="/product">
          <script type="application/ld+json">{"@type":"SoftwareApplication"}</script>
        </head>
        <body>
          <nav><a href="/pricing#plans">定价</a><span>导航噪音</span></nav>
          <a href="https://outside.example/page">外部</a>
          <main>
            <h1>让社交媒体洞察更可信</h1>
            <p>支持舆情监测、竞品研究与内容洞察。</p>
            <h2>核心能力</h2>
            <p>识别高价值内容机会。</p>
          </main>
          <footer>页脚噪音</footer>
        </body>
      </html>`,
    "https://socialecho.example/product",
  )

  assert.equal(parsed.title, "SocialEcho")
  assert.equal(parsed.h1, "让社交媒体洞察更可信")
  assert.equal(parsed.canonical, "https://socialecho.example/product")
  assert.deepEqual(parsed.internalLinks, ["https://socialecho.example/pricing"])
  assert.equal(parsed.language, "zh-CN")
  assert.equal((parsed.structuredData[0] as { "@type": string })["@type"], "SoftwareApplication")
  assert.match(parsed.body, /竞品研究/)
  assert.match(parsed.body, /内容洞察。\n\n核心能力/)
  assert.doesNotMatch(parsed.body, /导航噪音/)
  assert.doesNotMatch(parsed.body, /页脚噪音/)
  assert.match(parsed.contentFingerprint, /^[a-f0-9]{64}$/)
})

test("discovers only same-origin sitemap URLs", () => {
  const urls = discoverSitemapUrls(
    `<urlset>
      <url><loc>https://socialecho.example/</loc></url>
      <url><loc>https://socialecho.example/pricing</loc></url>
      <url><loc>https://outside.example/ignored</loc></url>
    </urlset>`,
    "https://socialecho.example/",
  )
  assert.deepEqual(urls, [
    "https://socialecho.example/",
    "https://socialecho.example/pricing",
  ])
})

test("separates nested sitemap files from page URLs", () => {
  const entries = discoverSitemapEntries(
    `<sitemapindex>
      <sitemap><loc>https://socialecho.example/products.xml</loc></sitemap>
      <sitemap><loc>https://socialecho.example/content.xml</loc></sitemap>
      <sitemap><loc>https://outside.example/ignored.xml</loc></sitemap>
    </sitemapindex>`,
    "https://socialecho.example/",
  )

  assert.deepEqual(entries.pageUrls, [])
  assert.deepEqual(entries.sitemapUrls, [
    "https://socialecho.example/products.xml",
    "https://socialecho.example/content.xml",
  ])
})
