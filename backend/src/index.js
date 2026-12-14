import { D1Ledger, MemoryLedger } from "./ledger.js";
import { MetaModelClient, UpstreamError } from "./meta.js";

const VERSION = "0.1.0";
const DEFAULTS = {
  model: "muse-spark-1.3",
  maxVideoBytes: 25 * 1024 * 1024,
  maxImageBytes: 10 * 1024 * 1024,
  maxDurationSeconds: 30,
  maxAnalysesPerDay: 20,
  dailyBudgetUsd: 1,
  inputUsdPerMillion: 1.25,
  outputUsdPerMillion: 4.25,
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function numberFromEnv(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function configFromEnv(env) {
  return {
    model: env.META_MODEL || DEFAULTS.model,
    allowedOrigins: String(env.ALLOWED_ORIGIN || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    maxVideoBytes: numberFromEnv(env.MAX_VIDEO_BYTES, DEFAULTS.maxVideoBytes),
    maxImageBytes: numberFromEnv(env.MAX_IMAGE_BYTES, DEFAULTS.maxImageBytes),
    maxDurationSeconds: numberFromEnv(env.MAX_DURATION_SECONDS, DEFAULTS.maxDurationSeconds),
    maxAnalysesPerDay: numberFromEnv(env.MAX_ANALYSES_PER_DAY, DEFAULTS.maxAnalysesPerDay),
    dailyBudgetUsd: numberFromEnv(env.DAILY_BUDGET_USD, DEFAULTS.dailyBudgetUsd),
  };
}

function corsHeaders(request, config) {
  const origin = request.headers.get("Origin");
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (origin && config.allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function jsonResponse(request, config, status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders(request, config),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function errorResponse(request, config, error, requestId = crypto.randomUUID()) {
  const status = error instanceof HttpError || error instanceof UpstreamError ? error.status : 500;
  const code = error instanceof HttpError || error instanceof UpstreamError ? error.code : "INTERNAL_ERROR";
  const message = status === 500 ? "Terjadi kesalahan internal." : error.message;
  return jsonResponse(request, config, status, {
    error: { code, message, request_id: requestId },
  });
}

function assertOrigin(request, config) {
  const origin = request.headers.get("Origin");
  if (!origin) return;
  if (!config.allowedOrigins.includes(origin)) {
    throw new HttpError(403, "FORBIDDEN_ORIGIN", "Origin tidak diizinkan.");
  }
}

function bytesToHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(digest));
}

function timingSafeEqual(a, b) {
  const left = new TextEncoder().encode(String(a));
  const right = new TextEncoder().encode(String(b));
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    diff |= (left[i] || 0) ^ (right[i] || 0);
  }
  return diff === 0;
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlDecode(text) {
  const padded = text.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return base64UrlEncode(new Uint8Array(signature));
}

async function issueSession(env) {
  if (!env.SESSION_SIGNING_KEY) {
    throw new HttpError(503, "SERVER_NOT_CONFIGURED", "Backend belum dikonfigurasi.");
  }
  const expiresIn = 12 * 60 * 60;
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    sub: "owner",
    exp: Math.floor(Date.now() / 1000) + expiresIn,
  })));
  const signature = await hmac(env.SESSION_SIGNING_KEY, payload);
  return { access_token: `${payload}.${signature}`, expires_in: expiresIn };
}

async function requireSession(request, env) {
  if (!env.SESSION_SIGNING_KEY) {
    throw new HttpError(503, "SERVER_NOT_CONFIGURED", "Backend belum dikonfigurasi.");
  }
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) {
    throw new HttpError(401, "UNAUTHORIZED", "Sesi tidak valid. Silakan login ulang.");
  }
  const expected = await hmac(env.SESSION_SIGNING_KEY, payload);
  if (!timingSafeEqual(signature, expected)) {
    throw new HttpError(401, "UNAUTHORIZED", "Sesi tidak valid. Silakan login ulang.");
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload)));
  } catch {
    throw new HttpError(401, "UNAUTHORIZED", "Sesi tidak valid. Silakan login ulang.");
  }
  if (data.sub !== "owner" || !Number.isFinite(data.exp) || data.exp <= Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, "UNAUTHORIZED", "Sesi kedaluwarsa. Silakan login ulang.");
  }
}

function cleanString(value, fallback, maxLength) {
  const text = typeof value === "string" ? value.trim() : "";
  return (text || fallback).slice(0, maxLength);
}

function parseSettings(raw) {
  let data;
  try {
    data = JSON.parse(String(raw || "{}"));
  } catch {
    throw new HttpError(400, "INVALID_REQUEST", "Settings bukan JSON valid.");
  }
  const duration = Number(data.duration_seconds);
  const preserve = Array.isArray(data.preserve)
    ? data.preserve.filter((item) => typeof item === "string").map((item) => item.trim().slice(0, 120)).filter(Boolean).slice(0, 20)
    : [];
  const face = data.face_replacement && typeof data.face_replacement === "object"
    ? data.face_replacement
    : {};
  return {
    title: cleanString(data.title, "Untitled", 160),
    target: cleanString(data.target, "CapCut AI", 80),
    aspect_ratio: cleanString(data.aspect_ratio, "9:16", 20),
    duration_seconds: Number.isFinite(duration) && duration > 0 ? Math.min(duration, 300) : 8,
    preserve,
    face_replacement: {
      enabled: face.enabled === true,
      reference: cleanString(face.reference, "@image", 80),
      subject: cleanString(face.subject, "main character", 160),
      instruction: cleanString(face.instruction, "", 1000),
    },
  };
}

function parseClientMedia(raw) {
  if (!raw) return {};
  try {
    const data = JSON.parse(String(raw));
    return data && typeof data === "object" ? data : {};
  } catch {
    throw new HttpError(400, "INVALID_REQUEST", "Metadata media bukan JSON valid.");
  }
}

async function detectMedia(file, config, clientMedia) {
  if (!file || typeof file.arrayBuffer !== "function" || typeof file.size !== "number") {
    throw new HttpError(400, "INVALID_REQUEST", "File media wajib diunggah.");
  }
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = (start, end) => String.fromCharCode(...header.slice(start, end));
  const isMp4 = header.length >= 12 && ascii(4, 8) === "ftyp";
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isPng = header.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  const isGif = ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a";
  const isWebp = ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";

  if (isMp4) {
    if (file.type && file.type !== "video/mp4") {
      throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Video harus berformat MP4 untuk analisis otomatis.");
    }
    if (file.size > config.maxVideoBytes) {
      throw new HttpError(413, "MEDIA_TOO_LARGE", "Video maksimum 25 MB untuk analisis otomatis.");
    }
    const duration = Number(clientMedia.duration_seconds);
    if (Number.isFinite(duration) && duration > config.maxDurationSeconds) {
      throw new HttpError(413, "MEDIA_TOO_LONG", "Video maksimum 30 detik untuk analisis otomatis.");
    }
    return { kind: "video", mime: "video/mp4", extension: "mp4" };
  }

  const image = isJpeg
    ? { mime: "image/jpeg", extension: "jpg" }
    : isPng
      ? { mime: "image/png", extension: "png" }
      : isGif
        ? { mime: "image/gif", extension: "gif" }
        : isWebp
          ? { mime: "image/webp", extension: "webp" }
          : null;

  if (!image) {
    throw new HttpError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Analisis otomatis hanya menerima video MP4 atau gambar JPEG, PNG, WebP, dan GIF. MOV/HEVC belum didukung.",
    );
  }
  if (file.size > config.maxImageBytes) {
    throw new HttpError(413, "MEDIA_TOO_LARGE", "Gambar maksimum 10 MB untuk analisis otomatis.");
  }
  return { kind: "image", ...image };
}

function estimateCost(inputTokens, outputTokens) {
  return (
    (inputTokens / 1_000_000) * DEFAULTS.inputUsdPerMillion +
    (outputTokens / 1_000_000) * DEFAULTS.outputUsdPerMillion
  );
}

export function createHandler(dependencies = {}) {
  const memoryLedger = dependencies.ledger || new MemoryLedger();

  return async function handle(request, env = {}) {
    const config = configFromEnv(env);
    const ledger = dependencies.ledger || (env.DB ? new D1Ledger(env.DB) : memoryLedger);
    const url = new URL(request.url);

    try {
      if (request.method === "OPTIONS") {
        assertOrigin(request, config);
        return new Response(null, { status: 204, headers: corsHeaders(request, config) });
      }

      if (url.pathname === "/health" && request.method === "GET") {
        return jsonResponse(request, config, 200, {
          ok: true,
          service: "muse-ai-prompt-studio-api",
          version: VERSION,
        });
      }

      assertOrigin(request, config);

      if (url.pathname === "/v1/auth/login" && request.method === "POST") {
        if ((!env.APP_PASSPHRASE_HASH && !env.APP_PASSPHRASE) || !env.SESSION_SIGNING_KEY) {
          throw new HttpError(503, "SERVER_NOT_CONFIGURED", "Backend belum dikonfigurasi.");
        }
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const ipHash = await sha256Hex(ip);
        if (await ledger.loginFailureCount(ipHash, Date.now()) >= 5) {
          throw new HttpError(429, "LOGIN_RATE_LIMITED", "Terlalu banyak percobaan login. Coba lagi nanti.");
        }
        const body = await request.json().catch(() => null);
        const passphrase = typeof body?.passphrase === "string" ? body.passphrase : "";
        const suppliedHash = await sha256Hex(passphrase);
        const expectedHash = env.APP_PASSPHRASE_HASH
          ? String(env.APP_PASSPHRASE_HASH).toLowerCase()
          : await sha256Hex(String(env.APP_PASSPHRASE));
        if (!passphrase || !timingSafeEqual(suppliedHash, expectedHash)) {
          await ledger.recordLoginFailure(ipHash, Date.now());
          throw new HttpError(401, "UNAUTHORIZED", "Passphrase salah.");
        }
        await ledger.clearLoginFailures(ipHash);
        return jsonResponse(request, config, 200, await issueSession(env));
      }

      if (url.pathname === "/v1/usage" && request.method === "GET") {
        await requireSession(request, env);
        const usage = await ledger.usageToday();
        return jsonResponse(request, config, 200, {
          ...usage,
          limits: {
            max_analyses_per_day: config.maxAnalysesPerDay,
            daily_budget_usd: config.dailyBudgetUsd,
          },
          remaining_analyses: Math.max(0, config.maxAnalysesPerDay - usage.analyses),
          remaining_budget_usd: Math.max(0, config.dailyBudgetUsd - usage.estimated_cost_usd),
        });
      }

      if (url.pathname === "/v1/analyze" && request.method === "POST") {
        await requireSession(request, env);
        if (!env.MODEL_API_KEY && !dependencies.metaClient) {
          throw new HttpError(503, "SERVER_NOT_CONFIGURED", "Meta Model API belum dikonfigurasi di backend.");
        }

        const idempotencyKey = request.headers.get("Idempotency-Key") || "";
        if (!/^[A-Za-z0-9._-]{8,128}$/.test(idempotencyKey)) {
          throw new HttpError(400, "INVALID_REQUEST", "Idempotency-Key wajib berupa UUID atau token 8-128 karakter.");
        }

        const form = await request.formData().catch(() => null);
        if (!form) throw new HttpError(400, "INVALID_REQUEST", "Request harus multipart/form-data.");
        const file = form.get("media");
        const settings = parseSettings(form.get("settings"));
        const clientMedia = parseClientMedia(form.get("client_media"));
        const media = await detectMedia(file, config, clientMedia);

        const usageBefore = await ledger.usageToday();
        if (usageBefore.analyses >= config.maxAnalysesPerDay) {
          throw new HttpError(429, "DAILY_LIMIT_REACHED", "Batas analisis harian sudah tercapai.");
        }
        if (usageBefore.estimated_cost_usd >= config.dailyBudgetUsd) {
          throw new HttpError(429, "DAILY_LIMIT_REACHED", "Batas biaya harian sudah tercapai.");
        }

        const requestId = crypto.randomUUID();
        const idempotencyKeyHash = await sha256Hex(idempotencyKey);
        const reservation = await ledger.reserve({
          request_id: requestId,
          idempotency_key_hash: idempotencyKeyHash,
          media_type: media.mime,
          media_bytes: file.size,
          model: config.model,
          created_at: new Date().toISOString(),
        });
        if (!reservation.created) {
          const existingStatus = reservation.existing?.status || "processing";
          throw new HttpError(
            409,
            existingStatus === "processing" ? "REQUEST_IN_PROGRESS" : "DUPLICATE_REQUEST",
            existingStatus === "processing"
              ? "Request yang sama sedang diproses."
              : "Request yang sama sudah pernah diproses; gunakan Idempotency-Key baru untuk analisis baru.",
          );
        }

        const metaClient = dependencies.metaClient || new MetaModelClient({
          apiKey: env.MODEL_API_KEY,
          model: config.model,
          fetchImpl: dependencies.fetchImpl || fetch,
        });

        let fileId = null;
        let mediaDeleted = false;
        try {
          fileId = await metaClient.upload(file, `reference.${media.extension}`);
          const result = await metaClient.analyze({ fileId, mediaKind: media.kind, settings });
          const estimatedCostUsd = estimateCost(result.input_tokens, result.output_tokens);
          await ledger.complete(idempotencyKeyHash, {
            input_tokens: result.input_tokens,
            output_tokens: result.output_tokens,
            estimated_cost_usd: estimatedCostUsd,
            completed_at: new Date().toISOString(),
          });
          mediaDeleted = await metaClient.deleteFile(fileId).catch(() => false);
          return jsonResponse(request, config, 200, {
            request_id: requestId,
            analysis: result.analysis,
            usage: {
              model: config.model,
              input_tokens: result.input_tokens,
              output_tokens: result.output_tokens,
              estimated_cost_usd: estimatedCostUsd,
            },
            media_deleted: mediaDeleted,
          });
        } catch (error) {
          await ledger.fail(
            idempotencyKeyHash,
            error instanceof HttpError || error instanceof UpstreamError ? error.code : "INTERNAL_ERROR",
          ).catch(() => {});
          throw error;
        } finally {
          if (fileId && !mediaDeleted) {
            // The success path deletes before responding. This finally block is a
            // second attempt for failures after upload; duplicate deletes are harmless.
            await metaClient.deleteFile(fileId).catch(() => false);
          }
        }
      }

      throw new HttpError(404, "NOT_FOUND", "Endpoint tidak ditemukan.");
    } catch (error) {
      return errorResponse(request, config, error);
    }
  };
}

const handler = createHandler();

export default {
  fetch(request, env) {
    return handler(request, env);
  },
};
