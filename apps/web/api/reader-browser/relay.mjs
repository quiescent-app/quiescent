import net from "node:net";

const relay = net.createServer((client) => {
  const upstream = net.connect("/egress/proxy.sock");
  client.on("error", () => client.destroy());
  upstream.on("error", () => upstream.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("close", () => client.destroy());
  client.pipe(upstream).pipe(client);
});
relay.maxConnections = 128;
relay.listen(3218, "127.0.0.1");
