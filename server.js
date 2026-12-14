const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "public");
const ENV_FILE = path.join(__dirname, ".env");
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_KEY = process.env.GEMINI_API_KEY || "";
const CLAUDE_KEY = process.env.ANTHROPIC_API_KEY || "";
const PROVIDER = (process.env.AI_PROVIDER || (GEMINI_KEY || !CLAUDE_KEY ? "gemini" : "claude")).toLowerCase() === "claude" ? "claude" : "gemini";
const API_KEY = PROVIDER === "gemini" ? GEMINI_KEY : CLAUDE_KEY;
const MODEL = process.env.HAEMA_MODEL || (PROVIDER === "gemini" ? "gemini-3.5-flash-lite" : "claude-haiku-5-5");
const THINKING = (process.env.HAEMA_THINKING || (/flash-lite/.test(MODEL) ? "minimal" : "low")).toLowerCase();
const BASE_URL = (process.env.AI_BASE_URL || (PROVIDER === "gemini" ? "https://generativelanguage.googleapis.com" : "https://api.anthropic.com")).replace(/\/$/, "");
const MAX_PROMPT = 24000;
const PER_MINUTE = Number(process.env.HAEMA_PER_MINUTE) || 20;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

const hits = new Map();
function allowed(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= PER_MINUTE) { hits.set(ip, list); return false; }
  list.push(now);
  hits.set(ip, list);
  return true;
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("too_large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function haema(req, res) {
  if (!API_KEY) return sendJson(res, 503, { code: "no_key", message: (PROVIDER === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY") + "가 설정되지 않았어요." });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "unknown";
  if (!allowed(ip)) return sendJson(res, 429, { code: "rate_limited", message: "요청이 너무 많아요." });
  let prompt = "";
  try {
    prompt = String(JSON.parse(await readBody(req, 200000)).prompt || "");
  } catch (e) {
    return sendJson(res, 400, { code: "error", message: "요청 형식이 올바르지 않아요." });
  }
  if (!prompt.trim() || prompt.length > MAX_PROMPT) return sendJson(res, 400, { code: "error", message: "요청 길이가 올바르지 않아요." });

  const request = PROVIDER === "gemini"
    ? {
        url: BASE_URL + "/v1beta/models/" + encodeURIComponent(MODEL) + ":streamGenerateContent?alt=sse",
        headers: { "content-type": "application/json", "x-goog-api-key": API_KEY },
        body: { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: THINKING } } }
      }
    : {
        url: BASE_URL + "/v1/messages",
        headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
        body: { model: MODEL, max_tokens: 1024, stream: true, messages: [{ role: "user", content: prompt }] }
      };
  let upstream;
  try {
    upstream = await fetch(request.url, { method: "POST", headers: request.headers, body: JSON.stringify(request.body) });
  } catch (e) {
    return sendJson(res, 502, { code: "error", message: "AI 서버에 연결하지 못했어요." });
  }
  if (!upstream.ok) {
    let detail = "";
    try { detail = (await upstream.json()).error.message || ""; } catch (e) {}
    console.error(PROVIDER, upstream.status, detail);
    return sendJson(res, upstream.status === 429 ? 429 : 502, { code: upstream.status === 429 ? "rate_limited" : "error", message: "AI 응답 오류 (" + upstream.status + ")" });
  }

  res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" });
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for await (const chunk of upstream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let at;
      while ((at = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, at).trim();
        buffer = buffer.slice(at + 1);
        if (!line.startsWith("data:")) continue;
        let event;
        try { event = JSON.parse(line.slice(5)); } catch (e) { continue; }
        res.write(pickText(event));
        if (event.type === "error" || event.error) console.error(PROVIDER + " stream", event.error && event.error.message);
      }
    }
  } catch (e) {
    console.error("stream", e.message);
  }
  res.end();
}

function pickText(event) {
  if (PROVIDER === "gemini") {
    const parts = (((event.candidates || [])[0] || {}).content || {}).parts || [];
    return parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
  }
  return event.type === "content_block_delta" && event.delta && event.delta.type === "text_delta" ? event.delta.text : "";
}

function serve(req, res) {
  const url = new URL(req.url, "http://localhost");
  const rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.join(ROOT, path.normalize(rel));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); res.end("찾을 수 없어요."); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}

http.createServer((req, res) => {
  if (req.url === "/health") { sendJson(res, 200, { ok: true, ai: PROVIDER, key: !!API_KEY }); return; }
  if (req.method === "POST" && req.url === "/api/haema") { haema(req, res).catch(() => { if (!res.headersSent) sendJson(res, 500, { code: "error", message: "서버 오류" }); else res.end(); }); return; }
  if (req.method === "GET" || req.method === "HEAD") { serve(req, res); return; }
  res.writeHead(405); res.end();
}).listen(PORT, () => {
  console.log("KEEP UNDERWATER  http://localhost:" + PORT);
  console.log(API_KEY ? "해마 AI: " + PROVIDER + " / " + MODEL + (PROVIDER === "gemini" ? " / thinking " + THINKING : "") : (PROVIDER === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY") + "가 없어요. .env 파일을 확인해 주세요.");
});
