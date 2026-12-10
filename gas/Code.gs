/**
 * Backend Google Apps Script untuk PWA Catatan Tabel Harian
 *
 * Cara pasang:
 * 1. Buat Google Sheets baru -> Extensions -> Apps Script.
 * 2. Tempel seluruh isi file ini ke Code.gs lalu Simpan.
 * 3. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin URL Web App (/exec) ke menu Pengaturan Cloud di aplikasi.
 * 5. PIN tidak perlu ditulis di sini: PIN pertama yang Anda masukkan
 *    dari aplikasi otomatis disimpan (ter-hash SHA-256) di Script Properties.
 *
 * Jika lupa PIN: jalankan fungsi resetPin() sekali dari editor Apps Script
 * (data catatan di Spreadsheet tidak akan terhapus).
 */

const SHEET_META = 'Meta';
const SHEET_ENTRIES = 'Entries';
const PROP_PIN_HASH = 'CATATAN_PIN_HASH';
const PROP_PIN_SALT = 'CATATAN_PIN_SALT';
const MIN_PIN_LENGTH = 4;

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const pin = String(body.pin || '').trim();
    const action = String(body.action || '');

    if (pin.length < MIN_PIN_LENGTH) {
      return jsonOut({
        ok: false,
        error: 'PIN minimal ' + MIN_PIN_LENGTH + ' karakter.',
      });
    }

    const pinCheck = verifyOrInitializePin(pin);
    if (!pinCheck.ok) {
      return jsonOut({ ok: false, error: pinCheck.error });
    }

    if (action === 'change_pin') {
      const newPin = String(body.newPin || '').trim();
      if (newPin.length < MIN_PIN_LENGTH) {
        return jsonOut({
          ok: false,
          error: 'PIN baru minimal ' + MIN_PIN_LENGTH + ' karakter.',
        });
      }
      storePin(newPin);
      return jsonOut({ ok: true });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const metaSheet = getOrCreateSheet(ss, SHEET_META, ['key', 'value', 'updatedAt']);
    const entriesSheet = getOrCreateSheet(ss, SHEET_ENTRIES, ['date', 'entry', 'updatedAt']);

    if (action === 'load') {
      const meta = readTemplate(metaSheet);
      const entryData = readEntries(entriesSheet);
      return jsonOut({
        ok: true,
        pinInitialized: pinCheck.initialized,
        template: meta.template,
        templateUpdatedAt: meta.templateUpdatedAt,
        entries: entryData.entries,
        entriesUpdatedAt: entryData.entriesUpdatedAt,
      });
    }

    if (action === 'save_template') {
      writeTemplate(metaSheet, body.template, Number(body.updatedAt) || Date.now());
      return jsonOut({ ok: true });
    }

    if (action === 'save_entry') {
      if (!body.date) {
        return jsonOut({ ok: false, error: 'Tanggal wajib diisi.' });
      }
      upsertEntry(
        entriesSheet,
        String(body.date),
        body.entry || {},
        Number(body.updatedAt) || Date.now()
      );
      return jsonOut({ ok: true });
    }

    if (action === 'save_all') {
      const ts = Number(body.updatedAt) || Date.now();
      writeTemplate(metaSheet, body.template, ts);
      replaceAllEntries(entriesSheet, body.entries || {}, ts);
      return jsonOut({ ok: true });
    }

    return jsonOut({ ok: false, error: 'Aksi tidak dikenal.' });
  } catch (err) {
    return jsonOut({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Jalankan fungsi ini dari editor Apps Script hanya jika Anda lupa PIN.
 * Data catatan di Spreadsheet tidak akan terhapus; Anda bisa mengatur PIN baru dari aplikasi.
 */
function resetPin() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty(PROP_PIN_HASH);
  props.deleteProperty(PROP_PIN_SALT);
}

function verifyOrInitializePin(pin) {
  const props = PropertiesService.getScriptProperties();
  const savedHash = props.getProperty(PROP_PIN_HASH);
  const savedSalt = props.getProperty(PROP_PIN_SALT);

  if (!savedHash || !savedSalt) {
    storePin(pin);
    return { ok: true, initialized: true };
  }

  const candidateHash = hashPin(savedSalt, pin);
  if (candidateHash !== savedHash) {
    return { ok: false, error: 'PIN Rahasia salah. Periksa kembali PIN Anda.' };
  }

  return { ok: true, initialized: false };
}

function storePin(pin) {
  const props = PropertiesService.getScriptProperties();
  const salt = Utilities.getUuid();
  const hash = hashPin(salt, pin);
  props.setProperties({
    [PROP_PIN_SALT]: salt,
    [PROP_PIN_HASH]: hash,
  });
}

function hashPin(salt, pin) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + pin,
    Utilities.Charset.UTF_8
  );
  return digest
    .map(function (b) {
      return ('0' + ((b + 256) % 256).toString(16)).slice(-2);
    })
    .join('');
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
  }
  return sheet;
}

function readTemplate(sheet) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === 'template' && rows[i][1]) {
      return {
        template: JSON.parse(rows[i][1]),
        templateUpdatedAt: Number(rows[i][2]) || 0,
      };
    }
  }
  return { template: null, templateUpdatedAt: 0 };
}

function writeTemplate(sheet, template, updatedAt) {
  const rows = sheet.getDataRange().getValues();
  const payload = JSON.stringify(template || { columns: [], rows: [] });
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === 'template') {
      sheet.getRange(i + 1, 2, 1, 2).setValues([[payload, updatedAt]]);
      return;
    }
  }
  sheet.appendRow(['template', payload, updatedAt]);
}

function readEntries(sheet) {
  const rows = sheet.getDataRange().getValues();
  const entries = {};
  const entriesUpdatedAt = {};
  for (let i = 1; i < rows.length; i++) {
    const date = String(rows[i][0] || '').trim();
    if (!date) continue;
    entries[date] = rows[i][1] ? JSON.parse(rows[i][1]) : {};
    entriesUpdatedAt[date] = Number(rows[i][2]) || 0;
  }
  return { entries: entries, entriesUpdatedAt: entriesUpdatedAt };
}

function upsertEntry(sheet, date, entry, updatedAt) {
  const rows = sheet.getDataRange().getValues();
  const payload = JSON.stringify(entry || {});
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === date) {
      sheet.getRange(i + 1, 2, 1, 2).setValues([[payload, updatedAt]]);
      return;
    }
  }
  sheet.appendRow([date, payload, updatedAt]);
}

function replaceAllEntries(sheet, entriesObj, updatedAt) {
  sheet.clearContents();
  sheet.appendRow(['date', 'entry', 'updatedAt']);
  const dates = Object.keys(entriesObj).sort();
  if (dates.length === 0) return;
  const rows = dates.map(function (d) {
    return [d, JSON.stringify(entriesObj[d] || {}), updatedAt];
  });
  sheet.getRange(2, 1, rows.length, 3).setValues(rows);
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
