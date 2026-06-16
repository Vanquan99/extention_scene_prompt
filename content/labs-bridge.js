(() => {
  if (window.__labsSceneImageFlowBridge) return;
  window.__labsSceneImageFlowBridge = true;

  const state = {
    running: false,
    panel: null,
    current: 0,
    total: 0
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "RUN_PROMPT_QUEUE") return false;

    runQueue(message.payload || {})
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  });

  async function runQueue(payload) {
    if (state.running) return { ok: false, error: "Automation đang chạy." };

    const scenes = Array.isArray(payload.scenes) ? payload.scenes : [];
    if (!scenes.length) return { ok: false, error: "Không có prompt để chạy." };

    state.running = true;
    state.current = 0;
    state.total = scenes.length;
    ensurePanel();

    try {
      for (let index = 0; index < scenes.length; index += 1) {
        state.current = index + 1;
        const scene = scenes[index];
        publish(`Cảnh ${scene.index}: đang điền prompt`, percent(index, scenes.length));

        const input = await waitForPromptInput();
        fillPrompt(input, scene.prompt);

        publish(`Cảnh ${scene.index}: đang bấm generate`, percent(index, scenes.length) + 3);
        const before = snapshotImages();
        const button = findGenerateButton();
        if (!button) {
          throw new Error("Không tìm thấy nút Generate/Create trên trang Labs.");
        }
        button.click();

        publish(`Cảnh ${scene.index}: chờ ảnh hoàn tất`, percent(index, scenes.length) + 6);
        const imageUrl = await waitForNewImage(before, 180000);

        if (payload.downloadImages && imageUrl) {
          chrome.runtime.sendMessage({
            type: "DOWNLOAD_IMAGE",
            payload: {
              url: imageUrl,
              filename: `labs-scene-flow/scene-${String(scene.index).padStart(2, "0")}.png`
            }
          });
        }

        publish(`Cảnh ${scene.index}: đã nhận ảnh`, percent(index + 1, scenes.length));
        await sleep(1600);
      }

      publish("Hoàn tất toàn bộ prompt.", 100);
      return { ok: true };
    } finally {
      state.running = false;
    }
  }

  function ensurePanel() {
    if (state.panel) return;

    const panel = document.createElement("div");
    panel.id = "labs-scene-image-flow-panel";
    panel.innerHTML = `
      <style>
        #labs-scene-image-flow-panel {
          position: fixed;
          z-index: 2147483647;
          right: 16px;
          bottom: 16px;
          width: 300px;
          border: 1px solid rgba(20, 33, 45, 0.18);
          border-radius: 8px;
          background: #fff;
          color: #1c2430;
          box-shadow: 0 18px 45px rgba(20, 33, 45, 0.22);
          font: 13px/1.4 Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          padding: 12px;
        }
        #labs-scene-image-flow-panel strong {
          display: block;
          font-size: 13px;
          margin-bottom: 6px;
        }
        #labs-scene-image-flow-panel .lsif-status {
          color: #526071;
          min-height: 34px;
        }
        #labs-scene-image-flow-panel .lsif-bar {
          overflow: hidden;
          height: 7px;
          border-radius: 999px;
          background: #e5e8e2;
          margin-top: 8px;
        }
        #labs-scene-image-flow-panel .lsif-fill {
          width: 0%;
          height: 100%;
          background: linear-gradient(90deg, #0b6b57, #b64c2f);
          transition: width 160ms ease;
        }
      </style>
      <strong>Labs Scene Image Flow</strong>
      <div class="lsif-status">Sẵn sàng.</div>
      <div class="lsif-bar"><div class="lsif-fill"></div></div>
    `;
    document.documentElement.append(panel);
    state.panel = panel;
  }

  async function waitForPromptInput() {
    const input = findPromptInput();
    if (input) return input;

    return waitUntil(() => findPromptInput(), 45000, "Không tìm thấy ô nhập prompt. Hãy mở đúng công cụ tạo ảnh trong Google Labs/Flow.");
  }

  function findPromptInput() {
    const selectors = [
      "textarea:not([disabled])",
      "[contenteditable='true'][role='textbox']",
      "[contenteditable='true']",
      "input[type='text']:not([disabled])",
      "[role='textbox']"
    ];

    const candidates = selectors.flatMap((selector) => [...document.querySelectorAll(selector)]);
    return candidates
      .filter(isVisible)
      .filter((node) => !node.closest("#labs-scene-image-flow-panel"))
      .sort((a, b) => scoreInput(b) - scoreInput(a))[0] || null;
  }

  function scoreInput(node) {
    const text = [
      node.getAttribute("aria-label"),
      node.getAttribute("placeholder"),
      node.textContent,
      node.id,
      node.className
    ].join(" ").toLowerCase();

    let score = area(node);
    if (/prompt|describe|image|create|generate|mô tả|miêu tả/.test(text)) score += 100000;
    if (node.tagName === "TEXTAREA") score += 30000;
    if (node.isContentEditable) score += 15000;
    return score;
  }

  function fillPrompt(input, prompt) {
    input.focus();

    if (input.isContentEditable) {
      input.textContent = "";
      document.execCommand("insertText", false, prompt);
    } else {
      input.value = prompt;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: " ", code: "Space" }));
    input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: " ", code: "Space" }));
  }

  function findGenerateButton() {
    const labels = [
      "generate",
      "create",
      "submit",
      "run",
      "send",
      "tạo",
      "tạo ảnh",
      "gửi"
    ];

    const buttons = [...document.querySelectorAll("button, [role='button'], input[type='submit']")]
      .filter(isVisible)
      .filter((button) => !button.disabled && button.getAttribute("aria-disabled") !== "true")
      .filter((button) => !button.closest("#labs-scene-image-flow-panel"));

    return buttons
      .map((button) => ({ button, score: scoreButton(button, labels) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)[0]?.button || null;
  }

  function scoreButton(button, labels) {
    const text = [
      button.innerText,
      button.value,
      button.getAttribute("aria-label"),
      button.title,
      button.id,
      button.className
    ].join(" ").toLowerCase();

    let score = 0;
    for (const label of labels) {
      if (text.includes(label)) score += 100;
    }
    if (/arrow|send|spark|wand|magic/.test(text)) score += 20;
    if (area(button) > 400) score += 5;
    return score;
  }

  function snapshotImages() {
    return new Set(getCandidateImages().map((img) => img.currentSrc || img.src).filter(Boolean));
  }

  async function waitForNewImage(before, timeoutMs) {
    const startedAt = Date.now();
    let best = null;

    while (Date.now() - startedAt < timeoutMs) {
      const candidates = getCandidateImages()
        .map((img) => ({
          url: img.currentSrc || img.src,
          width: img.naturalWidth,
          height: img.naturalHeight,
          area: img.naturalWidth * img.naturalHeight
        }))
        .filter((item) => item.url && !before.has(item.url))
        .sort((a, b) => b.area - a.area);

      if (candidates[0]?.area > 160000) {
        return candidates[0].url;
      }

      if (candidates[0]) best = candidates[0].url;
      await sleep(1500);
    }

    if (best) return best;
    throw new Error("Hết thời gian chờ ảnh mới. Trang có thể vẫn đang generate hoặc UI đã thay đổi.");
  }

  function getCandidateImages() {
    return [...document.images]
      .filter(isVisible)
      .filter((img) => img.naturalWidth >= 256 && img.naturalHeight >= 256)
      .filter((img) => !/logo|avatar|icon|profile|google/i.test(img.alt || img.src));
  }

  function publish(label, progress) {
    ensurePanel();
    const status = state.panel.querySelector(".lsif-status");
    const fill = state.panel.querySelector(".lsif-fill");
    status.textContent = label;
    fill.style.width = `${Math.max(0, Math.min(100, progress))}%`;
    chrome.runtime.sendMessage({
      type: "LABS_AUTOMATION_STATUS",
      payload: { label, progress }
    }).catch(() => {});
  }

  function isVisible(node) {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 4 && rect.height > 4 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) !== 0;
  }

  function area(node) {
    const rect = node.getBoundingClientRect();
    return rect.width * rect.height;
  }

  function percent(index, total) {
    return Math.round((index / Math.max(1, total)) * 100);
  }

  function waitUntil(fn, timeoutMs, timeoutMessage) {
    const startedAt = Date.now();
    return new Promise((resolve, reject) => {
      const tick = () => {
        const value = fn();
        if (value) {
          resolve(value);
          return;
        }

        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(timeoutMessage));
          return;
        }

        setTimeout(tick, 500);
      };
      tick();
    });
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
})();
