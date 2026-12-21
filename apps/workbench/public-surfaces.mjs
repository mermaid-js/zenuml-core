const EMBED_UPSTREAM_TIMEOUT_MS = 2500;

function embedResponse(body, status, sourceHeaders) {
  const headers = new Headers(sourceHeaders);
  headers.append("Vary", "Sec-Fetch-Dest");
  headers.set("Cache-Control", "no-store");
  return new Response(body, { status, headers });
}

async function serveLegacyEmbed(request, env, target) {
  const { method } = request;
  try {
    // The same deadline covers the headers and the complete HTML body.
    const response = await fetch(target, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(EMBED_UPSTREAM_TIMEOUT_MS),
    });
    const headers = response.headers;
    const contentType = headers.get("Content-Type");
    if (
      response.status === 200 &&
      /^text\/html(?:\s*;|\s*$)/i.test(contentType ?? "") &&
      headers.get("X-ZenUML-Embed-Mode") === "self-contained" &&
      !headers.has("Location") &&
      !headers.has("X-Frame-Options") &&
      !headers.has("Content-Security-Policy") &&
      !headers.has("Cross-Origin-Resource-Policy")
    ) {
      // Only the HTML type is needed from the other origin. The inline module
      // pins its own npm version and survives website deploys and rollbacks.
      return embedResponse(
        method === "HEAD" ? null : await response.text(),
        200,
        {
          "Content-Type": contentType,
        },
      );
    }
  } catch {
    // The Workbench build still has a working embed if the website is unavailable.
  }

  const local = new URL(request.url);
  local.pathname = "/embed";
  const response = await env.ASSETS.fetch(new Request(local, { method }));
  return embedResponse(
    method === "HEAD" ? null : response.body,
    response.status,
    response.headers,
  );
}

export default {
  async fetch(request, env) {
    if (env.PUBLIC_SURFACES_REDIRECT !== "on") return env.ASSETS.fetch(request);

    const { pathname, search } = new URL(request.url);
    const page = /^\/(renderer|embed)(?:\.html|\/)?$/.exec(pathname)?.[1];
    if (!page) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return env.ASSETS.fetch(request);
    }

    const target = new URL("/" + page, env.PUBLIC_SURFACES_ORIGIN);
    target.search = search;
    const destination = request.headers.get("Sec-Fetch-Dest");
    // Older frame clients may omit Fetch Metadata. Only a confirmed top-level
    // document can move origins without breaking a strict postMessage target.
    if (page === "embed" && destination !== "document")
      return serveLegacyEmbed(request, env, target);

    const headers = new Headers({
      Location: target.href,
      "Cache-Control": "no-store",
    });
    if (page === "embed") headers.set("Vary", "Sec-Fetch-Dest");
    // Browsers inherit the original URL fragment when Location omits it.
    return new Response(null, { status: 307, headers });
  },
};
