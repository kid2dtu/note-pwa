/**
 * Backend Google Apps Script (Multi-User + Admin Terproteksi) untuk PWA Catatan Tabel Harian
 *
 * Tab otomatis di Google Sheets: Users, Meta, Entries.
 *
 * Cara update bila sudah pernah deploy:
 * 1. Tempel kode ini ke Code.gs lalu Save (Ctrl+S).
 * 2. Klik Deploy -> Manage deployments -> ikon Pensil (Edit) -> Version: New version -> Deploy
 *    (agar URL /exec tetap sama).
 *
 * Cara menyetel Sandi Admin (wajib 1x sebelum memakai halaman Admin web):
 * - Refresh Google Sheets -> klik menu atas "Admin Catatan" -> "Atur Sandi Panel Admin", ATAU
 * - Jalankan fungsi setAdminSecret('SandiRahasiaMinimal6Karakter') dari editor Apps Script.
 */

const SHEET_USERS = 'Users';
const SHEET_META = 'Meta';
const SHEET_ENTRIES = 'Entries';
const PROP_ADMIN_SALT = 'CATATAN_ADMIN_SALT';
const PROP_ADMIN_HASH = 'CATATAN_ADMIN_HASH';
const MIN_PIN_LENGTH = 4;
const MIN_ADMIN_SECRET_LENGTH = 6;

/** Menambahkan menu khusus pemilik langsung di bar atas Google Sheets */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Admin Catatan')
    .addItem('Reset PIN Pengguna...', 'menuResetUserPin')
    .addItem('Atur / Ganti Sandi Panel Admin...', 'menuSetAdminSecret')
    .addToUi();
}

function menuResetUserPin() {
  const ui = SpreadsheetApp.getUi();
  const userResp = ui.prompt(
    'Reset PIN Pengguna',
    'Masukkan Nama Pengguna (username) yang ingin direset PIN-nya:',
    ui.ButtonSet.OK_CANCEL
  );
  if (userResp.getSelectedButton() !== ui.Button.OK) return;

  const pinResp = ui.prompt(
    'PIN Baru',
    'Masukkan PIN baru (minimal ' + MIN_PIN_LENGTH + ' karakter):',
    ui.ButtonSet.OK_CANCEL
  );
  if (pinResp.getSelectedButton() !== ui.Button.OK) return;

  try {
    resetUserPin(userResp.getResponseText(), pinResp.getResponseText());
    ui.alert('Berhasil', 'PIN pengguna berhasil direset. Catatan pengguna tetap utuh.', ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('Gagal', String((err && err.message) || err), ui.ButtonSet.OK);
  }
}

function menuSetAdminSecret() {
  const ui = SpreadsheetApp.getUi();
  const resp = ui.prompt(
    'Sandi Panel Admin',
    'Masukkan Sandi Panel Admin (minimal ' + MIN_ADMIN_SECRET_LENGTH + ' karakter):',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() !== ui.Button.OK) return;

  try {
    setAdminSecret(resp.getResponseText());
    ui.alert(
      'Berhasil',
      'Sandi Panel Admin berhasil disimpan (ter-hash SHA-256 di Script Properties).',
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert('Gagal', String((err && err.message) || err), ui.ButtonSet.OK);
  }
}

/**
 * Jalankan sekali dari editor Apps Script atau lewat menu "Admin Catatan" di Sheets
 * untuk mengatur / mengganti Sandi Panel Admin.
 */
function setAdminSecret(secret) {
  const clean = String(secret || '').trim();
  if (clean.length < MIN_ADMIN_SECRET_LENGTH) {
    throw new Error('Sandi Panel Admin minimal ' + MIN_ADMIN_SECRET_LENGTH + ' karakter.');
  }
  const props = PropertiesService.getScriptProperties();
  const salt = Utilities.getUuid();
  const hash = hashPin(salt, clean);
  props.setProperties({
    [PROP_ADMIN_SALT]: salt,
    [PROP_ADMIN_HASH]: hash,
  });
}

function verifyAdminSecret(secret) {
  const clean = String(secret || '').trim();
  const props = PropertiesService.getScriptProperties();
  const savedSalt = props.getProperty(PROP_ADMIN_SALT);
  const savedHash = props.getProperty(PROP_ADMIN_HASH);

  if (!savedSalt || !savedHash) {
    return {
      ok: false,
      error:
        'Sandi Admin belum diatur. Buka Google Sheets -> menu "Admin Catatan" -> "Atur Sandi Panel Admin" terlebih dahulu.',
    };
  }
  if (!clean || hashPin(savedSalt, clean) !== savedHash) {
    return { ok: false, error: 'Akses ditolak. Sandi Admin salah.' };
  }
  return { ok: true };
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = String(body.action || '');

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const usersSheet = getOrCreateSheet(ss, SHEET_USERS, ['username', 'pinSalt', 'pinHash', 'createdAt']);
    const metaSheet = getOrCreateSheet(ss, SHEET_META, ['username', 'key', 'value', 'updatedAt']);
    const entriesSheet = getOrCreateSheet(ss, SHEET_ENTRIES, ['username', 'date', 'entry', 'updatedAt']);

    // --- Endpoint Khusus Admin (terproteksi Sandi Admin di Script Properties) ---
    if (action === 'admin_list_users') {
      const check = verifyAdminSecret(body.adminSecret);
      if (!check.ok) return jsonOut({ ok: false, error: check.error });
      return jsonOut({
        ok: true,
        users: listAllUsersSummary(ss, usersSheet, entriesSheet),
      });
    }

    if (action === 'admin_reset_pin') {
      const check = verifyAdminSecret(body.adminSecret);
      if (!check.ok) return jsonOut({ ok: false, error: check.error });
      const targetUsername = normalizeUsername(body.targetUsername);
      const newPin = String(body.newPin || '').trim();
      if (!targetUsername) {
        return jsonOut({ ok: false, error: 'Nama pengguna tidak valid.' });
      }
      if (newPin.length < MIN_PIN_LENGTH) {
        return jsonOut({ ok: false, error: 'PIN baru minimal ' + MIN_PIN_LENGTH + ' karakter.' });
      }
      const user = findUser(usersSheet, targetUsername);
      if (!user) {
        return jsonOut({ ok: false, error: 'Pengguna "' + targetUsername + '" tidak ditemukan.' });
      }
      updateUserPin(usersSheet, user.rowIndex, newPin);
      return jsonOut({ ok: true });
    }

    if (action === 'admin_delete_user') {
      const check = verifyAdminSecret(body.adminSecret);
      if (!check.ok) return jsonOut({ ok: false, error: check.error });
      const targetUsername = normalizeUsername(body.targetUsername);
      if (!targetUsername) {
        return jsonOut({ ok: false, error: 'Nama pengguna tidak valid.' });
      }
      const user = findUser(usersSheet, targetUsername);
      if (!user) {
        return jsonOut({ ok: false, error: 'Pengguna "' + targetUsername + '" tidak ditemukan.' });
      }
      deleteUserCompletely(usersSheet, metaSheet, entriesSheet, targetUsername);
      return jsonOut({ ok: true });
    }

    // --- Endpoint Pengguna Reguler ---
    const username = normalizeUsername(body.username);
    const pin = String(body.pin || '').trim();

    if (!username) {
      return jsonOut({
        ok: false,
        error: 'Nama pengguna wajib diisi (3-32 karakter: huruf, angka, titik, _ atau -).',
      });
    }

    if (pin.length < MIN_PIN_LENGTH) {
      return jsonOut({
        ok: false,
        error: 'PIN minimal ' + MIN_PIN_LENGTH + ' karakter.',
      });
    }

    if (action === 'register') {
      const existing = findUser(usersSheet, username);
      if (existing) {
        return jsonOut({
          ok: false,
          error: 'Nama pengguna "' + username + '" sudah terdaftar. Silakan masuk atau pilih nama lain.',
        });
      }
      createUser(usersSheet, username, pin);
      return jsonOut({
        ok: true,
        username: username,
        registered: true,
      });
    }

    const auth = verifyUser(usersSheet, username, pin);
    if (!auth.ok) {
      return jsonOut({ ok: false, error: auth.error });
    }

    if (action === 'change_pin') {
      const newPin = String(body.newPin || '').trim();
      if (newPin.length < MIN_PIN_LENGTH) {
        return jsonOut({
          ok: false,
          error: 'PIN baru minimal ' + MIN_PIN_LENGTH + ' karakter.',
        });
      }
      updateUserPin(usersSheet, auth.rowIndex, newPin);
      return jsonOut({ ok: true });
    }

    if (action === 'load') {
      const meta = readUserTemplate(metaSheet, username);
      const entryData = readUserEntries(ss, entriesSheet, username);
      return jsonOut({
        ok: true,
        username: username,
        template: meta.template,
        templateUpdatedAt: meta.templateUpdatedAt,
        entries: entryData.entries,
        entriesUpdatedAt: entryData.entriesUpdatedAt,
      });
    }

    if (action === 'save_template') {
      writeUserTemplate(metaSheet, username, body.template, Number(body.updatedAt) || Date.now());
      return jsonOut({ ok: true });
    }

    if (action === 'save_entry') {
      if (!body.date) {
        return jsonOut({ ok: false, error: 'Tanggal wajib diisi.' });
      }
      upsertUserEntry(
        ss,
        entriesSheet,
        username,
        String(body.date).trim(),
        body.entry || {},
        Number(body.updatedAt) || Date.now()
      );
      return jsonOut({ ok: true });
    }

    if (action === 'save_all') {
      const ts = Number(body.updatedAt) || Date.now();
      writeUserTemplate(metaSheet, username, body.template, ts);
      replaceAllUserEntries(ss, entriesSheet, username, body.entries || {}, ts);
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
 * Helper admin di editor Apps Script jika ada pengguna yang lupa PIN.
 * Contoh: resetUserPin('budi', '1234')
 */
function resetUserPin(targetUsername, newPin) {
  const uname = normalizeUsername(targetUsername);
  const cleanPin = String(newPin || '').trim();
  if (!uname || cleanPin.length < MIN_PIN_LENGTH) {
    throw new Error('Username tidak valid atau PIN baru kurang dari ' + MIN_PIN_LENGTH + ' karakter.');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const usersSheet = getOrCreateSheet(ss, SHEET_USERS, ['username', 'pinSalt', 'pinHash', 'createdAt']);
  const user = findUser(usersSheet, uname);
  if (!user) {
    throw new Error('Pengguna "' + uname + '" tidak ditemukan.');
  }
  updateUserPin(usersSheet, user.rowIndex, cleanPin);
}

function normalizeSheetDate(val, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  const s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (s) {
    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      return Utilities.formatDate(parsed, tz, 'yyyy-MM-dd');
    }
  }
  return s;
}

function listAllUsersSummary(ss, usersSheet, entriesSheet) {
  const tz = ss.getSpreadsheetTimeZone();
  const userRows = usersSheet.getDataRange().getValues();
  const entryRows = entriesSheet.getDataRange().getValues();
  const uniqueDatesByUser = {};

  for (let i = 1; i < entryRows.length; i++) {
    const uname = String(entryRows[i][0] || '').trim().toLowerCase();
    const dateStr = normalizeSheetDate(entryRows[i][1], tz);
    if (!uname || !dateStr) continue;
    if (!uniqueDatesByUser[uname]) uniqueDatesByUser[uname] = {};
    uniqueDatesByUser[uname][dateStr] = true;
  }

  const result = [];
  for (let i = 1; i < userRows.length; i++) {
    const uname = String(userRows[i][0] || '').trim().toLowerCase();
    if (!uname) continue;
    result.push({
      username: uname,
      createdAt: Number(userRows[i][3]) || 0,
      entryDays: uniqueDatesByUser[uname] ? Object.keys(uniqueDatesByUser[uname]).length : 0,
    });
  }
  return result;
}

function deleteUserCompletely(usersSheet, metaSheet, entriesSheet, targetUsername) {
  removeRowsByFirstCol(usersSheet, targetUsername, ['username', 'pinSalt', 'pinHash', 'createdAt']);
  removeRowsByFirstCol(metaSheet, targetUsername, ['username', 'key', 'value', 'updatedAt']);
  removeRowsByFirstCol(entriesSheet, targetUsername, ['username', 'date', 'entry', 'updatedAt']);
}

function removeRowsByFirstCol(sheet, targetUsername, headers) {
  const rows = sheet.getDataRange().getValues();
  const kept = [];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() !== targetUsername) {
      kept.push(rows[i]);
    }
  }
  sheet.clearContents();
  sheet.appendRow(headers);
  if (kept.length > 0) {
    sheet.getRange(2, 1, kept.length, headers.length).setValues(kept);
  }
}

function normalizeUsername(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(cleaned)) return '';
  return cleaned;
}

function findUser(sheet, username) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() === username) {
      return {
        rowIndex: i + 1,
        username: username,
        salt: String(rows[i][1] || ''),
        hash: String(rows[i][2] || ''),
      };
    }
  }
  return null;
}

function createUser(sheet, username, pin) {
  const salt = Utilities.getUuid();
  const hash = hashPin(salt, pin);
  sheet.appendRow([username, salt, hash, Date.now()]);
}

function updateUserPin(sheet, rowIndex, newPin) {
  const salt = Utilities.getUuid();
  const hash = hashPin(salt, newPin);
  sheet.getRange(rowIndex, 2, 1, 2).setValues([[salt, hash]]);
}

function verifyUser(sheet, username, pin) {
  const user = findUser(sheet, username);
  if (!user) {
    return {
      ok: false,
      error: 'Akun "' + username + '" tidak ditemukan. Periksa nama pengguna atau daftar akun baru.',
    };
  }
  const candidateHash = hashPin(user.salt, pin);
  if (candidateHash !== user.hash) {
    return { ok: false, error: 'PIN Rahasia salah. Periksa kembali PIN Anda.' };
  }
  return { ok: true, rowIndex: user.rowIndex };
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
    return sheet;
  }
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) {
    sheet.appendRow(headers);
    return sheet;
  }
  const firstHeader = String(sheet.getRange(1, 1).getValue() || '').trim();
  if (firstHeader !== headers[0]) {
    sheet.clearContents();
    sheet.appendRow(headers);
  }
  return sheet;
}

function readUserTemplate(sheet, username) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (
      String(rows[i][0] || '').trim().toLowerCase() === username &&
      rows[i][1] === 'template' &&
      rows[i][2]
    ) {
      return {
        template: JSON.parse(rows[i][2]),
        templateUpdatedAt: Number(rows[i][3]) || 0,
      };
    }
  }
  return { template: null, templateUpdatedAt: 0 };
}

function writeUserTemplate(sheet, username, template, updatedAt) {
  const rows = sheet.getDataRange().getValues();
  const payload = JSON.stringify(template || { columns: [], rows: [] });
  for (let i = 1; i < rows.length; i++) {
    if (
      String(rows[i][0] || '').trim().toLowerCase() === username &&
      rows[i][1] === 'template'
    ) {
      sheet.getRange(i + 1, 3, 1, 2).setValues([[payload, updatedAt]]);
      return;
    }
  }
  sheet.appendRow([username, 'template', payload, updatedAt]);
}

function readUserEntries(ss, sheet, username) {
  const tz = ss.getSpreadsheetTimeZone();
  const rows = sheet.getDataRange().getValues();
  const entries = {};
  const entriesUpdatedAt = {};
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() !== username) continue;
    const date = normalizeSheetDate(rows[i][1], tz);
    if (!date) continue;
    const ts = Number(rows[i][3]) || 0;
    // Jika ada baris duplikat dari versi lama, selalu ambil yang timestamp-nya paling baru
    if (entriesUpdatedAt[date] !== undefined && ts < entriesUpdatedAt[date]) {
      continue;
    }
    entries[date] = rows[i][2] ? JSON.parse(rows[i][2]) : {};
    entriesUpdatedAt[date] = ts;
  }
  return { entries: entries, entriesUpdatedAt: entriesUpdatedAt };
}

function upsertUserEntry(ss, sheet, username, date, entry, updatedAt) {
  const tz = ss.getSpreadsheetTimeZone();
  const rows = sheet.getDataRange().getValues();
  const payload = JSON.stringify(entry || {});
  const matchingRowIndices = [];

  for (let i = 1; i < rows.length; i++) {
    if (
      String(rows[i][0] || '').trim().toLowerCase() === username &&
      normalizeSheetDate(rows[i][1], tz) === date
    ) {
      matchingRowIndices.push(i + 1);
    }
  }

  if (matchingRowIndices.length > 0) {
    // Perbarui baris pertama (paksa tanggal jadi teks murni dengan apostrof)
    sheet.getRange(matchingRowIndices[0], 2, 1, 3).setValues([["'" + date, payload, updatedAt]]);
    // Hapus baris duplikat lama (dari bawah ke atas) jika ada
    for (let j = matchingRowIndices.length - 1; j >= 1; j--) {
      sheet.deleteRow(matchingRowIndices[j]);
    }
    return;
  }

  sheet.appendRow([username, "'" + date, payload, updatedAt]);
}

function replaceAllUserEntries(ss, sheet, username, entriesObj, updatedAt) {
  const tz = ss.getSpreadsheetTimeZone();
  const rows = sheet.getDataRange().getValues();
  const keptRows = [];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() !== username) {
      const normalizedOtherDate = normalizeSheetDate(rows[i][1], tz);
      keptRows.push([rows[i][0], "'" + normalizedOtherDate, rows[i][2], rows[i][3]]);
    }
  }

  const dates = Object.keys(entriesObj).sort();
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    keptRows.push([username, "'" + d, JSON.stringify(entriesObj[d] || {}), updatedAt]);
  }

  sheet.clearContents();
  sheet.appendRow(['username', 'date', 'entry', 'updatedAt']);
  if (keptRows.length > 0) {
    sheet.getRange(2, 1, keptRows.length, 4).setValues(keptRows);
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
