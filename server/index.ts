import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";

type Args = {
  readonly mode: "local" | "lan";
  readonly host: string;
  readonly port: number;
  readonly wsPort: number;
};

const parseArgs = (): Args => {
  const values = new Map<string, string>();
  for (let i = 2; i < process.argv.length; i += 1) {
    const key = process.argv[i];
    const value = process.argv[i + 1];
    if (key?.startsWith("--") && value !== undefined && !value.startsWith("--")) {
      values.set(key.slice(2), value);
      i += 1;
    }
  }
  return {
    mode: values.get("mode") === "lan" ? "lan" : "local",
    host: values.get("host") ?? "0.0.0.0",
    port: Number(values.get("port") ?? "4173"),
    wsPort: Number(values.get("ws-port") ?? "8787")
  };
};

const contentType = (path: string): string => {
  const ext = extname(path);
  if (ext === ".html") {
    return "text/html; charset=utf-8";
  }
  if (ext === ".js") {
    return "text/javascript; charset=utf-8";
  }
  if (ext === ".css") {
    return "text/css; charset=utf-8";
  }
  if (ext === ".json") {
    return "application/json; charset=utf-8";
  }
  if (ext === ".svg") {
    return "image/svg+xml";
  }
  return "application/octet-stream";
};

const startStaticServer = (args: Args): void => {
  const dist = resolve("dist");
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const candidate = resolve(join(dist, requestedPath));
    const file = candidate.startsWith(dist) && existsSync(candidate) ? candidate : join(dist, "index.html");

    if (!existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Build not found. Run pnpm build first.");
      return;
    }

    response.writeHead(200, { "content-type": contentType(file) });
    createReadStream(file).pipe(response);
  });

  server.listen(args.port, args.host, () => {
    console.log(`Static client listening at http://${args.host}:${args.port}`);
  });
};

const startRelayServer = (args: Args): void => {
  const wss = new WebSocketServer({ host: args.host, port: args.wsPort });
  const clients = new Set<WebSocket>();

  wss.on("connection", (socket) => {
    clients.add(socket);
    socket.on("message", (data) => {
      const text = data.toString();
      for (const client of clients) {
        if (client !== socket && client.readyState === client.OPEN) {
          client.send(text);
        }
      }
    });
    socket.on("close", () => {
      clients.delete(socket);
    });
  });

  wss.on("listening", () => {
    console.log(`LAN lockstep relay listening at ws://${args.host}:${args.wsPort}`);
  });
};

const args = parseArgs();
startStaticServer(args);
if (args.mode === "lan") {
  startRelayServer(args);
}
