import { clearTimeout, setTimeout } from "node:timers";
import { URL } from "node:url";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const privateV4 = new BlockList();
for (const [address, mask] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3], ["168.63.129.16", 32],
]) privateV4.addSubnet(address, mask);

const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const privateV6 = new BlockList();
for (const [address, mask] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
]) privateV6.addSubnet(address, mask, "ipv6");

export class NetworkDenied extends Error {}

export function isPublicAddress(address) {
  if (isIP(address) === 4) return !privateV4.check(address);
  return isIP(address) === 6 && globalV6.check(address, "ipv6") && !privateV6.check(address, "ipv6");
}

export function webTarget(value, protocol) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new NetworkDenied();
  }
  if (!["http:", "https:"].includes(url.protocol) || (protocol && url.protocol !== protocol) ||
      url.port || url.username || url.password) throw new NetworkDenied();
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host.includes(".") && !isIP(host)) throw new NetworkDenied();
  if (isIP(host) && !isPublicAddress(host)) throw new NetworkDenied();
  return url;
}

export async function publicAddress(url, resolve = lookup, timeout = 5_000) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (!isPublicAddress(host)) throw new NetworkDenied();
    return host;
  }
  let timer;
  try {
    const answers = await Promise.race([
      resolve(host, { all: true }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("DNS timeout")), timeout); }),
    ]);
    if (!answers.length) throw new Error("No address");
    if (answers.some(({ address }) => !isPublicAddress(address))) throw new NetworkDenied();
    return answers.find(({ family }) => family === 4)?.address ?? answers[0].address;
  } finally {
    clearTimeout(timer);
  }
}
