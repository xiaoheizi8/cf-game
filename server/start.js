import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { networkInterfaces } from "node:os";
import { attachRooms } from "./rooms.js";

const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const server = createServer(async (req, res) => {
  const url = req.url.split("?")[0];
  const file = url === "/" ? "/index.html" : url;
  const type = types[extname(file)];
  if (type && /^\/(assets\/)?[A-Za-z0-9_-]+\.[a-z]+$/.test(file)) {
    try {
      const bytes = await readFile(new URL("../dist" + file, import.meta.url));
      res.writeHead(200, {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
      });
      res.end(bytes);
      return;
    } catch {}
  }
  res.writeHead(404);
  res.end("Not found");
});
attachRooms(server);
server.on("upgrade", (req, socket) => {
  if (req.url !== "/outbreak") socket.destroy();
});
const port = Number(process.env.PORT || 5187);
const host = process.argv.includes("--lan") ? "0.0.0.0" : "127.0.0.1";
server.listen(port, host, () => {
  console.log("RIFTLINE http://localhost:" + port + "/");
  if (host === "0.0.0.0")
    for (const n of Object.values(networkInterfaces()).flat()) {
      if (n.family === "IPv4" && !n.internal)
        console.log("LAN http://" + n.address + ":" + port + "/");
    }
});
