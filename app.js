"use strict";

/* MUSE AI PROMPT STUDIO — frontend GitHub Pages.
   Copy/Paste adalah fallback. Analisis otomatis hanya menghubungi backend
   pribadi yang URL-nya diisi pengguna; Meta API key tidak pernah ada di sini. */

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "museAiPromptStudio.projects.v1";
const DRAFT_KEY = "museAiPromptStudio.draft.v1";
const BACKEND_URL_KEY = "museAiPromptStudio.backendUrl.v1";
const BACKEND_TOKEN_KEY = "museAiPromptStudio.backendToken.v1";

const els = {
  projectTitle: $("projectTitle"), targetPlatform: $("targetPlatform"),
  aspectRatio: $("aspectRatio"), durationSec: $("durationSec"),
  promptLanguage: $("promptLanguage"), stylePreset: $("stylePreset"),
  fileInput: $("fileInput"), dropzone: $("dropzone"), previewWrap: $("previewWrap"),
  imagePreview: $("imagePreview"), videoPreview: $("videoPreview"), mediaMeta: $("mediaMeta"),
  captureFrameBtn: $("captureFrameBtn"), removeMediaBtn: $("removeMediaBtn"),
  frameWrap: $("frameWrap"), framePreview: $("framePreview"), frameCaption: $("frameCaption"),
  downloadFrameLink: $("downloadFrameLink"),
  faceReplace: $("faceReplace"), faceRefLabel: $("faceRefLabel"),
  faceSubject: $("faceSubject"), faceInstruction: $("faceInstruction"),
  backendUrl: $("backendUrl"), backendPassphrase: $("backendPassphrase"),
  backendLoginBtn: $("backendLoginBtn"), backendLogoutBtn: $("backendLogoutBtn"),
  backendUsageBtn: $("backendUsageBtn"), backendAnalyzeBtn: $("backendAnalyzeBtn"),
  backendStatus: $("backendStatus"), backendUsage: $("backendUsage"), backendBadge: $("backendBadge"),
  analysisPrompt: $("analysisPrompt"), importJson: $("importJson"), importStatus: $("importStatus"),
  subject: $("subject"), setting: $("setting"), cameraShot: $("cameraShot"),
  cameraMovement: $("cameraMovement"), lighting: $("lighting"), mood: $("mood"),
  action: $("action"), dialogue: $("dialogue"), timeline: $("timeline"),
  negativePrompt: $("negativePrompt"), finalPrompt: $("finalPrompt"),
  jsonOutput: $("jsonOutput"), resultStatus: $("resultStatus"),
  projectList: $("projectList"), toast: $("toast")
};

let media = null;       // metadata saja; file asli tidak disimpan ke localStorage
let selectedFile = null; // hanya di memori tab untuk analisis otomatis
let objectUrl = null;
let backendBusy = false;
let lastAnalysisSource = "copy_paste";
let toastTimer = null;

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2600);
}

function value(el) { return (el.value || "").trim(); }
function numberValue(el, fallback) {
  const n = Number(el.value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
function preserveList() {
  return [...document.querySelectorAll("#preserveChecks input:checked")].map((i) => i.value);
}
function slugify(text) {
  return (text || "muse-prompt").toLowerCase().normalize("NFKD")
    .replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "muse-prompt";
}
function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "-";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}
function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "-";
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

async function copyText(text, successMessage) {
  if (!text.trim()) { toast("Belum ada teks untuk disalin."); return false; }
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
  toast(successMessage);
  return true;
}

function downloadText(filename, text, type) {
  if (!text.trim()) { toast("Generate hasil terlebih dahulu."); return; }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Upload & preview (lokal di browser) ---------- */
function clearMedia() {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = null; media = null; selectedFile = null;
  els.fileInput.value = "";
  els.previewWrap.hidden = true;
  els.imagePreview.hidden = true; els.videoPreview.hidden = true;
  els.imagePreview.removeAttribute("src"); els.videoPreview.removeAttribute("src");
  els.captureFrameBtn.hidden = true; els.frameWrap.hidden = true;
  els.mediaMeta.textContent = "";
  saveDraft();
}

function handleFile(file) {
  if (!file) return;
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");
  if (!isVideo && !isImage) { toast("Pilih file video atau gambar."); return; }

  clearMedia();
  selectedFile = file;
  objectUrl = URL.createObjectURL(file);
  media = {
    type: isVideo ? "video" : "image", file_name: file.name,
    mime_type: file.type || null, size_bytes: file.size,
    width: null, height: null, duration_seconds: null
  };
  els.previewWrap.hidden = false;

  const renderMeta = () => {
    const dims = media.width ? `${media.width}×${media.height}px` : "dimensi belum terbaca";
    const dur = media.duration_seconds ? ` • durasi ${formatTime(media.duration_seconds)}` : "";
    els.mediaMeta.textContent =
      `${media.type === "video" ? "Video" : "Gambar"}: ${media.file_name} • ${formatBytes(media.size_bytes)} • ${dims}${dur}. Preview lokal; file hanya dikirim bila Anda menekan Analisis otomatis.`;
    saveDraft();
  };

  if (isImage) {
    els.imagePreview.src = objectUrl; els.imagePreview.hidden = false;
    els.imagePreview.onload = () => {
      media.width = els.imagePreview.naturalWidth;
      media.height = els.imagePreview.naturalHeight; renderMeta();
    };
  } else {
    els.videoPreview.src = objectUrl; els.videoPreview.hidden = false;
    els.captureFrameBtn.hidden = false;
    els.videoPreview.onloadedmetadata = () => {
      media.width = els.videoPreview.videoWidth;
      media.height = els.videoPreview.videoHeight;
      media.duration_seconds = Number(els.videoPreview.duration.toFixed(2));
      if (!els.durationSec.dataset.touched) {
        els.durationSec.value = Math.max(1, Math.round(media.duration_seconds));
      }
      renderMeta();
    };
  }
  renderMeta();
  toast("Referensi siap dipreview.");
}

els.fileInput.addEventListener("change", () => handleFile(els.fileInput.files[0]));
els.removeMediaBtn.addEventListener("click", clearMedia);
["dragenter", "dragover"].forEach((name) => els.dropzone.addEventListener(name, (e) => {
  e.preventDefault(); els.dropzone.classList.add("dragging");
}));
["dragleave", "drop"].forEach((name) => els.dropzone.addEventListener(name, (e) => {
  e.preventDefault(); els.dropzone.classList.remove("dragging");
}));
els.dropzone.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));

els.captureFrameBtn.addEventListener("click", () => {
  const video = els.videoPreview;
  if (!video.videoWidth) { toast("Video belum siap."); return; }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
  els.framePreview.src = dataUrl;
  els.downloadFrameLink.href = dataUrl;
  els.frameCaption.textContent = `Frame pada ${formatTime(video.currentTime)} • ${canvas.width}×${canvas.height}px`;
  els.frameWrap.hidden = false;
  toast("Frame berhasil diambil.");
});

/* ---------- Prompt analisis untuk Muse (Copy/Paste) ---------- */
function buildAnalysisPrompt() {
  const face = els.faceReplace.checked
    ? `Penggantian wajah AKTIF: wajah ${value(els.faceSubject) || "main character"} harus diganti memakai referensi ${value(els.faceRefLabel) || "@image"}.`
    : "Penggantian wajah tidak aktif.";
  const preserve = preserveList().join(", ") || "original concept";

  return `Analisis video/gambar referensi yang saya lampirkan untuk dibuat ulang di ${value(els.targetPlatform)} dengan rasio ${value(els.aspectRatio)} dan durasi target ${numberValue(els.durationSec, 8)} detik.

Tujuan: mempertahankan konsep asli video, bukan membuat konsep baru.
Wajib dipertahankan: ${preserve}.
${face}
${value(els.faceInstruction) ? `Instruksi wajah tambahan: ${value(els.faceInstruction)}` : ""}

Perhatikan secara spesifik:
1. Subjek utama, penampilan, busana, ekspresi, dan emosi.
2. Aksi dan gerakan tubuh nyata dari awal sampai akhir.
3. Lokasi, latar, properti, pencahayaan, warna, dan suasana.
4. Jenis shot, sudut kamera, dan gerakan kamera.
5. Dialog/audio bila terdengar; tulis "tidak terdeteksi" bila tidak jelas, jangan mengarang.
6. Timeline per detik sesuai perubahan aksi/kamera.
7. Hal yang harus dihindari agar wajah, tangan, dan gerakan tidak rusak.

Balas HANYA dengan JSON valid, tanpa markdown, tanpa penjelasan, persis memakai struktur ini:
{
  "project": {
    "title": "",
    "target": "${value(els.targetPlatform)}",
    "aspect_ratio": "${value(els.aspectRatio)}",
    "duration_seconds": ${numberValue(els.durationSec, 8)}
  },
  "scene_analysis": {
    "subject": "",
    "action": "",
    "setting": "",
    "camera_shot": "",
    "camera_movement": "",
    "lighting": "",
    "mood": "",
    "dialogue": "",
    "timeline": [
      {"time": "0-2s", "event": ""}
    ]
  },
  "face_replacement": {
    "enabled": ${els.faceReplace.checked},
    "reference": "${value(els.faceRefLabel) || "@image"}",
    "subject": "${value(els.faceSubject) || "main character"}",
    "instruction": ""
  },
  "negative_prompt": ""
}`;
}

$("makeAnalysisBtn").addEventListener("click", () => {
  els.analysisPrompt.value = buildAnalysisPrompt();
  toast("Prompt analisis dibuat. Salin lalu tempel ke Muse bersama referensinya.");
});
$("copyAnalysisBtn").addEventListener("click", async () => {
  if (!els.analysisPrompt.value.trim()) els.analysisPrompt.value = buildAnalysisPrompt();
  await copyText(els.analysisPrompt.value, "Prompt Muse tersalin.");
});

/* ---------- Impor JSON hasil Muse ---------- */
function parseImportedJson(raw) {
  const cleaned = raw.trim()
    .replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("JSON tidak ditemukan.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function setIfPresent(el, val) {
  if (val !== undefined && val !== null && String(val).trim() !== "") el.value = String(val);
}

function applyImported(data) {
  const project = data.project || {};
  const scene = data.scene_analysis || data.scene || data.analysis || {};
  const face = data.face_replacement || {};

  setIfPresent(els.projectTitle, project.title);
  setIfPresent(els.aspectRatio, project.aspect_ratio);
  setIfPresent(els.durationSec, project.duration_seconds);
  setIfPresent(els.subject, scene.subject);
  setIfPresent(els.action, scene.action);
  setIfPresent(els.setting, scene.setting || scene.location || scene.background);
  setIfPresent(els.cameraShot, scene.camera_shot || scene.shot);
  setIfPresent(els.cameraMovement, scene.camera_movement);
  setIfPresent(els.lighting, scene.lighting);
  setIfPresent(els.mood, scene.mood || scene.emotion);
  setIfPresent(els.dialogue, scene.dialogue || scene.audio);
  setIfPresent(els.negativePrompt, data.negative_prompt || scene.negative_prompt);

  if (Array.isArray(scene.timeline)) {
    els.timeline.value = scene.timeline.map((item) => {
      if (typeof item === "string") return item;
      return `${item.time || item.range || ""}: ${item.event || item.action || item.description || ""}`.trim();
    }).filter(Boolean).join("\n");
  } else if (typeof scene.timeline === "string") {
    els.timeline.value = scene.timeline;
  }

  if (typeof face.enabled === "boolean") els.faceReplace.checked = face.enabled;
  setIfPresent(els.faceRefLabel, face.reference);
  setIfPresent(els.faceSubject, face.subject);
  setIfPresent(els.faceInstruction, face.instruction);
  saveDraft();
}

$("importJsonBtn").addEventListener("click", () => {
  try {
    const data = parseImportedJson(els.importJson.value);
    applyImported(data);
    lastAnalysisSource = "copy_paste";
    els.importStatus.textContent = "JSON berhasil diimpor. Periksa formulir adegan, lalu tekan Generate prompt + JSON.";
    els.importStatus.classList.remove("error");
    toast("JSON Muse berhasil diimpor.");
  } catch (error) {
    els.importStatus.textContent = `JSON belum valid: ${error.message} Minta Muse membalas JSON saja, lalu tempel ulang.`;
    els.importStatus.classList.add("error");
  }
});
$("clearImportBtn").addEventListener("click", () => {
  els.importJson.value = ""; els.importStatus.textContent = "";
});

/* ---------- Backend pribadi (Cloudflare Worker mock/online) ---------- */
function backendBaseUrl() {
  const raw = value(els.backendUrl).replace(/\/+$/, "");
  if (!raw) throw new Error("Isi URL backend terlebih dahulu.");
  let url;
  try { url = new URL(raw); } catch (_) { throw new Error("URL backend tidak valid."); }
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) {
    throw new Error("URL backend harus memakai HTTPS.");
  }
  return url.toString().replace(/\/+$/, "");
}

function backendToken() {
  try { return sessionStorage.getItem(BACKEND_TOKEN_KEY) || ""; } catch (_) { return ""; }
}

function setBackendStatus(message, isError = false) {
  els.backendStatus.textContent = message;
  els.backendStatus.classList.toggle("error", isError);
}

function renderBackendState() {
  const loggedIn = Boolean(backendToken());
  els.backendBadge.textContent = loggedIn ? "Login aktif" : "Belum login";
  els.backendBadge.classList.toggle("connected", loggedIn);
  els.backendLoginBtn.hidden = loggedIn;
  els.backendLogoutBtn.hidden = !loggedIn;
  els.backendUsageBtn.hidden = !loggedIn;
  els.backendPassphrase.disabled = loggedIn || backendBusy;
  els.backendUrl.disabled = backendBusy;
  els.backendLoginBtn.disabled = backendBusy;
  els.backendLogoutBtn.disabled = backendBusy;
  els.backendUsageBtn.disabled = backendBusy;
  els.backendAnalyzeBtn.disabled = backendBusy || !loggedIn;
  els.backendAnalyzeBtn.textContent = backendBusy ? "Menganalisis…" : "Analisis otomatis";
}

function setBackendBusy(busy) {
  backendBusy = busy;
  renderBackendState();
}

async function backendFetch(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 30000);
  let response;
  try {
    response = await fetch(`${backendBaseUrl()}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        ...(options.headers || {}),
        ...(backendToken() ? { Authorization: `Bearer ${backendToken()}` } : {})
      }
    });
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Backend timeout. Periksa koneksi lalu coba lagi.");
    throw new Error("Backend tidak dapat dihubungi. Periksa URL, status Worker, dan CORS origin GitHub Pages.");
  } finally {
    clearTimeout(timeout);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== "/v1/auth/login") {
      try { sessionStorage.removeItem(BACKEND_TOKEN_KEY); } catch (_) {}
      renderBackendState();
    }
    throw new Error(payload?.error?.message || `Backend mengembalikan HTTP ${response.status}.`);
  }
  return payload;
}

function renderUsage(usage) {
  if (!usage) { els.backendUsage.textContent = ""; return; }
  const cost = Number(usage.estimated_cost_usd || 0).toFixed(4);
  const remainingCost = Number(usage.remaining_budget_usd || 0).toFixed(4);
  els.backendUsage.textContent =
    `Hari ini: ${usage.analyses || 0} analisis • estimasi US$${cost} • sisa ${usage.remaining_analyses ?? "-"} analisis / US$${remainingCost}.`;
}

async function refreshBackendUsage() {
  const usage = await backendFetch("/v1/usage");
  renderUsage(usage);
  return usage;
}

els.backendLoginBtn.addEventListener("click", async () => {
  const passphrase = els.backendPassphrase.value;
  if (!passphrase) { setBackendStatus("Masukkan passphrase pemilik.", true); return; }
  setBackendBusy(true);
  setBackendStatus("Login ke backend…");
  try {
    const baseUrl = backendBaseUrl();
    localStorage.setItem(BACKEND_URL_KEY, baseUrl);
    const payload = await backendFetch("/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passphrase })
    });
    if (!payload?.access_token) throw new Error("Backend tidak mengembalikan token sesi.");
    sessionStorage.setItem(BACKEND_TOKEN_KEY, payload.access_token);
    els.backendPassphrase.value = "";
    renderBackendState();
    await refreshBackendUsage();
    setBackendStatus("Login backend berhasil. Pilih MP4/gambar lalu tekan Analisis otomatis.");
    toast("Backend terhubung.");
  } catch (error) {
    setBackendStatus(error.message, true);
  } finally {
    setBackendBusy(false);
  }
});

els.backendLogoutBtn.addEventListener("click", () => {
  try { sessionStorage.removeItem(BACKEND_TOKEN_KEY); } catch (_) {}
  els.backendPassphrase.value = "";
  renderUsage(null);
  renderBackendState();
  setBackendStatus("Logout. Copy/Paste tetap dapat digunakan.");
});

els.backendUsageBtn.addEventListener("click", async () => {
  setBackendBusy(true);
  try {
    await refreshBackendUsage();
    setBackendStatus("Pemakaian backend diperbarui.");
  } catch (error) {
    setBackendStatus(error.message, true);
  } finally {
    setBackendBusy(false);
  }
});

function validateAutomaticMedia() {
  if (!selectedFile || !media) {
    throw new Error("Pilih ulang file referensi. File dari draft lama tidak tersimpan di browser.");
  }
  if (media.type === "video") {
    if (selectedFile.type !== "video/mp4" && !selectedFile.name.toLowerCase().endsWith(".mp4")) {
      throw new Error("Analisis otomatis hanya menerima MP4. MOV/HEVC gunakan Copy/Paste atau konversi ke MP4 dulu.");
    }
    if (selectedFile.size > 25 * 1024 * 1024) throw new Error("Video maksimum 25 MB untuk analisis otomatis.");
    if (media.duration_seconds && media.duration_seconds > 30) throw new Error("Video maksimum 30 detik untuk analisis otomatis.");
  } else {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(selectedFile.type)) throw new Error("Gambar otomatis hanya JPEG, PNG, WebP, atau GIF.");
    if (selectedFile.size > 10 * 1024 * 1024) throw new Error("Gambar maksimum 10 MB untuk analisis otomatis.");
  }
}

els.backendAnalyzeBtn.addEventListener("click", async () => {
  try {
    validateAutomaticMedia();
  } catch (error) {
    setBackendStatus(error.message, true);
    return;
  }

  const settings = {
    title: value(els.projectTitle) || "Untitled",
    target: value(els.targetPlatform),
    aspect_ratio: value(els.aspectRatio),
    duration_seconds: numberValue(els.durationSec, 8),
    preserve: preserveList(),
    face_replacement: {
      enabled: els.faceReplace.checked,
      reference: value(els.faceRefLabel) || "@image",
      subject: value(els.faceSubject) || "main character",
      instruction: value(els.faceInstruction)
    }
  };
  const form = new FormData();
  form.append("media", selectedFile);
  form.append("settings", JSON.stringify(settings));
  form.append("client_media", JSON.stringify({
    type: media.type,
    file_name: media.file_name,
    mime_type: media.mime_type,
    size_bytes: media.size_bytes,
    width: media.width,
    height: media.height,
    duration_seconds: media.duration_seconds
  }));

  setBackendBusy(true);
  setBackendStatus("Mengunggah referensi ke backend dan menganalisis. Jangan tutup halaman ini…");
  try {
    const payload = await backendFetch("/v1/analyze", {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: form,
      timeoutMs: 180000
    });
    if (!payload?.analysis) throw new Error("Backend tidak mengembalikan hasil analisis.");
    els.importJson.value = JSON.stringify(payload.analysis, null, 2);
    applyImported(payload.analysis);
    lastAnalysisSource = "backend_meta_model_api";
    const cost = Number(payload.usage?.estimated_cost_usd || 0).toFixed(4);
    const deleted = payload.media_deleted ? "File sementara Meta sudah dihapus." : "Peringatan: penghapusan file Meta belum terkonfirmasi; kedaluwarsa 1 jam tetap aktif.";
    setBackendStatus(`Analisis selesai. Estimasi biaya US$${cost}. ${deleted} Periksa formulir adegan sebelum generate.`);
    els.importStatus.textContent = "JSON analisis otomatis berhasil diimpor ke formulir.";
    els.importStatus.classList.remove("error");
    await refreshBackendUsage().catch(() => {});
    document.querySelector("#sceneHeading").scrollIntoView({ behavior: "smooth", block: "start" });
    toast("Analisis otomatis selesai.");
  } catch (error) {
    setBackendStatus(`${error.message} Anda tetap dapat memakai fallback Copy/Paste.`, true);
  } finally {
    setBackendBusy(false);
  }
});

/* ---------- Generator prompt CapCut AI + JSON ---------- */
function parseTimeline() {
  return value(els.timeline).split("\n").map((line) => line.trim()).filter(Boolean)
    .map((line) => {
      const match = line.match(/^([^:]{1,24}):\s*(.+)$/);
      return match ? { time: match[1].trim(), event: match[2].trim() }
                   : { time: "", event: line };
    });
}

function faceInstructionText(lang) {
  if (!els.faceReplace.checked) return "";
  const ref = value(els.faceRefLabel) || "@image";
  const subject = value(els.faceSubject) || "main character";
  const extra = value(els.faceInstruction);
  const base = lang === "id"
    ? `Ganti wajah ${subject} dengan wajah dari ${ref}. Pertahankan identitas ${ref} secara persis dan konsisten di setiap frame: bentuk wajah, mata, alis, hidung, bibir, rahang, warna kulit, dan usia yang tampak. Wajah harus menyatu alami dengan pencahayaan, sudut kepala, ekspresi, dan gerakan tubuh; jangan mengubah wajah menjadi orang lain, jangan morphing, dan jangan mengubah konsep, aksi, busana, latar, atau kamera dari referensi asli.`
    : `Replace the face of the ${subject} with the face from ${ref}. Preserve the exact identity of ${ref} consistently in every frame: face shape, eyes, eyebrows, nose, lips, jawline, skin tone, and apparent age. Blend the face naturally with the lighting, head angle, expression, and body movement; do not morph into another person, and do not change the original concept, action, wardrobe, background, or camera work.`;
  return extra ? `${base} ${extra}` : base;
}

function buildResult() {
  const lang = value(els.promptLanguage);
  const duration = numberValue(els.durationSec, 8);
  const ratio = value(els.aspectRatio);
  const timeline = parseTimeline();
  const preserve = preserveList();
  const defaultNegative =
    "blurry, low resolution, distorted face, face morphing, identity drift, deformed hands, extra fingers, missing fingers, unnatural body movement, jitter, flicker, warped background, duplicate person, watermark, logo, text overlay, subtitles burned into video";
  const negative = [defaultNegative, value(els.negativePrompt)].filter(Boolean).join(", ");

  const scene = {
    subject: value(els.subject), action: value(els.action), setting: value(els.setting),
    camera_shot: value(els.cameraShot), camera_movement: value(els.cameraMovement),
    lighting: value(els.lighting), mood: value(els.mood), dialogue: value(els.dialogue),
    timeline
  };

  const timelineText = timeline.length
    ? timeline.map((t) => `${t.time ? `${t.time}: ` : ""}${t.event}`).join(" ")
    : scene.action;

  let mainPrompt;
  if (lang === "id") {
    mainPrompt = [
      `Buat video vertikal ${ratio}, durasi ${duration} detik, gaya ${value(els.stylePreset)}, untuk ${value(els.targetPlatform)}.`,
      scene.subject && `Subjek: ${scene.subject}.`,
      scene.setting && `Latar: ${scene.setting}.`,
      timelineText && `Aksi dan urutan adegan: ${timelineText}`,
      scene.camera_shot && `Shot kamera: ${scene.camera_shot}.`,
      scene.camera_movement && `Gerakan kamera: ${scene.camera_movement}.`,
      scene.lighting && `Pencahayaan: ${scene.lighting}.`,
      scene.mood && `Suasana dan emosi: ${scene.mood}.`,
      scene.dialogue && `Dialog/audio: ${scene.dialogue}.`,
      preserve.length && `Pertahankan persis dari referensi asli: ${preserve.join(", ")}. Jangan mengubah konsep asli video.`,
      faceInstructionText(lang),
      "Gerakan harus nyata, halus, dan berkesinambungan; anatomi tangan benar; tekstur kulit realistis; detail wajah tajam; tidak ada perubahan identitas antar-frame.",
      `Hindari: ${negative}.`
    ].filter(Boolean).join("\n\n");
  } else {
    mainPrompt = [
      `Create a vertical ${ratio} video, ${duration} seconds, ${value(els.stylePreset)}, for ${value(els.targetPlatform)}.`,
      scene.subject && `Subject: ${scene.subject}.`,
      scene.setting && `Setting: ${scene.setting}.`,
      timelineText && `Action and scene progression: ${timelineText}`,
      scene.camera_shot && `Camera shot: ${scene.camera_shot}.`,
      scene.camera_movement && `Camera movement: ${scene.camera_movement}.`,
      scene.lighting && `Lighting: ${scene.lighting}.`,
      scene.mood && `Mood and emotion: ${scene.mood}.`,
      scene.dialogue && `Dialogue/audio: ${scene.dialogue}.`,
      preserve.length && `Preserve exactly from the original reference: ${preserve.join(", ")}. Do not change the original video concept.`,
      faceInstructionText(lang),
      "Real, smooth, continuous human movement; correct hand anatomy; realistic skin texture; sharp facial detail; no identity change between frames.",
      `Avoid: ${negative}.`
    ].filter(Boolean).join("\n\n");
  }

  const json = {
    app: "MUSE AI PROMPT STUDIO",
    version: "1.1.0-backend-ready",
    project: {
      title: value(els.projectTitle) || "Untitled prompt",
      target: value(els.targetPlatform), aspect_ratio: ratio,
      duration_seconds: duration, prompt_language: lang,
      visual_style: value(els.stylePreset)
    },
    reference_media: media || { type: null, file_name: null },
    preserve_original_concept: true,
    preserve: preserve,
    face_replacement: {
      enabled: els.faceReplace.checked,
      reference: value(els.faceRefLabel) || "@image",
      subject: value(els.faceSubject) || "main character",
      instruction: faceInstructionText(lang)
    },
    scene_analysis: scene,
    prompt: { main: mainPrompt, negative },
    workflow: {
      mode: lastAnalysisSource,
      api_connected: lastAnalysisSource === "backend_meta_model_api",
      note: lastAnalysisSource === "backend_meta_model_api"
        ? "Analysis returned by the owner's private backend proxy. No Meta API key is stored in the frontend."
        : "Copy/Paste fallback. No automatic API request was used for this analysis."
    },
    created_at: new Date().toISOString()
  };
  return { mainPrompt, negative, json };
}

function generate() {
  const missing = [];
  if (!value(els.subject)) missing.push("subjek");
  if (!value(els.action) && !value(els.timeline)) missing.push("aksi/timeline");
  const result = buildResult();
  els.finalPrompt.value = result.mainPrompt;
  els.jsonOutput.value = JSON.stringify(result.json, null, 2);
  els.resultStatus.textContent = missing.length
    ? `Prompt dibuat, tetapi ${missing.join(" dan ")} masih kosong. Isi dari analisis Muse agar hasilnya lebih akurat.`
    : "Prompt dan JSON siap disalin ke CapCut AI.";
  els.resultStatus.classList.toggle("error", missing.length > 0);
  saveDraft();
  return result;
}

$("generateBtn").addEventListener("click", () => { generate(); toast("Prompt + JSON dibuat."); });
$("copyPromptBtn").addEventListener("click", () => {
  if (!els.finalPrompt.value) generate();
  copyText(els.finalPrompt.value, "Prompt CapCut AI tersalin.");
});
$("copyJsonBtn").addEventListener("click", () => {
  if (!els.jsonOutput.value) generate();
  copyText(els.jsonOutput.value, "JSON tersalin.");
});
$("downloadTxtBtn").addEventListener("click", () => {
  if (!els.finalPrompt.value) generate();
  downloadText(`${slugify(value(els.projectTitle))}-capcut-prompt.txt`, els.finalPrompt.value, "text/plain;charset=utf-8");
});
$("downloadJsonBtn").addEventListener("click", () => {
  if (!els.jsonOutput.value) generate();
  downloadText(`${slugify(value(els.projectTitle))}.json`, els.jsonOutput.value, "application/json;charset=utf-8");
});

/* ---------- Simpan proyek & draft lokal ---------- */
function formState() {
  return {
    projectTitle: els.projectTitle.value, targetPlatform: els.targetPlatform.value,
    aspectRatio: els.aspectRatio.value, durationSec: els.durationSec.value,
    promptLanguage: els.promptLanguage.value, stylePreset: els.stylePreset.value,
    preserve: preserveList(), faceReplace: els.faceReplace.checked,
    faceRefLabel: els.faceRefLabel.value, faceSubject: els.faceSubject.value,
    faceInstruction: els.faceInstruction.value, subject: els.subject.value,
    setting: els.setting.value, cameraShot: els.cameraShot.value,
    cameraMovement: els.cameraMovement.value, lighting: els.lighting.value,
    mood: els.mood.value, action: els.action.value, dialogue: els.dialogue.value,
    timeline: els.timeline.value, negativePrompt: els.negativePrompt.value,
    backendUrl: els.backendUrl.value,
    media
  };
}

function applyFormState(state) {
  if (!state) return;
  ["projectTitle","targetPlatform","aspectRatio","durationSec","promptLanguage","stylePreset",
   "faceRefLabel","faceSubject","faceInstruction","subject","setting","cameraShot",
   "cameraMovement","lighting","mood","action","dialogue","timeline","negativePrompt","backendUrl"]
    .forEach((key) => { if (state[key] !== undefined) els[key].value = state[key]; });
  els.faceReplace.checked = state.faceReplace !== false;
  if (Array.isArray(state.preserve)) {
    document.querySelectorAll("#preserveChecks input").forEach((input) => {
      input.checked = state.preserve.includes(input.value);
    });
  }
  media = state.media || null;
}

function readProjects() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch (_) { return []; }
}
function writeProjects(projects) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

function renderProjects() {
  const projects = readProjects();
  els.projectList.innerHTML = "";
  if (!projects.length) {
    els.projectList.innerHTML = '<div class="empty">Belum ada proyek tersimpan.</div>';
    return;
  }
  projects.forEach((project) => {
    const item = document.createElement("div");
    item.className = "project-item";
    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = project.state.projectTitle || "Tanpa judul";
    const meta = document.createElement("small");
    meta.textContent = `${project.state.aspectRatio || "9:16"} • ${new Date(project.saved_at).toLocaleString("id-ID")}`;
    info.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "project-actions";
    const loadBtn = document.createElement("button");
    loadBtn.className = "btn secondary"; loadBtn.type = "button"; loadBtn.textContent = "Buka";
    loadBtn.addEventListener("click", () => {
      applyFormState(project.state); generate(); saveDraft();
      document.querySelector("#result").scrollIntoView({ behavior: "smooth" });
      toast("Proyek dibuka.");
    });
    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn ghost"; deleteBtn.type = "button"; deleteBtn.textContent = "Hapus";
    deleteBtn.addEventListener("click", () => {
      writeProjects(readProjects().filter((p) => p.id !== project.id));
      renderProjects(); toast("Proyek lokal dihapus.");
    });
    actions.append(loadBtn, deleteBtn);
    item.append(info, actions);
    els.projectList.appendChild(item);
  });
}

$("saveProjectBtn").addEventListener("click", () => {
  const projects = readProjects();
  projects.unshift({
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    saved_at: new Date().toISOString(), state: formState()
  });
  writeProjects(projects.slice(0, 50));
  renderProjects();
  toast("Proyek tersimpan di browser ini.");
});

let draftTimer = null;
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(formState())); } catch (_) {}
  }, 250);
}
document.addEventListener("input", (event) => {
  if (event.target === els.durationSec) els.durationSec.dataset.touched = "1";
  saveDraft();
});
document.addEventListener("change", saveDraft);

try {
  const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
  if (draft) applyFormState(draft);
} catch (_) {}
try {
  const savedBackendUrl = localStorage.getItem(BACKEND_URL_KEY);
  if (savedBackendUrl && !els.backendUrl.value) els.backendUrl.value = savedBackendUrl;
} catch (_) {}
renderBackendState();
if (backendToken()) {
  setBackendStatus("Sesi backend masih aktif. Tekan Cek pemakaian atau Analisis otomatis.");
  refreshBackendUsage().catch((error) => setBackendStatus(error.message, true));
}
renderProjects();
