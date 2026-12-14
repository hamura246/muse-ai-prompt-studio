import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { createHandler } from "../src/index.js";
import { MemoryLedger } from "../src/ledger.js";
import { MetaModelClient } from "../src/meta.js";

const ORIGIN = "https://example.github.io";
const PASSPHRASE = "passphrase-panjang-untuk-test-saja";
const env = {
  ALLOWED_ORIGIN: ORIGIN,
  APP_PASSPHRASE_HASH: createHash("sha256").update(PASSPHRASE).digest("hex"),
  SESSION_SIGNING_KEY: "signing-key-test-saja",
  MODEL_API_KEY: "test-key-not-real",
  DAILY_BUDGET_USD: "1",
  MAX_ANALYSES_PER_DAY: "20",
};

const ANALYSIS = {
  project: {
    title: "Tes",
    target: "CapCut AI",
    aspect_ratio: "9:16",
    duration_seconds: 8,
  },
  scene_analysis: {
    subject: "Seorang perempuan",
    action: "Berbalik dan tersenyum",
    setting: "Kantor modern",
    camera_shot: "Medium close-up",
    camera_movement: "Slow push-in",
    lighting: "Soft window light",
    mood: "Tegang lalu lega",
    dialogue: "tidak terdeteksi",
    timeline: [{ time: "0-2s", event: "Berbalik" }],
  },
  face_replacement: {
    enabled: true,
    reference: "@image",
    subject: "main character",
    instruction: "Pertahankan identitas @image secara konsisten.",
  },
  negative_prompt: "identity drift, deformed hands",
};

function mp4File(name = "reference.mp4", type = "video/mp4") {
  const bytes = new Uint8Array(64);
  bytes.set([0, 0, 0, 24], 0);
  bytes.set(new TextEncoder().encode("ftypisom"), 4);
  return new File([bytes], name, { type });
}

async function login(handler) {
  const response = await handler(new Request("https://api.example/v1/auth/login", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ passphrase: PASSPHRASE }),
  }), env);
  assert.equal(response.status, 200);
  return (await response.json()).access_token;
}

function analyzeRequest(token, file, idempotencyKey = crypto.randomUUID()) {
  const form = new FormData();
  form.append("media", file);
  form.append("settings", JSON.stringify({
    title: "Tes",
    target: "CapCut AI",
    aspect_ratio: "9:16",
    duration_seconds: 8,
    preserve: ["original concept", "camera movement"],
    face_replacement: {
      enabled: true,
      reference: "@image",
      subject: "main character",
      instruction: "Jangan ubah konsep asli.",
    },
  }));
  form.append("client_media", JSON.stringify({ duration_seconds: 8 }));
  return new Request("https://api.example/v1/analyze", {
    method: "POST",
    headers: {
      Origin: ORIGIN,
      Authorization: `Bearer ${token}`,
      "Idempotency-Key": idempotencyKey,
    },
    body: form,
  });
}

test("health dan login passphrase", async () => {
  const handler = createHandler({ ledger: new MemoryLedger() });
  const health = await handler(new Request("https://api.example/health"), env);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);

  const token = await login(handler);
  assert.match(token, /^[^.]+\.[^.]+$/);
});

test("origin asing ditolak", async () => {
  const handler = createHandler({ ledger: new MemoryLedger() });
  const response = await handler(new Request("https://api.example/v1/auth/login", {
    method: "POST",
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ passphrase: PASSPHRASE }),
  }), env);
  assert.equal(response.status, 403);
});

test("analisis MP4 memakai Meta mock, mencatat biaya, dan menghapus file", async () => {
  const calls = [];
  const metaClient = {
    async upload(file, filename) {
      calls.push(["upload", filename, file.type]);
      return "file-test";
    },
    async analyze(input) {
      calls.push(["analyze", input.mediaKind, input.settings.face_replacement.reference]);
      return { analysis: ANALYSIS, input_tokens: 10000, output_tokens: 1000 };
    },
    async deleteFile(fileId) {
      calls.push(["delete", fileId]);
      return true;
    },
  };
  const handler = createHandler({ ledger: new MemoryLedger(), metaClient });
  const token = await login(handler);
  const response = await handler(analyzeRequest(token, mp4File()), env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.analysis.face_replacement.reference, "@image");
  assert.equal(payload.media_deleted, true);
  assert.equal(payload.usage.estimated_cost_usd, 0.01675);
  assert.deepEqual(calls, [
    ["upload", "reference.mp4", "video/mp4"],
    ["analyze", "video", "@image"],
    ["delete", "file-test"],
  ]);
});

test("MOV ditolak sebelum upload ke Meta", async () => {
  let uploaded = false;
  const handler = createHandler({
    ledger: new MemoryLedger(),
    metaClient: {
      async upload() { uploaded = true; },
      async analyze() {},
      async deleteFile() { return true; },
    },
  });
  const token = await login(handler);
  const mov = new File([new Uint8Array([0, 0, 0, 20, 109, 100, 97, 116])], "iphone.mov", { type: "video/quicktime" });
  const response = await handler(analyzeRequest(token, mov), env);
  assert.equal(response.status, 415);
  assert.equal(uploaded, false);
});

test("idempotency key yang sama tidak memanggil Meta dua kali", async () => {
  let analyzeCalls = 0;
  const handler = createHandler({
    ledger: new MemoryLedger(),
    metaClient: {
      async upload() { return "file-test"; },
      async analyze() {
        analyzeCalls += 1;
        return { analysis: ANALYSIS, input_tokens: 1, output_tokens: 1 };
      },
      async deleteFile() { return true; },
    },
  });
  const token = await login(handler);
  const key = crypto.randomUUID();
  assert.equal((await handler(analyzeRequest(token, mp4File(), key), env)).status, 200);
  assert.equal((await handler(analyzeRequest(token, mp4File(), key), env)).status, 409);
  assert.equal(analyzeCalls, 1);
});

test("batas budget harian menghentikan analisis berikutnya", async () => {
  const ledger = new MemoryLedger();
  await ledger.reserve({
    request_id: "existing",
    idempotency_key_hash: "existing-hash",
    media_type: "video/mp4",
    media_bytes: 10,
    model: "muse-spark-1.3",
    created_at: new Date().toISOString(),
  });
  await ledger.complete("existing-hash", {
    input_tokens: 1,
    output_tokens: 1,
    estimated_cost_usd: 1,
    completed_at: new Date().toISOString(),
  });
  const handler = createHandler({
    ledger,
    metaClient: {
      async upload() { throw new Error("tidak boleh dipanggil"); },
      async analyze() {},
      async deleteFile() { return true; },
    },
  });
  const token = await login(handler);
  const response = await handler(analyzeRequest(token, mp4File()), env);
  assert.equal(response.status, 429);
});

test("Meta client membentuk upload expires_after dan Responses JSON schema", async () => {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith("/files") && init.method === "POST") {
      assert.equal(init.headers.Authorization, "Bearer test-key-not-real");
      assert.equal(init.body.get("purpose"), "user_data");
      assert.equal(init.body.get("expires_after[anchor]"), "created_at");
      assert.equal(init.body.get("expires_after[seconds]"), "3600");
      return Response.json({ id: "file-123" });
    }
    if (url.endsWith("/responses")) {
      const body = JSON.parse(init.body);
      assert.equal(body.model, "muse-spark-1.3");
      assert.equal(body.input[0].content[1].type, "input_video");
      assert.equal(body.input[0].content[1].file_id, "file-123");
      assert.equal(body.text.format.type, "json_schema");
      assert.equal(body.text.format.strict, true);
      assert.match(body.input[0].content[0].text, /@image/);
      return Response.json({
        output_text: JSON.stringify(ANALYSIS),
        usage: { input_tokens: 123, output_tokens: 45 },
      });
    }
    if (init.method === "DELETE") return Response.json({ deleted: true });
    throw new Error(`Unexpected ${init.method} ${url}`);
  };

  const client = new MetaModelClient({
    apiKey: "test-key-not-real",
    model: "muse-spark-1.3",
    fetchImpl,
  });
  const fileId = await client.upload(mp4File(), "reference.mp4");
  const result = await client.analyze({
    fileId,
    mediaKind: "video",
    settings: {
      title: "Tes",
      target: "CapCut AI",
      aspect_ratio: "9:16",
      duration_seconds: 8,
      preserve: ["original concept"],
      face_replacement: {
        enabled: true,
        reference: "@image",
        subject: "main character",
        instruction: "",
      },
    },
  });
  assert.equal(result.input_tokens, 123);
  assert.equal(await client.deleteFile(fileId), true);
  assert.equal(requests.length, 3);
});
