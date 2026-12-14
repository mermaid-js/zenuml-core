const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { roots } = require("./entries.cjs");

const mime = { ".js": "text/javascript", ".mjs": "text/javascript", ".woff2": "font/woff2",
  ".css": "text/css", ".svg": "image/svg+xml" };

async function serve() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (pathname === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end("<!doctype html><body></body>");
    }
    const [, arm, ...parts] = pathname.split("/");
    if (!Object.hasOwn(roots, arm) || parts[0] !== "dist" || parts.some(p => !/^[\w.-]+$/.test(p) || p === "..")) {
      res.statusCode = 404;
      return res.end();
    }
    const file = path.join(roots[arm], ...parts);
    res.setHeader("Content-Type", mime[path.extname(file)] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).on("error", () => { res.statusCode = 404; res.end(); }).pipe(res);
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  return { port: server.address().port, close: () => server.close() };
}

module.exports = { serve };
