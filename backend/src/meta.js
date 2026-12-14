import { ANALYSIS_SCHEMA, validateAnalysis } from "./schema.js";

export class UpstreamError extends Error {
  constructor(message, status = 502, code = "MODEL_API_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function extractOutputText(payload) {
  if (typeof payload?.output_text === "string") return payload.output_text;
  const parts = [];
  for (const item of payload?.output || []) {
    for (const content of item?.content || []) {
      if (typeof content?.text === "string") parts.push(content.text);
    }
  }
  return parts.join("");
}

export function buildAnalysisInstruction(settings, mediaKind) {
  const preserve = settings.preserve.length
    ? settings.preserve.join(", ")
    : "original concept, composition, action, timing, expression, background, camera work, lighting, and atmosphere";
  const face = settings.face_replacement.enabled
    ? `Face replacement is ACTIVE. Replace only the face of ${settings.face_replacement.subject} using the identity reference ${settings.face_replacement.reference}. Keep that identity consistent in every frame. Do not change the original concept, action, wardrobe, hairstyle unless explicitly requested, background, composition, or camera work. Additional face instruction: ${settings.face_replacement.instruction || "none"}.`
    : "Face replacement is not active.";

  return `Analyze the attached reference ${mediaKind} for recreation in ${settings.target}, aspect ratio ${settings.aspect_ratio}, target duration ${settings.duration_seconds} seconds.

Goal: preserve the original concept exactly; do not invent a new concept.
Must preserve: ${preserve}.
${face}

Describe specifically:
1. Main subject, appearance, wardrobe, expression, and emotion.
2. Real body action and movement from beginning to end.
3. Location, background, props, lighting, color, and atmosphere.
4. Shot type, camera angle, and camera movement.
5. Dialogue/audio only if clearly audible. If unclear, write "tidak terdeteksi"; never invent dialogue.
6. A timeline matching action and camera changes.
7. A negative prompt that prevents damaged faces, hands, identity drift, and unnatural movement.

Return only data matching the supplied JSON schema. Keep project.title as ${JSON.stringify(settings.title)}, project.target as ${JSON.stringify(settings.target)}, project.aspect_ratio as ${JSON.stringify(settings.aspect_ratio)}, and project.duration_seconds as ${settings.duration_seconds}.`;
}

export class MetaModelClient {
  constructor({ apiKey, model, fetchImpl = fetch, baseUrl = "https://api.meta.ai/v1", timeoutMs = 120000 }) {
    this.apiKey = apiKey;
    this.model = model;
    this.fetchImpl = fetchImpl;
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.timeoutMs = timeoutMs;
  }

  headers(json = false) {
    const headers = { Authorization: `Bearer ${this.apiKey}` };
    if (json) headers["Content-Type"] = "application/json";
    return headers;
  }

  async request(path, init) {
    let response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error?.name === "TimeoutError" || error?.name === "AbortError") {
        throw new UpstreamError("Meta Model API timeout.", 504, "MODEL_API_TIMEOUT");
      }
      throw new UpstreamError("Tidak dapat menghubungi Meta Model API.", 502, "MODEL_API_ERROR");
    }
    return response;
  }

  async upload(file, filename) {
    const form = new FormData();
    form.append("purpose", "user_data");
    form.append("expires_after[anchor]", "created_at");
    form.append("expires_after[seconds]", "3600");
    form.append("file", file, filename);

    const response = await this.request("/files", {
      method: "POST",
      headers: this.headers(),
      body: form,
    });
    if (!response.ok) {
      throw new UpstreamError("Upload media ke Meta Model API gagal.", 502, "MODEL_API_ERROR");
    }
    const payload = await response.json().catch(() => null);
    if (!payload?.id) throw new UpstreamError("Respons upload Meta tidak valid.", 502, "MODEL_API_ERROR");
    return payload.id;
  }

  async analyze({ fileId, mediaKind, settings }) {
    const mediaBlock = mediaKind === "video"
      ? { type: "input_video", file_id: fileId }
      : { type: "input_image", file_id: fileId };

    const response = await this.request("/responses", {
      method: "POST",
      headers: this.headers(true),
      body: JSON.stringify({
        model: this.model,
        input: [
          {
            type: "message",
            role: "user",
            content: [
              { type: "input_text", text: buildAnalysisInstruction(settings, mediaKind) },
              mediaBlock,
            ],
          },
        ],
        reasoning: { effort: "medium" },
        max_output_tokens: 4000,
        text: {
          format: {
            type: "json_schema",
            name: "muse_scene_analysis",
            strict: true,
            schema: ANALYSIS_SCHEMA,
          },
        },
      }),
    });

    if (!response.ok) {
      const code = response.status === 429 ? "MODEL_API_RATE_LIMIT" : "MODEL_API_ERROR";
      throw new UpstreamError("Analisis Meta Model API gagal.", response.status === 429 ? 429 : 502, code);
    }

    const payload = await response.json().catch(() => null);
    const outputText = extractOutputText(payload);
    let analysis;
    try {
      analysis = JSON.parse(outputText);
    } catch {
      throw new UpstreamError("Hasil analisis bukan JSON valid.", 502, "INVALID_MODEL_OUTPUT");
    }
    if (!validateAnalysis(analysis)) {
      throw new UpstreamError("Hasil analisis tidak sesuai skema.", 502, "INVALID_MODEL_OUTPUT");
    }

    const inputTokens = Number(payload?.usage?.input_tokens || 0);
    const outputTokens = Number(payload?.usage?.output_tokens || 0);
    return { analysis, input_tokens: inputTokens, output_tokens: outputTokens };
  }

  async deleteFile(fileId) {
    const response = await this.request(`/files/${encodeURIComponent(fileId)}`, {
      method: "DELETE",
      headers: this.headers(),
    });
    return response.ok;
  }
}
