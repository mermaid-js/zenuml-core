import { describe, expect, it, spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "../../..");
const config = Bun.TOML.parse(
  readFileSync(join(root, "wrangler.toml"), "utf8"),
);
const production = config.env.production;
const legacy = "https://zenuml-web-renderer.zenuml.workers.dev";
const canonical = "https://core.zenuml.com";
const embedAliases = ["/embed", "/embed.html", "/embed/"];
const query = "?code=A%2bB%2F%3D&theme=theme-neon&tag=a+b&tag=";

function requestFor(path: string, method: string, destination?: string) {
  const request = new Request(legacy + path + query, { method });
  // Happy DOM strips browser-supplied Sec-Fetch-* headers from script input.
  const get = request.headers.get.bind(request.headers);
  spyOn(request.headers, "get").mockImplementation((name) =>
    name.toLowerCase() === "sec-fetch-dest" ? (destination ?? null) : get(name),
  );
  return request;
}

function releasedHtml(headers: Record<string, string> = {}) {
  return new Response("<html><title>Release Embed</title></html>", {
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "X-ZenUML-Embed-Mode": "self-contained",
      ...headers,
    },
  });
}

describe("public page cutover", () => {
  it("can route just the legacy pages through a production-only Worker", () => {
    expect(production.assets.run_worker_first).toEqual([
      "/renderer",
      "/renderer.html",
      "/renderer/",
      "/embed",
      "/embed.html",
      "/embed/",
    ]);
    expect(production.vars.PUBLIC_SURFACES_REDIRECT).toBe("off");
    expect(config.env.staging.assets.run_worker_first).toBeUndefined();
  });

  it("preserves the query literally on redirects and the origin in existing frames", async () => {
    const { default: worker } = await import(join(root, production.main));
    const origin = "https://zenuml-web-renderer.zenuml.workers.dev";
    const query = "?code=A%2bB%2F%3D&theme=theme-dark&tag=a+b&tag=";
    const env = {
      PUBLIC_SURFACES_ORIGIN: "https://core.zenuml.com",
      PUBLIC_SURFACES_REDIRECT: "on",
      ASSETS: { fetch: () => new Response("legacy asset") },
    };
    for (const method of ["GET", "HEAD"]) {
      for (const path of ["/renderer", "/renderer.html", "/renderer/"]) {
        const response = await worker.fetch(
          new Request(origin + path + query, { method }),
          env,
        );
        expect(response.status).toBe(307);
        expect(response.headers.get("Location")).toBe(
          "https://core.zenuml.com/renderer" + query,
        );
        if (method === "HEAD") expect(await response.text()).toBe("");
      }
    }
    const embed = requestFor("/embed.html", "GET", "document");
    expect((await worker.fetch(embed, env)).headers.get("Location")).toBe(
      "https://core.zenuml.com/embed" + new URL(embed.url).search,
    );
    expect(
      await (
        await worker.fetch(embed, { ...env, PUBLIC_SURFACES_REDIRECT: "off" })
      ).text(),
    ).toBe("legacy asset");
    expect(await (await worker.fetch(new Request(origin), env)).text()).toBe(
      "legacy asset",
    );

    const upstream = spyOn(globalThis, "fetch").mockImplementation(
      async (input) => {
        const url = new URL(String(input));
        expect(url.origin).toBe(env.PUBLIC_SURFACES_ORIGIN);
        return releasedHtml();
      },
    );
    try {
      for (const destination of ["iframe", "frame"]) {
        const frame = new Request(embed);
        // The browser supplies this header. Happy DOM strips it from script input.
        spyOn(frame.headers, "get").mockImplementation((name) =>
          name === "Sec-Fetch-Dest" ? destination : null,
        );
        const response = await worker.fetch(frame, env);
        expect(response.status).toBe(200);
        expect(String(upstream.mock.lastCall?.[0])).toBe(
          env.PUBLIC_SURFACES_ORIGIN + "/embed" + new URL(embed.url).search,
        );
        expect(response.headers.get("Vary")).toContain("Sec-Fetch-Dest");
      }
    } finally {
      upstream.mockRestore();
    }
  });

  it.each(["GET", "HEAD"])(
    "%s only redirects a confirmed document, across all embed aliases",
    async (method) => {
      const { default: worker } = await import(join(root, production.main));
      const env = {
        PUBLIC_SURFACES_ORIGIN: canonical,
        PUBLIC_SURFACES_REDIRECT: "on",
        ASSETS: { fetch: () => new Response(null, { status: 503 }) },
      };
      const upstream = spyOn(globalThis, "fetch").mockImplementation(async () =>
        releasedHtml(),
      );
      try {
        for (const path of embedAliases) {
          const document = await worker.fetch(
            requestFor(path, method, "document"),
            env,
          );
          expect(document.status).toBe(307);
          expect(document.headers.get("Location")).toBe(
            canonical + "/embed" + query,
          );
          for (const destination of [
            undefined,
            "unexpected",
            "empty",
            "iframe",
            "frame",
          ]) {
            const response = await worker.fetch(
              requestFor(path, method, destination),
              env,
            );
            expect(response.status).toBe(200);
            expect(response.headers.get("Location")).toBeNull();
            expect(response.headers.get("Vary")).toContain("Sec-Fetch-Dest");
            expect(response.headers.get("Cache-Control")).toBe("no-store");
            expect(upstream.mock.lastCall?.[1]).toMatchObject({
              method,
              redirect: "manual",
            });
            if (method === "HEAD") expect(await response.text()).toBe("");
          }
        }
      } finally {
        upstream.mockRestore();
      }
    },
  );

  it.each([
    [
      "redirect",
      () =>
        new Response(null, { status: 302, headers: { Location: canonical } }),
    ],
    ["missing", () => new Response("not found", { status: 404 })],
    ["failed", () => new Response("failure", { status: 502 })],
    ["non-HTML", () => releasedHtml({ "Content-Type": "application/json" })],
    [
      "old HTML with external modules",
      () => releasedHtml({ "X-ZenUML-Embed-Mode": "" }),
    ],
    ["200 with a Location", () => releasedHtml({ Location: canonical })],
    ["frame restriction", () => releasedHtml({ "X-Frame-Options": "DENY" })],
    [
      "CSP",
      () =>
        releasedHtml({ "Content-Security-Policy": "frame-ancestors 'none'" }),
    ],
    [
      "network failure",
      () => {
        throw new Error("Upstream unavailable");
      },
    ],
  ] as const)(
    "falls back to local HTML for %s without leaking headers",
    async (_name, responseFor) => {
      const { default: worker } = await import(join(root, production.main));
      const assetRequests: Request[] = [];
      const env = {
        PUBLIC_SURFACES_ORIGIN: canonical,
        PUBLIC_SURFACES_REDIRECT: "on",
        ASSETS: {
          fetch: (request: Request) => {
            assetRequests.push(request);
            return new Response("<html>Workbench fallback</html>", {
              headers: {
                "Content-Type": "text/html",
                "X-Local-Fallback": "yes",
              },
            });
          },
        },
      };
      const upstream = spyOn(globalThis, "fetch").mockImplementation(async () =>
        responseFor(),
      );
      try {
        for (const method of ["GET", "HEAD"]) {
          for (const path of embedAliases) {
            const response = await worker.fetch(
              requestFor(path, method, "iframe"),
              env,
            );
            expect(response.status).toBe(200);
            expect(response.headers.get("X-Local-Fallback")).toBe("yes");
            expect(response.headers.get("Location")).toBeNull();
            expect(response.headers.get("Cache-Control")).toBe("no-store");
            expect(response.headers.get("Vary")).toContain("Sec-Fetch-Dest");
            expect(assetRequests.at(-1)?.url).toBe(legacy + "/embed" + query);
            expect(assetRequests.at(-1)?.method).toBe(method);
            if (method === "HEAD") expect(await response.text()).toBe("");
          }
        }
        const fetched = upstream.mock.calls.length;
        for (const path of embedAliases) {
          const response = await worker.fetch(
            requestFor(path, "GET", "iframe"),
            {
              ...env,
              PUBLIC_SURFACES_REDIRECT: "off",
            },
          );
          expect(response.status).toBe(200);
          expect(response.headers.get("X-Local-Fallback")).toBe("yes");
        }
        expect(upstream.mock.calls).toHaveLength(fetched);
      } finally {
        upstream.mockRestore();
      }
    },
  );

  it.each(["headers", "body", "complete"] as const)(
    "uses a single cancellable upstream deadline for %s",
    async (phase) => {
      const { default: worker } = await import(join(root, production.main));
      const env = {
        PUBLIC_SURFACES_ORIGIN: canonical,
        PUBLIC_SURFACES_REDIRECT: "on",
        ASSETS: { fetch: () => new Response("local Workbench") },
      };
      let cancelled = false;
      let releaseUpstream: (() => void) | undefined;
      const controller = new AbortController();
      const deadline = spyOn(AbortSignal, "timeout").mockReturnValue(
        controller.signal,
      );
      const upstream = spyOn(globalThis, "fetch").mockImplementation(
        async (_url, options) => {
          const wait = () =>
            new Promise<string>((resolve, reject) => {
              releaseUpstream = () => reject(new Error("test cleanup"));
              options?.signal?.addEventListener(
                "abort",
                () => {
                  cancelled = true;
                  reject(new Error("cancelled"));
                },
                { once: true },
              );
            });
          if (phase === "headers") await wait();
          const response = releasedHtml();
          if (phase === "body")
            spyOn(response, "text").mockImplementation(wait);
          return response;
        },
      );
      const fallback = setTimeout(() => controller.abort(), 20);
      const request = worker.fetch(
        requestFor("/embed.html", "GET", "iframe"),
        env,
      );
      let cutoff: ReturnType<typeof setTimeout> | undefined;
      try {
        const response = await Promise.race([
          request,
          new Promise<null>((resolve) => {
            cutoff = setTimeout(() => resolve(null), 100);
          }),
        ]);
        expect(response).not.toBeNull();
        expect(deadline).toHaveBeenCalledTimes(1);
        expect(deadline).toHaveBeenCalledWith(2500);
        expect(upstream.mock.lastCall?.[1]?.signal).toBe(controller.signal);
        expect(cancelled).toBe(phase !== "complete");
        expect(await response?.text()).toContain(
          phase === "complete" ? "Release Embed" : "local Workbench",
        );
      } finally {
        clearTimeout(fallback);
        clearTimeout(cutoff);
        releaseUpstream?.();
        await request;
        deadline.mockRestore();
        upstream.mockRestore();
      }
    },
  );
});
