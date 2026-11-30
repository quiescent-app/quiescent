import process from "node:process";
import { chmodSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { URL, pathToFileURL } from "node:url";
import { NetworkDenied, publicAddress, webTarget } from "./network.mjs";

const timeout = 15_000;

function headersWithoutHopByHop(headers) {
  const result = { ...headers };
  const named = String(headers.connection ?? "").toLowerCase().split(",").map((value) => value.trim());
  for (const key of [...named, "connection", "proxy-connection", "proxy-authorization",
    "proxy-authenticate", "keep-alive", "upgrade", "trailer", "transfer-encoding", "te"]) delete result[key];
  return result;
}

function connectTarget(authority) {
  if (!/^(?:\[[\da-f:.]+\]|[\w.-]+):443$/i.test(authority)) throw new NetworkDenied();
  return webTarget(`https://${authority}`, "https:");
}

export function createProxy(resolveTarget = publicAddress, dial = net.connect) {
  const proxy = http.createServer({ headersTimeout: timeout, requestTimeout: timeout }, async (req, res) => {
    try {
      if (req.headers.upgrade || req.headers.expect) throw new NetworkDenied();
      // The worker uses this socket-only request to distinguish DNS policy denials from upstream errors.
      if (req.method === "HEAD" && req.url?.startsWith("/check?")) {
        const target = new URL(req.url, "http://proxy").searchParams.get("url");
        await resolveTarget(webTarget(target));
        res.writeHead(204).end();
        return;
      }
      const target = webTarget(req.url, "http:");
      const host = await resolveTarget(target);
      if (res.destroyed) return;
      const upstream = http.request({
        host, port: 80, method: req.method, path: target.pathname + target.search, agent: false,
        headers: { ...headersWithoutHopByHop(req.headers), host: target.host, connection: "close" },
      }, (reply) => {
        res.writeHead(reply.statusCode ?? 502, headersWithoutHopByHop(reply.headers));
        reply.on("error", () => res.destroy());
        reply.pipe(res);
      });
      upstream.setTimeout(timeout, () => upstream.destroy());
      upstream.on("error", () => {
        if (res.headersSent) res.destroy();
        else res.writeHead(502).end();
      });
      res.on("close", () => upstream.destroy());
      req.pipe(upstream);
    } catch (error) {
      res.writeHead(error instanceof NetworkDenied ? 403 : 502).end();
    }
  });
  proxy.on("upgrade", (_req, socket) => socket.destroy());
  proxy.on("connect", async (req, downstream, head) => {
    downstream.on("error", () => downstream.destroy());
    downstream.setTimeout(timeout, () => downstream.destroy());
    try {
      const host = await resolveTarget(connectTarget(req.url));
      if (downstream.destroyed) return;
      const upstream = dial({ host, port: 443 });
      upstream.setTimeout(timeout, () => upstream.destroy());
      upstream.once("connect", () => {
        downstream.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        downstream.pipe(upstream).pipe(downstream);
      });
      upstream.on("error", () => downstream.destroy());
      upstream.on("close", () => downstream.destroy());
      downstream.on("close", () => upstream.destroy());
    } catch (error) {
      downstream.end(error instanceof NetworkDenied ? "HTTP/1.1 403 Forbidden\r\n\r\n" : "HTTP/1.1 502 Bad Gateway\r\n\r\n");
    }
  });
  proxy.maxConnections = 128;
  return proxy;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const socket = "/egress/proxy.sock";
  rmSync(socket, { force: true });
  createProxy().listen(socket, () => chmodSync(socket, 0o660));
}
