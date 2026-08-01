import { lookup } from "node:dns/promises"
import { BlockList, isIP } from "node:net"

export class UnsafeUrlError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "UnsafeUrlError"
  }
}

const blockedIpv4 = new BlockList()
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedIpv4.addSubnet(network, prefix, "ipv4")
}

const blockedIpv6 = new BlockList()
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001::", 32],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blockedIpv6.addSubnet(network, prefix, "ipv6")
}

function withoutIpv6Brackets(hostname: string) {
  return hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname
}

function assertPublicAddress(address: string, family: 4 | 6) {
  const blocked =
    family === 4
      ? blockedIpv4.check(address, "ipv4")
      : blockedIpv6.check(address, "ipv6")
  if (blocked) {
    throw new UnsafeUrlError(
      "PRIVATE_ADDRESS",
      "抓取地址解析到了本机、私网、链路本地或保留地址。",
    )
  }
}

export type ResolvedPublicUrl = {
  url: URL
  address: string
  family: 4 | 6
}

export function normalizeHttpUrl(input: string, base?: string | URL) {
  let url: URL
  try {
    url = base ? new URL(input, base) : new URL(input)
  } catch {
    throw new UnsafeUrlError("INVALID_URL", "抓取地址不是有效 URL。")
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("UNSUPPORTED_PROTOCOL", "抓取仅支持 HTTP 或 HTTPS。")
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URL_CREDENTIALS", "抓取地址不能包含用户名或密码。")
  }

  const hostname = withoutIpv6Brackets(url.hostname).toLowerCase()
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new UnsafeUrlError("LOCAL_HOSTNAME", "抓取地址不能使用本机或内部域名。")
  }

  url.hash = ""
  return url
}

export async function resolvePublicUrl(input: string | URL): Promise<ResolvedPublicUrl> {
  const url = normalizeHttpUrl(input.toString())
  const hostname = withoutIpv6Brackets(url.hostname)
  const literalFamily = isIP(hostname)
  const addresses = literalFamily
    ? [{ address: hostname, family: literalFamily }]
    : await lookup(hostname, { all: true, verbatim: true })

  if (!addresses.length) {
    throw new UnsafeUrlError("DNS_EMPTY", "抓取地址没有可用的 DNS 解析结果。")
  }

  for (const result of addresses) {
    if (result.family !== 4 && result.family !== 6) {
      throw new UnsafeUrlError("DNS_FAMILY", "抓取地址返回了不支持的网络地址。")
    }
    assertPublicAddress(result.address, result.family)
  }

  const selected = addresses[0]
  return {
    url,
    address: selected.address,
    family: selected.family as 4 | 6,
  }
}

export function isSameOrigin(candidate: string | URL, origin: string | URL) {
  try {
    return normalizeHttpUrl(candidate.toString()).origin === normalizeHttpUrl(origin.toString()).origin
  } catch {
    return false
  }
}

function siteHostname(url: URL) {
  return url.hostname.toLowerCase().replace(/^www\./, "")
}

export function isSameSite(candidate: string | URL, site: string | URL) {
  try {
    const candidateUrl = normalizeHttpUrl(candidate.toString())
    const siteUrl = normalizeHttpUrl(site.toString())
    return (
      siteHostname(candidateUrl) === siteHostname(siteUrl) &&
      candidateUrl.port === siteUrl.port
    )
  } catch {
    return false
  }
}
