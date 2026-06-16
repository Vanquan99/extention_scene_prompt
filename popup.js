const state = {
  scenes: [],
  lastStatus: "Idle"
};

const DEFAULT_IMAGE_STYLE = "vector illustration, flat design, clean line art, smooth shading, semi-realistic cartoon style, elegant colors, high detail, professional digital artwork, 4k.";
const DEFAULT_GEMINI_FREE_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash-lite"
];
const DEFAULT_OPENAI_FALLBACK_MODELS = [
  "gpt-5.4-mini",
  "gpt-5.5",
  "gpt-4.1-mini"
];

const els = {
  description: document.getElementById("description"),
  sceneMode: document.getElementById("sceneMode"),
  sceneCountLabel: document.getElementById("sceneCountLabel"),
  sceneCount: document.getElementById("sceneCount"),
  aiSettings: document.getElementById("aiSettings"),
  aiProvider: document.getElementById("aiProvider"),
  aiModel: document.getElementById("aiModel"),
  geminiApiKey: document.getElementById("geminiApiKey"),
  openaiApiKey: document.getElementById("openaiApiKey"),
  fallbackModels: document.getElementById("fallbackModels"),
  aspectRatio: document.getElementById("aspectRatio"),
  style: document.getElementById("style"),
  continuity: document.getElementById("continuity"),
  generatePlan: document.getElementById("generatePlan"),
  openLabs: document.getElementById("openLabs"),
  runAutomation: document.getElementById("runAutomation"),
  copyPrompts: document.getElementById("copyPrompts"),
  exportJson: document.getElementById("exportJson"),
  sceneList: document.getElementById("sceneList"),
  statusText: document.getElementById("statusText"),
  connectionState: document.getElementById("connectionState"),
  progress: document.querySelector("#progress span")
};

init();

function init() {
  restore();
  bindEvents();
  renderScenes();
}

function bindEvents() {
  els.sceneMode.addEventListener("change", () => {
    updateAiVisibility();
    persist();
  });

  els.aiProvider.addEventListener("change", () => {
    els.aiModel.value = getDefaultModelForProvider(els.aiProvider.value);
    persist();
  });

  [els.description, els.sceneCount, els.aspectRatio, els.style, els.continuity, els.aiModel, els.geminiApiKey, els.openaiApiKey, els.fallbackModels].forEach((el) => {
    el.addEventListener("change", persist);
  });

  els.generatePlan.addEventListener("click", async () => {
    const description = els.description.value.trim();
    if (!description) {
      setStatus("Nhập description trước.", 0);
      return;
    }

    const options = {
      description,
      sceneCount: clamp(Number(els.sceneCount.value || 12), 3, 30),
      aspectRatio: els.aspectRatio.value,
      style: els.style.value.trim(),
      continuity: els.continuity.value.trim()
    };

    els.generatePlan.disabled = true;
    try {
      if (els.sceneMode.value === "ai") {
        setStatus("AI đang phân tích description và chia cảnh...", 20);
        state.scenes = await buildScenesWithAi(options);
      } else {
        state.scenes = buildScenes(options);
      }
    } catch (error) {
      console.warn(error);
      setStatus(`AI lỗi, đã dùng chia cảnh local: ${error.message}`, 0);
      state.scenes = buildScenes(options);
    } finally {
      els.generatePlan.disabled = false;
    }

    persist();
    renderScenes();
    setStatus(`Đã tạo ${state.scenes.length} cảnh.`, 0);
  });

  els.openLabs.addEventListener("click", async () => {
    setStatus("Đang mở Google Labs...", 0);
    const response = await chrome.runtime.sendMessage({ type: "OPEN_LABS" });
    setStatus(response?.ok ? "Đã mở Google Labs." : response?.error || "Không mở được Google Labs.", 0);
  });

  els.runAutomation.addEventListener("click", async () => {
    syncPromptsFromInputs();

    if (!state.scenes.length) {
      setStatus("Tạo timeline trước khi gửi.", 0);
      return;
    }

    setStatus("Đang gửi prompt sang tab Labs...", 5);
    const response = await chrome.runtime.sendMessage({
      type: "START_LABS_AUTOMATION",
      payload: {
        scenes: state.scenes,
        downloadImages: true
      }
    });

    setStatus(response?.ok ? "Automation đã bắt đầu trong tab Labs." : response?.error || "Không chạy được automation.", response?.ok ? 10 : 0);
  });

  els.copyPrompts.addEventListener("click", async () => {
    syncPromptsFromInputs();
    const text = state.scenes.map((scene) => `Scene ${scene.index} (${scene.timecode})\n${scene.prompt}`).join("\n\n---\n\n");
    await navigator.clipboard.writeText(text);
    setStatus("Đã copy toàn bộ prompt.", 0);
  });

  els.exportJson.addEventListener("click", () => {
    syncPromptsFromInputs();
    const blob = new Blob([JSON.stringify(state.scenes, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "labs-scene-prompts.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setStatus("Đã export JSON.", 0);
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "LABS_AUTOMATION_STATUS") {
      setStatus(message.payload?.label || "Đang chạy...", message.payload?.progress || 0);
    }
  });
}

async function restore() {
  const saved = await chrome.storage.local.get(["description", "sceneMode", "sceneCount", "aiProvider", "aiModel", "apiKey", "geminiApiKey", "openaiApiKey", "fallbackModels", "aspectRatio", "style", "continuity", "scenes"]);
  els.description.value = saved.description || "";
  els.sceneMode.value = saved.sceneMode || "ai";
  els.sceneCount.value = saved.sceneCount || 12;
  els.aiProvider.value = saved.aiProvider || "auto";
  els.aiModel.value = saved.aiModel || getDefaultModelForProvider(els.aiProvider.value);
  els.geminiApiKey.value = saved.geminiApiKey || (saved.aiProvider === "gemini" ? saved.apiKey || "" : "");
  els.openaiApiKey.value = saved.openaiApiKey || (saved.aiProvider === "openai" ? saved.apiKey || "" : "");
  els.fallbackModels.value = saved.fallbackModels || DEFAULT_GEMINI_FREE_MODELS.join(", ");
  els.aspectRatio.value = saved.aspectRatio || "16:9";
  els.style.value = saved.style || DEFAULT_IMAGE_STYLE;
  els.continuity.value = saved.continuity || "";
  state.scenes = Array.isArray(saved.scenes) ? saved.scenes : [];
  updateAiVisibility();
  renderScenes();
}

function persist() {
  chrome.storage.local.set({
    description: els.description.value,
    sceneMode: els.sceneMode.value,
    sceneCount: Number(els.sceneCount.value || 8),
    aiProvider: els.aiProvider.value,
    aiModel: els.aiModel.value,
    geminiApiKey: els.geminiApiKey.value,
    openaiApiKey: els.openaiApiKey.value,
    fallbackModels: els.fallbackModels.value,
    aspectRatio: els.aspectRatio.value,
    style: els.style.value,
    continuity: els.continuity.value,
    scenes: state.scenes
  });
}

function updateAiVisibility() {
  const aiMode = els.sceneMode.value === "ai";
  els.aiSettings.hidden = !aiMode;
  els.sceneCountLabel.textContent = aiMode ? "Số cảnh tối đa" : "Số cảnh";
}

function renderScenes() {
  els.runAutomation.disabled = !state.scenes.length;
  els.copyPrompts.disabled = !state.scenes.length;
  els.exportJson.disabled = !state.scenes.length;

  if (!state.scenes.length) {
    els.sceneList.innerHTML = `<div class="empty">Timeline sẽ xuất hiện ở đây.</div>`;
    return;
  }

  els.sceneList.innerHTML = state.scenes.map((scene, idx) => `
    <article class="scene">
      <div class="scene-head">
        <span class="scene-title">Cảnh ${scene.index}: ${escapeHtml(scene.title)}</span>
        <span class="scene-time">${escapeHtml(scene.timecode)}</span>
      </div>
      <p class="scene-summary">${escapeHtml(scene.summary)}</p>
      <label class="prompt-label">Prompt tạo ảnh</label>
      <textarea data-prompt-index="${idx}">${escapeHtml(scene.prompt)}</textarea>
    </article>
  `).join("");

  document.querySelectorAll("[data-prompt-index]").forEach((textarea) => {
    textarea.addEventListener("input", () => {
      const index = Number(textarea.dataset.promptIndex);
      state.scenes[index].prompt = textarea.value;
      persist();
    });
  });
}

function syncPromptsFromInputs() {
  document.querySelectorAll("[data-prompt-index]").forEach((textarea) => {
    const index = Number(textarea.dataset.promptIndex);
    if (state.scenes[index]) state.scenes[index].prompt = textarea.value;
  });
  persist();
}

function buildScenes({ description, sceneCount, aspectRatio, style, continuity }) {
  const beats = splitIntoBeats(description, sceneCount);
  const motifs = extractKeywords(description, 5).join(", ") || "work, learning, communication, growth, opportunity";
  const identity = conciseIdentity(continuity);
  const tone = detectTone(description);
  const setting = inferSetting(description);
  const props = inferProps(description);
  const palette = inferPalette(description);
  const totalSeconds = sceneCount * 5;

  return beats.map((beat, index) => {
    const position = index / Math.max(1, beats.length - 1);
    const camera = cameraForPosition(position);
    const sceneIndex = index + 1;
    const start = Math.round(index * (totalSeconds / sceneCount));
    const end = Math.round((index + 1) * (totalSeconds / sceneCount));
    const title = titleFromBeat(beat, sceneIndex);
    const summary = beat || description.slice(0, 160);
    const visualArc = arcLabel(position);

    return {
      index: sceneIndex,
      title,
      timecode: `${formatTime(start)}-${formatTime(end)}`,
      summary,
      prompt: formatScenePrompt({
        index: sceneIndex,
        visualAction: summary,
        tone,
        motifs,
        identity,
        setting,
        props,
        palette,
        style: style || DEFAULT_IMAGE_STYLE,
        composition: camera,
        aspectRatio
      })
    };
  });
}

async function buildScenesWithAi(options) {
  const provider = els.aiProvider.value;
  const attempts = buildAiAttempts(provider);

  if (!attempts.length) {
    throw new Error("thiếu API key hoặc model AI");
  }

  const plannerPrompt = [
    "You are a senior visual storyboard director for AI image generation.",
    "Analyze the full user description only to split it into a coherent visual storyboard.",
    "Do not put the full script, full description, continuity bible, or style guide into each scene.",
    "Return compact scene planning fields. The extension will assemble the final short image prompts.",
    "Return JSON only. No markdown.",
    "Schema:",
    "{",
    '  "suggestedSceneCount": number,',
    '  "identity": string,',
    '  "motifs": string,',
    '  "palette": string,',
    '  "scenes": [',
    '    {"index": number, "title": string, "timecode": string, "summary": string, "visualAction": string, "tone": string, "setting": string, "props": string, "composition": string}',
    "  ]",
    "}",
    `Rules: choose between 3 and ${options.sceneCount} scenes. Each scene summary and visualAction must be short, scene-specific, and under 28 words. identity must be concrete and under 18 words. motifs must be under 10 words. palette must be under 12 words. setting, props, and composition must be concise visual phrases. Preserve continuity through identity, palette, and motifs, not by repeating the full story. Fixed continuity hints: ${options.continuity || "none provided"}.`,
    `Description: ${options.description}`
  ].join("\n");

  const failures = [];
  let raw = "";

  for (const attempt of attempts) {
    try {
      setStatus(`AI đang thử ${attempt.provider}/${attempt.model}...`, 25);
      raw = attempt.provider === "gemini"
        ? await callGemini({ apiKey: attempt.apiKey, model: attempt.model, prompt: plannerPrompt })
        : await callOpenAi({ apiKey: attempt.apiKey, model: attempt.model, prompt: plannerPrompt });
      setStatus(`AI đã dùng ${attempt.provider}/${attempt.model}.`, 80);
      break;
    } catch (error) {
      failures.push(`${attempt.provider}/${attempt.model}: ${error.message}`);
      if (!isQuotaError(error) && provider !== "auto") {
        throw error;
      }
      setStatus(`${attempt.provider}/${attempt.model} hết quota hoặc lỗi, đang chuyển model...`, 35);
    }
  }

  if (!raw) {
    throw new Error(`tất cả model AI đều lỗi: ${failures.join(" | ")}`);
  }

  const parsed = parseJsonResponse(raw);
  const scenes = normalizeAiScenes(parsed, options);
  if (!scenes.length) throw new Error("AI không trả về scenes hợp lệ");
  return scenes;
}

function buildAiAttempts(provider) {
  const preferred = els.aiModel.value.trim();
  const fallbackModels = parseModelList(els.fallbackModels.value);
  const geminiKey = els.geminiApiKey.value.trim();
  const openaiKey = els.openaiApiKey.value.trim();
  const attempts = [];

  if ((provider === "auto" || provider === "gemini") && geminiKey) {
    uniqueModels([
      preferred.startsWith("gemini-") ? preferred : "",
      ...fallbackModels.filter((model) => model.startsWith("gemini-")),
      ...DEFAULT_GEMINI_FREE_MODELS
    ]).forEach((model) => attempts.push({ provider: "gemini", model, apiKey: geminiKey }));
  }

  if ((provider === "auto" || provider === "openai") && openaiKey) {
    uniqueModels([
      preferred.startsWith("gpt-") || preferred.startsWith("o") ? preferred : "",
      ...fallbackModels.filter((model) => model.startsWith("gpt-") || model.startsWith("o")),
      ...DEFAULT_OPENAI_FALLBACK_MODELS
    ]).forEach((model) => attempts.push({ provider: "openai", model, apiKey: openaiKey }));
  }

  return attempts;
}

function parseModelList(value) {
  return String(value || "")
    .split(/[\n,]+/)
    .map((model) => model.trim())
    .filter(Boolean);
}

function uniqueModels(models) {
  return [...new Set(models.filter(Boolean))];
}

function getDefaultModelForProvider(provider) {
  if (provider === "openai") return DEFAULT_OPENAI_FALLBACK_MODELS[0];
  return DEFAULT_GEMINI_FREE_MODELS[0];
}

function isQuotaError(error) {
  const message = String(error?.message || "").toLowerCase();
  return /quota|rate|limit|429|resource_exhausted|insufficient_quota|too many requests|exceeded/.test(message);
}

async function callOpenAi({ apiKey, model, prompt }) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      input: prompt,
      text: {
        format: { type: "json_object" }
      }
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.message || `OpenAI HTTP ${response.status}`);
    error.status = response.status;
    error.code = data.error?.code || data.error?.type;
    throw error;
  }

  return data.output_text || data.output?.flatMap((item) => item.content || []).map((part) => part.text || "").join("\n") || "";
}

async function callGemini({ apiKey, model, prompt }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        responseMimeType: "application/json"
      }
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.message || `Gemini HTTP ${response.status}`);
    error.status = response.status;
    error.code = data.error?.status || data.error?.code;
    throw error;
  }

  return data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
}

function parseJsonResponse(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) throw new Error("AI trả về rỗng");

  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("không đọc được JSON từ AI");
    return JSON.parse(match[0]);
  }
}

function normalizeAiScenes(payload, options) {
  const scenes = Array.isArray(payload?.scenes) ? payload.scenes : [];
  const motifs = conciseText(payload?.motifs || buildWorldBible(options.description, ""), 90);
  const identity = conciseIdentity(options.continuity || payload?.identity || "");
  const palette = conciseText(payload?.palette || inferPalette(options.description), 90);

  return scenes
    .slice(0, options.sceneCount)
    .map((scene, index) => ({
      index: Number(scene.index) || index + 1,
      title: String(scene.title || `Cảnh ${index + 1}`).slice(0, 80),
      timecode: String(scene.timecode || autoTimecode(index, scenes.length)),
      summary: String(scene.summary || "").slice(0, 500),
      prompt: formatScenePrompt({
        index: Number(scene.index) || index + 1,
        visualAction: conciseText(scene.visualAction || scene.summary || scene.prompt || "", 180),
        tone: conciseText(scene.tone || detectTone(options.description), 60),
        motifs,
        identity,
        setting: conciseText(scene.setting || inferSetting(options.description), 130),
        props: conciseText(scene.props || inferProps(options.description), 130),
        palette,
        style: options.style || DEFAULT_IMAGE_STYLE,
        composition: scene.composition || cameraForPosition(index / Math.max(1, scenes.length - 1)),
        aspectRatio: options.aspectRatio
      })
    }))
    .filter((scene) => scene.prompt.length > 30);
}

function formatScenePrompt({ visualAction, tone, motifs, identity, setting, props, palette, style, composition, aspectRatio }) {
  const parts = [
    visualAction,
    setting,
    props,
    `${tone} atmosphere`,
    `subtle visual motifs of ${motifs}`,
    `consistent character design: ${identity || "same main character identity across scenes"}`,
    `${palette} palette`,
    style,
    composition,
    "strong readable silhouette, clear environment details",
    aspectRatio,
    "No text, no subtitles, no watermark, no logo, no UI overlay"
  ];

  return parts
    .map((part) => conciseText(part, 240))
    .filter(Boolean)
    .join(", ")
    .replace(/\.+$/u, "") + ".";
}

function conciseIdentity(value) {
  return conciseText(value, 120) || "same main character identity across scenes";
}

function conciseText(value, maxLength) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .replace(/[,\s;:.!?-]+$/u, "");
}

function inferSetting(text) {
  const lower = text.toLowerCase();
  if (/podcast|host|microphone|studio/.test(lower)) return "modern professional podcast recording studio";
  if (/office|career|work|business|meeting/.test(lower)) return "modern professional workspace";
  if (/school|learning|class|education/.test(lower)) return "bright learning environment";
  return "clear story-driven environment";
}

function inferProps(text) {
  const lower = text.toLowerCase();
  if (/podcast|host|microphone|studio/.test(lower)) return "desk with studio microphone, headphones, laptop, notebook, soft studio lighting";
  if (/career|work|business|office/.test(lower)) return "laptop, notebook, charts, desk tools, growth-themed workspace details";
  if (/learning|education|school/.test(lower)) return "books, notebook, laptop, learning materials";
  return "relevant props that clearly support the scene action";
}

function inferPalette(text) {
  const lower = text.toLowerCase();
  if (/podcast|career|work|business|professional/.test(lower)) return "blue, gold, teal, and warm neutral accent";
  if (/warm|family|friendly/.test(lower)) return "warm soft accent";
  if (/future|cyber|space|tương lai/.test(lower)) return "teal, violet, and cool neon accent";
  return "elegant color";
}

function autoTimecode(index, total) {
  const secondsPerScene = 5;
  return `${formatTime(index * secondsPerScene)}-${formatTime((index + 1) * secondsPerScene || total * secondsPerScene)}`;
}

function splitIntoBeats(text, count) {
  const normalized = text.replace(/\s+/g, " ").trim();
  const sentences = normalized
    .split(/(?<=[.!?。！？])\s+|[\n\r]+|;\s+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (sentences.length >= count) return sentences.slice(0, count);

  const words = normalized.split(/\s+/).filter(Boolean);
  const chunkSize = Math.max(8, Math.ceil(words.length / count));
  const chunks = [];

  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(" "));
  }

  while (chunks.length < count) {
    const prev = chunks[chunks.length - 1] || normalized;
    chunks.push(evolveBeat(prev, chunks.length, count));
  }

  return chunks.slice(0, count);
}

function evolveBeat(seed, index, total) {
  const progress = index / Math.max(1, total - 1);
  if (progress < 0.25) return `${seed}; establish the setting and main subject with clear visual identity`;
  if (progress < 0.5) return `${seed}; introduce movement, tension, or discovery`;
  if (progress < 0.75) return `${seed}; escalate the action and reveal an important detail`;
  return `${seed}; resolve the moment with a memorable final image`;
}

function buildWorldBible(description, continuity) {
  const extracted = extractKeywords(description, 12).join(", ");
  return [
    continuity || "preserve the same main subject identity across every image",
    extracted ? `recurring motifs: ${extracted}` : "",
    "consistent lens language, palette, era, materials, and atmosphere"
  ].filter(Boolean).join("; ");
}

function extractKeywords(text, limit) {
  const stop = new Set("và hoặc là của có một những các trong trên với cho từ khi thì để đã đang sẽ the a an and or of in on with for to as is are was were".split(" "));
  const counts = new Map();

  text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.forEach((word) => {
    if (stop.has(word)) return;
    counts.set(word, (counts.get(word) || 0) + 1);
  });

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
}

function detectTone(text) {
  const lower = text.toLowerCase();
  if (/kinh dị|horror|dark|ác mộng|ma/.test(lower)) return "tense";
  if (/vui|hài|comedy|ấm áp|gia đình/.test(lower)) return "warm";
  if (/tương lai|future|cyber|space|vũ trụ/.test(lower)) return "speculative";
  return "cinematic";
}

function cameraForPosition(position) {
  if (position < 0.18) return "wide establishing shot, layered depth, cinematic atmosphere";
  if (position < 0.38) return "medium shot, subject in motion, environment reveals story clues";
  if (position < 0.62) return "dynamic three-quarter shot, stronger contrast, visible emotional stakes";
  if (position < 0.82) return "close-up or dramatic action frame, precise continuity details";
  return "resolved hero frame, balanced composition, emotionally clear ending";
}

function arcLabel(position) {
  if (position < 0.2) return "opening";
  if (position < 0.45) return "setup";
  if (position < 0.7) return "escalation";
  if (position < 0.9) return "climax";
  return "resolution";
}

function titleFromBeat(beat, fallback) {
  const words = beat.replace(/[^\p{L}\p{N}\s-]/gu, "").split(/\s+/).filter(Boolean).slice(0, 5);
  return words.length ? words.join(" ") : `Timeline ${fallback}`;
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

function setStatus(label, progress) {
  els.statusText.textContent = label;
  els.connectionState.textContent = label.includes("Đang") ? "Running" : "Ready";
  els.progress.style.width = `${clamp(progress, 0, 100)}%`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
