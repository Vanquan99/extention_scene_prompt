const LABS_URL = "https://labs.google/";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "OPEN_LABS") {
    chrome.tabs.create({ url: LABS_URL, active: true }, (tab) => {
      sendResponse({ ok: true, tabId: tab?.id });
    });
    return true;
  }

  if (message.type === "START_LABS_AUTOMATION") {
    startAutomation(message.payload)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "DOWNLOAD_IMAGE") {
    downloadImage(message.payload)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});

async function startAutomation(payload) {
  const tab = await findLabsTab();
  if (!tab?.id) {
    return { ok: false, error: "Không tìm thấy tab Google Labs. Hãy mở Labs trước." };
  }

  try {
    await chrome.tabs.sendMessage(tab.id, {
      type: "RUN_PROMPT_QUEUE",
      payload
    });
  } catch (error) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content/labs-bridge.js"]
    });
    await chrome.tabs.sendMessage(tab.id, {
      type: "RUN_PROMPT_QUEUE",
      payload
    });
  }

  await chrome.tabs.update(tab.id, { active: true });
  return { ok: true, tabId: tab.id };
}

async function findLabsTab() {
  const urls = [
    "https://labs.google/*",
    "https://labs.google.com/*",
    "https://aitestkitchen.withgoogle.com/*",
    "https://flow.google/*"
  ];

  for (const url of urls) {
    const tabs = await chrome.tabs.query({ url });
    if (tabs.length) return tabs[0];
  }

  return null;
}

async function downloadImage(payload = {}) {
  if (!payload.url) return { ok: false, error: "Thiếu URL ảnh." };

  const filename = safeFilename(payload.filename || "labs-scene.png");
  const id = await chrome.downloads.download({
    url: payload.url,
    filename,
    saveAs: false,
    conflictAction: "uniquify"
  });

  return { ok: true, downloadId: id };
}

function safeFilename(value) {
  return value
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}
