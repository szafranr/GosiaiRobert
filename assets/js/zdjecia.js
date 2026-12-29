const KONFIGURACJA = {
  // Po wdrożeniu tools/google-apps-script.gs wklej tutaj adres Web App (kończący się na /exec):
  endpoint: 'https://script.google.com/macros/s/AKfycbxbuidDCBeJf3MNA1uLJjJkUttQt7Z0kaa_Rz9DsOZ4iUcJcd8TBHsayeMhZvQCU1_R8Q/exec',
  // Klucz zgodny z EXPECTED_KEY w tools/google-apps-script.gs (może być też przekazany w ?k=...):
  klucz: 'gr2027-9f4k2m8x'
};

const BATCH_META_SIZE = 10;
const CHUNK_SIZE = 16 * 1024 * 1024; // Wielokrotność 256 KiB wymagana przez Google Drive Resumable API
const LARGE_VIDEO_BYTES = 25 * 1024 * 1024;
const PHOTO_CONCURRENCY = 3;
const MAX_RETRIES = 3;

const form = document.querySelector('form');
const guestInput = document.getElementById('guest-name');
const keyBox = document.getElementById('key-box');
const keyInput = document.getElementById('access-key');
const filesInput = document.getElementById('files');
const uploadLabel = document.querySelector('.upload-btn');
const sessionNote = document.getElementById('session-note');
const progressWrap = document.getElementById('progress');
const progressBar = document.getElementById('progress-bar');
const statusEl = document.querySelector('[role="status"]');
const retryBtn = document.getElementById('retry-btn');

let memorySession = '';
let uploading = false;
let failedQueue = [];
let lastSyncedName = null;
let pendingRename = false;
let wakeLock = null;

function storageGet(key) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function storageSet(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Prywatny tryb z zablokowanym zapisem korzysta ze zmiennej w pamięci karty.
  }
}

function createRandomHex(bytesLength) {
  const bytes = new Uint8Array(bytesLength);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLength; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function getSessionId() {
  const saved = storageGet('gr_sesja');
  if (/^[a-f0-9]{8,16}$/.test(saved)) return saved;
  if (!memorySession) memorySession = createRandomHex(4);
  storageSet('gr_sesja', memorySession);
  return memorySession;
}

const sessionId = getSessionId();
const params = new URLSearchParams(window.location.search);

const urlKey = (params.get('k') || '').trim();
if (urlKey) storageSet('gr_klucz', urlKey);

const rawTable = (params.get('stolik') || params.get('s') || storageGet('gr_stolik')).trim();
const tableHint = /^[0-9]{1,2}$/.test(rawTable) ? rawTable : '';
if (tableHint) storageSet('gr_stolik', tableHint);

const savedAuthor = storageGet('gr_autor');
if (savedAuthor) {
  guestInput.value = savedAuthor;
  lastSyncedName = savedAuthor;
}

const savedKey = storageGet('gr_klucz');
if (savedKey) keyInput.value = savedKey;
if (!KONFIGURACJA.klucz && !savedKey) keyBox.hidden = false;

function getActiveKey() {
  return (keyInput.value.trim() || urlKey || storageGet('gr_klucz') || KONFIGURACJA.klucz).trim();
}

function updateSessionNote() {
  const author = guestInput.value.trim();
  const shortId = sessionId.slice(0, 6);
  if (author) {
    sessionNote.textContent = `Pliki zostaną podpisane jako: ${author} (sesja ${shortId}).`;
  } else if (tableHint) {
    sessionNote.textContent = `Bez podpisu pliki zgrupują się jako: Stolik ${tableHint} · sesja ${shortId}.`;
  } else {
    sessionNote.textContent = `Bez podpisu pliki z\u00a0tego urządzenia zgrupują się jako sesja ${shortId}.`;
  }
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',') + ' GB';
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    // Brak wsparcia Wake Lock nie przerywa wysyłania.
  }
}

async function releaseWakeLock() {
  try {
    if (wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}

async function callBackend(payload) {
  const response = await fetch(KONFIGURACJA.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      ...payload,
      key: getActiveKey(),
      origin: window.location.origin,
      sessionId,
      table: tableHint
    }),
    redirect: 'follow'
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Serwer przesyłania zwrócił nieoczekiwaną odpowiedź.');
  }
  if (!data.ok) {
    const err = new Error(data.message || 'Nie udało się przygotować wysyłania.');
    err.code = data.code || 'ERROR';
    throw err;
  }
  return data;
}

async function syncGuestNameIfNeeded() {
  const currentName = guestInput.value.trim().slice(0, 80);
  storageSet('gr_autor', currentName);
  updateSessionNote();
  if (!KONFIGURACJA.endpoint || storageGet('gr_wyslano') !== '1') return;
  if (!currentName || currentName === lastSyncedName) return;
  if (uploading) {
    pendingRename = true;
    return;
  }
  try {
    const res = await callBackend({ action: 'rename', guestName: currentName });
    lastSyncedName = currentName;
    pendingRename = false;
    if (res.assignedTo) {
      statusEl.textContent = `Zapisano podpis Twojego folderu: ${res.assignedTo}.`;
    }
  } catch {
    // Zmiana nazwy wykona się ponownie przy kolejnej paczce plików.
  }
}

function sendXhrChunk(uploadUrl, blob, mimeType, rangeHeader, onChunkProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    if (mimeType) xhr.setRequestHeader('Content-Type', mimeType);
    if (rangeHeader) xhr.setRequestHeader('Content-Range', rangeHeader);
    if (xhr.upload && onChunkProgress) {
      xhr.upload.addEventListener('progress', event => {
        if (event.lengthComputable) onChunkProgress(event.loaded);
      });
    }
    xhr.addEventListener('load', () => {
      resolve({
        status: xhr.status,
        range: xhr.getResponseHeader('Range') || ''
      });
    });
    xhr.addEventListener('error', () => reject(new Error('NETWORK')));
    xhr.addEventListener('abort', () => reject(new Error('ABORT')));
    xhr.send(blob);
  });
}

async function queryServerOffset(uploadUrl, totalSize) {
  const res = await sendXhrChunk(uploadUrl, new Blob([]), '', `bytes */${totalSize}`, null);
  if (res.status === 200 || res.status === 201) return totalSize;
  if (res.status === 308) {
    const match = /bytes=0-(\d+)/i.exec(res.range);
    return match ? Number(match[1]) + 1 : 0;
  }
  throw new Error(`HTTP_${res.status}`);
}

async function uploadSingleFile(item, uploadUrl, onProgress) {
  const { file, mimeType } = item;
  if (file.size <= CHUNK_SIZE) {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await sendXhrChunk(uploadUrl, file, mimeType, '', loaded => onProgress(loaded));
        if (res.status === 200 || res.status === 201) {
          onProgress(file.size);
          return;
        }
        if (res.status >= 500 || res.status === 429) throw new Error(`HTTP_${res.status}`);
        throw Object.assign(new Error('Serwer odrzucił plik.'), { permanent: true });
      } catch (err) {
        if (err.permanent || attempt === MAX_RETRIES) throw err;
        onProgress(0);
        await sleep(1000 * Math.pow(2, attempt));
      }
    }
    return;
  }

  let offset = 0;
  let retries = 0;
  while (offset < file.size) {
    const end = Math.min(offset + CHUNK_SIZE, file.size);
    const chunk = file.slice(offset, end);
    const rangeHeader = `bytes ${offset}-${end - 1}/${file.size}`;
    try {
      const res = await sendXhrChunk(uploadUrl, chunk, mimeType, rangeHeader, loaded => {
        onProgress(Math.min(file.size, offset + loaded));
      });
      if (res.status === 200 || res.status === 201) {
        offset = file.size;
        onProgress(file.size);
        return;
      }
      if (res.status === 308) {
        const match = /bytes=0-(\d+)/i.exec(res.range);
        offset = match ? Number(match[1]) + 1 : end;
        onProgress(offset);
        retries = 0;
        continue;
      }
      if (res.status >= 500 || res.status === 429) throw new Error(`HTTP_${res.status}`);
      throw Object.assign(new Error(`Błąd wysyłania (${res.status}).`), { permanent: true });
    } catch (err) {
      if (err.permanent || retries >= MAX_RETRIES) throw err;
      retries++;
      await sleep(1000 * Math.pow(2, retries - 1));
      try {
        offset = await queryServerOffset(uploadUrl, file.size);
        onProgress(offset);
      } catch {
        // Przy kolejnej iteracji ponawiamy aktualny fragment.
      }
    }
  }
}

async function processFiles(rawFiles) {
  if (uploading) return;
  const validFiles = Array.from(rawFiles).filter(file => file && file.size > 0);
  if (!validFiles.length) return;

  if (!KONFIGURACJA.endpoint) {
    statusEl.classList.remove('found');
    statusEl.textContent = 'Zbiórka zdjęć i\u00a0filmów zostanie otwarta w\u00a0dniu ślubu. Zachowajcie swoje kadry!';
    filesInput.value = '';
    return;
  }

  const author = guestInput.value.trim().slice(0, 80);
  storageSet('gr_autor', author);
  if (keyInput.value.trim()) storageSet('gr_klucz', keyInput.value.trim());

  uploading = true;
  failedQueue = [];
  retryBtn.hidden = true;
  filesInput.disabled = true;
  uploadLabel.textContent = 'Trwa przesyłanie…';
  statusEl.classList.remove('found');
  progressWrap.hidden = false;
  progressBar.style.width = '0%';

  const items = validFiles.map(file => ({
    file,
    mimeType: file.type || 'application/octet-stream',
    loaded: 0
  }));
  const totalBytes = items.reduce((sum, item) => sum + item.file.size, 0);
  let completedCount = 0;
  let assignedLabel = '';
  let lastStatusTick = 0;

  function renderProgress(force) {
    const now = Date.now();
    const uploadedBytes = items.reduce((sum, item) => sum + item.loaded, 0);
    const percent = totalBytes ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : 0;
    progressBar.style.width = percent + '%';
    if (force || now - lastStatusTick > 350) {
      lastStatusTick = now;
      statusEl.textContent =
        `Przesyłanie: ${completedCount} z\u00a0${items.length} (${percent}% · ${formatBytes(uploadedBytes)} z\u00a0${formatBytes(totalBytes)})…`;
    }
  }

  renderProgress(true);
  await acquireWakeLock();

  try {
    for (let start = 0; start < items.length; start += BATCH_META_SIZE) {
      const batch = items.slice(start, start + BATCH_META_SIZE);
      const currentName = guestInput.value.trim().slice(0, 80);
      const meta = await callBackend({
        action: 'init',
        guestName: currentName,
        files: batch.map(item => ({
          name: item.file.name || 'plik',
          size: item.file.size,
          mimeType: item.mimeType
        }))
      });

      if (currentName) lastSyncedName = currentName;
      assignedLabel = meta.assignedTo || assignedLabel;
      storageSet('gr_wyslano', '1');

      const tasks = batch.map((item, idx) => ({
        item,
        uploadUrl: meta.uploads?.[idx]?.uploadUrl || ''
      }));

      const hasLargeVideo = batch.some(item => item.file.size > LARGE_VIDEO_BYTES);
      const workerCount = hasLargeVideo ? 1 : Math.min(PHOTO_CONCURRENCY, tasks.length);
      let cursor = 0;

      async function worker() {
        while (cursor < tasks.length) {
          const current = tasks[cursor++];
          if (!current.uploadUrl) {
            failedQueue.push(current.item.file);
            continue;
          }
          try {
            await uploadSingleFile(current.item, current.uploadUrl, bytesLoaded => {
              current.item.loaded = bytesLoaded;
              renderProgress(false);
            });
            completedCount++;
            renderProgress(true);
          } catch {
            current.item.loaded = 0;
            failedQueue.push(current.item.file);
            renderProgress(true);
          }
        }
      }

      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }

    const succeeded = items.length - failedQueue.length;
    if (!failedQueue.length) {
      progressBar.style.width = '100%';
      statusEl.classList.add('found');
      const noun = succeeded === 1 ? '1 plik' : (succeeded >= 2 && succeeded <= 4 ? `${succeeded} pliki` : `${succeeded} plików`);
      statusEl.textContent = assignedLabel
        ? `Dziękujemy! Przesłano ${noun} (${assignedLabel}).`
        : `Dziękujemy! Przesłano ${noun}.`;
    } else {
      progressWrap.hidden = true;
      statusEl.textContent =
        `Przesłano ${succeeded} z\u00a0${items.length} plików. Nie udało się wysłać ${failedQueue.length} — sprawdź zasięg i\u00a0spróbuj ponownie.`;
      retryBtn.textContent = `Ponów nieudane pliki (${failedQueue.length})`;
      retryBtn.hidden = false;
    }
  } catch (err) {
    progressWrap.hidden = true;
    if (err.code === 'AUTH') {
      keyBox.hidden = false;
      keyInput.focus();
      statusEl.textContent = 'Wpisz kod z\u00a0tabliczki na stole lub otwórz link bezpośrednio z\u00a0kodu QR.';
    } else {
      statusEl.textContent = navigator.onLine === false
        ? 'Brak połączenia z\u00a0internetem. Sprawdź zasięg i\u00a0spróbuj ponownie.'
        : (err.message || 'Nie udało się rozpocząć przesyłania. Spróbuj ponownie za chwilę.');
      failedQueue = validFiles;
      retryBtn.textContent = `Spróbuj ponownie (${failedQueue.length})`;
      retryBtn.hidden = false;
    }
  } finally {
    uploading = false;
    filesInput.disabled = false;
    filesInput.value = '';
    uploadLabel.textContent = 'Wybierz kolejne zdjęcia i\u00a0filmy';
    await releaseWakeLock();
    if (pendingRename) syncGuestNameIfNeeded();
  }
}

window.addEventListener('beforeunload', event => {
  if (uploading) {
    event.preventDefault();
    event.returnValue = '';
  }
});

guestInput.addEventListener('input', updateSessionNote);
guestInput.addEventListener('change', () => { syncGuestNameIfNeeded(); });
filesInput.addEventListener('change', () => {
  if (filesInput.files?.length) processFiles(filesInput.files);
});
retryBtn.addEventListener('click', () => {
  if (failedQueue.length) {
    const retryFiles = failedQueue.slice();
    processFiles(retryFiles);
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  syncGuestNameIfNeeded();
});

form.addEventListener('dragover', event => {
  event.preventDefault();
  if (!uploading) form.classList.add('dragover');
});
form.addEventListener('dragleave', () => form.classList.remove('dragover'));
form.addEventListener('drop', event => {
  event.preventDefault();
  form.classList.remove('dragover');
  if (!uploading && event.dataTransfer?.files?.length) {
    processFiles(event.dataTransfer.files);
  }
});

updateSessionNote();
form.hidden = false;
if (!KONFIGURACJA.endpoint) {
  uploadLabel.textContent = 'Wybierz zdjęcia i\u00a0filmy';
  statusEl.textContent = 'Zbiórka zdjęć i\u00a0filmów zostanie otwarta w\u00a0dniu ślubu.';
}
