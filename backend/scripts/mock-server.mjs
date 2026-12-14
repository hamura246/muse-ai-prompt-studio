import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { createHandler } from "../src/index.js";
import { MemoryLedger } from "../src/ledger.js";

// Server mock LOKAL untuk menguji frontend <-> backend tanpa Meta/biaya.
// Jangan deploy file ini sebagai backend produksi.
const port = Number(process.env.PORT || 8787);
const passphrase = process.env.MOCK_PASSPHRASE || "mock-passphrase-lokal";
const projectRoot = fileURLToPath(new URL("../../", import.meta.url));

const mockMetaClient = {
  async upload() {
    return "file-mock-local";
  },
  async analyze({ mediaKind, settings }) {
    return {
      analysis: {
        project: {
          title: settings.title,
          target: settings.target,
          aspect_ratio: settings.aspect_ratio,
          duration_seconds: settings.duration_seconds,
        },
        scene_analysis: {
          subject: `Subjek dari ${mediaKind} referensi (mock)`,
          action: "Berbalik, menatap kamera, lalu tersenyum tipis",
          setting: "Ruang modern dengan cahaya jendela",
          camera_shot: "Medium close-up, eye-level",
          camera_movement: "Slow push-in yang stabil",
          lighting: "Soft cinematic window light",
          mood: "Tegang lalu lega",
          dialogue: "tidak terdeteksi",
          timeline: [
            { time: "0-2s", event: "Subjek berbalik ke kamera" },
            { time: "2-5s", event: "Kamera push-in dan ekspresi berubah" },
            { time: "5-8s", event: "Subjek tersenyum tipis sebagai cliffhanger" },
          ],
        },
        face_replacement: {
          enabled: settings.face_replacement.enabled,
          reference: settings.face_replacement.reference,
          subject: settings.face_replacement.subject,
          instruction: "Pertahankan identitas @image secara konsisten di semua frame tanpa mengubah konsep asli.",
        },
        negative_prompt: "identity drift, face morphing, deformed hands, extra fingers, jitter, watermark",
      },
      input_tokens: 10000,
      output_tokens: 1000,
    };
  },
  async deleteFile() {
    return true;
  },
};

const handler = createHandler({
  ledger: new MemoryLedger(),
  metaClient: mockMetaClient,
});

const env = {
  ALLOWED_ORIGIN: `http://127.0.0.1:${port},http://localhost:${port}`,
  APP_PASSPHRASE_HASH: createHash("sha256").update(passphrase).digest("hex"),
  SESSION_SIGNING_KEY: "mock-signing-key-lokal-saja",
  DAILY_BUDGET_USD: "1",
  MAX_ANALYSES_PER_DAY: "20",
};

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === "/health" || url.pathname.startsWith("/v1/")) {
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : await readBody(req);
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        body,
      });
      const response = await handler(request, env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }

    const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const safePath = normalize(join(projectRoot, relative));
    if (!safePath.startsWith(projectRoot)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    const content = await readFile(safePath);
    res.writeHead(200, { "Content-Type": contentTypes[extname(safePath)] || "application/octet-stream" });
    res.end(content);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`MUSE AI PROMPT STUDIO mock: http://127.0.0.1:${port}`);
  console.log(`Backend URL untuk frontend: http://127.0.0.1:${port}`);
  console.log(`Passphrase mock lokal: ${passphrase}`);
});
