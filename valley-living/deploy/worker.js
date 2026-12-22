const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", json: "application/json", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", woff2: "font/woff2", ico: "image/x-icon" };
const ext = (k) => (k.split(".").pop() || "").toLowerCase();
const worker = {
  async fetch(req, env) {
    const url = new URL(req.url);
    let key = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (key === "" || key.endsWith("/")) key += "index.html";
    let body = await env.SITE.get(key, "arrayBuffer");
    if (!body && !key.includes(".")) {
      if (await env.SITE.get(key + "/index.html", "arrayBuffer")) return Response.redirect(`${url.origin}/${key}/${url.search}`, 308);
    }
    let status = 200;
    if (!body) { body = await env.SITE.get("404.html", "arrayBuffer"); status = 404; key = "404.html"; }
    const immutable = key.startsWith("_next/static/");
    return new Response(body, { status, headers: {
      "content-type": TYPES[ext(key)] || "application/octet-stream",
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=300",
      "x-content-type-options": "nosniff",
    } });
  },
};

export default worker;
