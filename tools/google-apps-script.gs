/**
 * Mostek przyjmujący zdjęcia i filmy od gości weselnych na prywatny Google Drive (5 TB).
 *
 * Wdrożenie na koncie Google z Dyskiem 5 TB:
 * 1. Otwórz https://script.google.com i kliknij „Nowy projekt”.
 * 2. Zastąp zawartość pliku Code.gs tym kodem i zapisz (Ctrl+S).
 * 3. Na górnym pasku wybierz funkcję „przygotujFolder” i kliknij „Uruchom” (przyznaj uprawnienia).
 *    Skrypt utworzy prywatny katalog na Twoim Dysku (widoczny wyłącznie dla Ciebie) i wypisze do niego link.
 * 4. Kliknij „Wdróż” -> „Nowe wdrożenie” -> typ: „Aplikacja internetowa”:
 *    - Wykonuj jako: Ja (właściciel konta 5 TB)
 *    - Kto ma dostęp: Każdy
 * 5. Skopiuj wygenerowany adres Web App (kończący się na /exec) i wklej go w pole `endpoint`
 *    w pliku assets/js/zdjecia.js.
 */

const KONFIGURACJA = {
  // Opcjonalnie wpisz ID własnego folderu z paska adresu Google Drive.
  // Jeśli zostawisz puste, funkcja przygotujFolder() utworzy go automatycznie.
  ROOT_FOLDER_ID: '',
  ROOT_FOLDER_NAME: 'Wesele Gosi i Roberta – Zdjęcia gości',

  // Klucz zgodny z polem `klucz` w assets/js/zdjecia.js oraz parametrem ?k= w kodzie QR:
  EXPECTED_KEY: 'gr2027-9f4k2m8x',

  // Dozwolone źródła zapytań przeglądarkowych (CORS dla Google Drive Resumable Upload):
  ALLOWED_ORIGINS: [
    'https://gosiairobert.pl',
    'https://www.gosiairobert.pl',
    'https://szafranr.github.io',
    'http://127.0.0.1:8000'
  ],

  // Po zakończeniu zbiórki przestaw na false (lub wyłącz wdrożenie w panelu Apps Script):
  COLLECTION_OPEN: true,

  MAX_FILES_PER_BATCH: 15,
  MAX_FILE_BYTES: 10 * 1024 * 1024 * 1024 // 10 GB na pojedynczy plik wideo
};

/**
 * Uruchom tę funkcję ręcznie jeden raz w edytorze Apps Script,
 * aby autoryzować skrypt i utworzyć prywatny folder główny na Dysku Google.
 */
function przygotujFolder() {
  const root = getRootFolder_();
  root.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  Logger.log('Prywatny folder zbiórki jest gotowy: ' + root.getUrl());
}

function doGet() {
  return jsonResponse_({
    ok: true,
    open: KONFIGURACJA.COLLECTION_OPEN
  });
}

function doPost(e) {
  try {
    if (!KONFIGURACJA.COLLECTION_OPEN) {
      return jsonResponse_({
        ok: false,
        code: 'CLOSED',
        message: 'Zbiórka zdjęć i filmów została już zakończona. Dziękujemy!'
      });
    }

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, code: 'BAD_REQUEST', message: 'Brak danych zapytania.' });
    }

    const payload = JSON.parse(e.postData.contents);
    const providedKey = String(payload.key || '').trim();
    if (KONFIGURACJA.EXPECTED_KEY && providedKey !== KONFIGURACJA.EXPECTED_KEY) {
      return jsonResponse_({
        ok: false,
        code: 'AUTH',
        message: 'Nieprawidłowy kod dostępu.'
      });
    }

    const origin = String(payload.origin || '').trim();
    if (KONFIGURACJA.ALLOWED_ORIGINS.length && KONFIGURACJA.ALLOWED_ORIGINS.indexOf(origin) === -1) {
      return jsonResponse_({
        ok: false,
        code: 'ORIGIN',
        message: 'Niedozwolony adres źródłowy strony.'
      });
    }

    const sessionId = sanitizeSessionId_(payload.sessionId);
    const guestName = sanitizeText_(payload.guestName, 60);
    const tableHint = sanitizeTable_(payload.table);
    const action = String(payload.action || 'init');

    if (action === 'rename') {
      const updated = getOrCreateSessionFolder_(sessionId, guestName, tableHint, false);
      return jsonResponse_({
        ok: true,
        assignedTo: updated ? updated.label : ''
      });
    }

    const files = Array.isArray(payload.files) ? payload.files : [];
    if (!files.length || files.length > KONFIGURACJA.MAX_FILES_PER_BATCH) {
      return jsonResponse_({
        ok: false,
        code: 'BATCH_LIMIT',
        message: 'Nieprawidłowa liczba plików w paczce.'
      });
    }

    for (let i = 0; i < files.length; i++) {
      const size = Number(files[i].size || 0);
      if (!isFinite(size) || size <= 0 || size > KONFIGURACJA.MAX_FILE_BYTES) {
        return jsonResponse_({
          ok: false,
          code: 'SIZE_LIMIT',
          message: 'Jeden z plików ma nieprawidłowy rozmiar lub przekracza limit 10 GB.'
        });
      }
    }

    const folderInfo = getOrCreateSessionFolder_(sessionId, guestName, tableHint, true);
    const token = ScriptApp.getOAuthToken();
    const stamp = Utilities.formatDate(new Date(), 'Europe/Warsaw', 'yyyyMMdd_HHmmss');

    const requests = files.map(function(file, index) {
      const cleanName = sanitizeFileName_(file.name);
      const seq = ('0' + (index + 1)).slice(-2);
      const storedName = stamp + '_' + seq + '_' + cleanName;
      const mimeType = sanitizeMimeType_(file.mimeType);
      const size = Math.floor(Number(file.size));

      const headers = {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(size)
      };
      if (origin) headers['Origin'] = origin;

      return {
        url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
        method: 'post',
        headers: headers,
        payload: JSON.stringify({
          name: storedName,
          parents: [folderInfo.id]
        }),
        muteHttpExceptions: true
      };
    });

    const responses = UrlFetchApp.fetchAll(requests);
    const uploads = responses.map(function(res) {
      const code = res.getResponseCode();
      if (code !== 200 && code !== 201) {
        throw new Error('Błąd inicjalizacji sesji Google Drive (' + code + ').');
      }
      const headers = res.getAllHeaders();
      const location = headers['Location'] || headers['location'] || '';
      return { uploadUrl: Array.isArray(location) ? location[0] : location };
    });

    return jsonResponse_({
      ok: true,
      assignedTo: folderInfo.label,
      uploads: uploads
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      code: 'SERVER_ERROR',
      message: 'Chwilowy błąd serwera przesyłania. Spróbuj ponownie za chwilę.'
    });
  }
}

function getRootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const configuredId = KONFIGURACJA.ROOT_FOLDER_ID || props.getProperty('ROOT_FOLDER_ID') || '';
  if (configuredId) {
    try {
      const existing = DriveApp.getFolderById(configuredId);
      if (!existing.isTrashed()) return existing;
    } catch (e) {
      // Jeśli folder został usunięty, utworzymy nowy poniżej.
    }
  }
  const created = DriveApp.createFolder(KONFIGURACJA.ROOT_FOLDER_NAME);
  created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  props.setProperty('ROOT_FOLDER_ID', created.getId());
  return created;
}

function getOrCreateSessionFolder_(sessionId, guestName, tableHint, createIfMissing) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const props = PropertiesService.getScriptProperties();
    const propKey = 'sesja_' + sessionId;
    const rawSaved = props.getProperty(propKey);
    let saved = null;
    if (rawSaved) {
      try {
        saved = JSON.parse(rawSaved);
      } catch (e) {
        saved = null;
      }
    }

    const createdStamp = (saved && saved.created)
      ? saved.created
      : Utilities.formatDate(new Date(), 'Europe/Warsaw', 'dd.MM HH.mm');
    const effectiveAuthor = guestName || (saved && saved.author) || '';
    const effectiveTable = tableHint || (saved && saved.table) || '';
    const shortId = sessionId.slice(0, 6);
    const tablePart = effectiveTable ? ' · stolik ' + effectiveTable : '';

    const desiredName = effectiveAuthor
      ? (effectiveAuthor + tablePart + ' [sesja ' + shortId + ']')
      : ('Sesja ' + shortId + tablePart + ' (' + createdStamp + ')');

    const label = effectiveAuthor
      ? effectiveAuthor
      : (effectiveTable ? ('stolik ' + effectiveTable + ', sesja ' + shortId) : ('sesja ' + shortId));

    let folder = null;
    if (saved && saved.id) {
      try {
        const candidate = DriveApp.getFolderById(saved.id);
        if (!candidate.isTrashed()) folder = candidate;
      } catch (e) {
        folder = null;
      }
    }

    if (!folder) {
      if (!createIfMissing) return null;
      const root = getRootFolder_();
      folder = root.createFolder(desiredName);
    } else if (folder.getName() !== desiredName) {
      folder.setName(desiredName);
    }

    props.setProperty(propKey, JSON.stringify({
      id: folder.getId(),
      created: createdStamp,
      author: effectiveAuthor,
      table: effectiveTable
    }));

    return {
      id: folder.getId(),
      label: label
    };
  } finally {
    lock.releaseLock();
  }
}

function sanitizeSessionId_(value) {
  const cleaned = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
  if (cleaned.length >= 6) return cleaned;
  return Utilities.getUuid().replace(/-/g, '').slice(0, 8);
}

function sanitizeTable_(value) {
  const cleaned = String(value || '').trim();
  return /^[0-9]{1,2}$/.test(cleaned) ? cleaned : '';
}

function sanitizeText_(value, maxLen) {
  return String(value || '')
    .replace(/[\u0000-\u001F\u007F/\\<>:"|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeFileName_(value) {
  const base = String(value || 'plik')
    .split(/[/\\]/).pop()
    .replace(/[\u0000-\u001F\u007F<>:"|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return base || 'plik';
}

function sanitizeMimeType_(value) {
  const mime = String(value || '').trim().toLowerCase();
  return /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(mime)
    ? mime
    : 'application/octet-stream';
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
