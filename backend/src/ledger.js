function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export class MemoryLedger {
  constructor() {
    this.requests = new Map();
    this.loginFailures = new Map();
  }

  async reserve(record) {
    if (this.requests.has(record.idempotency_key_hash)) {
      return { created: false, existing: this.requests.get(record.idempotency_key_hash) };
    }
    const stored = { ...record, status: "processing" };
    this.requests.set(record.idempotency_key_hash, stored);
    return { created: true, existing: stored };
  }

  async complete(idempotencyKeyHash, patch) {
    const existing = this.requests.get(idempotencyKeyHash);
    if (existing) Object.assign(existing, patch, { status: "completed" });
  }

  async fail(idempotencyKeyHash, errorCode) {
    const existing = this.requests.get(idempotencyKeyHash);
    if (existing) Object.assign(existing, { status: "failed", error_code: errorCode });
  }

  async usageToday() {
    const today = dayKey();
    let analyses = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let estimatedCostUsd = 0;
    for (const record of this.requests.values()) {
      if (!record.created_at.startsWith(today)) continue;
      if (record.status === "processing" || record.status === "completed") analyses += 1;
      inputTokens += record.input_tokens || 0;
      outputTokens += record.output_tokens || 0;
      estimatedCostUsd += record.estimated_cost_usd || 0;
    }
    return { date: today, analyses, input_tokens: inputTokens, output_tokens: outputTokens, estimated_cost_usd: estimatedCostUsd };
  }

  async recordLoginFailure(ip, nowMs) {
    const key = ip || "unknown";
    const recent = (this.loginFailures.get(key) || []).filter((time) => nowMs - time < 15 * 60 * 1000);
    recent.push(nowMs);
    this.loginFailures.set(key, recent);
    return recent.length;
  }

  async loginFailureCount(ip, nowMs) {
    const key = ip || "unknown";
    return (this.loginFailures.get(key) || []).filter((time) => nowMs - time < 15 * 60 * 1000).length;
  }

  async clearLoginFailures(ip) {
    this.loginFailures.delete(ip || "unknown");
  }
}

export class D1Ledger {
  constructor(db) {
    this.db = db;
  }

  async reserve(record) {
    const result = await this.db.prepare(`
      INSERT OR IGNORE INTO analysis_requests (
        request_id, idempotency_key_hash, status, media_type, media_bytes,
        model, created_at
      ) VALUES (?, ?, 'processing', ?, ?, ?, ?)
    `).bind(
      record.request_id,
      record.idempotency_key_hash,
      record.media_type,
      record.media_bytes,
      record.model,
      record.created_at,
    ).run();

    if ((result.meta?.changes || 0) === 1) return { created: true, existing: record };
    const existing = await this.db.prepare(
      "SELECT * FROM analysis_requests WHERE idempotency_key_hash = ?",
    ).bind(record.idempotency_key_hash).first();
    return { created: false, existing };
  }

  async complete(idempotencyKeyHash, patch) {
    await this.db.prepare(`
      UPDATE analysis_requests
      SET status = 'completed', input_tokens = ?, output_tokens = ?,
          estimated_cost_usd = ?, completed_at = ?
      WHERE idempotency_key_hash = ?
    `).bind(
      patch.input_tokens,
      patch.output_tokens,
      patch.estimated_cost_usd,
      patch.completed_at,
      idempotencyKeyHash,
    ).run();
  }

  async fail(idempotencyKeyHash, errorCode) {
    await this.db.prepare(`
      UPDATE analysis_requests
      SET status = 'failed', error_code = ?, completed_at = ?
      WHERE idempotency_key_hash = ?
    `).bind(errorCode, new Date().toISOString(), idempotencyKeyHash).run();
  }

  async usageToday() {
    const today = dayKey();
    const row = await this.db.prepare(`
      SELECT
        SUM(CASE WHEN status IN ('processing', 'completed') THEN 1 ELSE 0 END) AS analyses,
        COALESCE(SUM(input_tokens), 0) AS input_tokens,
        COALESCE(SUM(output_tokens), 0) AS output_tokens,
        COALESCE(SUM(estimated_cost_usd), 0) AS estimated_cost_usd
      FROM analysis_requests
      WHERE substr(created_at, 1, 10) = ?
    `).bind(today).first();
    return {
      date: today,
      analyses: Number(row?.analyses || 0),
      input_tokens: Number(row?.input_tokens || 0),
      output_tokens: Number(row?.output_tokens || 0),
      estimated_cost_usd: Number(row?.estimated_cost_usd || 0),
    };
  }

  async recordLoginFailure(ip, nowMs) {
    await this.db.prepare(
      "INSERT INTO login_failures (ip_hash, created_at_ms) VALUES (?, ?)",
    ).bind(ip || "unknown", nowMs).run();
    return this.loginFailureCount(ip, nowMs);
  }

  async loginFailureCount(ip, nowMs) {
    const row = await this.db.prepare(`
      SELECT COUNT(*) AS count FROM login_failures
      WHERE ip_hash = ? AND created_at_ms >= ?
    `).bind(ip || "unknown", nowMs - 15 * 60 * 1000).first();
    return Number(row?.count || 0);
  }

  async clearLoginFailures(ip) {
    await this.db.prepare("DELETE FROM login_failures WHERE ip_hash = ?")
      .bind(ip || "unknown").run();
  }
}
