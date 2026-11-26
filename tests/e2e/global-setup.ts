import net from "node:net";

// localhost:18080 inside the runner container -> nginx:80 on the QA network.
export default async function globalSetup() {
  const [host, port] = (process.env.UPSTREAM || "nginx:80").split(":");
  const listen = Number(new URL(process.env.BASE_URL || "http://localhost:18080").port);
  const server = net.createServer((client) => {
    const upstream = net.connect(Number(port), host);
    client.pipe(upstream).pipe(client);
    const close = () => { client.destroy(); upstream.destroy(); };
    client.on("error", close);
    upstream.on("error", close);
  });
  await new Promise<void>((resolve) => server.listen(listen, "127.0.0.1", resolve));
  return async () => new Promise<void>((resolve) => server.close(() => resolve()));
}
