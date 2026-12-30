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

  // Twoje prywatne hasło do podglądu statystyk odwiedzin w przeglądarce:
  // <adres_exec>?widok=statystyki&tajny=TWOJE_HASLO
  // Wpisz własne hasło wyłącznie w edytorze Apps Script (nie commituj go do Git).
  STATS_KEY: '',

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

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (params.widok === 'statystyki') {
    if (!KONFIGURACJA.STATS_KEY || params.tajny !== KONFIGURACJA.STATS_KEY) {
      return HtmlService.createHtmlOutput('<p>Brak dostępu.</p>').setTitle('Statystyki');
    }
    return renderStatsHtml_();
  }
  return jsonResponse_({
    ok: true,
    open: KONFIGURACJA.COLLECTION_OPEN
  });
}

function doPost(e) {
  try {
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

    const action = String(payload.action || 'init');

    if (action === 'visit') {
      const page = sanitizePage_(payload.page);
      if (!page) {
        return jsonResponse_({ ok: false, code: 'BAD_PAGE', message: 'Nieznana podstrona.' });
      }
      recordVisit_(page, Boolean(payload.newPageVisitor), Boolean(payload.newSiteVisitor));
      return jsonResponse_({ ok: true });
    }

    if (!KONFIGURACJA.COLLECTION_OPEN) {
      return jsonResponse_({
        ok: false,
        code: 'CLOSED',
        message: 'Zbiórka zdjęć i filmów została już zakończona. Dziękujemy!'
      });
    }

    const sessionId = sanitizeSessionId_(payload.sessionId);
    const guestName = sanitizeText_(payload.guestName, 60);
    const tableHint = sanitizeTable_(payload.table);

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

// ============================================================================
// Prywatny licznik odwiedzin strony i podstron (widoczny wyłącznie dla Ciebie)
// ============================================================================

const PAGE_LABELS_ = {
  index: 'Strona główna (index.html)',
  plan: 'Szczegółowy plan (plan.html)',
  menu: 'Menu weselne (menu.html)',
  stoliki: 'Wyszukiwarka stolików (stoliki.html)',
  zdjecia: 'Zdjęcia i filmy (zdjecia.html)'
};

function sanitizePage_(value) {
  const key = String(value || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PAGE_LABELS_, key) ? key : '';
}

function loadStats_() {
  const raw = PropertiesService.getScriptProperties().getProperty('LICZNIK_ODWIEDZIN');
  const base = { total: 0, unique: 0, pages: {}, days: {} };
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw);
    return {
      total: Number(parsed.total) || 0,
      unique: Number(parsed.unique) || 0,
      pages: parsed.pages && typeof parsed.pages === 'object' ? parsed.pages : {},
      days: parsed.days && typeof parsed.days === 'object' ? parsed.days : {}
    };
  } catch (e) {
    return base;
  }
}

function recordVisit_(page, newPageVisitor, newSiteVisitor) {
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const stats = loadStats_();
    stats.total += 1;
    if (newSiteVisitor) stats.unique += 1;
    if (!stats.pages[page]) stats.pages[page] = { views: 0, unique: 0 };
    stats.pages[page].views += 1;
    if (newPageVisitor) stats.pages[page].unique += 1;

    const today = Utilities.formatDate(new Date(), 'Europe/Warsaw', 'yyyy-MM-dd');
    stats.days[today] = (stats.days[today] || 0) + 1;

    const dayKeys = Object.keys(stats.days).sort();
    while (dayKeys.length > 90) {
      delete stats.days[dayKeys.shift()];
    }

    PropertiesService.getScriptProperties().setProperty('LICZNIK_ODWIEDZIN', JSON.stringify(stats));
  } finally {
    lock.releaseLock();
  }
}

/**
 * Uruchom ręcznie w edytorze Apps Script, aby zobaczyć bieżące statystyki w logu.
 */
function pokazStatystyki() {
  const stats = loadStats_();
  Logger.log('Łącznie: ' + stats.total + ' odsłon (' + stats.unique + ' unikalnych urządzeń)');
  Object.keys(PAGE_LABELS_).forEach(function(key) {
    const p = stats.pages[key] || { views: 0, unique: 0 };
    Logger.log(' - ' + PAGE_LABELS_[key] + ': ' + p.views + ' odsłon (' + p.unique + ' unikalnych)');
  });
  const days = Object.keys(stats.days).sort().reverse().slice(0, 14);
  if (days.length) {
    Logger.log('Ostatnie dni:');
    days.forEach(function(d) { Logger.log('   ' + d + ': ' + stats.days[d]); });
  }
}

/**
 * Uruchom ręcznie w edytorze Apps Script, jeśli chcesz wyzerować licznik po testach.
 */
function wyzerujStatystyki() {
  PropertiesService.getScriptProperties().deleteProperty('LICZNIK_ODWIEDZIN');
  Logger.log('Licznik odwiedzin został wyzerowany.');
}

function renderStatsHtml_() {
  const stats = loadStats_();
  const pageRows = Object.keys(PAGE_LABELS_).map(function(key) {
    const p = stats.pages[key] || { views: 0, unique: 0 };
    return '<tr><td>' + PAGE_LABELS_[key] + '</td><td>' + p.views + '</td><td>' + p.unique + '</td></tr>';
  }).join('');

  const dayKeys = Object.keys(stats.days).sort().reverse().slice(0, 30);
  const dayRows = dayKeys.length
    ? dayKeys.map(function(d) { return '<tr><td>' + d + '</td><td>' + stats.days[d] + '</td></tr>'; }).join('')
    : '<tr><td colspan="2">Brak zapisanych odwiedzin.</td></tr>';

  const html = '<!doctype html><html lang="pl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Statystyki odwiedzin · Gosia i Robert</title>' +
    '<style>' +
    'body{margin:0;padding:2rem 1rem;background:#fffcf8;color:#38312d;font:16px/1.6 Georgia,serif}' +
    'main{max-width:42rem;margin:auto;background:#fff;border:1px solid #e5d8c5;padding:1.75rem}' +
    'h1{margin:0 0 .5rem;color:#795225;font-weight:400}' +
    'h2{margin:1.75rem 0 .6rem;font-size:1.25rem;color:#795225;font-weight:400}' +
    '.summary{display:flex;gap:1.5rem;flex-wrap:wrap;margin:1rem 0;padding:1rem;background:#fffcf8;border:1px solid #eadfce;font-family:sans-serif}' +
    '.summary b{display:block;font-size:1.75rem;color:#795225}' +
    'table{width:100%;border-collapse:collapse;font-family:sans-serif;font-size:.95rem}' +
    'th,td{padding:.55rem .5rem;border-bottom:1px solid #efe6da;text-align:left}' +
    'th:not(:first-child),td:not(:first-child){text-align:right}' +
    '</style></head><body><main>' +
    '<h1>Statystyki odwiedzin</h1>' +
    '<div class="summary">' +
    '<div><b>' + stats.total + '</b>Łącznie odsłon</div>' +
    '<div><b>' + stats.unique + '</b>Unikalnych urządzeń</div>' +
    '</div>' +
    '<h2>Podstrony</h2>' +
    '<table><thead><tr><th>Strona</th><th>Odsłony</th><th>Unikalne</th></tr></thead><tbody>' + pageRows + '</tbody></table>' +
    '<h2>Ostatnie 30 dni</h2>' +
    '<table><thead><tr><th>Data</th><th>Odsłony</th></tr></thead><tbody>' + dayRows + '</tbody></table>' +
    '</main></body></html>';

  return HtmlService.createHtmlOutput(html).setTitle('Statystyki odwiedzin · Gosia i Robert');
}
