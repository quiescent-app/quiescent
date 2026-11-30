import assert from "node:assert/strict";
import { test } from "vitest";
import { NetworkDenied, publicAddress, webTarget } from "./network.mjs";

test("accepts HTTP(S) public targets and pins the selected DNS address", async () => {
  const url = webTarget("https://paper.example:443/story");
  assert.equal(url.port, "");
  assert.equal(await publicAddress(url, async () => [
    { address: "2606:4700::1111", family: 6 }, { address: "1.1.1.1", family: 4 },
  ]), "1.1.1.1");
  assert.equal(await publicAddress(webTarget("http://[2606:4700::1111]")), "2606:4700::1111");
});

test("rejects unsupported protocols, nonstandard ports, credentials and non-public literals", () => {
  for (const url of [
    "ftp://paper.example", "file:///etc/hosts", "http://paper.example:1234", "https://a:b@paper.example",
    "http://localhost", "http://127.0.0.1", "http://2130706433", "http://169.254.169.254",
    "http://168.63.129.16", "http://[::1]", "http://[fd00::1]", "http://[::ffff:127.0.0.1]",
    "http://[fe80::1]", "http://[2002:7f00:1::]",
  ]) assert.throws(() => webTarget(url), NetworkDenied, url);
});

test("checks every answer and resolves again when the browser follows a redirect", async () => {
  const resolver = async (host) => host === "news.example"
    ? [{ address: "1.1.1.1", family: 4 }]
    : [{ address: "1.1.1.1", family: 4 }, { address: "10.0.0.1", family: 4 }];
  assert.equal(await publicAddress(webTarget("https://news.example"), resolver), "1.1.1.1");
  await assert.rejects(publicAddress(webTarget("https://login.example"), resolver), NetworkDenied);
  await assert.rejects(publicAddress(webTarget("https://news.example"), async () => [
    { address: "192.168.0.1", family: 4 },
  ]), NetworkDenied);
});

test("bounds DNS timeouts", async () => {
  await assert.rejects(publicAddress(webTarget("https://news.example"), () => new Promise(() => {}), 10),
    /DNS timeout/);
});
