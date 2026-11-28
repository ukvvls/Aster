const ALLOWED_HOSTS = new Set(["elearnningcontent.blob.core.windows.net"]);
const MAX_BYTES = 180 * 1024 * 1024;

function corsHeaders(origin, env) {
  if (!origin || origin !== (env.ALLOWED_ORIGIN || "").trim()) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, headers) {
  return new Response(JSON.stringify(data), {status, headers:{"Content-Type":"application/json; charset=utf-8", ...headers}});
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const headers = corsHeaders(origin, env);
    if (!headers) return new Response("Origin not allowed. Check ALLOWED_ORIGIN.", {status:403});
    if (request.method === "OPTIONS") return new Response(null, {status:204, headers});
    if (request.method !== "GET") return new Response("Method not allowed", {status:405, headers});
    if (url.pathname === "/health") return json({ok:true, service:"ATLAS PDF Gateway", version:"14"}, 200, headers);
    if (url.pathname !== "/api/pdf") return new Response("Not found", {status:404, headers});

    let target;
    try { target = new URL(url.searchParams.get("url") || ""); }
    catch { return new Response("Invalid URL", {status:400, headers}); }

    const isPdf = /\.pdf(?:$|[?#])/i.test(target.pathname + target.search);
    if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname.toLowerCase()) || !isPdf) {
      return new Response("Only HTTPS direct PDFs from the approved Ministry host are allowed.", {status:403, headers});
    }

    let upstream;
    try {
      upstream = await fetch(target.toString(), {headers:{"Accept":"application/pdf"}, redirect:"follow"});
    } catch {
      return new Response("Could not reach the Ministry PDF host.", {status:502, headers});
    }
    if (!upstream.ok) return new Response(`Ministry host returned ${upstream.status}`, {status:upstream.status, headers});

    let finalUrl;
    try { finalUrl = new URL(upstream.url); }
    catch { return new Response("Invalid upstream redirect.", {status:502, headers}); }
    if (finalUrl.protocol !== "https:" || !ALLOWED_HOSTS.has(finalUrl.hostname.toLowerCase())) {
      return new Response("Redirect destination is not approved.", {status:403, headers});
    }

    const length = Number(upstream.headers.get("content-length") || 0);
    if (length > MAX_BYTES) return new Response("PDF exceeds the 180 MB limit.", {status:413, headers});
    const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("pdf") && !/\.pdf(?:$|[?#])/i.test(finalUrl.pathname + finalUrl.search)) {
      return new Response("Upstream response is not a PDF.", {status:415, headers});
    }
    const out = new Headers(headers);
    out.set("Content-Type", "application/pdf");
    out.set("Cache-Control", "public, max-age=300");
    out.set("X-Content-Type-Options", "nosniff");
    out.set("Content-Disposition", "inline; filename=atlas-book.pdf");
    if (length) out.set("Content-Length", String(length));
    return new Response(upstream.body, {status:200, headers:out});
  }
};
