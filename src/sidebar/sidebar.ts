import { Marked } from 'marked';
import { DEFAULT_SETTINGS } from '../types/messages.js';
import { sanitizeHtml } from '../utils/sanitize.js';
import type { ChatMessage, InitTabResponse, SendMessageResponse } from '../types/messages.js';

const marked = new Marked({
  async: false,
  breaks: true,
  gfm: true,
});

const messagesEl = document.getElementById('messages') as HTMLDivElement;
const loadingEl = document.getElementById('loading') as HTMLDivElement;
const loadingText = document.getElementById('loading-text') as HTMLSpanElement;
const userInput = document.getElementById('user-input') as HTMLInputElement;
const btnSend = document.getElementById('btn-send') as HTMLButtonElement;
const btnClear = document.getElementById('btn-clear') as HTMLButtonElement;
const btnSettings = document.getElementById('btn-settings') as HTMLButtonElement;
const settingsOverlay = document.getElementById('settings-overlay') as HTMLDivElement;
const btnCloseSettings = document.getElementById('btn-close-settings') as HTMLButtonElement;
const btnSaveSettings = document.getElementById('btn-save-settings') as HTMLButtonElement;
const settingApikey = document.getElementById('setting-apikey') as HTMLInputElement;
const settingBaseurl = document.getElementById('setting-baseurl') as HTMLInputElement;
const settingModel = document.getElementById('setting-model') as HTMLInputElement;

let currentTabId: number | null = null;
let busy = false;
let loadingTimer: ReturnType<typeof setInterval> | null = null;

function renderMessage(msg: ChatMessage) {
  if (msg.role === 'system') return;
  const div = document.createElement('div');
  div.className = `message ${msg.role}`;
  if (msg.role === 'assistant') {
    div.appendChild(sanitizeHtml(marked.parse(msg.content) as string));
  } else {
    div.textContent = msg.content;
  }
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderHistory(messages: ChatMessage[]) {
  messagesEl.replaceChildren();
  for (const msg of messages) {
    renderMessage(msg);
  }
}

function startLoading() {
  loadingEl.classList.remove('hidden');
  busy = true;
  btnSend.disabled = true;
  userInput.disabled = true;
  loadingText.textContent = 'Thinking...';
  const startTime = Date.now();
  loadingTimer = setInterval(() => {
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    if (elapsed < 3) {
      loadingText.textContent = 'Thinking...';
    } else {
      loadingText.textContent = `Still waiting... (${elapsed}s)`;
    }
  }, 1000);
}

function stopLoading() {
  loadingEl.classList.add('hidden');
  busy = false;
  btnSend.disabled = false;
  userInput.disabled = false;
  if (loadingTimer !== null) {
    clearInterval(loadingTimer);
    loadingTimer = null;
  }
}

async function getCurrentTab(): Promise<{ id: number; url: string } | null> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.url) {
      return { id: tab.id, url: tab.url };
    }
  } catch {}
  return null;
}

async function init() {
  const tab = await getCurrentTab();
  if (!tab) return;

  currentTabId = tab.id;
  startLoading();

  try {
    const response: InitTabResponse = await browser.runtime.sendMessage({
      type: 'INIT_TAB',
      tabId: tab.id,
      url: tab.url,
    });

    if (response.error) {
      renderMessage({ role: 'assistant', content: `Error: ${response.error}` });
      return;
    }

    renderHistory(response.history);
  } catch (err: any) {
    renderMessage({ role: 'assistant', content: `Error: ${err.message}` });
  } finally {
    stopLoading();
  }
}

async function sendMessage() {
  const text = userInput.value.trim();
  if (!text || !currentTabId || busy) return;

  userInput.value = '';
  renderMessage({ role: 'user', content: text });
  startLoading();

  try {
    const response: SendMessageResponse = await browser.runtime.sendMessage({
      type: 'SEND_MESSAGE',
      tabId: currentTabId,
      text,
    });

    if (response.error) {
      renderMessage({ role: 'assistant', content: `Error: ${response.error}` });
      return;
    }

    renderMessage({ role: 'assistant', content: response.reply });
  } catch (err: any) {
    renderMessage({ role: 'assistant', content: `Error: ${err.message}` });
  } finally {
    stopLoading();
  }
}

async function clearChat() {
  if (!currentTabId) return;
  messagesEl.replaceChildren();
  await browser.runtime.sendMessage({
    type: 'CLEAR_SESSION',
    tabId: currentTabId,
  });
}

async function openSettings() {
  const stored = await browser.storage.local.get(['apiKey', 'baseUrl', 'model']);
  settingApikey.value = (stored.apiKey as string) || '';
  settingBaseurl.value = (stored.baseUrl as string) || DEFAULT_SETTINGS.baseUrl;
  settingModel.value = (stored.model as string) || DEFAULT_SETTINGS.model;
  settingsOverlay.classList.remove('hidden');
}

async function saveSettings() {
  await browser.storage.local.set({
    apiKey: settingApikey.value.trim(),
    baseUrl: settingBaseurl.value.trim() || DEFAULT_SETTINGS.baseUrl,
    model: settingModel.value.trim() || DEFAULT_SETTINGS.model,
  });
  settingsOverlay.classList.add('hidden');
}

btnSend.addEventListener('click', sendMessage);
userInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
btnClear.addEventListener('click', clearChat);
btnSettings.addEventListener('click', openSettings);
btnCloseSettings.addEventListener('click', () => settingsOverlay.classList.add('hidden'));
btnSaveSettings.addEventListener('click', saveSettings);

init();
