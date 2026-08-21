/**
 * SIDIKBank Google Sheets Logger v9.2.70
 *
 * IMPORTANT:
 * - URL Web App /exec tetap sama setelah deployment versi baru.
 * - SPREADSHEET_ID boleh disimpan di Script Properties; fallback ke ID di bawah
 *   dipakai agar deployment lama tetap bekerja.
 * - TRANSFER sukses otomatis membuat MUTASI + SALDO.
 * - Sesama bank (internal): membuat mutasi OUT pengirim + IN penerima.
 * - Antar bank (interbank): membuat mutasi OUT pengirim saja.
 * - Fee dan saldo diambil dari payload transaksi server, bukan dihitung ulang
 *   di Google Sheets.
 * - BI-FAST didukung sebagai jenis/method transaksi dan dicatat real-time.
 * - Google Sheets tidak menjadi koneksi langsung ke jaringan BI-FAST; eksekusi
 *   dana tetap membutuhkan API bank/PSP BI-FAST yang sah.
 */

const SPREADSHEET_ID = '1xRlDys0osC60EHhXu4p0DT7EL8KfHY73Eo32ZmquE_s';
const LOGGER_VERSION = '9.2.74';
const DEFAULT_TIMEZONE = 'Asia/Jakarta';

const SHEETS = {
  SERVICE_STATUS: 'SERVICE STATUS',
  SIDIKBANK_STATUS: 'SIDIKBANK STATUS',
  SIDIKBANK_MAINTENANCE: 'SIDIKBANK MAINTENANCE',
  LOGIN: 'Login History',
  DEVICE: 'Device Logs',
  IP: 'IP Logs',
  REGISTRASI: 'Registrasi',
  TRANSFER: 'Transfer',
  QRIS: 'QRIS',
  MUTASI: 'Mutasi Bank',
  SALDO: 'Saldo Rekening',
  PASSWORD: 'Password History',
  PIN: 'PIN History',
  PROFILE: 'Profile History',
  BI_FAST: 'BI-FAST',
  REALTIME: 'Online Status'
};

const HEADERS = {
  SERVICE_STATUS: ['Service','Code','Status','Message','Enabled','Start Time','End Time','Updated By','Updated At'],
  SIDIKBANK_STATUS: ['Status','Mode','Message','Enabled','Start Time','End Time','Updated By','Updated At'],
  SIDIKBANK_MAINTENANCE: ['Status','Mode','Message Berjalan','Enabled','Mulai','Selesai','Updated By','Updated At'],
  LOGIN: ['Waktu','Reference','Status','User ID','Email','Username','Nomor Rekening','Device ID','Device Name','User Agent','IP Address','Message','Event'],
  DEVICE: ['Waktu','User ID','Email','Device ID','Device Name','User Agent','IP Address','Event'],
  IP: ['Waktu','User ID','Email','IP Address','Status','Device ID','User Agent','Event'],
  REGISTRASI: ['Waktu','Reference','Status','User ID','Email','Username','No. Telepon','Nama Lengkap','Nomor Rekening','Bahasa','Nomor Kartu (Masked)','IP Address','Device ID','Message','Event'],
  TRANSFER: ['Waktu','Reference','Dari Rekening','Ke Rekening','Jumlah','Saldo Pengirim','Saldo Penerima','Status','Fee','Jenis Transfer','Bank Code','Method','Description','Event'],
  QRIS: ['Waktu','Reference','From Account','To Account','Merchant','Amount','Balance','Status','Fee','Method','Description','Event'],
  MUTASI: ['Waktu','Event','Reference','Type','Direction','Dari Rekening','Ke Rekening','Rekening Mutasi','Jumlah','Saldo','Status','Fee','Merchant','Description','Jenis Transfer','Bank Code','Method'],
  SALDO: ['Waktu','Nomor Rekening','Saldo','Reference','Status','Sumber','Event'],
  PASSWORD: ['Waktu','Reference','Action','Status','User ID','Email','IP Address','Message','Event'],
  PIN: ['Waktu','Reference','Action','Status','User ID','Email','Nomor Rekening','Display Mode','Bahasa','IP Address','Message','Event'],
  PROFILE: ['Waktu','Reference','Status','User ID','Email','Username','Nama Lengkap','No. Telepon','Nomor Rekening','Bahasa','Display Mode','Nomor Kartu (Masked)','IP Address','Message','Event'],
  BI_FAST: ['Waktu','Reference','Dari Rekening','Ke Rekening','Jumlah','Saldo Pengirim','Status','Fee','Bank Code','Method','Description','Event'],
  REALTIME: ['Waktu','Status','Last Event','Last Reference','Last Transaction','Latency (ms)','Message','Event','User ID','Username','Nama Lengkap','No. Rekening','Email','Login Terakhir','Logout Terakhir','Device ID','Device Name','IP Address']
};


/**
 * Otomatis dijalankan saat spreadsheet dibuka.
 * Semua sheet logger diperiksa, dibuat jika belum ada, lalu dirapikan.
 * Tidak perlu menjalankan repairLoggerSheets() secara manual.
 */
function onOpen(e) {
  try {
    autoMaintainAllSheets_();
    SpreadsheetApp.getUi().createMenu('SIDIKBank')
      .addItem('Rapikan Semua Sheet', 'repairLoggerSheets')
      .addItem('Pasang Dropdown Semua Sheet', 'applyAllDropdowns')
      .addItem('Format Warna Semua Sheet', 'formatAllSheets')
      .addSeparator()
      .addItem('SERVICE STATUS - Normal Semua', 'setAllServicesNormal')
      .addItem('SERVICE STATUS - Gangguan Antar Bank', 'setInterbankGangguan')
      .addItem('SERVICE STATUS - Normal Antar Bank', 'setInterbankNormal')
      .addItem('SERVICE STATUS - Maintenance BI-FAST', 'setBiFastMaintenance')
      .addItem('SERVICE STATUS - Normal BI-FAST', 'setBiFastNormal')
      .addItem('SERVICE STATUS - Siapkan Pilihan Status', 'setupServiceStatusSettings')
      .addSeparator()
      .addItem('SIDIKBank - Normal', 'setSidikBankNormal')
      .addItem('SIDIKBank - Maintenance', 'setSidikBankMaintenance')
      .addItem('SIDIKBank - Gangguan', 'setSidikBankGangguan')
      .addItem('SIDIKBank - Bersihkan Jadwal', 'clearSidikBankMaintenanceSchedule')
      .addItem('SIDIKBank - Buka Pengaturan Maintenance', 'openSidikBankMaintenanceSettings')
      .addItem('SIDIKBank - Sinkronkan Maintenance', 'syncSidikBankMaintenanceSettings')
      .addItem('SIDIKBank - Siapkan Pilihan Maintenance', 'setupSidikBankMaintenanceSettings')
      .addItem('SIDIKBank - PERBAIKI SHEET MAINTENANCE', 'repairMaintenanceSheetsNow')
      .addToUi();
  } catch (error) {
    console.error('onOpen: ' + (error && error.stack ? error.stack : error));
  }
}

/**
 * Otomatis merapikan sheet yang sedang diedit.
 * Dipakai sebagai simple trigger sehingga tidak membutuhkan tombol/perintah.
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    const managedNames = Object.keys(SHEETS).map(function(k) { return SHEETS[k]; });
    if (managedNames.indexOf(sheet.getName()) === -1) return;

    const key = Object.keys(SHEETS).filter(function(k) { return SHEETS[k] === sheet.getName(); })[0];
    if (!key || !HEADERS[key]) return;

    // Pastikan schema, dropdown, format nominal, filter, freeze, dan warna
    // tetap benar setelah pengguna mengedit data secara manual. Formatting is
    // intentionally kept OUT of the transfer hot path in getSheet().
    ensureHeaders(sheet, HEADERS[key]);
    formatLoggerSheet(sheet, HEADERS[key]);
    SpreadsheetApp.flush();
  } catch (error) {
    console.error('onEdit: ' + (error && error.stack ? error.stack : error));
  }
}

/**
 * Pemeriksaan otomatis seluruh sheet. Aman dijalankan berulang kali.
 */
function autoMaintainAllSheets_() {
  const ss = getSpreadsheet();
  try { ss.setSpreadsheetLocale('en_US'); } catch (_) {}

  Object.keys(SHEETS).forEach(function(key) {
    const sheet = getSheet(ss, key);
    if (key === 'SERVICE_STATUS') { ensureServiceStatusDefaults_(sheet); setupServiceStatusSettings(); }
    if (key === 'SIDIKBANK_STATUS') ensureSidikBankStatusDefaults_(sheet);
    if (key === 'SIDIKBANK_MAINTENANCE') ensureSidikBankMaintenanceSheet_(sheet);
    if (key === 'MUTASI') repairMutasiDirections_(sheet);
    if (key === 'PIN') repairPinHistoryFormat_(sheet);
  });

  try { repairMaintenanceSheetsNow(); } catch (e) { console.warn('repairMaintenanceSheetsNow on autoMaintain: ' + e); }
  SpreadsheetApp.flush();
}

/**
 * Memasang data-validation dropdown pada seluruh sheet logger.
 * Google Apps Script tidak menyediakan API untuk menekan tombol UI
 * "Convert to dropdowns" milik Google Sheets. requireValueInList() adalah
 * implementasi resmi yang menghasilkan dropdown yang sama dan otomatis.
 */
function applyAllDropdowns() {
  const ss = getSpreadsheet();
  Object.keys(SHEETS).forEach(function(key) {
    const sheet = getSheet(ss, key);
    applySheetDropdowns(sheet);
    if (key === 'PIN') repairPinHistoryFormat_(sheet);
    applyDropdownColors(sheet);
    applySheetFilter(sheet, HEADERS[key].length);
  });
  SpreadsheetApp.flush();
  return {
    success: true,
    version: LOGGER_VERSION,
    message: 'Dropdown otomatis aktif pada semua sheet yang memiliki kolom pilihan.',
    timestamp: new Date().toISOString()
  };
}

function doGet(e) {
  try {
    const action = e && e.parameter ? String(e.parameter.action || '').toLowerCase() : '';
    const started = Date.now();
    if (action === 'sidikbank-status' || action === 'sidikbank_status' || action === 'login-status' || action === 'maintenance-status') {
      return jsonResponse(getSidikBankStatusSnapshot_());
    }
    if (action === 'service-status' || action === 'services' || action === 'service_status') {
      const requestedCode = e && e.parameter ? String(e.parameter.code || '').trim().toUpperCase() : '';
      return jsonResponse(getServiceStatusSnapshot_(requestedCode));
    }
    // READ-ONLY endpoints are resolved before any unrelated sheet initialization.
    const ss = getSpreadsheet();
    if (action === 'maintenance-page') {
      return HtmlService.createHtmlOutput(getSidikBankMaintenancePage_()).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }
    if (action === 'realtime' || action === 'heartbeat' || action === 'health') {
      const rt = getSheet(ss, 'REALTIME');
      const latency = Date.now() - started;
      const onlineUsers = countOnlineUsers_(rt);
      return jsonResponse({
        success: true,
        service: 'SIDIKBank Google Sheets Logger',
        version: LOGGER_VERSION,
        status: 'online',
        realtime: true,
        heartbeat: true,
        latencyMs: latency,
        onlineUsers: onlineUsers,
        spreadsheet: ss.getName(),
        spreadsheetId: ss.getId(),
        sheets: Object.keys(SHEETS).map(function(key) { return SHEETS[key]; }),
        timestamp: new Date().toISOString()
      });
    }
    return jsonResponse({
      success: true,
      service: 'SIDIKBank Google Sheets Logger',
      version: LOGGER_VERSION,
      status: 'online',
      spreadsheet: ss.getName(),
      spreadsheetId: ss.getId(),
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return jsonResponse({
      success: false,
      service: 'SIDIKBank Google Sheets Logger',
      version: LOGGER_VERSION,
      error: String(error.message || error)
    });
  }
}


/**
 * v9.2.2 — Short/retry lock helper.
 * The old global waitLock can block concurrent LOGIN/REGISTRASI/REALTIME requests
 * for many seconds. This helper retries briefly and fails fast.
 */
function acquireScriptLockShort_(lock, tries, waitMs) {
  const maxTries = Math.max(1, Number(tries || 3));
  const perTry = Math.max(50, Number(waitMs || 350));
  for (let i = 0; i < maxTries; i++) {
    try {
      if (lock.tryLock(perTry)) return true;
    } catch (e) {
      console.warn('tryLock failed: ' + e);
    }
    if (i < maxTries - 1) Utilities.sleep(80 + i * 80);
  }
  return false;
}

function releaseLockSafe_(lock) {
  try {
    if (lock && lock.hasLock()) lock.releaseLock();
  } catch (e) {
    console.warn('releaseLock failed: ' + e);
  }
}

/**
 * Google Sheets only mode.
 * Financial events are accepted directly by this Web App /exec.
 * No GOOGLE_SHEETS_SHARED_SECRET or HMAC signature is required.
 */
function verifySignedRequest_(e) {
  return true;
}

function doPost(e) {
  /* REALTIME AUTH PATH v9.2.39
   * LOGIN/LOGOUT must update "Online Status" and must still obey
   * SIDIKBANK maintenance before LOGIN is accepted.
   */
  try {
    const rawFast = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const fastData = JSON.parse(rawFast);
    const fastEvent = String(fastData.event || fastData.type || '').trim().toUpperCase();
    if (fastEvent === 'LOGIN' || fastEvent === 'LOGOUT') {
      const fastSS = getSpreadsheet();
      const sidikCheck = checkSidikBankAvailability_(fastEvent);
      if (!sidikCheck.allowed) {
        return jsonResponse({
          success: false,
          service: 'SIDIKBank Google Sheets Logger',
          version: LOGGER_VERSION,
          error: 'SIDIKBANK_MAINTENANCE',
          status: sidikCheck.status,
          mode: sidikCheck.mode,
          message: sidikCheck.message,
          marquee: true,
          timestamp: new Date().toISOString()
        });
      }
      updateOnlineUserStatus_(fastSS, fastEvent, fastData);
      return jsonResponse({
        success: true,
        service: 'SIDIKBank Google Sheets Logger',
        version: LOGGER_VERSION,
        event: fastEvent,
        sheet: 'Online Status',
        reference: fastData.reference || '',
        mutationCreated: false,
        mutationCount: 0,
        status: fastEvent === 'LOGIN' ? 'ONLINE' : 'OFFLINE',
        onlineStatusRecorded: true,
        timestamp: new Date().toISOString()
      });
    }
  } catch (fastErr) {
    console.warn('Realtime auth path failed; continuing normal route: ' + fastErr);
  }

const lock = LockService.getScriptLock();
  try {
    const data = parseRequest(e);
    if (!data || Object.keys(data).length === 0) {
      throw new Error('POST data tidak ditemukan');
    }

    const event = resolveEvent(data);
    // Google Sheets only mode: no shared-secret/signature check.
    // PASSWORD is a first-class audit event. It must be accepted before any
    // sheet lookup so reset/change-password requests are never rejected.
    const allowedEvents = ['LOGIN','LOGOUT','TRANSFER','BI_FAST','QRIS','MUTASI','SALDO','REGISTRASI','PASSWORD','PIN','PROFILE','DEVICE_LOGS','IP_LOGS','MUTASI_BATCH'];
    if (allowedEvents.indexOf(event) === -1) {
      throw new Error('Event tidak valid: ' + event);
    }
    const ss = getSpreadsheet();

    // SIDIKBANK MAINTENANCE: LOGIN mengikuti sheet SIDIKBANK STATUS.
    // LOGOUT tetap diperbolehkan agar sesi lama dapat ditutup.
    const sidikCheck = checkSidikBankAvailability_(event);
    if (!sidikCheck.allowed) {
      return jsonResponse({
        success: false,
        version: LOGGER_VERSION,
        error: 'SIDIKBANK_MAINTENANCE',
        status: sidikCheck.status,
        mode: sidikCheck.mode,
        message: sidikCheck.message,
        marquee: true,
        timestamp: new Date().toISOString()
      });
    }

    // SERVICE STATUS: blokir transaksi pada layanan yang sedang GANGGUAN/MAINTENANCE/OFF.
    // Pemeriksaan dilakukan sebelum penulisan apa pun agar transaksi tidak tercatat sebagai sukses.
    const serviceCheck = checkServiceAvailability_(event, data);
    if (!serviceCheck.allowed) {
      return jsonResponse({
        success: false,
        version: LOGGER_VERSION,
        error: 'SERVICE_UNAVAILABLE',
        serviceCode: serviceCheck.code,
        service: serviceCheck.service,
        status: serviceCheck.status,
        message: serviceCheck.message,
        timestamp: new Date().toISOString()
      });
    }

    if (!acquireScriptLockShort_(lock, 5, 500)) {
      throw new Error('LOGGER_BUSY: Google Sheets logger sedang sibuk. Silakan retry request.');
    }

    // Tulis event utama hanya sekali per reference.
    const reference = String(data.reference || '').trim();
    // MUTASI_BATCH is a transport wrapper, not a row to store itself.
    // Sheet access is intentionally performed after the lock is acquired so
    // schema/format maintenance cannot race with another writer.
    const mainSheet = event === 'MUTASI_BATCH'
      ? getSheet(ss, 'MUTASI')
      : (event === 'DEVICE_LOGS'
        ? getSheet(ss, 'DEVICE')
        : (event === 'IP_LOGS'
          ? getSheet(ss, 'IP')
          : (event === 'LOGOUT' ? getSheet(ss, 'LOGIN') : getSheet(ss, event))));
    if (event === 'REGISTRASI') {
      // Registration is upserted by user/email so PENDING can become SUCCESS
      // and receive the bank account number once the banking account exists.
      upsertRegistration(ss, data);
    } else if (event === 'LOGOUT') {
      // Logout updates Online Status only; it is not a Login History row.
    } else if (event === 'LOGOUT') {
      // Logout is recorded in Online Status, not as a Login History row.
    } else if (event === 'PASSWORD') {
      // Password events are written by writePasswordEvent() below.
      // Do not append a generic MUTASI row to Password History.
    } else if (event !== 'MUTASI' && event !== 'MUTASI_BATCH' && event !== 'DEVICE_LOGS' && event !== 'IP_LOGS' && event !== 'PROFILE' && (!reference || !hasReference(mainSheet, reference))) {
      // MUTASI is written only by writeGenericMutation()/writeMutationBatch().
      // Do not append a second generic row here: the old path shifted STATUS
      // into Direction and produced rows such as Direction=SUCCESS.
      mainSheet.appendRow(buildMainRow(event, data));
    }

    let mutationCreated = false;
    let mutationCount = 0;

    if (event === 'LOGIN') {
      writeLoginCompanionLogs(ss, data);
    } else if (event === 'LOGOUT') {
      // Online Status is updated below.
    } else if (event === 'PASSWORD') {
      writePasswordEvent(ss, data);
    } else if (event === 'PIN') {
      writePinEvent(ss, data);
    } else if (event === 'PROFILE') {
      writeProfileEvent(ss, data);
    } else if (event === 'DEVICE_LOGS') {
      writeDeviceEvent(ss, data);
    } else if (event === 'IP_LOGS') {
      writeIpEvent(ss, data);
    } else if (event === 'SALDO') {
      const result = writeBalanceSnapshot(ss, data);
      mutationCreated = result.created;
      mutationCount = result.count;
    } else if (event === 'BI_FAST' && isSuccess(data.status)) {
      const result = writeBiFastMutation(ss, data);
      mutationCreated = result.created;
      mutationCount = result.count;
      updateRealtimeStatus(ss, event, reference, data);
    } else if (event === 'TRANSFER' && isSuccess(data.status)) {
      const result = writeTransferMutations(ss, data);
      mutationCreated = result.created;
      mutationCount = result.count;

      // A BI-FAST transfer is also mirrored to the dedicated BI-FAST sheet.
      // Do NOT create a second MUTASI/SALDO row here; writeTransferMutations()
      // already created the authoritative ledger rows.
      if (isBiFast(data)) {
        const biResult = writeBiFastSheetRecord_(ss, data);
        mutationCreated = mutationCreated || biResult.created;
      }
    } else if (event === 'QRIS' && isSuccess(data.status)) {
      const result = writeQrisMutation(ss, data);
      mutationCreated = result.created;
      mutationCount = result.count;
    } else if (event === 'MUTASI' && isSuccess(data.status)) {
      const result = writeGenericMutation(ss, data);
      mutationCreated = result.created;
      mutationCount = result.count;
    } else if (event === 'MUTASI_BATCH') {
      const result = writeMutationBatch(ss, Array.isArray(data.items) ? data.items : []);
      mutationCreated = result.created;
      mutationCount = result.count;
    }

    updateOnlineUserStatus_(ss, event, data);
    // Do not flush while holding ScriptLock. Sheets commits the writes when the
    // execution completes; forcing a flush here can keep the global lock busy
    // for seconds under concurrent traffic.
    return jsonResponse({
      success: true,
      service: 'SIDIKBank Google Sheets Logger',
      version: LOGGER_VERSION,
      event: event,
      sheet: mainSheet.getName(),
      reference: reference,
      mutationCreated: mutationCreated,
      mutationCount: mutationCount,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);
    return jsonResponse({
      success: false,
      service: 'SIDIKBank Google Sheets Logger',
      version: LOGGER_VERSION,
      error: String(error && error.message ? error.message : error),
      timestamp: new Date().toISOString()
    });
  } finally {
    try { releaseLockSafe_(lock); } catch (_) {}
  }
}

function getSpreadsheet() {
  const propertyId = String(PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID') || '').trim();
  const id = propertyId || SPREADSHEET_ID;
  if (!id) throw new Error('SPREADSHEET_ID belum dikonfigurasi.');

  try {
    return SpreadsheetApp.openById(id);
  } catch (error) {
    throw new Error('Gagal membuka Spreadsheet ' + id + ': ' + error.message);
  }
}


/**
 * ============================================================
 * SIDIKBANK MAINTENANCE CONTROL — v9.2.20
 * ============================================================
 * Google Sheet utama untuk mengontrol maintenance SIDIKBank sendiri.
 * Sheet: SIDIKBANK MAINTENANCE
 *
 * Status: NORMAL / MAINTENANCE / GANGGUAN
 * Mode: ONLINE / OFFLINE
 * Message Berjalan: teks marquee di panel login
 * Enabled: TRUE / FALSE
 * Mulai/Selesai: jadwal maintenance opsional
 */
const SIDIKBANK_MAINTENANCE_DEFAULT = [
  ['NORMAL','ONLINE','SIDIKBank siap digunakan.','TRUE','','','','']
];

function ensureSidikBankMaintenanceSheet_(sheet) {
  if (!sheet || sheet.getName() !== SHEETS.SIDIKBANK_MAINTENANCE) return;
  try {
    const width = HEADERS.SIDIKBANK_MAINTENANCE.length;
    const row2 = sheet.getRange(2, 1, 1, width).getDisplayValues()[0];
    const blank = row2.every(function(v){ return String(v || '').trim() === ''; });
    if (sheet.getLastRow() < 2 || blank) {
      sheet.getRange(2,1,1,width).setValues([SIDIKBANK_MAINTENANCE_DEFAULT]);
    }
    sheet.getRange(1,1,1,width)
      .setFontWeight('bold').setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    [150,130,420,110,180,180,180,180].forEach(function(w,i){ sheet.setColumnWidth(i+1,w); });
    const n = Math.max(sheet.getMaxRows()-1,1);
    sheet.getRange(2,1,n,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['NORMAL','MAINTENANCE','GANGGUAN'], true).setAllowInvalid(false).build());
    sheet.getRange(2,2,n,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['ONLINE','OFFLINE'], true).setAllowInvalid(false).build());
    sheet.getRange(2,4,n,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['TRUE','FALSE'], true).setAllowInvalid(false).build());
    sheet.getRange(2,3,n,1).setWrap(true);
    sheet.getRange(2,5,n,2).setNumberFormat('dd/mm/yyyy hh:mm');
    const v=normalizeSidikBankStatus_(sheet.getRange(2,1).getValue());
    const bg=v==='NORMAL'?'#D9EAD3':(v==='MAINTENANCE'?'#FFF2CC':'#F4CCCC');
    const fg=v==='NORMAL'?'#137333':(v==='MAINTENANCE'?'#8A6D00':'#A61C00');
    sheet.getRange(2,1).setBackground(bg).setFontColor(fg).setFontWeight('bold');
    sheet.getRange(2,2).setFontWeight('bold');
    sheet.getRange(2,4).setFontWeight('bold');
  } catch(e) { console.warn('ensureSidikBankMaintenanceSheet_: '+e); }
}

function getSidikBankMaintenanceRow_() {
  const sheet=getSheet(getSpreadsheet(), 'SIDIKBANK_MAINTENANCE');
  ensureSidikBankMaintenanceSheet_(sheet);
  return {sheet:sheet,row:sheet.getRange(2,1,1,HEADERS.SIDIKBANK_MAINTENANCE.length).getValues()[0]};
}

function syncSidikBankMaintenanceSettings() {
  const x=getSidikBankMaintenanceRow_();
  const row=x.row;
  const old=getSheet(getSpreadsheet(), 'SIDIKBANK_STATUS');
  ensureSidikBankStatusDefaults_(old);
  old.getRange(2,1,1,HEADERS.SIDIKBANK_STATUS.length).setValues([[
    row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7]
  ]]);
  SpreadsheetApp.flush();
  return getSidikBankStatusSnapshot_();
}

/**
 * ============================================================
 * SIDIKBANK STATUS / LOGIN MAINTENANCE — v9.2.18
 * ============================================================
 * HANYA mengontrol SIDIKBank sendiri (panel/login), bukan BCA,
 * BRI, BNI, Mandiri, atau bank/provider lain.
 *
 * Google Sheet: SIDIKBANK STATUS
 * Status: NORMAL / MAINTENANCE / GANGGUAN
 * Mode: ONLINE / OFFLINE
 * Enabled: TRUE / FALSE
 * Start Time + End Time: jadwal maintenance opsional.
 */
const SIDIKBANK_STATUS_DEFAULT = [
  ['NORMAL','ONLINE','SIDIKBank siap digunakan.','TRUE','','','','']
];

function normalizeSidikBankStatus_(value) {
  const v = String(value || '').trim().toUpperCase();
  if (v === 'MAINTAIN' || v === 'MAINTENANCE' || v === 'MAINTANCE' || v === 'MAINTENANCE BANK' || v === 'MAINTANCE BANK') return 'MAINTENANCE';
  if (v === 'OFF' || v === 'DISABLED' || v === 'DOWN' || v === 'GANGGUAN') return 'GANGGUAN';
  return v === 'NORMAL' ? 'NORMAL' : (v || 'NORMAL');
}

function normalizeSidikBankMode_(value, status) {
  const v = String(value || '').trim().toUpperCase();
  if (v === 'OFFLINE') return 'OFFLINE';
  if (v === 'ONLINE') return 'ONLINE';
  return normalizeSidikBankStatus_(status) === 'NORMAL' ? 'ONLINE' : 'OFFLINE';
}

function ensureSidikBankStatusDefaults_(sheet) {
  if (!sheet || sheet.getName() !== SHEETS.SIDIKBANK_STATUS) return;
  const width = HEADERS.SIDIKBANK_STATUS.length;
  const defaultRow = SIDIKBANK_STATUS_DEFAULT.slice();
  const maxRows = Math.max(sheet.getMaxRows() - 1, 1);
  try {
    // Jika sheet baru/baru dibuat tetapi baris 2 kosong, isi pilihan default.
    let row2 = sheet.getRange(2, 1, 1, width).getDisplayValues()[0];
    const isBlank = row2.every(function(v){ return String(v || '').trim() === ''; });
    if (sheet.getLastRow() < 2 || isBlank) {
      sheet.getRange(2, 1, 1, width).setValues([defaultRow]);
    }

    sheet.getRange(1, 1, 1, width)
      .setFontWeight('bold').setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, 8, 150);
    sheet.setColumnWidth(3, 360);
    sheet.setColumnWidth(7, 190);
    sheet.setColumnWidth(8, 190);

    // Dropdown berlaku untuk seluruh baris data yang sudah ada maupun baris baru.
    sheet.getRange(2, 1, maxRows, 1)
      .setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(['NORMAL','MAINTENANCE','GANGGUAN'], true)
        .setAllowInvalid(false).build());
    sheet.getRange(2, 2, maxRows, 1)
      .setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(['ONLINE','OFFLINE'], true)
        .setAllowInvalid(false).build());
    sheet.getRange(2, 4, maxRows, 1)
      .setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(['TRUE','FALSE'], true)
        .setAllowInvalid(false).build());
    sheet.getRange(2, 3, maxRows, 1).setWrap(true);
    sheet.getRange(2, 5, maxRows, 2).setNumberFormat('dd/mm/yyyy hh:mm');

    const status = normalizeSidikBankStatus_(sheet.getRange(2, 1).getValue());
    const bg = status === 'NORMAL' ? '#D9EAD3' : (status === 'MAINTENANCE' ? '#FFF2CC' : '#F4CCCC');
    const fg = status === 'NORMAL' ? '#137333' : (status === 'MAINTENANCE' ? '#8A6D00' : '#A61C00');
    sheet.getRange(2, 1).setBackground(bg).setFontColor(fg).setFontWeight('bold');
    sheet.getRange(2, 2).setFontWeight('bold');
    sheet.getRange(2, 4).setFontWeight('bold');
  } catch (e) {
    console.warn('ensureSidikBankStatusDefaults_: ' + e);
  }
}

/**
 * Siapkan sheet SIDIKBANK STATUS dan SIDIKBANK MAINTENANCE sekaligus.
 * Jalankan sekali setelah deployment bila sheet sebelumnya kosong.
 */
function setupSidikBankMaintenanceSettings() {
  const ss = getSpreadsheet();
  const statusSheet = getSheet(ss, 'SIDIKBANK_STATUS');
  const maintenanceSheet = getSheet(ss, 'SIDIKBANK_MAINTENANCE');
  ensureSidikBankStatusDefaults_(statusSheet);
  ensureSidikBankMaintenanceSheet_(maintenanceSheet);
  applySheetDropdowns(statusSheet);
  applySheetDropdowns(maintenanceSheet);
  SpreadsheetApp.flush();
  ss.setActiveSheet(statusSheet);
  return {
    success: true,
    version: LOGGER_VERSION,
    sheet: SHEETS.SIDIKBANK_STATUS,
    message: 'Pilihan maintenance SIDIKBank sudah dibuat. A2=Status, B2=Mode, D2=Enabled.'
  };
}

function isSidikBankMaintenanceWindowActive_(startTime, endTime) {
  if (!startTime || !endTime) return false;
  const start = startTime instanceof Date ? startTime : new Date(startTime);
  const end = endTime instanceof Date ? endTime : new Date(endTime);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return false;
  const now = Date.now();
  return now >= start.getTime() && now <= end.getTime();
}

function getSidikBankStatus_() {
  // Dynamic schedule: calculate and persist the current Mode whenever the
  // status is requested. This keeps the Google Sheet and Netlify in sync
  // without requiring ScriptApp time-trigger permissions.
  try {
    syncSidikBankMaintenance();
  } catch (syncError) {
    console.warn('Dynamic maintenance sync skipped: ' + syncError);
  }

  const x = getSidikBankMaintenanceRow_();
  const sheet = x.sheet;
  const row = x.row;
  const baseStatus = normalizeSidikBankStatus_(row[0]);
  const startTime = row[4] || '';
  const endTime = row[5] || '';
  const scheduled = isSidikBankMaintenanceWindowActive_(startTime, endTime);
  const status = scheduled ? 'MAINTENANCE' : baseStatus;
  const enabled = String(row[3] == null ? 'TRUE' : row[3]).toUpperCase() !== 'FALSE';
  const blocked = !enabled || ['MAINTENANCE','GANGGUAN'].indexOf(status) >= 0;
  const defaultMessage = status === 'NORMAL' ? 'SIDIKBank siap digunakan.' : 'SIDIKBank sedang dalam maintenance.';
  return {
    status: status,
    mode: normalizeSidikBankMode_(row[1], status),
    message: String(row[2] || defaultMessage),
    enabled: enabled,
    blocked: blocked,
    maintenance: blocked,
    scheduled: scheduled,
    startTime: startTime,
    endTime: endTime,
    updatedBy: String(row[6] || ''),
    updatedAt: row[7] || ''
  };
}

function getSidikBankStatusSnapshot_() {
  const s = getSidikBankStatus_();
  return {
    success: true,
    service: 'SIDIKBank',
    version: LOGGER_VERSION,
    status: s.status,
    mode: s.mode,
    message: s.message,
    enabled: s.enabled,
    maintenance: s.maintenance,
    scheduled: s.scheduled,
    marquee: s.maintenance,
    startTime: s.startTime,
    endTime: s.endTime,
    timestamp: new Date().toISOString()
  };
}

function getSidikBankMaintenancePage_() {
  const s = getSidikBankStatus_();
  const esc = function(v){ return String(v || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };
  const msg = esc(s.message);
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIDIKBank</title><style>body{margin:0;font-family:Arial,sans-serif;background:#f5f7fb;display:grid;place-items:center;min-height:100vh}.card{width:min(720px,90%);background:#fff;border-radius:18px;padding:36px;box-shadow:0 12px 40px rgba(0,0,0,.12);text-align:center}.icon{font-size:54px}.title{font-size:28px;font-weight:700;margin:12px 0}.msg{color:#5f6368;margin-bottom:24px}.marquee{overflow:hidden;white-space:nowrap;border-radius:10px;background:#fff3cd;color:#7a5200;padding:12px 0}.marquee span{display:inline-block;padding-left:100%;animation:scroll 14s linear infinite}@keyframes scroll{from{transform:translateX(0)}to{transform:translateX(-100%)}}</style></head><body><div class="card"><div class="icon">🔧</div><div class="title">SIDIKBank sedang Maintenance</div><div class="msg">'+msg+'</div><div class="marquee"><span>'+msg+' &nbsp; • &nbsp; SIDIKBank &nbsp; • &nbsp; Silakan kembali beberapa saat lagi.</span></div></div></body></html>';
}

function checkSidikBankAvailability_(event) {
  if (String(event || '').toUpperCase() !== 'LOGIN') return {allowed:true};
  const s = getSidikBankStatus_();
  return {allowed:!s.blocked,status:s.status,mode:s.mode,message:s.message};
}

function setSidikBankStatus_(status, message, startTime, endTime) {
  const normalized = normalizeSidikBankStatus_(status);
  if (['NORMAL','MAINTENANCE','GANGGUAN'].indexOf(normalized) === -1) {
    throw new Error('Status SIDIKBank harus NORMAL, MAINTENANCE, atau GANGGUAN.');
  }
  const x = getSidikBankMaintenanceRow_();
  const sheet = x.sheet;
  const row = x.row;
  row[0] = normalized;
  row[1] = normalized === 'NORMAL' ? 'ONLINE' : 'OFFLINE';
  row[2] = String(message || (normalized === 'NORMAL' ? 'SIDIKBank siap digunakan.' : 'SIDIKBank sedang dalam maintenance.'));
  row[3] = normalized === 'NORMAL' ? 'TRUE' : 'FALSE';
  if (startTime !== undefined) row[4] = startTime || '';
  if (endTime !== undefined) row[5] = endTime || '';
  row[6] = getCurrentEditorEmail_();
  row[7] = new Date();
  sheet.getRange(2,1,1,HEADERS.SIDIKBANK_MAINTENANCE.length).setValues([row]);
  syncSidikBankMaintenanceSettings();
  SpreadsheetApp.flush();
  return getSidikBankStatusSnapshot_();
}

function setSidikBankMaintenance() {
  return setSidikBankStatus_('MAINTENANCE', '🔧 SIDIKBank sedang maintenance — layanan login sementara tidak tersedia. Silakan kembali beberapa saat lagi.');
}

function setSidikBankNormal() {
  return setSidikBankStatus_('NORMAL', 'SIDIKBank siap digunakan.');
}

function setSidikBankGangguan() {
  return setSidikBankStatus_('GANGGUAN', '⚠️ SIDIKBank sedang mengalami gangguan. Silakan coba kembali beberapa saat lagi.');
}

function clearSidikBankMaintenanceSchedule() {
  const x = getSidikBankMaintenanceRow_();
  const sheet = x.sheet;
  const row = x.row;
  row[4] = '';
  row[5] = '';
  row[6] = getCurrentEditorEmail_();
  row[7] = new Date();
  sheet.getRange(2,1,1,HEADERS.SIDIKBANK_MAINTENANCE.length).setValues([row]);
  syncSidikBankMaintenanceSettings();
  SpreadsheetApp.flush();
  return getSidikBankStatusSnapshot_();
}

function openSidikBankMaintenanceSettings() {
  const ss = getSpreadsheet();
  const sheet = getSheet(ss, 'SIDIKBANK_MAINTENANCE');
  ensureSidikBankMaintenanceSheet_(sheet);
  ss.setActiveSheet(sheet);
  sheet.getRange('A1:H2').activate();
  return getSidikBankStatusSnapshot_();
}

/**
 * ============================================================
 * SERVICE STATUS — v9.2.16
 * ============================================================
 * SERVICE STATUS Google Sheet: hanya BI-FAST yang menjadi control gate transaksi.
 * Baris layanan lain tetap boleh tampil sebagai informasi, tetapi tidak memblokir transaksi.
 * Status NORMAL       = layanan aktif.
 * Status GANGGUAN     = layanan ditolak pada jalur transaksi.
 * Status MAINTENANCE  = layanan ditolak pada jalur transaksi.
 * Enabled FALSE       = layanan ditolak.
 *
 * Kode layanan yang tersedia:
 * INTERNAL, INTERBANK, BI_FAST, QRIS, EWALLET,
 * VIRTUAL_ACCOUNT, RTGS
 */
const SERVICE_STATUS_DEFAULTS = [
  ['Sesama Bank', 'INTERNAL', 'NORMAL', 'Layanan tersedia', 'TRUE', '', '', '', ''],
  ['Antar Bank', 'INTERBANK', 'NORMAL', 'Layanan tersedia', 'TRUE', '', '', '', ''],
  ['BI-FAST', 'BI_FAST', 'NORMAL', 'Layanan tersedia', 'TRUE', '', '', '', ''],
  ['QRIS', 'QRIS', 'NORMAL', 'Layanan tersedia', 'TRUE', '', '', '', ''],
  ['E-Wallet', 'EWALLET', 'NORMAL', 'Layanan tersedia', 'TRUE', '', '', '', ''],
  ['Virtual Account', 'VIRTUAL_ACCOUNT', 'NORMAL', 'Layanan tersedia', 'TRUE', '', '', '', ''],
  ['RTGS', 'RTGS', 'NORMAL', 'Layanan tersedia', 'TRUE', '', '', '', '']
];

function ensureServiceStatusDefaults_(sheet) {
  if (!sheet || sheet.getName() !== SHEETS.SERVICE_STATUS) return;
  const width = HEADERS.SERVICE_STATUS.length;
  const maxRows = Math.max(sheet.getMaxRows() - 1, 1);
  try {
    const last = sheet.getLastRow();
    const row2 = sheet.getRange(2,1,1,width).getDisplayValues()[0];
    const blank = row2.every(function(v){ return String(v || '').trim() === ''; });
    if (last < 2 || blank) {
      sheet.getRange(2, 1, SERVICE_STATUS_DEFAULTS.length, width).setValues(SERVICE_STATUS_DEFAULTS);
    } else {
      const values = sheet.getRange(2,1,last-1,width).getValues();
      const existing = {};
      values.forEach(function(row,i){ const code=normalizeServiceCode_(row[1]); if(code) existing[code]=i+2; });
      const missing = SERVICE_STATUS_DEFAULTS.filter(function(row){ return !existing[normalizeServiceCode_(row[1])]; });
      if (missing.length) sheet.getRange(sheet.getLastRow()+1,1,missing.length,width).setValues(missing);
    }
    sheet.getRange(1,1,1,width).setFontWeight('bold').setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, width, 150);
    sheet.setColumnWidth(4, 320);
    // Normalize legacy values before strict validation.
    const serviceRows = Math.max(sheet.getLastRow() - 1, 0);
    if (serviceRows > 0) {
      const statusRange = sheet.getRange(2,3,serviceRows,1);
      const statusValues = statusRange.getValues();
      statusValues.forEach(function(r) {
        const v = String(r[0] == null ? '' : r[0]).trim().toUpperCase();
        r[0] = (v === 'GANGGUAN' || v === 'MAINTENANCE') ? v : 'NORMAL';
      });
      statusRange.setValues(statusValues);

      const enabledRange = sheet.getRange(2,5,serviceRows,1);
      const enabledValues = enabledRange.getValues();
      enabledValues.forEach(function(r) {
        const v = String(r[0] == null ? '' : r[0]).trim().toUpperCase();
        r[0] = (v === 'FALSE' || v === '0' || v === 'OFF') ? 'FALSE' : 'TRUE';
      });
      enabledRange.setValues(enabledValues);
    }

    const serviceStatusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(['NORMAL','GANGGUAN','MAINTENANCE'], true)
      .setAllowInvalid(false)
      .setHelpText('Pilih status layanan: NORMAL, GANGGUAN, atau MAINTENANCE.')
      .build();
    const serviceEnabledRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(['TRUE','FALSE'], true)
      .setAllowInvalid(false)
      .setHelpText('TRUE = aktif, FALSE = dinonaktifkan.')
      .build();

    sheet.getRange(2,3,Math.max(sheet.getMaxRows()-1,1),1).setDataValidation(serviceStatusRule);
    sheet.getRange(2,5,Math.max(sheet.getMaxRows()-1,1),1).setDataValidation(serviceEnabledRule);
    sheet.getRange(2,4,Math.max(sheet.getMaxRows()-1,1),1).setWrap(true);
  } catch(e) { console.warn('ensureServiceStatusDefaults_: '+e); }
}

function normalizeServiceCode_(value) {
  const v = String(value || '').replace(/\u00a0/g, ' ').trim().toUpperCase();
  const compact = v.replace(/[\s_-]+/g, '');
  if (compact === 'BIFAST' || compact === 'BIFASTTRANSFER') return 'BI_FAST';
  if (compact === 'INTERBANK' || compact === 'ANTARBANK') return 'INTERBANK';
  if (compact === 'VIRTUALACCOUNT' || compact === 'VA') return 'VIRTUAL_ACCOUNT';
  if (compact === 'EWALLET' || compact === 'E-WALLET') return 'EWALLET';
  return v.replace(/[-\s]+/g, '_');
}

function normalizeServiceStatus_(value) {
  const v = String(value || '').trim().toUpperCase();
  if (v === 'OFF' || v === 'DISABLED' || v === 'DISABLE' || v === 'DOWN') return 'GANGGUAN';
  if (v === 'MAINTENANCE' || v === 'MAINTAIN') return 'MAINTENANCE';
  return v === 'NORMAL' ? 'NORMAL' : (v || 'NORMAL');
}

function getServiceStatusMap_() {
  const ss = getSpreadsheet();
  const sheet = getSheet(ss, 'SERVICE_STATUS');
  const last = sheet.getLastRow();
  const map = {};
  if (last < 2) return map;

  // Read the displayed values for Status/Enabled so Google Sheets dropdown
  // values (including boolean TRUE/FALSE) are interpreted exactly as the
  // administrator sees them. Raw values are retained for schedule columns.
  const raw = sheet.getRange(2, 1, last - 1, HEADERS.SERVICE_STATUS.length).getValues();
  const display = sheet.getRange(2, 1, last - 1, HEADERS.SERVICE_STATUS.length).getDisplayValues();

  raw.forEach(function(row, i) {
    const shown = display[i] || [];
    const code = normalizeServiceCode_(shown[1] || row[1]);
    if (!code) return;

    const baseStatus = normalizeServiceStatus_(shown[2] || row[2]);
    const enabledText = String(shown[4] !== undefined ? shown[4] : row[4])
      .replace(/\u00a0/g, ' ').trim().toUpperCase();
    const enabled = ['TRUE','1','YES','ON','ENABLED'].indexOf(enabledText) >= 0;

    map[code] = {
      service: String(shown[0] || row[0] || code).trim(),
      code: code,
      status: isServiceInScheduledWindow_(row[5], row[6], baseStatus),
      message: String(shown[3] || row[3] || 'Layanan tersedia').trim(),
      enabled: enabled,
      startTime: row[5] || '',
      endTime: row[6] || '',
      updatedBy: String(shown[7] || row[7] || '').trim(),
      updatedAt: row[8] || ''
    };
  });
  return map;
}

function isServiceInScheduledWindow_(startTime, endTime, baseStatus) {
  if (!startTime && !endTime) return baseStatus;
  const now = new Date();
  const start = startTime ? new Date(startTime) : null;
  const end = endTime ? new Date(endTime) : null;
  if (start && !isNaN(start.getTime()) && now < start) return baseStatus;
  if (end && !isNaN(end.getTime()) && now > end) return baseStatus;
  return 'MAINTENANCE';
}

function getServiceStatus_(code) {
  const map = getServiceStatusMap_();
  const key = normalizeServiceCode_(code);
  return map[key] || {
    service: key,
    code: key,
    status: 'NORMAL',
    message: 'Layanan tersedia',
    enabled: true,
    startTime: '',
    endTime: '',
    updatedBy: '',
    updatedAt: ''
  };
}

function getServiceStatusSnapshot_(requestedCode) {
  const ss = getSpreadsheet();
  const map = getServiceStatusMap_();
  const code = normalizeServiceCode_(requestedCode);
  const services = code
    ? (map[code] ? [map[code]] : [])
    : Object.keys(map).map(function(k) { return map[k]; });

  if (code && !map[code]) {
    return {
      success: false,
      version: LOGGER_VERSION,
      source: 'GOOGLE_SHEET',
      spreadsheetId: ss.getId(),
      spreadsheetName: ss.getName(),
      sheet: SHEETS.SERVICE_STATUS,
      serviceCode: code,
      services: [],
      error: 'Service code tidak ditemukan di SERVICE STATUS: ' + code,
      timestamp: new Date().toISOString()
    };
  }

  return {
    success: true,
    version: LOGGER_VERSION,
    source: 'GOOGLE_SHEET',
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    sheet: SHEETS.SERVICE_STATUS,
    serviceCode: code || undefined,
    services: services,
    timestamp: new Date().toISOString()
  };
}

function testServiceStatusSync() {
  const snapshot = getServiceStatusSnapshot_();
  console.log(JSON.stringify(snapshot, null, 2));
  return snapshot;
}

function testBiFastServiceStatus() {
  const ss = getSpreadsheet();
  const sheet = getSheet(ss, 'SERVICE_STATUS');
  const last = sheet.getLastRow();
  const width = HEADERS.SERVICE_STATUS.length;
  const raw = last >= 2 ? sheet.getRange(2, 1, last - 1, width).getValues() : [];
  const display = last >= 2 ? sheet.getRange(2, 1, last - 1, width).getDisplayValues() : [];
  const rows = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i], d = display[i] || [];
    const canonical = normalizeServiceCode_(d[1] || r[1]);
    if (canonical === 'BI_FAST') rows.push({
      row: i + 2,
      service: String(d[0] || r[0] || '').trim(),
      codeRaw: String(d[1] || r[1] || '').trim(),
      codeCanonical: canonical,
      statusRaw: String(d[2] || r[2] || '').trim(),
      enabledRaw: String(d[4] || r[4] || '').trim(),
      startTime: r[5] || null,
      endTime: r[6] || null,
      message: String(d[3] || r[3] || '').trim()
    });
  }
  const effective = getServiceStatus_('BI_FAST');
  return {
    success: true,
    version: LOGGER_VERSION,
    source: 'GOOGLE_SHEET',
    sheet: SHEETS.SERVICE_STATUS,
    biFastRows: rows,
    effective: effective,
    timestamp: new Date().toISOString()
  };
}

function serviceCodesForEvent_(event, data) {
  const e = String(event || '').toUpperCase();
  const transferType = String((data && data.transferType) || '').trim().toLowerCase().replace(/-/g, '_');
  const method = String((data && data.method) || '').trim().toLowerCase().replace(/-/g, '_');
  const rawType = String((data && (data.type || data.method)) || '').trim().toLowerCase().replace(/-/g, '_');

  if (e === 'QRIS' || rawType === 'qris') return ['QRIS'];
  if (e === 'BI_FAST') return ['BI_FAST'];

  if (e === 'TRANSFER' || e === 'MUTASI') {
    if (transferType === 'internal' || transferType === 'sesama_bank') return ['INTERNAL'];
    if (transferType === 'ewallet' || transferType === 'e_wallet') return ['EWALLET'];
    if (transferType === 'virtual_account' || transferType === 'virtual_account') return ['VIRTUAL_ACCOUNT'];
    if (transferType === 'interbank' || transferType === 'antar_bank') {
      // Generic Antar Bank is always required. The selected rail is required too.
      if (method === 'bifast' || method === 'bi_fast' || method === 'bifast_transfer' || method === 'bi fast') return ['BI_FAST'];
      if (method === 'rtol' || method === 'rtgs' || method === 'real_time_online') return ['INTERBANK', 'RTGS'];
      return ['INTERBANK'];
    }
  }

  return [];
}

function serviceCodeForEvent_(event, data) {
  const codes = serviceCodesForEvent_(event, data);
  return codes.length ? codes[0] : '';
}

function checkServiceAvailability_(event, data) {
  // SERVICE STATUS mengontrol SEMUA layanan yang tercantum di sheet.
  // Satu transaksi dapat membutuhkan lebih dari satu service, misalnya
  // BI-FAST dikontrol langsung oleh BI_FAST. INTERBANK tidak menjadi gate tambahan.
  const codes = serviceCodesForEvent_(event, data);
  if (!codes.length) {
    return { allowed:true, code:'', codes:[], service:'', status:'NORMAL', message:'', blockedServices:[] };
  }

  const blockedServices = [];
  codes.forEach(function(code) {
    const svc = getServiceStatus_(code);
    const status = String(svc.status || 'UNKNOWN').trim().toUpperCase();
    const enabled = svc.enabled === true;
    const blocked = !enabled || ['GANGGUAN','MAINTENANCE','UNKNOWN'].indexOf(status) >= 0;
    if (blocked) {
      blockedServices.push({
        code: code,
        service: svc.service || code,
        status: status,
        enabled: enabled,
        message: svc.message || 'Layanan sedang tidak tersedia.'
      });
    }
  });

  if (!blockedServices.length) {
    const primary = getServiceStatus_(codes[0]);
    return {
      allowed:true,
      code:codes[0],
      codes:codes,
      service:primary.service || codes[0],
      status:String(primary.status || 'NORMAL').toUpperCase(),
      message:primary.message || 'Layanan tersedia',
      blockedServices:[]
    };
  }

  const first = blockedServices[0];
  return {
    allowed:false,
    code:first.code,
    codes:codes,
    service:first.service,
    status:first.status,
    message:first.message,
    blockedServices:blockedServices
  };
}

function setServiceStatus(serviceCode, status, message) {
  const editor = getCurrentEditorEmail_();
  const code = normalizeServiceCode_(serviceCode);
  const normalized = normalizeServiceStatus_(status);
  if (!code) throw new Error('serviceCode wajib diisi.');
  if (['NORMAL','GANGGUAN','MAINTENANCE'].indexOf(normalized) === -1) {
    throw new Error('Status layanan harus NORMAL, GANGGUAN, atau MAINTENANCE.');
  }
  const sheet = getSheet(getSpreadsheet(), 'SERVICE_STATUS');
  const last = sheet.getLastRow();
  const values = last >= 2 ? sheet.getRange(2,1,last-1,HEADERS.SERVICE_STATUS.length).getValues() : [];
  let rowNumber = 0;
  values.forEach(function(row, i) {
    if (normalizeServiceCode_(row[1]) === code) rowNumber = i + 2;
  });
  if (!rowNumber) throw new Error('Service code tidak ditemukan: ' + code);

  const row = sheet.getRange(rowNumber,1,1,HEADERS.SERVICE_STATUS.length).getValues()[0];
  row[2] = normalized;
  row[3] = String(message || (normalized === 'NORMAL' ? 'Layanan tersedia' : 'Layanan sedang mengalami gangguan.'));
  row[4] = normalized === 'NORMAL' ? 'TRUE' : 'FALSE';
  row[7] = editor;
  row[8] = new Date();
  sheet.getRange(rowNumber,1,1,HEADERS.SERVICE_STATUS.length).setValues([row]);
  SpreadsheetApp.flush();
  return { success:true, version:LOGGER_VERSION, serviceCode:code, status:normalized, message:row[3], timestamp:new Date().toISOString() };
}

function setInterbankGangguan() {
  return setServiceStatus('INTERBANK', 'GANGGUAN', 'Layanan antar bank sedang mengalami gangguan. Silakan coba lagi nanti atau gunakan layanan lain.');
}
function setInterbankNormal() {
  return setServiceStatus('INTERBANK', 'NORMAL', 'Layanan antar bank tersedia.');
}

function setBiFastMaintenance() {
  return setServiceStatus('BI_FAST', 'MAINTENANCE', 'BI-FAST sedang dalam maintenance. Silakan gunakan layanan lain sementara waktu.');
}

function setBiFastNormal() {
  return setServiceStatus('BI_FAST', 'NORMAL', 'BI-FAST tersedia dan dapat digunakan.');
}

/**
 * Menyiapkan SERVICE STATUS agar pilihan NORMAL/GANGGUAN/MAINTENANCE
 * dan TRUE/FALSE selalu tersedia pada Google Sheet, termasuk bila sheet
 * sudah ada tetapi baris data belum memiliki validasi.
 */
function setupServiceStatusSettings() {
  const sheet = getSheet(getSpreadsheet(), 'SERVICE_STATUS');
  ensureServiceStatusDefaults_(sheet);
  const last = sheet.getLastRow();
  if (last < 2) return {success:true, version:LOGGER_VERSION, message:'SERVICE STATUS kosong.'};

  const rows = last - 1;
  const statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['NORMAL','GANGGUAN','MAINTENANCE'], true)
    .setAllowInvalid(false)
    .setHelpText('Pilih status layanan: NORMAL, GANGGUAN, atau MAINTENANCE.')
    .build();
  const enabledRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['TRUE','FALSE'], true)
    .setAllowInvalid(false)
    .setHelpText('TRUE = aktif, FALSE = dinonaktifkan.')
    .build();

  sheet.getRange(2,3,rows,1).setDataValidation(statusRule);
  sheet.getRange(2,5,rows,1).setDataValidation(enabledRule);
  sheet.getRange(2,6,rows,2).setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.getRange(2,9,rows,1).setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.getRange(2,1,rows,9).setVerticalAlignment('middle');
  sheet.getRange(2,2,rows,3).setHorizontalAlignment('center');
  sheet.getRange(2,5,rows,3).setHorizontalAlignment('center');
  sheet.getRange(2,4,rows,1).setWrap(true);

  // Conditional formatting khusus SERVICE STATUS.
  const rangeStatus = sheet.getRange(2,3,rows,1);
  const rangeEnabled = sheet.getRange(2,5,rows,1);
  const oldRules = sheet.getConditionalFormatRules() || [];
  const keep = oldRules.filter(function(rule) {
    const a = rule.getRanges ? rule.getRanges() : [];
    return !a.some(function(r) {
      return r.getSheet().getSheetId() === sheet.getSheetId() &&
        (r.getColumn() === 3 || r.getColumn() === 5);
    });
  });
  const rules = keep.concat([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('NORMAL').setBackground('#D9EAD3').setFontColor('#137333').setBold(true).setRanges([rangeStatus]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('GANGGUAN').setBackground('#F4CCCC').setFontColor('#A61C00').setBold(true).setRanges([rangeStatus]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('MAINTENANCE').setBackground('#FFF2CC').setFontColor('#8A6D00').setBold(true).setRanges([rangeStatus]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('TRUE').setBackground('#D9EAD3').setFontColor('#137333').setBold(true).setRanges([rangeEnabled]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('FALSE').setBackground('#F4CCCC').setFontColor('#A61C00').setBold(true).setRanges([rangeEnabled]).build()
  ]);
  sheet.setConditionalFormatRules(rules);
  SpreadsheetApp.flush();
  return {success:true, version:LOGGER_VERSION, rows:rows, message:'SERVICE STATUS siap dengan dropdown dan warna status.'};
}
function setAllServicesNormal() {
  const editor = getCurrentEditorEmail_();
  const sheet = getSheet(getSpreadsheet(), 'SERVICE_STATUS');
  ensureServiceStatusDefaults_(sheet);
  const last = sheet.getLastRow();
  if (last < 2) return {success:true, version:LOGGER_VERSION, message:'Tidak ada service.'};
  const values = sheet.getRange(2,1,last-1,HEADERS.SERVICE_STATUS.length).getValues();
  values.forEach(function(row) {
    row[2] = 'NORMAL';
    row[3] = 'Layanan tersedia';
    row[4] = 'TRUE';
    row[7] = editor;
    row[8] = new Date();
  });
  sheet.getRange(2,1,values.length,HEADERS.SERVICE_STATUS.length).setValues(values);
  SpreadsheetApp.flush();
  return {success:true, version:LOGGER_VERSION, message:'Semua layanan kembali NORMAL.', timestamp:new Date().toISOString()};
}

/**
 * v9.2.24 - PERBAIKAN SHEET MAINTENANCE
 * Mengisi SIDIKBANK STATUS, SIDIKBANK MAINTENANCE, dan SERVICE STATUS
 * secara langsung berdasarkan nama sheet. Aman dijalankan berulang kali.
 */
function repairMaintenanceSheetsNow() {
  const ss = getSpreadsheet();
  const statusSheet = ss.getSheetByName(SHEETS.SIDIKBANK_STATUS) || ss.insertSheet(SHEETS.SIDIKBANK_STATUS);
  const maintenanceSheet = ss.getSheetByName(SHEETS.SIDIKBANK_MAINTENANCE) || ss.insertSheet(SHEETS.SIDIKBANK_MAINTENANCE);
  const serviceSheet = ss.getSheetByName(SHEETS.SERVICE_STATUS) || ss.insertSheet(SHEETS.SERVICE_STATUS);

  ensureHeaders(statusSheet, HEADERS.SIDIKBANK_STATUS);
  ensureHeaders(maintenanceSheet, HEADERS.SIDIKBANK_MAINTENANCE);
  ensureHeaders(serviceSheet, HEADERS.SERVICE_STATUS);

  ensureSidikBankStatusDefaults_(statusSheet);
  ensureSidikBankMaintenanceSheet_(maintenanceSheet);
  ensureServiceStatusDefaults_(serviceSheet);
  setupServiceStatusSettings();

  // Pastikan status sheet tidak kosong walaupun pernah dibuat oleh versi lama.
  if (statusSheet.getRange(2,1).getDisplayValue().trim() === '') {
    statusSheet.getRange(2,1,1,8).setValues([SIDIKBANK_STATUS_DEFAULT[0]]);
  }
  if (maintenanceSheet.getRange(2,1).getDisplayValue().trim() === '') {
    maintenanceSheet.getRange(2,1,1,8).setValues([SIDIKBANK_MAINTENANCE_DEFAULT[0]]);
  }

  SpreadsheetApp.flush();
  return {
    success: true,
    version: LOGGER_VERSION,
    sheets: {
      sidikBankStatus: statusSheet.getName(),
      sidikBankMaintenance: maintenanceSheet.getName(),
      serviceStatus: serviceSheet.getName()
    },
    rows: {
      sidikBankStatus: statusSheet.getLastRow(),
      sidikBankMaintenance: maintenanceSheet.getLastRow(),
      serviceStatus: serviceSheet.getLastRow()
    },
    timestamp: new Date().toISOString()
  };
}

function createAllSheets() {
  const ss = getSpreadsheet();
  if (!ss) throw new Error('Spreadsheet tidak tersedia. Periksa SPREADSHEET_ID.');

  const created = [];
  Object.keys(SHEETS).forEach(function(key) {
    const existed = !!ss.getSheetByName(SHEETS[key]);
    getSheet(ss, key);
    if (!existed) created.push(SHEETS[key]);
  });

  SpreadsheetApp.flush();
  return {
    success: true,
    version: LOGGER_VERSION,
    spreadsheetId: ss.getId(),
    created: created,
    sheets: Object.keys(SHEETS).map(function(key) { return SHEETS[key]; }),
    timestamp: new Date().toISOString()
  };
}

/**
 * Repair/migrate all logger sheets to the current canonical schema.
 * Safe to run repeatedly; it does not intentionally delete rows.
 */
function repairLoggerSheets() {
  // Nominal selalu ditampilkan dengan pemisah ribuan koma: 50,000.
  try { SpreadsheetApp.getActive().setSpreadsheetLocale('en_US'); } catch (e) {}
  const ss = getSpreadsheet();
  const result = [];
  Object.keys(SHEETS).forEach(function(key) {
    const sheet = getSheet(ss, key);
    if (key === 'MUTASI') repairMutasiDirections_(sheet);
    if (key === 'SERVICE_STATUS') { ensureServiceStatusDefaults_(sheet); setupServiceStatusSettings(); }
    if (key === 'SIDIKBANK_STATUS') ensureSidikBankStatusDefaults_(sheet);
    if (key === 'SIDIKBANK_MAINTENANCE') ensureSidikBankMaintenanceSheet_(sheet);
    formatLoggerSheet(sheet, HEADERS[key]);
    result.push({ key: key, name: sheet.getName(), rows: sheet.getLastRow(), columns: sheet.getLastColumn() });
  });
  SpreadsheetApp.flush();
  return { success: true, version: LOGGER_VERSION, spreadsheetId: ss.getId(), sheets: result };
}

function getSheet(ss, event) {
  const name = SHEETS[event] || SHEETS.MUTASI;
  const key = event === 'SALDO' ? 'SALDO' : (HEADERS[event] ? event : 'MUTASI');
  let sheet = ss.getSheetByName(name);

  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, HEADERS[key].length).setValues([HEADERS[key]]);
    sheet.setFrozenRows(1);
    formatLoggerSheet(sheet, HEADERS[key]);
  } else {
    ensureHeaders(sheet, HEADERS[key]);
  }
  if (key === 'SERVICE_STATUS') ensureServiceStatusDefaults_(sheet);
  return sheet;
}

function ensureHeaders(sheet, headers) {
  if (!sheet) throw new Error('Sheet kosong/tidak valid pada ensureHeaders().');
  if (!Array.isArray(headers) || !headers.length) throw new Error('Header kosong/tidak valid untuk sheet "' + sheet.getName() + '".');

  const expectedWidth = headers.length;
  const lastColumn = Math.max(sheet.getLastColumn(), 1);
  const lastRow = sheet.getLastRow();
  const current = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0].map(function(v) { return String(v || '').trim(); });
  const exact = expectedWidth === current.length && headers.every(function(h, i) { return current[i] === String(h).trim(); });

  // HOT PATH: transfer/login requests call getSheet() on every event. If the
  // schema is already correct, do NOT clear validations, rebuild filters,
  // recreate conditional formatting, resize columns, or rewrite the sheet.
  // Those operations were the main reason ScriptLock stayed busy for seconds.
  if (exact) return false;

  // Header/data cells are logger output, never user-input validation cells.
  sheet.getRange(1, 1, Math.max(lastRow, 1), lastColumn).clearDataValidations();

  if (!exact) {
    const alias = {
      'Nomor Telepon': 'No. Telepon',
      'No Telepon': 'No. Telepon',
      'Phone': 'No. Telepon',
      'Card Number': 'Nomor Kartu (Masked)',
      'Nomor Kartu': 'Nomor Kartu (Masked)',
      'Masked Card': 'Nomor Kartu (Masked)',
      'User Email': 'Email',
      'Account Number': 'Nomor Rekening',
      'Rekening': 'Nomor Rekening'
    };
    const oldIndex = {};
    current.forEach(function(h, i) {
      if (h && oldIndex[h] === undefined) oldIndex[h] = i;
    });
    // Add alias positions without overwriting exact header matches.
    current.forEach(function(h, i) {
      const canonical = alias[h];
      if (canonical && oldIndex[canonical] === undefined) oldIndex[canonical] = i;
    });

    if (lastRow > 1) {
      const rows = sheet.getRange(2, 1, lastRow - 1, lastColumn).getValues();
      const migrated = rows.map(function(row) {
        return headers.map(function(h) {
          const idx = oldIndex[String(h).trim()];
          return idx === undefined ? '' : row[idx];
        });
      });

      // Rewrite only the canonical schema; this removes legacy H:L spill data
      // from sheets such as Saldo Rekening while preserving recognized fields.
      sheet.clearContents();
      sheet.getRange(1, 1, 1, expectedWidth).setValues([headers]);
      if (migrated.length) sheet.getRange(2, 1, migrated.length, expectedWidth).setValues(migrated);
    } else {
      sheet.getRange(1, 1, 1, expectedWidth).setValues([headers]);
    }
  }

  const nowLastColumn = Math.max(sheet.getLastColumn(), expectedWidth);
  if (nowLastColumn > expectedWidth) {
    sheet.getRange(1, expectedWidth + 1, Math.max(sheet.getLastRow(), 1), nowLastColumn - expectedWidth)
      .clearContent().clearFormat().clearDataValidations();
    // Delete truly empty trailing columns so the sheet's effective schema is
    // also clean when opened manually in Google Sheets.
    const maxCols = sheet.getMaxColumns();
    if (maxCols > expectedWidth) {
      try { sheet.deleteColumns(expectedWidth + 1, maxCols - expectedWidth); } catch (_) {}
    }
  }

  if (sheet.getLastRow() > 0) {
    sheet.getRange(1, 1, sheet.getLastRow(), expectedWidth).clearDataValidations();
  }
  formatLoggerSheet(sheet, headers);
  sheet.setFrozenRows(1);
  return true;
}


/**
 * ============================================================
 * GLOBAL TEXT COLORS v9.2.12
 * ============================================================
 * Warna tulisan dibuat konsisten di SEMUA sheet.
 *
 * Berlaku untuk setiap sel data yang nilainya sama persis
 * (tidak membedakan huruf besar/kecil dan spasi di ujung).
 *
 * SUCCESS = hijau
 * FAILED  = merah
 * PENDING = orange/cokelat
 * IN      = hijau
 * OUT     = merah
 * MUTASI  = orange
 * ONLINE  = hijau
 * OFFLINE = merah
 *
 * Hanya warna tulisan + bold yang diubah.
 * Background/dropdown chip tetap mengikuti format sheet masing-masing.
 */
function applyGlobalTextColors_(sheet) {
  if (!sheet) return;

  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  const cols = Math.max(sheet.getMaxColumns(), 1);
  const dataRange = sheet.getRange(2, 1, rows, cols);

  const globalColors = {
    // Status
    'SUCCESS': '#137333',
    'FAILED': '#A61C00',
    'PENDING': '#8A6D00',

    // Direction / Type
    'IN': '#137333',
    'OUT': '#A61C00',
    'MUTASI': '#B45F06',

    // Online status
    'ONLINE': '#137333',
    'OFFLINE': '#A61C00',

    // Jenis Transfer
    'SESAMA BANK': '#137333',
    'ANTAR BANK': '#1A73E8',
    'BI-FAST': '#1565C0',
    'RTGS': '#B45F06',
    'VIRTUAL ACCOUNT': '#674EA7',
    'E-WALLET': '#B45F06',

    // Method
    'INTERNAL': '#137333',
    'INTERBANK': '#1A73E8',
    'BI_FAST': '#1565C0',
    'BIFAST': '#1565C0',
    'BI-FAST': '#1565C0',
    'RTGS': '#B45F06',
    'QRIS': '#674EA7',
    'BANK_TRANSFER': '#1A73E8',
    'VIRTUAL_ACCOUNT': '#674EA7',
    'EWALLET': '#B45F06',

    // Bank Code — warna tulisan mengikuti bank
    'BCA': '#0066AE',
    'BRI': '#00529C',
    'BNI': '#F15A24',
    'MANDIRI': '#9A6A00',
    'CIMB': '#D71920',
    'PERMATA': '#0087C8',
    'BSI': '#008A74',
    'BTN': '#0066B3',
    'OCBC': '#D71920',
    'DANAMON': '#005EB8',
    'MUAMALAT': '#008F6A',

    // E-Wallet Provider — warna tulisan mengikuti provider
    'DANA': '#118EEA',
    'GOPAY': '#00A82D',
    'OVO': '#4C3494',
    'LINKAJA': '#E31B23',
    'SHOPEEPAY': '#EE4D2D',
    'SHOPEE PAY': '#EE4D2D'
  };

  const rules = sheet.getConditionalFormatRules();
  const keptRules = [];
  const existingGlobal = {};

  // Buang aturan global v9.2.8 yang memakai CUSTOM_FORMULA A2.
  // Aturan chip/kolom lain tetap dipertahankan.
  rules.forEach(function(rule) {
    try {
      const condition = rule.getBooleanCondition();
      if (!condition) {
        keptRules.push(rule);
        return;
      }

      const type = String(condition.getCriteriaType());
      const values = condition.getCriteriaValues() || [];
      const formula = values.length ? String(values[0]) : '';

      if (type.indexOf('CUSTOM_FORMULA') !== -1 &&
          formula.indexOf('UPPER(TRIM(A2))=UPPER(') !== -1) {
        return;
      }

      // Tandai aturan global yang sudah benar agar tidak diduplikasi.
      if (type.indexOf('TEXT_EQ') !== -1 && values.length) {
        const value = String(values[0]).trim().toUpperCase();
        if (globalColors[value]) {
          const ranges = rule.getRanges() || [];
          const coversWholeSheet = ranges.some(function(r) {
            return r.getRow() === 2 &&
                   r.getColumn() === 1 &&
                   r.getNumRows() === rows &&
                   r.getNumColumns() === cols;
          });
          if (coversWholeSheet) existingGlobal[value] = true;
        }
      }

      keptRules.push(rule);
    } catch (_) {
      keptRules.push(rule);
    }
  });

  Object.keys(globalColors).forEach(function(value) {
    if (existingGlobal[value]) return;

    keptRules.push(
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(value)
        .setFontColor(globalColors[value])
        .setBold(true)
        .setRanges([dataRange])
        .build()
    );
  });

  try {
    sheet.setConditionalFormatRules(keptRules);
  } catch (error) {
    console.error(
      'applyGlobalTextColors_: ' +
      (error && error.stack ? error.stack : error)
    );
  }
}
function formatLoggerSheet(sheet, headers) {
  const width = headers.length;
  const lastRow = Math.max(sheet.getLastRow(), 1);
  const dataRows = Math.max(lastRow - 1, 0);
  const headerRange = sheet.getRange(1, 1, 1, width);
  const name = sheet.getName();

  // ============================================================
  // TABLE STYLE
  // ============================================================
  try { sheet.setHiddenGridlines(true); } catch (_) {}
  try { sheet.setFrozenRows(1); } catch (_) {}
  try { sheet.setFrozenColumns(0); } catch (_) {}
  try { sheet.setRowHeight(1, 34); } catch (_) {}
  try { sheet.getBandings().forEach(function(b) { b.remove(); }); } catch (_) {}
  try { sheet.setConditionalFormatRules([]); } catch (_) {}

  try { sheet.getParent().setSpreadsheetLocale('en_US'); } catch (_) {}

  headerRange
    .setFontFamily('Arial')
    .setFontSize(10)
    .setFontWeight('bold')
    .setFontColor('#FFFFFF')
    .setBackground('#17365D')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP)
    .setBorder(true, true, true, true, true, true, '#17365D', SpreadsheetApp.BorderStyle.SOLID);

  if (dataRows > 0) {
    const body = sheet.getRange(2, 1, dataRows, width);
    body
      .setFontFamily('Arial')
      .setFontSize(10)
      .setFontColor('#202124')
      .setVerticalAlignment('middle')
      .setHorizontalAlignment('left')
      .setBackground('#FFFFFF')
      .setBorder(false, false, true, false, false, false, '#D9E2F3', SpreadsheetApp.BorderStyle.SOLID);

    try { body.applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, false, false); } catch (_) {}
    try { sheet.setRowHeights(2, dataRows, 26); } catch (_) {}
  }

  // Default width, lalu spesifik per sheet.
  sheet.setColumnWidths(1, width, 120);
  sheet.setColumnWidth(1, 155);

  // ============================================================
  // NUMBER / TEXT FORMATS
  // Semua rekening/reference/IP dibuat teks agar tidak scientific notation.
  // Semua nominal menggunakan format 50,000.
  // ============================================================
  const maxDataRows = Math.max(sheet.getMaxRows() - 1, 1);
  function fmt(col, pattern) {
    try { sheet.getRange(2, col, maxDataRows, 1).setNumberFormat(pattern); } catch (_) {}
  }
  function textCols(cols) { cols.forEach(function(c) { fmt(c, '@'); }); }
  function moneyCols(cols) { cols.forEach(function(c) { fmt(c, '#,##0'); }); }

  fmt(1, 'dd/MM/yyyy HH:mm:ss');

  // ============================================================
  // PER-SHEET LAYOUT
  // ============================================================
  if (name === SHEETS.SIDIKBANK_STATUS) {
    textCols([1,2,3,4,5,6,7,8]);
    [140,120,430,90,180,180,190,180].forEach(function(w,i){ sheet.setColumnWidth(i+1,w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,8).setVerticalAlignment('middle');
      sheet.getRange(2,1,dataRows,2).setHorizontalAlignment('center');
      sheet.getRange(2,4,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,5,dataRows,2).setHorizontalAlignment('center');
      sheet.getRange(2,3,dataRows,1).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
    }
  } else if (name === SHEETS.SERVICE_STATUS) {
    textCols([1,2,3,4,5,6,7,8,9]);
    [170,120,125,360,90,160,160,180,180].forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,9).setVerticalAlignment('middle');
      sheet.getRange(2,2,dataRows,2).setHorizontalAlignment('center');
      sheet.getRange(2,5,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,6,dataRows,2).setHorizontalAlignment('center');
      sheet.getRange(2,4,dataRows,1).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
    }
  } else if (name === SHEETS.LOGIN) {
    textCols([2,4,5,6,7,8,9,10,11,12,13]);
    sheet.setColumnWidths(1, 13, 120);
    [155,190,210,190,155,135,155,150,260,155,220,105,105]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,3,dataRows,1).setHorizontalAlignment('center');
    }

  } else if (name === SHEETS.DEVICE) {
    textCols([2,3,4,5,6,7,8]);
    [155,190,210,180,180,300,170,120]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');

  } else if (name === SHEETS.IP) {
    textCols([2,3,4,5,6,7,8]);
    [155,190,210,170,110,180,300,120]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');

  } else if (name === SHEETS.REGISTRASI) {
    textCols([2,4,5,6,7,8,9,10,11,12,13,14,15]);
    [155,190,110,155,210,160,140,190,155,160,170,170,180,220,110]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,3,dataRows,1).setHorizontalAlignment('center');
    }

  } else if (name === SHEETS.TRANSFER) {
    textCols([2,3,4,11,12,13,14]);
    moneyCols([5,6,7,9]);
    [155,190,155,155,125,140,140,120,105,155,105,135,240,105]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      [5,6,7,9].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('right'); });
      [8,10,12,14].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('center'); });
    }

  } else if (name === SHEETS.QRIS) {
    textCols([2,3,4,5,10,11,12]);
    moneyCols([6,7,9]);
    [155,190,155,155,190,125,140,120,105,135,240,105]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      [6,7,9].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('right'); });
      [8,10,12].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('center'); });
    }

  } else if (name === SHEETS.BI_FAST) {
    textCols([2,3,4,9,10,11,12]);
    moneyCols([5,6,8]);
    [155,190,155,155,125,140,120,105,105,135,240,105]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      [5,6,8].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('right'); });
      [7,10,12].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('center'); });
    }

  } else if (name === SHEETS.MUTASI) {
    textCols([2,3,4,5,6,7,8,11,13,14,15,16,17]);
    moneyCols([9,10,12]);
    [155,105,190,125,105,155,155,155,125,135,120,105,180,240,155,105,135]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      [9,10,12].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('right'); });
      [4,5,11,15,17].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('center'); });
    }

  } else if (name === SHEETS.SALDO) {
    textCols([2,4,5,6,7]);
    moneyCols([3]);
    [155,155,145,190,120,180,105]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,3,dataRows,1).setHorizontalAlignment('right');
      sheet.getRange(2,5,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,6,dataRows,1).setHorizontalAlignment('center');
    }

  } else if (name === SHEETS.PASSWORD) {
    textCols([2,3,4,5,6,7,8,9]);
    [155,190,220,110,155,210,170,240,110]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,3,dataRows,2).setHorizontalAlignment('center');
      sheet.getRange(2,9,dataRows,1).setHorizontalAlignment('center');
    }

  } else if (name === SHEETS.PIN) {
    // PIN History: 12 kolom tetap sesuai schema.
    // Tampilan dibuat lebih rapih: kolom identitas tidak terpotong,
    // dropdown hanya dipasang pada baris data yang benar-benar ada,
    // dan nilai legacy id/0 dinormalisasi sebelum validasi.
    textCols([2,3,4,5,6,7,8,9,10,11,12]);
    [145,205,175,110,190,245,165,220,170,160,300,105]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      [3,4,8,9,12].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('center'); });
      sheet.getRange(2,5,dataRows,2).setHorizontalAlignment('left');
      sheet.getRange(2,11,dataRows,1).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
      sheet.getRange(2,11,dataRows,1).setVerticalAlignment('middle');
    }

  } else if (name === SHEETS.PROFILE) {
    textCols([2,3,4,5,6,7,8,9,10,11,12,13,14,15]);
    [155,190,110,155,210,150,190,145,155,160,190,170,155,240,110]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      [3,10,11,15].forEach(function(c) { sheet.getRange(2,c,dataRows,1).setHorizontalAlignment('center'); });
    }

  } else if (name === SHEETS.REALTIME) {
    textCols([2,3,4,5,7,8]);
    fmt(6, '0');
    [155,110,150,190,160,110,260,110]
      .forEach(function(w, i) { sheet.setColumnWidth(i + 1, w); });
    if (dataRows) {
      sheet.getRange(2,1,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,2,dataRows,1).setHorizontalAlignment('center');
      sheet.getRange(2,6,dataRows,1).setHorizontalAlignment('right');
    }
  }

  // ============================================================
  // DROPDOWN + FILTER + CHIP COLORS
  // ============================================================
  normalizeDropdownLegacyValues(sheet);
  applySheetDropdowns(sheet);
  if (name === SHEETS.PIN) repairPinHistoryFormat_(sheet);
  applyDropdownColors(sheet);
  applySheetFilter(sheet, width);

  // Center dropdown columns only where they actually exist.
  getDropdownColumnsForSheet(name).forEach(function(col) {
    if (dataRows > 0) sheet.getRange(2, col, dataRows, 1).setHorizontalAlignment('center');
  });

  // ============================================================
  // TRANSFER STATUS / TYPE / METHOD COLORS
  // ============================================================
  if (name === SHEETS.TRANSFER) {
    const rules = sheet.getConditionalFormatRules();
    const transferRows = Math.max(sheet.getMaxRows() - 1, 1);

    function addRule(column, value, background, fontColor) {
      rules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo(value)
          .setBackground(background)
          .setFontColor(fontColor)
          .setBold(true)
          .setRanges([sheet.getRange(2, column, transferRows, 1)])
          .build()
      );
    }

    addRule(8, 'SUCCESS', '#D9EAD3', '#137333');
    addRule(8, 'FAILED', '#F4CCCC', '#A61C00');
    addRule(8, 'PENDING', '#FFF2CC', '#8A6D00');

    addRule(10, 'Sesama Bank', '#D9EAD3', '#137333');
    addRule(10, 'Antar Bank', '#DDEBF7', '#1A73E8');
    addRule(10, 'BI-FAST', '#D9EAF7', '#1565C0');
    addRule(10, 'RTGS', '#FCE5CD', '#B45F06');
    addRule(10, 'Virtual Account', '#EADCF8', '#674EA7');
    addRule(10, 'E-Wallet', '#FCE5CD', '#B45F06');

    addRule(12, 'internal', '#D9EAD3', '#137333');
    addRule(12, 'interbank', '#DDEBF7', '#1A73E8');
    addRule(12, 'bi_fast', '#D9EAF7', '#1565C0');
    addRule(12, 'rtgs', '#FCE5CD', '#B45F06');
    addRule(12, 'qris', '#EADCF8', '#674EA7');
    addRule(12, 'bank_transfer', '#DDEBF7', '#1A73E8');
    addRule(12, 'virtual_account', '#EADCF8', '#674EA7');
    addRule(12, 'ewallet', '#FCE5CD', '#B45F06');

    try { sheet.setConditionalFormatRules(rules); } catch (_) {}
  }

  // ============================================================
  // GLOBAL TEXT COLORS — SEMUA SHEET
  // ============================================================
  // Dipasang paling akhir agar warna tulisan SUCCESS/FAILED/IN/OUT
  // konsisten di seluruh sheet tanpa mengganggu background chip.
  applyGlobalTextColors_(sheet);

  // Tab colors per module.
  const tabColors = {};
  tabColors[SHEETS.SIDIKBANK_STATUS] = '#A61C00';
  tabColors[SHEETS.SERVICE_STATUS] = '#A61C00';
  tabColors[SHEETS.LOGIN] = '#4285F4';
  tabColors[SHEETS.DEVICE] = '#607D8B';
  tabColors[SHEETS.IP] = '#607D8B';
  tabColors[SHEETS.REGISTRASI] = '#00A884';
  tabColors[SHEETS.TRANSFER] = '#1A73E8';
  tabColors[SHEETS.QRIS] = '#7E57C2';
  tabColors[SHEETS.BI_FAST] = '#1565C0';
  tabColors[SHEETS.REALTIME] = '#00A884';
  tabColors[SHEETS.MUTASI] = '#F29900';
  tabColors[SHEETS.SALDO] = '#34A853';
  tabColors[SHEETS.PASSWORD] = '#EA4335';
  tabColors[SHEETS.PIN] = '#D93025';
  tabColors[SHEETS.PROFILE] = '#00ACC1';
  try { if (tabColors[name]) sheet.setTabColor(tabColors[name]); } catch (_) {}
}

function getDropdownColumnsForSheet(name) {
  if (name === SHEETS.SERVICE_STATUS) return [3,5];
  if (name === SHEETS.LOGIN) return [3];
  if (name === SHEETS.REGISTRASI) return [3, 10];
  if (name === SHEETS.TRANSFER) return [8, 10, 12];
  if (name === SHEETS.BI_FAST) return [7, 10];
  if (name === SHEETS.QRIS) return [8, 10];
  if (name === SHEETS.MUTASI) return [4, 5, 11, 15, 17];
  if (name === SHEETS.SALDO) return [5, 6];
  if (name === SHEETS.PASSWORD) return [3, 4];
  if (name === SHEETS.PIN) return [3, 4, 8, 9];
  if (name === SHEETS.PROFILE) return [3, 10, 11];
  if (name === SHEETS.IP) return [5];
  return [];
}

/**
 * Google Sheets Apps Script tidak memberi API untuk mengatur warna setiap
 * pilihan pada dropdown chip secara langsung. Sebagai gantinya, setiap nilai
 * yang dipilih diberi warna otomatis melalui conditional formatting. Hasilnya
 * terlihat seperti chip berwarna: SUCCESS hijau, FAILED merah, PENDING kuning,
 * IN hijau, OUT merah, dst.
 */
function applyDropdownColors(sheet) {
  const width = sheet.getLastColumn();
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  if (width < 1) return;

  const range = sheet.getRange(2, 1, rows, width);
  const rules = [];

  function addTextColor(column, value, background, fontColor) {
    const colLetter = columnToLetter(column);
    rules.push(
      SpreadsheetApp.newConditionalFormatRule()
        .whenFormulaSatisfied('=UPPER($' + colLetter + '2)=UPPER("' + String(value).replace(/"/g, '""') + '")')
        .setBackground(background)
        .setFontColor(fontColor)
        .setBold(true)
        .setRanges([sheet.getRange(2, column, rows, 1)])
        .build()
    );
  }

  function addExact(column, value, background, fontColor) {
    rules.push(
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(value)
        .setBackground(background)
        .setFontColor(fontColor)
        .setBold(true)
        .setRanges([sheet.getRange(2, column, rows, 1)])
        .build()
    );
  }

  if (sheet.getName() === SHEETS.SERVICE_STATUS) {
    addExact(3, 'NORMAL', '#D9EAD3', '#137333');
    addExact(3, 'GANGGUAN', '#F4CCCC', '#A61C00');
    addExact(3, 'MAINTENANCE', '#FFF2CC', '#8A6D00');
    addExact(5, 'TRUE', '#D9EAD3', '#137333');
    addExact(5, 'FALSE', '#F4CCCC', '#A61C00');
  }

  const statusCols = [];
  if (sheet.getName() === SHEETS.LOGIN) statusCols.push(3);
  if (sheet.getName() === SHEETS.REGISTRASI) statusCols.push(3);
  if (sheet.getName() === SHEETS.TRANSFER) statusCols.push(8);
  if (sheet.getName() === SHEETS.QRIS) statusCols.push(8);
  if (sheet.getName() === SHEETS.MUTASI) statusCols.push(11);
  if (sheet.getName() === SHEETS.SALDO) statusCols.push(5);
  if (sheet.getName() === SHEETS.PASSWORD) statusCols.push(4);
  if (sheet.getName() === SHEETS.PIN) statusCols.push(4);
  if (sheet.getName() === SHEETS.PROFILE) statusCols.push(3);
  if (sheet.getName() === SHEETS.IP) statusCols.push(5);

  statusCols.forEach(function(col) {
    addExact(col, 'SUCCESS', '#D9EAD3', '#137333');
    addExact(col, 'FAILED', '#F4CCCC', '#A61C00');
    addExact(col, 'PENDING', '#FFF2CC', '#8A6D00');
  });

  if (sheet.getName() === SHEETS.MUTASI) {
    // Direction dibuat case-insensitive: IN/In/in = hijau, OUT/Out/out = merah.
    addTextColor(5, 'IN', '#D9EAD3', '#137333');
    addTextColor(5, 'OUT', '#F4CCCC', '#A61C00');
    addExact(4, 'TRANSFER', '#DDEBF7', '#1A73E8');
    addExact(4, 'BI-FAST', '#D9EAF7', '#1565C0');
    addExact(4, 'QRIS', '#EADCF8', '#674EA7');
    addExact(4, 'MUTASI', '#FCE5CD', '#B45F06');
    addExact(4, 'SALDO', '#D9EAD3', '#38761D');
    addExact(15, 'Sesama Bank', '#D9EAD3', '#137333');
    addExact(15, 'Antar Bank', '#DDEBF7', '#1A73E8');
    addExact(15, 'BI-FAST', '#D9EAF7', '#1565C0');
    addExact(15, 'RTGS', '#FCE5CD', '#B45F06');
    addExact(15, 'Virtual Account', '#EADCF8', '#674EA7');
    addExact(15, 'E-Wallet', '#FCE5CD', '#B45F06');
    addExact(17, 'internal', '#D9EAD3', '#137333');
    addExact(17, 'interbank', '#DDEBF7', '#1A73E8');
    addExact(17, 'bi_fast', '#D9EAF7', '#1565C0');
    addExact(17, 'rtgs', '#FCE5CD', '#B45F06');
    addExact(17, 'bifast', '#D9EAF7', '#1565C0');
    addExact(17, 'bi-fast', '#D9EAF7', '#1565C0');
    addExact(17, 'qris', '#EADCF8', '#674EA7');
  }

  // Method/jenis transfer pada sheet lain juga dibuat berwarna.
  [
    {name:SHEETS.TRANSFER, status:8, transfer:10, method:12},
    {name:SHEETS.BI_FAST, status:7, method:10},
    {name:SHEETS.QRIS, status:8, method:10}
  ].forEach(function(cfg) {
    if (sheet.getName() !== cfg.name) return;
    if (cfg.transfer) {
      addExact(cfg.transfer, 'Sesama Bank', '#D9EAD3', '#137333');
      addExact(cfg.transfer, 'Antar Bank', '#DDEBF7', '#1A73E8');
      addExact(cfg.transfer, 'BI-FAST', '#D9EAF7', '#1565C0');
      addExact(cfg.transfer, 'RTGS', '#FCE5CD', '#B45F06');
      addExact(cfg.transfer, 'Virtual Account', '#EADCF8', '#674EA7');
      addExact(cfg.transfer, 'E-Wallet', '#FCE5CD', '#B45F06');
    }
    if (cfg.method) {
      addExact(cfg.method, 'internal', '#D9EAD3', '#137333');
      addExact(cfg.method, 'interbank', '#DDEBF7', '#1A73E8');
      addExact(cfg.method, 'bi_fast', '#D9EAF7', '#1565C0');
      addExact(cfg.method, 'rtgs', '#FCE5CD', '#B45F06');
      addExact(cfg.method, 'bifast', '#D9EAF7', '#1565C0');
      addExact(cfg.method, 'bi-fast', '#D9EAF7', '#1565C0');
      addExact(cfg.method, 'qris', '#EADCF8', '#674EA7');
      addExact(cfg.method, 'bank_transfer', '#DDEBF7', '#1A73E8');
      addExact(cfg.method, 'virtual_account', '#EADCF8', '#674EA7');
      addExact(cfg.method, 'ewallet', '#FCE5CD', '#B45F06');
    }
  });

  // Bahasa dan tampilan dibuat netral tetapi tetap mudah dibedakan.
  if (sheet.getName() === SHEETS.REGISTRASI || sheet.getName() === SHEETS.PIN || sheet.getName() === SHEETS.PROFILE) {
    const langCol = sheet.getName() === SHEETS.REGISTRASI ? 10 : 9;
    if (sheet.getName() === SHEETS.PROFILE) {
      addExact(10, 'Bahasa Indonesia', '#D9EAF7', '#1A73E8');
      addExact(10, 'English', '#E8EAF6', '#3949AB');
      addExact(11, 'Otomatis — mengikuti ukuran layar', '#E8F0FE', '#1967D2');
      addExact(11, 'Desktop', '#D9EAD3', '#137333');
      addExact(11, 'Tablet', '#FFF2CC', '#8A6D00');
      addExact(11, 'Mobile', '#EADCF8', '#674EA7');
    } else {
      addExact(langCol, 'Bahasa Indonesia', '#D9EAF7', '#1A73E8');
      addExact(langCol, 'English', '#E8EAF6', '#3949AB');
    }
  }

  try { sheet.setConditionalFormatRules(rules); } catch (_) {}
}

function columnToLetter(column) {
  let temp = column;
  let letter = '';
  while (temp > 0) {
    const mod = (temp - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    temp = Math.floor((temp - mod) / 26);
  }
  return letter;
}

function buildMainRow(event, d) {
  const now = new Date();
  switch (event) {
    case 'LOGIN':
      return [now,d.reference||'',d.status||'',d.userId||'',d.email||d.username||'',d.username||'',d.accountNumber||'',d.deviceId||'',d.deviceName||'',d.userAgent||'',d.ipAddress||'',d.message||'','LOGIN'];
    case 'DEVICE':
      return [now,d.userId||'',d.email||d.username||'',d.deviceId||'',d.deviceName||'',d.userAgent||'',d.ipAddress||'','DEVICE_LOGS'];
    case 'IP':
      return [now,d.userId||'',d.email||d.username||'',d.ipAddress||'',d.status||'',d.deviceId||'',d.userAgent||'','IP_LOGS'];
    case 'REGISTRASI':
      return [now,d.reference||'',d.status||'',d.userId||'',d.email||'',d.username||'',d.phone||'',d.fullName||'',d.accountNumber||'',d.language||'',maskCard(d.cardNumber),d.ipAddress||'',d.deviceId||'',d.message||'','REGISTRASI'];
    case 'TRANSFER':
      return [now,d.reference||'',d.fromAccount||'',d.toAccount||'',num(d.amount),num(d.balance),blankNumber(d.toBalance),d.status||'',num(d.fee),transferLabel(d.transferType),d.bankCode||'',methodLabel(d),d.description||'','TRANSFER'];
    case 'BI_FAST':
      return [now,d.reference||'',d.fromAccount||'',d.toAccount||'',num(d.amount),num(d.balance),d.status||'',num(d.fee),d.bankCode||'', 'bi_fast', d.description||'', 'BI_FAST'];
    case 'QRIS':
      return [now,d.reference||'',d.fromAccount||'',d.toAccount||'',d.merchantName||'',num(d.amount),blankNumber(d.balance),d.status||'',num(d.fee),d.method||'qris',d.description||'','QRIS'];
    case 'PROFILE':
      return [
        now,
        d.reference || '',
        d.status || '',
        d.userId || '',
        d.email || '',
        d.username || '',
        d.fullName || '',
        d.phone || '',
        d.accountNumber || '',
        d.language || '',
        d.displayMode || '',
        maskCard(d.cardNumber),
        d.ipAddress || '',
        d.message || '',
        'PROFILE'
      ];
    case 'SALDO':
      return [now,d.accountNumber||d.fromAccount||'',num(d.balance),d.reference||'',d.status||'SUCCESS',d.source||'ACCOUNT-SNAPSHOT','SALDO'];
    case 'MUTASI':
      return [now,'MUTASI',d.reference||'',d.type||'MUTASI',normalizeDirection_(d.direction),d.fromAccount||'',d.toAccount||'',d.accountNumber||d.fromAccount||'',num(d.amount),blankNumber(d.balance),d.status||'',num(d.fee),d.merchantName||'',d.description||'',transferLabel(d.transferType),d.bankCode||'',methodLabel(d)];
    default:
      return [now,'MUTASI',d.reference||'',d.type||'MUTASI',normalizeDirection_(d.direction),d.fromAccount||'',d.toAccount||'',d.accountNumber||d.fromAccount||'',num(d.amount),blankNumber(d.balance),d.status||'',num(d.fee),d.merchantName||'',d.description||'',transferLabel(d.transferType),d.bankCode||'',methodLabel(d)];
  }
}


function upsertRegistration(ss, d) {
  const sheet = getSheet(ss, 'REGISTRASI');
  const userId = String(d.userId || '').trim();
  const email = String(d.email || '').trim().toLowerCase();
  const status = normalizeRegistrationStatus(d.status);
  const lastRow = sheet.getLastRow();
  const headers = HEADERS.REGISTRASI;
  const rowData = [
    new Date(),
    d.reference || '',
    status,
    userId,
    email,
    d.username || '',
    d.phone || '',
    d.fullName || d.username || '',
    d.accountNumber || '',
    d.language || '',
    maskCard(d.cardNumber),
    d.ipAddress || '',
    d.deviceId || '',
    d.message || '',
    'REGISTRASI'
  ];

  if (lastRow > 1 && (userId || email)) {
    const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    const idx = {};
    headers.forEach(function(h, i) { idx[h] = i; });

    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const rowUserId = String(row[idx['User ID']] || '').trim();
      const rowEmail = String(row[idx['Email']] || '').trim().toLowerCase();
      const rowStatus = normalizeRegistrationStatus(row[idx['Status']]);

      if ((userId && rowUserId === userId) || (email && rowEmail === email)) {
        if (status === 'SUCCESS' || rowStatus === 'PENDING') {
          rowData[0] = row[idx['Waktu']] || new Date();
          const targetRow = i + 2;
          sheet.getRange(targetRow, 1, 1, rowData.length).setValues([rowData]);
          return { updated: true, row: targetRow };
        }
      }
    }
  }

  sheet.appendRow(rowData);
  return { updated: false, row: sheet.getLastRow() };
}

function writeProfileEvent(ss, d) {
  const sheet = getSheet(ss, 'PROFILE');
  const reference = String(d.reference || '').trim();
  if (reference && hasReference(sheet, reference)) return;

  // Normalize values so PROFILE rows remain readable when sent from the SPA.
  const normalized = {
    ...d,
    username: String(d.username || '').trim().toLowerCase(),
    fullName: String(d.fullName || '').trim(),
    phone: String(d.phone || '').replace(/\D/g, ''),
    accountNumber: String(d.accountNumber || '').trim(),
    language: String(d.language || '').trim(),
    displayMode: String(d.displayMode || '').trim(),
    cardNumber: String(d.cardNumber || '').trim(),
  };

  sheet.appendRow(buildMainRow('PROFILE', normalized));
  SpreadsheetApp.flush();
}

function maskCard(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return '****';
  return '**** **** **** ' + digits.slice(-4);
}

function normalizeRegistrationStatus(value) {
  const s = String(value || '').trim().toUpperCase();
  if (s === 'SUCCESS' || s === 'BERHASIL' || s === 'CONFIRMED') return 'SUCCESS';
  if (s === 'PENDING' || s === 'PENDING_CONFIRMATION' || s === 'MENUNGGU') return 'PENDING';
  return s || 'PENDING';
}

function writeDeviceEvent(ss, d) {
  const sheet = getSheet(ss, 'DEVICE');
  const ref = String(d.reference || ('DEVICE-' + Date.now())).trim();
  if (hasReference(sheet, ref)) return { created: false, count: 0 };
  sheet.appendRow([new Date(), d.userId || '', d.email || d.username || '', d.deviceId || '', d.deviceName || '', d.userAgent || '', d.ipAddress || '', 'DEVICE_LOGS']);
  return { created: true, count: 1 };
}

function writeIpEvent(ss, d) {
  const sheet = getSheet(ss, 'IP');
  const ref = String(d.reference || ('IP-' + Date.now())).trim();
  // IP sheet has no Reference column, so use the event/time combination; direct
  // IP events are intentionally append-only audit records.
  sheet.appendRow([new Date(), d.userId || '', d.email || d.username || '', d.ipAddress || '', d.status || '', d.deviceId || '', d.userAgent || '', 'IP_LOGS']);
  return { created: true, count: 1, reference: ref };
}

function writeLoginCompanionLogs(ss, d) {
  const device = getSheet(ss, 'DEVICE');
  const ip = getSheet(ss, 'IP');
  const deviceId = d.deviceId || '';
  const userId = d.userId || '';
  const email = d.email || d.username || '';
  const ipAddress = d.ipAddress || '';
  const ua = d.userAgent || '';

  if (deviceId || userId) {
    device.appendRow([new Date(), userId, email, deviceId, d.deviceName || '', ua, ipAddress, 'DEVICE_LOGS']);
  }
  if (ipAddress || userId) {
    ip.appendRow([new Date(), userId, email, ipAddress, d.status || '', deviceId, ua, 'IP_LOGS']);
  }
}

function writePasswordEvent(ss, d) {
  const sheet = getSheet(ss, 'PASSWORD');
  const ref = String(d.reference || ('PWD-' + Date.now())).trim();

  // Idempotent: one row per reference. Never store passwords or tokens.
  if (hasReference(sheet, ref)) return { created: false, count: 0 };

  sheet.appendRow([
    new Date(),
    ref,
    String(d.action || 'PASSWORD').trim(),
    String(d.status || '').trim().toUpperCase(),
    d.userId || '',
    d.email || '',
    d.ipAddress || '',
    d.message || '',
    'PASSWORD'
  ]);
  return { created: true, count: 1 };
}


function writePinEvent(ss, d) {
  const sheet = getSheet(ss, 'PIN');
  const ref = String(d.reference || ('PIN-' + Date.now())).trim();
  if (hasReference(sheet, ref)) return { created: false, count: 0 };

  // Normalisasi defensif untuk payload lama yang kadang mengirim:
  // status -> userId, message -> status, atau angka 0 sebagai placeholder.
  // Tujuannya agar kolom PIN History selalu sesuai schema dan tidak bergeser.
  const statusTokens = ['SUCCESS', 'FAILED', 'PENDING'];
  let status = String(d.status == null ? '' : d.status).trim().toUpperCase();
  let userId = String(d.userId == null ? '' : d.userId).trim();
  let email = String(d.email == null ? '' : d.email).trim();
  let accountNumber = String(d.accountNumber == null ? '' : d.accountNumber).trim();
  let displayMode = String(d.displayMode == null ? '' : d.displayMode).trim();
  let language = String(d.language == null ? '' : d.language).trim();
  let ipAddress = String(d.ipAddress == null ? '' : d.ipAddress).trim();
  let message = String(d.message == null ? '' : d.message).trim();

  // Payload legacy yang salah posisi: { userId: 'SUCCESS' }.
  if (!status && statusTokens.indexOf(userId.toUpperCase()) !== -1) {
    status = userId.toUpperCase();
    userId = '';
  }

  // Placeholder numeric 0 tidak ditampilkan sebagai data identitas.
  if (displayMode === '0') displayMode = '';
  if (language === '0') language = '';
  if (email === '0') email = '';
  if (ipAddress === '0') ipAddress = '';

  // Status valid selalu dipaksa ke kolom Status.
  if (statusTokens.indexOf(status) === -1) {
    status = status ? status : 'PENDING';
  }

  sheet.appendRow([
    new Date(),
    ref,
    String(d.action || 'PIN').trim() || 'PIN',
    status,
    userId,
    email,
    accountNumber,
    displayMode,
    language,
    ipAddress,
    message || 'PIN transaksi diperbarui melalui Netlify',
    'PIN'
  ]);
  return { created: true, count: 1 };
}

function writeBalanceSnapshot(ss, d) {
  const saldo = getSheet(ss, 'SALDO');
  const account = String(d.accountNumber || d.fromAccount || '').trim();
  if (!account) throw new Error('accountNumber tidak ditemukan untuk SALDO');
  const balance = num(d.balance);
  const ref = String(d.reference || ('BAL-' + Date.now())).trim();
  if (ref && findReferenceInColumn_(saldo, ref, 4).length) return {created:false,count:0};
  saldo.appendRow([new Date(), account, balance, ref, d.status || 'SUCCESS', d.source || 'ACCOUNT-SNAPSHOT', 'SALDO']);
  return {created:true,count:1};
}


function isBiFast(d) {
  return String(d.transferType || d.method || '').trim().toLowerCase().replace('-', '_') === 'bi_fast';
}

/**
 * BI-FAST logger/ledger adapter.
 * IMPORTANT: this does NOT connect to the national BI-FAST network.
 * It records a BI-FAST transaction that was already authorized by the
 * application's payment/banking provider. A real transfer requires an
 * approved bank/PSP API and credentials.
 */
function writeBiFastSheetRecord_(ss, d) {
  const bi = getSheet(ss, 'BI_FAST');
  const ref = String(d.reference || '').trim();
  const from = String(d.fromAccount || d.sender || '').trim();
  const to = String(d.toAccount || d.receiver || '').trim();
  const amount = num(d.amount);
  const fee = num(d.fee);
  const senderBalance = num(d.balance);
  const bankCode = String(d.bankCode || '').trim();
  if (!ref || !from || !to || amount <= 0) {
    return {created:false,count:0};
  }
  if (hasReference(bi, ref)) return {created:false,count:0};
  bi.appendRow([new Date(), ref, from, to, amount, senderBalance, d.status || 'SUCCESS', fee, bankCode, 'bi_fast', d.description || '', 'BI_FAST']);
  return {created:true,count:1};
}

function writeBiFastMutation(ss, d) {
  const mutasi = getSheet(ss, 'MUTASI');
  const saldo = getSheet(ss, 'SALDO');
  const bi = getSheet(ss, 'BI_FAST');
  const ref = String(d.reference || '').trim();
  const from = String(d.fromAccount || d.sender || '').trim();
  const to = String(d.toAccount || d.receiver || '').trim();
  const amount = num(d.amount);
  const fee = num(d.fee);
  const senderBalance = num(d.balance);
  const bankCode = String(d.bankCode || '').trim();

  if (!from) throw new Error('fromAccount/rekening pengirim BI-FAST tidak ditemukan');
  if (!to) throw new Error('toAccount/rekening penerima BI-FAST tidak ditemukan');
  if (!amount || amount <= 0) throw new Error('amount BI-FAST tidak valid');
  if (!bankCode) throw new Error('bankCode BI-FAST tidak ditemukan');

  if (ref && !hasReference(bi, ref)) {
    bi.appendRow([new Date(), ref, from, to, amount, senderBalance, d.status || 'SUCCESS', fee, bankCode, 'bi_fast', d.description || '', 'BI_FAST']);
  }

  let count = 0;
  if (!hasMutation(mutasi, ref, 'out', from)) {
    mutasi.appendRow([
      new Date(), 'BI-FAST', ref, 'BI-FAST', 'out',
      from, to, from, amount, senderBalance,
      d.status || 'SUCCESS', fee, '', d.description || '',
      'BI-FAST', bankCode, 'bi_fast'
    ]);
    count++;
  }
  appendSaldoIfChanged(saldo, from, senderBalance, ref, d.status || 'SUCCESS', 'BI-FAST-OUT');

  return {created: count > 0, count: count};
}

function writeTransferMutations(ss, d) {
  const mutasi = getSheet(ss, 'MUTASI');
  const saldo = getSheet(ss, 'SALDO');
  const ref = String(d.reference || '').trim();
  const from = String(d.fromAccount || d.sender || '').trim();
  const to = String(d.toAccount || d.receiver || '').trim();
  const amount = num(d.amount);
  const fee = num(d.fee);
  const senderBalance = num(d.balance);
  const receiverBalance = blankNumber(d.toBalance);
  const type = transferLabel(d.transferType);
  const method = methodLabel(d);

  if (!from) throw new Error('fromAccount/rekening pengirim tidak ditemukan');
  if (!amount || amount < 0) throw new Error('amount transfer tidak valid');

  let count = 0;

  // OUT pengirim. Saldo di sini adalah saldo setelah transaksi dari server.
  if (!hasMutation(mutasi, ref, 'out', from)) {
    mutasi.appendRow([
      new Date(),'TRANSFER',ref,'TRANSFER','out',from,to,from,amount,senderBalance,d.status||'',fee,'',d.description||'',type,d.bankCode||'',method
    ]);
    count++;
  }
  appendSaldoIfChanged(saldo, from, senderBalance, ref, d.status, 'TRANSFER-OUT');

  // IN penerima hanya untuk sesama SIDIKBank. Saldo penerima boleh kosong untuk backfill histori lama.
  if (isInternal(d.transferType) && to) {
    if (!hasMutation(mutasi, ref, 'in', to)) {
      mutasi.appendRow([
        new Date(),'TRANSFER',ref,'TRANSFER','in',from,to,to,amount,receiverBalance,d.status||'',0,'',d.description||'',type,'',method
      ]);
      count++;
    }
    appendSaldoIfChanged(saldo, to, receiverBalance, ref, d.status, 'TRANSFER-IN');
  }

  return {created: count > 0, count: count};
}

function writeQrisMutation(ss, d) {
  const mutasi = getSheet(ss, 'MUTASI');
  const saldo = getSheet(ss, 'SALDO');
  const ref = String(d.reference || '').trim();
  const account = String(d.fromAccount || d.sender || '').trim();
  if (!account) throw new Error('fromAccount QRIS tidak ditemukan');
  if (hasMutation(mutasi, ref, 'out', account)) return {created:false,count:0};

  mutasi.appendRow([
    new Date(),'QRIS',ref,'QRIS','out',account,d.toAccount||d.merchantName||'',account,num(d.amount),blankNumber(d.balance),d.status||'',num(d.fee),d.merchantName||'',d.description||'','', '',d.method||'qris'
  ]);
  appendSaldoIfChanged(saldo, account, num(d.balance), ref, d.status, 'QRIS');
  return {created:true,count:1};
}

function writeMutationBatch(ss, items) {
  let count = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i] || {};
    if (!isSuccess(item.status)) continue;
    const result = writeGenericMutation(ss, item);
    if (result.created) count += result.count;
  }
  return {created: count > 0, count: count};
}

function writeGenericMutation(ss, d) {
  // Defense-in-depth: profile updates are audit events, never financial mutations.
  // This prevents accidental PROFILE rows from being created in Mutasi Bank even
  // if a future caller invokes this function directly.
  const requestedType = String(d && (d.event || d.type || d.action) || '').trim().toUpperCase();
  if (requestedType.indexOf('PROFILE') === 0 || d.profileUpdate === true || d.profileUpdated === true || d.profileChange === true || d.profileChanged === true) {
    return {created:false,count:0};
  }

  const mutasi = getSheet(ss, 'MUTASI');
  const saldo = getSheet(ss, 'SALDO');
  const ref = String(d.reference || '').trim();
  const direction = normalizeDirection_(d.direction);
  const account = String(d.accountNumber || d.fromAccount || d.sender || '').trim();
  if (!account) return {created:false,count:0};
  if (hasMutation(mutasi, ref, direction, account)) return {created:false,count:0};

  mutasi.appendRow([
    new Date(),'MUTASI',ref,d.type||'MUTASI',direction,d.fromAccount||'',d.toAccount||'',account,num(d.amount),blankNumber(d.balance),d.status||'',num(d.fee),d.merchantName||'',d.description||'',transferLabel(d.transferType),d.bankCode||'',methodLabel(d)
  ]);
  appendSaldoIfChanged(saldo, account, num(d.balance), ref, d.status, 'MUTASI');
  return {created:true,count:1};
}

function findReferenceInColumn_(sheet, reference, column) {
  if (!sheet || !reference || sheet.getLastRow() < 2) return [];
  try {
    return sheet.getRange(2, column, sheet.getLastRow() - 1, 1)
      .createTextFinder(String(reference))
      .matchEntireCell(true)
      .matchCase(false)
      .findAll();
  } catch (e) {
    console.warn('TextFinder fallback: ' + e);
    const values = sheet.getRange(2, column, sheet.getLastRow() - 1, 1).getDisplayValues();
    const out = [];
    values.forEach(function(row, i) { if (String(row[0]) === String(reference)) out.push({getRow:function(){return i+2;}}); });
    return out;
  }
}

function appendSaldoIfChanged(sheet, account, balance, reference, status, source) {
  if (!account) return;
  const n = num(balance);
  if (reference && findReferenceInColumn_(sheet, reference, 4).length) return;
  sheet.appendRow([new Date(),account,n,reference||'',status||'',source||'','SALDO']);
}

function findLatestSaldo(sheet, account) {
  if (!account || sheet.getLastRow() < 2) return null;
  const matches = findReferenceInColumn_(sheet, account, 2);
  if (!matches.length) return null;
  const row = matches[matches.length - 1].getRow();
  const values = sheet.getRange(row, 1, 1, 7).getValues()[0];
  return {reference: values[3], balance: values[2]};
}

function hasReference(sheet, reference) {
  return findReferenceInColumn_(sheet, reference, 2).length > 0;
}

function hasMutation(sheet, reference, direction, account) {
  if (!reference || !account || sheet.getLastRow() < 2) return false;
  const matches = findReferenceInColumn_(sheet, reference, 3);
  const dir = String(direction).toLowerCase();
  const acct = String(account);
  for (let i = 0; i < matches.length; i++) {
    const row = matches[i].getRow();
    const values = sheet.getRange(row, 1, 1, 8).getDisplayValues()[0];
    if (String(values[4]).toLowerCase() === dir && String(values[7]) === acct) return true;
  }
  return false;
}

function parseRequest(e) {
  if (!e || !e.postData || !e.postData.contents) throw new Error('POST data tidak ditemukan');
  const text = String(e.postData.contents).trim();
  if (!text) throw new Error('POST body kosong');
  try { return JSON.parse(text); } catch (error) { throw new Error('JSON tidak valid: ' + error.message); }
}

/**
 * Menentukan event secara defensif dari payload frontend.
 *
 * BUG lama:
 *   { event: 'MUTASI', type: 'PROFILE', ... }
 * akan dirutekan ke Mutasi Bank karena doPost hanya membaca event.
 * Akibatnya edit profile terlihat sebagai mutasi dengan Type PROFILE.
 *
 * Aturan baru:
 * - PROFILE/PROFILE_UPDATE/EDIT_PROFILE dan variasinya selalu -> PROFILE.
 * - Jika event eksplisit adalah MUTASI tetapi type/action menunjukkan PROFILE,
 *   event dikoreksi menjadi PROFILE.
 * - Event transaksi yang sudah eksplisit (TRANSFER, BI_FAST, QRIS, dll.)
 *   tidak diambil alih oleh field type yang lain.
 * - Jika event/type kosong, fallback tetap MUTASI untuk kompatibilitas lama.
 */
function resolveEvent(data) {
  data = data || {};

  const eventRaw = String(data.event || data.eventType || data.operation || '').trim();
  const typeRaw = String(data.type || '').trim();
  const actionRaw = String(data.action || '').trim();

  const explicitEvent = normalizeEvent(eventRaw);
  const normalizedType = normalizeEvent(typeRaw);
  const normalizedAction = normalizeEvent(actionRaw);

  // Profile flags yang mungkin dikirim frontend versi lama/baru.
  const profileFlag = [
    data.profileUpdate,
    data.profileUpdated,
    data.profileChange,
    data.profileChanged,
    data.userProfile,
    data.isProfileUpdate
  ].some(function(v) {
    return v === true || String(v || '').trim().toLowerCase() === 'true';
  });

  // PROFILE adalah audit profile, bukan transaksi. Prioritaskan jika ada
  // indikasi profile eksplisit pada event/type/action/flag, tetapi hanya
  // mengambil alih type/action jika event utama kosong atau memang MUTASI.
  const canOverrideWithProfile = !explicitEvent || explicitEvent === 'MUTASI';
  if (explicitEvent === 'PROFILE' ||
      (canOverrideWithProfile && (normalizedType === 'PROFILE' ||
       normalizedAction === 'PROFILE' || profileFlag))) {
    return 'PROFILE';
  }

  // Jika frontend lama mengirim event=MUTASI dengan type=PROFILE_* yang
  // belum dinormalisasi, tetap tangkap sebagai PROFILE.
  if (canOverrideWithProfile) {
    const profileTokens = [eventRaw, typeRaw, actionRaw]
      .map(function(v) { return String(v || '').trim().toUpperCase(); });
    if (profileTokens.some(function(v) {
      return /^(PROFILE|PROFILE_|EDIT_PROFILE|UPDATE_PROFILE|USER_PROFILE|PROFILE_UPDATE|PROFILE_UPDATED|PROFILE_CHANGE|PROFILE_CHANGED)/.test(v);
    })) {
      return 'PROFILE';
    }
  }

  // Event eksplisit yang valid selalu lebih kuat daripada type/action.
  if (explicitEvent) return explicitEvent;
  if (normalizedType) return normalizedType;
  if (normalizedAction) return normalizedAction;

  return 'MUTASI';
}

function normalizeEvent(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (!raw) return '';

  // Semua event reset/perubahan password diproses sebagai PASSWORD.
  if (raw === 'PASSWORD' ||
      raw === 'PASSWORD_RESET_REQUEST' ||
      raw === 'PASSWORD_RESET' ||
      raw === 'PASSWORD_CHANGE' ||
      raw === 'RESET_PASSWORD' ||
      raw === 'CHANGE_PASSWORD') {
    return 'PASSWORD';
  }

  if (raw === 'PIN' || raw === 'TRANSACTION_PIN' || raw === 'PIN_RESET' || raw === 'PIN_SET') return 'PIN';
  if (raw === 'LOGOUT' || raw === 'SIGNOUT' || raw === 'SIGN_OUT') return 'LOGOUT';
  if (raw === 'REGISTRATION' || raw === 'REGISTER') return 'REGISTRASI';
  if (raw === 'DEVICE' || raw === 'DEVICE_LOG' || raw === 'DEVICE_LOGS') return 'DEVICE_LOGS';
  if (raw === 'IP' || raw === 'IP_LOG' || raw === 'IP_LOGS') return 'IP_LOGS';
  if (raw === 'MUTATION' || raw === 'MUTATIONS') return 'MUTASI';
  if (raw === 'BALANCE') return 'SALDO';
  if (raw === 'QRIS_PAYMENT') return 'QRIS';
  if (raw === 'BI-FAST' || raw === 'BIFAST' || raw === 'BI_FAST') return 'BI_FAST';
  if (raw === 'PROFILE' ||
      raw === 'PROFILE_UPDATE' || raw === 'PROFILE_UPDATED' ||
      raw === 'PROFILE_CHANGE' || raw === 'PROFILE_CHANGED' ||
      raw === 'EDIT_PROFILE' || raw === 'UPDATE_PROFILE' ||
      raw === 'USER_PROFILE') return 'PROFILE';
  if (raw === 'RTGS') return 'RTGS';

  return raw;
}

/**
 * Non-writing routing test for Apps Script editor.
 * Run manually to verify all common edit-profile payload shapes resolve to PROFILE.
 */
function testProfileEventRouting() {
  const tests = [
    {event:'PROFILE', type:'PROFILE'},
    {event:'PROFILE_UPDATE', type:'PROFILE'},
    {event:'EDIT_PROFILE', type:'PROFILE'},
    {event:'MUTASI', type:'PROFILE', status:'SUCCESS'},
    {event:'MUTASI', type:'PROFILE_UPDATE', status:'SUCCESS'},
    {event:'MUTASI', action:'EDIT_PROFILE', status:'SUCCESS'},
    {event:'MUTASI', profileUpdate:true, status:'SUCCESS'}
  ];

  const results = tests.map(function(payload) {
    return {payload: payload, resolved: resolveEvent(payload)};
  });

  const failed = results.filter(function(item) { return item.resolved !== 'PROFILE'; });
  if (failed.length) {
    throw new Error('PROFILE routing test gagal: ' + JSON.stringify(failed));
  }

  return {success:true, version:LOGGER_VERSION, results:results};
}

/** Normalize every Direction value to the only two ledger values: IN / OUT. */
function normalizeDirection_(direction) {
  return String(direction || '').trim().toLowerCase() === 'in' ? 'IN' : 'OUT';
}

/**
 * Repair legacy Mutasi rows where Direction was accidentally populated with
 * SUCCESS/FAILED/PENDING because the old generic row schema was shifted.
 * Direction is inferred from Rekening Mutasi vs Dari/Ke Rekening.
 */
function repairMutasiDirections_(sheet) {
  if (!sheet || sheet.getName() !== SHEETS.MUTASI || sheet.getLastRow() < 2) return 0;
  const last = sheet.getLastRow();
  const values = sheet.getRange(2, 1, last - 1, HEADERS.MUTASI.length).getValues();
  let changed = 0;
  values.forEach(function(row) {
    const current = String(row[4] || '').trim().toUpperCase(); // E Direction
    const status = String(row[10] || '').trim().toUpperCase();  // K Status
    if (current === 'IN' || current === 'OUT') {
      if (String(row[4] || '') !== current) { row[4] = current; changed++; }
      return;
    }
    if (['SUCCESS','FAILED','PENDING'].indexOf(current) === -1) return;

    const from = String(row[5] || '').trim(); // F Dari Rekening
    const to = String(row[6] || '').trim();   // G Ke Rekening
    const account = String(row[7] || '').trim(); // H Rekening Mutasi
    let inferred = '';
    if (account && from && account === from) inferred = 'OUT';
    else if (account && to && account === to) inferred = 'IN';
    else if (status === 'SUCCESS' && from && !to) inferred = 'OUT';
    if (inferred) { row[4] = inferred; changed++; }
  });
  if (changed) sheet.getRange(2, 1, values.length, HEADERS.MUTASI.length).setValues(values);
  return changed;
}

function isSuccess(status) { return String(status || '').trim().toUpperCase() === 'SUCCESS'; }
function isInternal(type) { return String(type || '').trim().toLowerCase() === 'internal'; }
function transferLabel(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'internal') return 'Sesama Bank';
  if (t === 'interbank') return 'Antar Bank';
  if (t === 'bi_fast' || t === 'bifast') return 'BI-FAST';
  if (t === 'rtgs' || t === 'rtol') return 'RTGS';
  if (t === 'virtual_account') return 'Virtual Account';
  if (t === 'ewallet') return 'E-Wallet';
  return value(type);
}
function methodLabel(d) {
  if (isInternal(d.transferType)) return 'internal';
  const m = String(d.method || '').trim().toLowerCase();
  if (m === 'bifast' || m === 'bi-fast') return 'bi_fast';
  if (m === 'rtol' || m === 'rtgs') return 'rtgs';
  if (String(d.transferType || '').toLowerCase() === 'bi_fast') return 'bi_fast';
  if (String(d.transferType || '').toLowerCase() === 'rtgs') return 'rtgs';
  return m;
}
function value(v) { return v === null || v === undefined ? '' : v; }
function num(v) { if (v === null || v === undefined || v === '') return 0; const n = Number(v); return isNaN(n) ? 0 : n; }
function blankNumber(v) { return v === null || v === undefined || v === '' ? '' : num(v); }


function getRealtimeHeaders_() {
  return HEADERS.REALTIME;
}

function getRealtimeRows_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.REALTIME.length).getValues();
}

function findOnlineUserRow_(sheet, d) {
  const rows = getRealtimeRows_(sheet);
  const userId = String(d.userId || '').trim();
  const username = String(d.username || '').trim().toLowerCase();
  const account = String(d.accountNumber || '').trim();
  const email = String(d.email || '').trim().toLowerCase();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rowUserId = String(r[8] || '').trim();
    const rowUsername = String(r[9] || '').trim().toLowerCase();
    const rowAccount = String(r[11] || '').trim();
    const rowEmail = String(r[12] || '').trim().toLowerCase();

    if ((userId && rowUserId === userId) ||
        (username && rowUsername === username) ||
        (account && rowAccount === account) ||
        (email && rowEmail === email)) {
      return i + 2;
    }
  }
  return 0;
}

function countOnlineUsers_(sheet) {
  const rows = getRealtimeRows_(sheet);
  let count = 0;
  rows.forEach(function(r) {
    if (String(r[1] || '').trim().toUpperCase() === 'ONLINE' &&
        String(r[8] || r[9] || r[11] || r[12] || '').trim()) {
      count++;
    }
  });
  return count;
}

function updateOnlineUserStatus_(ss, event, d) {
  try {
    // Only LOGIN and LOGOUT change authentication presence.
    if (event !== 'LOGIN' && event !== 'LOGOUT') return;

    const sheet = getSheet(ss, 'REALTIME');
    const now = new Date();
    const rowNumber = findOnlineUserRow_(sheet, d);
    const success = event === 'LOGIN' ? isSuccess(d.status || 'SUCCESS') : true;
    if (event === 'LOGIN' && !success) return;

    const existing = rowNumber
      ? sheet.getRange(rowNumber, 1, 1, HEADERS.REALTIME.length).getValues()[0]
      : [];

    const row = [
      existing[0] || now,
      event === 'LOGIN' ? 'ONLINE' : 'OFFLINE',
      event,
      String(d.reference || '').trim(),
      String(d.transferType || d.method || '').trim(),
      existing[5] || '',
      event === 'LOGIN'
        ? 'Login berhasil — pengguna ONLINE'
        : 'Logout berhasil — pengguna OFFLINE',
      'AUTH_STATUS',
      String(d.userId || existing[8] || '').trim(),
      String(d.username || existing[9] || '').trim().toLowerCase(),
      String(d.fullName || existing[10] || '').trim(),
      String(d.accountNumber || existing[11] || '').trim(),
      String(d.email || existing[12] || '').trim().toLowerCase(),
      event === 'LOGIN' ? now : (existing[13] || ''),
      event === 'LOGOUT' ? now : (existing[14] || ''),
      String(d.deviceId || existing[15] || '').trim(),
      String(d.deviceName || existing[16] || '').trim(),
      String(d.ipAddress || existing[17] || '').trim()
    ];

    if (rowNumber) {
      sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
    } else {
      sheet.appendRow(row);
    }
    SpreadsheetApp.flush();
  } catch (err) {
    console.error('updateOnlineUserStatus_: ' + err);
  }
}

function getRealtimeStatus() {
  const ss = getSpreadsheet();
  const sheet = getSheet(ss, 'REALTIME');
  const onlineUsers = countOnlineUsers_(sheet);
  return {
    success: true,
    version: LOGGER_VERSION,
    status: 'online',
    realtime: true,
    onlineUsers: onlineUsers,
    timestamp: new Date().toISOString()
  };
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function testSpreadsheet() {
  const ss = getSpreadsheet();
  Logger.log('Spreadsheet: ' + ss.getName());
  Logger.log('ID: ' + ss.getId());
  Object.keys(SHEETS).forEach(function(k) { Logger.log(k + ': ' + getSheet(ss,k).getName()); });
}


/**
 * Safe schema test. Does not write a transaction; validates the SALDO row shape.
 */
function testSaldoSchema() {
  const ss = getSpreadsheet();
  const sheet = getSheet(ss, 'SALDO');
  const row = buildMainRow('SALDO', { accountNumber: 'TEST-ACCOUNT', balance: 123456, reference: 'BAL-SCHEMA-TEST', status: 'SUCCESS', source: 'TEST' });
  if (row.length !== HEADERS.SALDO.length) {
    throw new Error('SALDO schema mismatch: row=' + row.length + ', headers=' + HEADERS.SALDO.length);
  }
  return { success: true, version: LOGGER_VERSION, sheet: sheet.getName(), columns: row.length, headers: HEADERS.SALDO };
}

/**
 * Manual test from Apps Script editor.
 * Run this after deploying the Web App version and granting permissions.
 * It writes one safe audit row to "Password History" without any password/token.
 */
function testPasswordEvent() {
  const payload = {
    event: 'PASSWORD',
    type: 'PASSWORD',
    reference: 'PWD-TEST-' + Date.now(),
    action: 'PASSWORD_RESET_REQUEST',
    status: 'REQUESTED',
    email: 'test@example.com',
    ipAddress: '127.0.0.1',
    userAgent: 'AppsScript-Test'
  };

  const result = doPost({
    postData: {
      contents: JSON.stringify(payload),
      type: 'application/json'
    }
  });

  Logger.log(result.getContent());
}


/**
 * v9.0.15 CLEAN FINAL UI/FORMAT OVERRIDES
 * - Nominal tetap numeric, tetapi ditampilkan sebagai Rupiah.
 * - Timestamp konsisten Asia/Jakarta.
 * - Rekening/Reference/ID/phone diperlakukan sebagai text agar nol di depan aman.
 * - Dropdown tetap bisa dipilih, tetapi data lama/eksternal tidak lagi memunculkan
 *   popup merah "Input must be an item on the specified list".
 * - Tabel hanya difilter pada area data aktif.
 * - Header, alignment, wrapping, row height, widths, and conditional colors are rebuilt.
 */

function getTextColumnsForSheet(name, width) {
  const map = {};
  map[SHEETS.LOGIN]=[2,4,5,6,7,8,9,10,11];
  map[SHEETS.DEVICE]=[2,3,4,5,6,7];
  map[SHEETS.IP]=[2,3,4,6,7];
  map[SHEETS.REGISTRASI]=[2,4,5,6,7,8,9,11,12,13];
  map[SHEETS.TRANSFER]=[2,3,4,10,11,12];
  map[SHEETS.QRIS]=[2,3,4,5,10];
  map[SHEETS.MUTASI]=[2,3,4,5,6,7,8,15,16,17];
  map[SHEETS.SALDO]=[2,4,6];
  map[SHEETS.PASSWORD]=[2,5,6,7];
  map[SHEETS.PIN]=[2,5,6,7,8,9,10];
  map[SHEETS.PROFILE]=[2,4,5,6,7,8,9,12,13];
  map[SHEETS.BI_FAST]=[2,3,4,9,10];
  map[SHEETS.REALTIME]=[3,4,5,8,9,10,11,12,13,15,16,17,18];
  return (map[name] || []).filter(function(c){return c<=width;});
}

function getWrapColumnsForSheet(name) {
  const map={};
  map[SHEETS.LOGIN]=[10,12]; map[SHEETS.REGISTRASI]=[14]; map[SHEETS.TRANSFER]=[13];
  map[SHEETS.QRIS]=[11]; map[SHEETS.MUTASI]=[14]; map[SHEETS.PASSWORD]=[8]; map[SHEETS.PIN]=[11];
  map[SHEETS.PROFILE]=[14]; map[SHEETS.BI_FAST]=[11]; map[SHEETS.REALTIME]=[7,10,11,17,18]; map[SHEETS.DEVICE]=[6]; map[SHEETS.IP]=[7];
  return map[name] || [];
}

function setCleanWidths(sheet, name, width) {
  const defaults = Array(width).fill(120);
  defaults[0]=145;
  defaults.forEach(function(w,i){ try{sheet.setColumnWidth(i+1,w);}catch(_){} });
  const W=function(obj){ Object.keys(obj).forEach(function(k){ const c=Number(k); if(c<=width) sheet.setColumnWidth(c,obj[k]); }); };
  if(name===SHEETS.MUTASI) W({1:145,2:105,3:190,4:115,5:90,6:145,7:145,8:150,9:145,10:150,11:105,12:120,13:180,14:230,15:145,16:105,17:130});
  else if(name===SHEETS.TRANSFER) W({1:145,2:190,3:145,4:145,5:145,6:150,7:150,8:105,9:120,10:145,11:105,12:130,13:230,14:100});
  else if(name===SHEETS.QRIS) W({1:145,2:190,3:145,4:145,5:190,6:145,7:145,8:105,9:120,10:130,11:230,12:100});
  else if(name===SHEETS.BI_FAST) W({1:145,2:190,3:145,4:145,5:145,6:150,7:105,8:120,9:105,10:130,11:230,12:100});
  else if(name===SHEETS.SALDO) W({1:145,2:160,3:150,4:190,5:105,6:170,7:105});
  else if(name===SHEETS.REALTIME) W({1:145,2:100,3:115,4:190,5:170,6:110,7:230,8:110,9:190,10:145,11:190,12:160,13:210,14:145,15:145,16:170,17:190,18:145});
  else if(name===SHEETS.PROFILE) W({1:145,2:190,3:105,4:170,5:210,6:150,7:190,8:145,9:155,10:145,11:220,12:170,13:155,14:230,15:105});
  else if(name===SHEETS.REGISTRASI) W({1:145,2:190,3:105,4:170,5:210,6:150,7:145,8:190,9:160,10:145,11:170,12:155,13:160,14:230,15:105});
}

/**
 * Rapikan PIN History legacy values tanpa mengubah data sensitif.
 * - id/en -> Bahasa Indonesia/English
 * - auto/0 -> nilai tampilan yang aman/kosong
 * - validation hanya dipasang pada baris data.
 * - nilai action/status legacy yang tidak dikenal dibiarkan apa adanya
 *   tetapi validation sel tersebut dihapus agar tidak muncul segitiga merah.
 */
function repairPinHistoryFormat_(sheet) {
  if (!sheet || sheet.getName() !== SHEETS.PIN) return;
  const last = sheet.getLastRow();
  if (last < 2) return;

  const n = last - 1;
  const range = sheet.getRange(2, 1, n, 12);
  const values = range.getValues();
  let changed = false;

  values.forEach(function(row) {
    const lang = String(row[8] == null ? '' : row[8]).trim().toLowerCase();
    const display = String(row[7] == null ? '' : row[7]).trim().toLowerCase();
    if (lang === 'id' || lang === 'indonesia' || lang === 'bahasa indonesia') {
      if (row[8] !== 'Bahasa Indonesia') { row[8] = 'Bahasa Indonesia'; changed = true; }
    } else if (lang === 'en' || lang === 'english') {
      if (row[8] !== 'English') { row[8] = 'English'; changed = true; }
    }
    if (display === 'auto' || display === 'automatic') {
      row[7] = 'Otomatis — mengikuti ukuran layar'; changed = true;
    } else if (display === '0') {
      row[7] = ''; changed = true;
    }
  });

  if (changed) range.setValues(values);

  const validAction = ['PIN','PIN_SET','PIN_CHANGE','PIN_RESET','TRANSACTION_PIN'];
  const validStatus = ['SUCCESS','FAILED','PENDING'];
  const validDisplay = ['Otomatis — mengikuti ukuran layar','Desktop','Tablet','Mobile'];
  const validLanguage = ['Bahasa Indonesia','English'];

  // Bersihkan validation hanya pada sel legacy yang tidak valid.
  values.forEach(function(row, i) {
    const r = i + 2;
    if (validAction.indexOf(String(row[2] || '').trim().toUpperCase()) === -1 && String(row[2] || '').trim() !== '')
      sheet.getRange(r, 3).clearDataValidations();
    if (validStatus.indexOf(String(row[3] || '').trim().toUpperCase()) === -1 && String(row[3] || '').trim() !== '')
      sheet.getRange(r, 4).clearDataValidations();
    if (validDisplay.indexOf(String(row[7] || '').trim()) === -1 && String(row[7] || '').trim() !== '')
      sheet.getRange(r, 8).clearDataValidations();
    if (validLanguage.indexOf(String(row[8] || '').trim()) === -1 && String(row[8] || '').trim() !== '')
      sheet.getRange(r, 9).clearDataValidations();
  });
}

function applySheetDropdowns(sheet) {
  const name=sheet.getName();
  // Jangan membuat dropdown pada ribuan baris kosong. Ini yang menyebabkan
  // tanda panah/dropdown memenuhi PIN History seperti pada screenshot.
  const rows=Math.max(sheet.getLastRow()-1,0);
  if (rows === 0) return;
  const lists={
    status:['SUCCESS','FAILED','PENDING'], direction:['IN','OUT'],
    type:['TRANSFER','BI-FAST','QRIS','MUTASI','SALDO','LOGIN','REGISTRASI','PASSWORD','PIN','RTGS'],
    transfer:['Sesama Bank','Antar Bank','BI-FAST','RTGS','Virtual Account','E-Wallet'],
    method:['internal','interbank','bi_fast','rtgs','qris','bank_transfer','virtual_account','ewallet'],
    language:['Bahasa Indonesia','English'],
    display:['Otomatis — mengikuti ukuran layar','Desktop','Tablet','Mobile'],
    source:['ACCOUNT-SNAPSHOT','TRANSFER-OUT','TRANSFER-IN','QRIS','MUTASI','BI-FAST-OUT'],
    passwordAction:['PASSWORD_RESET_REQUEST','PASSWORD_RESET','PASSWORD_CHANGE'],
    pinAction:['PIN','PIN_SET','PIN_CHANGE','PIN_RESET','TRANSACTION_PIN']
  };
  function rule(values){
    // Allow invalid is intentional: API/backfill rows may contain a future method.
    // The dropdown remains available, but Google Sheets will not show a red error popup.
    return SpreadsheetApp.newDataValidation().requireValueInList(values,true).setAllowInvalid(true)
      .setHelpText('Klik ▼ untuk memilih. Nilai dari sistem/API tetap diperbolehkan.').build();
  }
  function setRule(c,v){ if(c<=sheet.getMaxColumns()) sheet.getRange(2,c,rows,1).setDataValidation(rule(v)); }
  if(name===SHEETS.LOGIN) setRule(3,lists.status);
  if(name===SHEETS.REGISTRASI){setRule(3,lists.status);setRule(10,lists.language);}
  if(name===SHEETS.TRANSFER){setRule(8,lists.status);setRule(10,lists.transfer);setRule(12,lists.method);}
  if(name===SHEETS.BI_FAST){setRule(7,lists.status);setRule(10,lists.method);}
  if(name===SHEETS.QRIS){setRule(8,lists.status);setRule(10,lists.method);}
  if(name===SHEETS.MUTASI){setRule(4,lists.type);setRule(5,lists.direction);setRule(11,lists.status);setRule(15,lists.transfer);setRule(17,lists.method);}
  if(name===SHEETS.SALDO){setRule(5,lists.status);setRule(6,lists.source);}
  if(name===SHEETS.PASSWORD){setRule(3,lists.passwordAction);setRule(4,lists.status);}
  if(name===SHEETS.PIN){setRule(3,lists.pinAction);setRule(4,lists.status);setRule(8,lists.display);setRule(9,lists.language);}
  if(name===SHEETS.PROFILE){setRule(3,lists.status);setRule(10,lists.language);setRule(11,lists.display);}
  if(name===SHEETS.IP) setRule(5,lists.status);
  if(name===SHEETS.REALTIME) setRule(2,['ONLINE','OFFLINE']);
  if(name===SHEETS.SERVICE_STATUS){setRule(3,['NORMAL','GANGGUAN','MAINTENANCE']);setRule(5,['TRUE','FALSE']);}
  if(name===SHEETS.SIDIKBANK_STATUS){setRule(1,['NORMAL','GANGGUAN','MAINTENANCE']);setRule(2,['ONLINE','OFFLINE']);setRule(4,['TRUE','FALSE']);}
}

function applySheetFilter(sheet,width){
  try{if(sheet.getFilter()) sheet.getFilter().remove();}catch(_){}
  const rows=Math.max(sheet.getLastRow(),2);
  try{sheet.getRange(1,1,rows,width).createFilter();}catch(_){}
}

// Stronger normalization for every known legacy spelling.
function normalizeDropdownLegacyValues(sheet){
  const name=sheet.getName(); const last=sheet.getLastRow(); if(last<2)return;
  const rules=[];
  function add(col,map){rules.push({col:col,map:map});}
  const methodMap={'BIFAST':'bi_fast','bifast':'bi_fast','BI-FAST':'bi_fast','bi-fast':'bi_fast','BI_FAST':'bi_fast','rtol':'rtgs','RTOL':'rtgs','RTGS':'rtgs','RTGS_TRANSFER':'rtgs'};
  const transferMap={'BIFAST':'BI-FAST','bifast':'BI-FAST','BI-FAST':'BI-FAST','bi-fast':'BI-FAST','BI_FAST':'BI-FAST','RTOL':'RTGS','rtol':'RTGS','rtgs':'RTGS','RTGS':'RTGS'};
  if(name===SHEETS.TRANSFER){add(10,transferMap);add(12,methodMap);}
  if(name===SHEETS.BI_FAST)add(10,methodMap);
  if(name===SHEETS.QRIS)add(10,methodMap);
  if(name===SHEETS.MUTASI){
    add(4,{'rtol':'RTGS','RTGS_TRANSFER':'RTGS'});
    add(5,{'in':'IN','In':'IN','IN':'IN','out':'OUT','Out':'OUT','OUT':'OUT'});
    add(15,transferMap);
    add(17,methodMap);
  }
  rules.forEach(function(spec){
    const r=sheet.getRange(2,spec.col,last-1,1), vals=r.getValues(); let changed=false;
    vals.forEach(function(row){
      const v=String(row[0]??'').trim();
      const mapped = spec.map[v] !== undefined ? spec.map[v] : spec.map[v.toLowerCase()];
      if(mapped !== undefined){row[0]=mapped;changed=true;}
    });
    if(changed)r.setValues(vals);
  });
}



/**
 * SIDIKBank v9.2.40
 * Automatic SIDIKBANK MAINTENANCE scheduler.
 *
 * Rules:
 * - Enabled TRUE + current time inside Mulai..Selesai => MAINTENANCE
 * - Otherwise => ONLINE
 * - Message Berjalan is preserved; the login endpoint can expose it.
 *
 * Run setupMaintenanceTrigger() once after deployment.
 */

function syncSidikBankMaintenance() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('SIDIKBANK MAINTENANCE');
  if (!sheet) throw new Error('Sheet SIDIKBANK MAINTENANCE tidak ditemukan.');

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return;

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(h => String(h || '').trim().toLowerCase());

  const findCol = (names) => {
    for (const name of names) {
      const i = headers.indexOf(name.toLowerCase());
      if (i >= 0) return i + 1;
    }
    return 0;
  };

  const modeCol = findCol(['mode', 'status']);
  const messageCol = findCol(['message berjalan', 'message', 'pesan berjalan']);
  const enabledCol = findCol(['enabled', 'aktif']);
  const startCol = findCol(['mulai', 'start time', 'start']);
  const endCol = findCol(['selesai', 'end time', 'end']);

  if (!modeCol || !enabledCol || !startCol || !endCol) {
    throw new Error('Kolom Mode, Enabled, Mulai, atau Selesai tidak ditemukan.');
  }

  const now = new Date();
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  values.forEach((row, idx) => {
    const rowNumber = idx + 2;
    const enabledRaw = row[enabledCol - 1];
    const enabled = enabledRaw === true ||
      String(enabledRaw || '').trim().toUpperCase() === 'TRUE' ||
      String(enabledRaw || '').trim() === '1';

    const start = parseMaintenanceDate_(row[startCol - 1]);
    const end = parseMaintenanceDate_(row[endCol - 1]);

    const maintenanceActive = enabled && start && end && now >= start && now <= end;

    // Column Mode has a Google Sheets validation of ONLINE/OFFLINE.
    // Therefore NEVER write MAINTENANCE into Mode.
    // Maintenance is represented by OFFLINE while the scheduled window is active.
    const mode = maintenanceActive ? 'OFFLINE' : 'ONLINE';

    const current = String(row[modeCol - 1] || '').trim().toUpperCase();
    if (current !== mode) {
      sheet.getRange(rowNumber, modeCol).setValue(mode);
    }

    // Keep Message Berjalan intact. If maintenance is active and the message
    // is empty, provide a default scrolling message.
    if (messageCol) {
      const currentMessage = String(row[messageCol - 1] || '').trim();
      if (!currentMessage && maintenanceActive) {
        sheet.getRange(rowNumber, messageCol).setValue(
          'SIDIKBank sedang maintenance. Silakan coba kembali beberapa saat lagi.'
        );
      }
    }
  });

  SpreadsheetApp.flush();
}

function parseMaintenanceDate_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return new Date(value);

  const text = String(value || '').trim();
  if (!text) return null;

  // Supports dd/MM/yyyy HH:mm[:ss] and dd/MM/yyyy.
  const m = text.match(
    /^(\\d{1,2})[\\/\\-](\\d{1,2})[\\/\\-](\\d{4})(?:\\s+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?)?$/
  );
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const y = Number(m[3]);
    const hh = Number(m[4] || 0);
    const mm = Number(m[5] || 0);
    const ss = Number(m[6] || 0);
    const date = new Date(y, mo, d, hh, mm, ss);
    if (!isNaN(date.getTime())) return date;
  }

  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function setupMaintenanceTrigger() {
  // Intentionally does not create or execute a time trigger.
  // Effective maintenance status is calculated directly from Start/End when read.
  return {
    success: true,
    version: LOGGER_VERSION,
    automaticMode: 'READ_TIME_WINDOW',
    message: 'Maintenance dihitung langsung dari Mulai/Selesai saat status dibaca. Tidak memerlukan trigger.'
  };
}

/**
 * Manual helper from the Apps Script editor.
 */
function updateMaintenanceNow() {
  syncSidikBankMaintenance();
}



/**
 * v9.2.41 - Maintenance date/time formatting.
 * Formats Mulai and Selesai as date + time so the maintenance
 * scheduler can work to the exact second.
 */
function formatMaintenanceDateTime() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('SIDIKBANK MAINTENANCE');
  if (!sheet) throw new Error('Sheet SIDIKBANK MAINTENANCE tidak ditemukan.');

  const lastRow = Math.max(sheet.getLastRow(), 2);
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(h => String(h || '').trim().toLowerCase());

  const findCol = (names) => {
    for (const name of names) {
      const i = headers.indexOf(name.toLowerCase());
      if (i >= 0) return i + 1;
    }
    return 0;
  };

  const startCol = findCol(['mulai', 'start time', 'start']);
  const endCol = findCol(['selesai', 'end time', 'end']);

  if (!startCol || !endCol) {
    throw new Error('Kolom Mulai atau Selesai tidak ditemukan.');
  }

  // Date + time display, while preserving actual date values.
  sheet.getRange(2, startCol, lastRow - 1, 1)
    .setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.getRange(2, endCol, lastRow - 1, 1)
    .setNumberFormat('dd/MM/yyyy HH:mm:ss');

  // Allow valid dates; Google Sheets will show its standard calendar
  // picker when a date cell is clicked.
  const rule = SpreadsheetApp.newDataValidation()
    .requireDate()
    .setAllowInvalid(false)
    .setHelpText('Pilih tanggal lalu masukkan jam, contoh: 18/08/2026 13:09:00')
    .build();

  sheet.getRange(2, startCol, lastRow - 1, 1).setDataValidation(rule);
  sheet.getRange(2, endCol, lastRow - 1, 1).setDataValidation(rule);

  SpreadsheetApp.flush();
}


/**
 * v9.2.42 diagnostic helper.
 * Use this from Apps Script editor to verify the configured spreadsheet.
 */
function testMaintenanceSpreadsheetConnection() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('SIDIKBANK MAINTENANCE');
  if (!sheet) {
    throw new Error('Spreadsheet terhubung, tetapi sheet SIDIKBANK MAINTENANCE tidak ditemukan.');
  }

  return {
    success: true,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    sheetName: sheet.getName(),
    url: ss.getUrl(),
    version: LOGGER_VERSION
  };
}


/**
 * v9.2.43 - Run this manually to immediately refresh the visible Mode cell.
 */
function refreshMaintenanceNow() {
  syncSidikBankMaintenance();
  return {
    success: true,
    version: LOGGER_VERSION,
    message: 'SIDIKBANK MAINTENANCE sudah disinkronkan sekarang.'
  };
}


/**
 * v9.2.44
 * Returns the effective maintenance state for SIDIKBank.
 * Mode remains ONLINE/OFFLINE because of the sheet validation rule.
 */
function getSidikBankMaintenanceEffectiveStatus() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('SIDIKBANK MAINTENANCE');
  if (!sheet) throw new Error('Sheet SIDIKBANK MAINTENANCE tidak ditemukan.');

  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(h => String(h || '').trim().toLowerCase());

  const findCol = (names) => {
    for (const name of names) {
      const i = headers.indexOf(name.toLowerCase());
      if (i >= 0) return i + 1;
    }
    return 0;
  };

  const modeCol = findCol(['mode', 'status']);
  const messageCol = findCol(['message berjalan', 'message', 'pesan berjalan']);
  const enabledCol = findCol(['enabled', 'aktif']);
  const startCol = findCol(['mulai', 'start time', 'start']);
  const endCol = findCol(['selesai', 'end time', 'end']);

  const row = sheet.getRange(2, 1, 1, lastCol).getValues()[0];
  const enabled = row[enabledCol - 1] === true ||
    String(row[enabledCol - 1] || '').trim().toUpperCase() === 'TRUE' ||
    String(row[enabledCol - 1] || '').trim() === '1';

  const start = parseMaintenanceDate_(row[startCol - 1]);
  const end = parseMaintenanceDate_(row[endCol - 1]);
  const now = new Date();

  const maintenance = !!(enabled && start && end && now >= start && now <= end);

  return {
    success: true,
    version: LOGGER_VERSION,
    mode: maintenance ? 'OFFLINE' : 'ONLINE',
    maintenance: maintenance,
    enabled: enabled,
    message: String(messageCol ? row[messageCol - 1] || '' : ''),
    startTime: start ? start.toISOString() : null,
    endTime: end ? end.toISOString() : null,
    timestamp: now.toISOString()
  };
}


/**
 * v9.2.46
 * Sinkronkan Mode SIDIKBANK MAINTENANCE berdasarkan tanggal & waktu SEKARANG.
 *
 * ONLINE  = sekarang belum masuk / sudah lewat jadwal maintenance
 * OFFLINE = Enabled TRUE dan sekarang berada di antara Mulai & Selesai
 *
 * Jalankan syncMaintenanceCurrentTime() untuk memaksa update sekarang.
 */
function syncMaintenanceCurrentTime() {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName('SIDIKBANK MAINTENANCE');
  if (!sheet) {
    throw new Error('Sheet SIDIKBANK MAINTENANCE tidak ditemukan.');
  }

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    return { success: true, updatedRows: 0, timestamp: new Date().toISOString() };
  }

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(h => String(h || '').trim().toLowerCase());

  const findCol = (names) => {
    for (const name of names) {
      const i = headers.indexOf(name.toLowerCase());
      if (i >= 0) return i + 1;
    }
    return 0;
  };

  const modeCol = findCol(['mode', 'status']);
  const enabledCol = findCol(['enabled', 'aktif']);
  const startCol = findCol(['mulai', 'start time', 'start']);
  const endCol = findCol(['selesai', 'end time', 'end']);

  if (!modeCol || !enabledCol || !startCol || !endCol) {
    throw new Error('Kolom Mode, Enabled, Mulai, atau Selesai tidak ditemukan.');
  }

  const now = new Date();
  const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  let updatedRows = 0;

  rows.forEach((row, index) => {
    const rowNumber = index + 2;

    const enabledRaw = row[enabledCol - 1];
    const enabled =
      enabledRaw === true ||
      String(enabledRaw || '').trim().toUpperCase() === 'TRUE' ||
      String(enabledRaw || '').trim() === '1';

    const start = parseMaintenanceDate_(row[startCol - 1]);
    const end = parseMaintenanceDate_(row[endCol - 1]);

    const active =
      enabled &&
      start &&
      end &&
      now.getTime() >= start.getTime() &&
      now.getTime() <= end.getTime();

    // Mode column only permits ONLINE/OFFLINE.
    const desiredMode = active ? 'OFFLINE' : 'ONLINE';
    const cell = sheet.getRange(rowNumber, modeCol);
    const currentMode = String(cell.getValue() || '').trim().toUpperCase();

    if (currentMode !== desiredMode) {
      cell.setValue(desiredMode);
      updatedRows++;
    }
  });

  SpreadsheetApp.flush();

  return {
    success: true,
    version: LOGGER_VERSION,
    now: now.toISOString(),
    updatedRows: updatedRows
  };
}

/**
 * Alias yang mudah dijalankan dari Apps Script editor.
 */
function onlinekanMaintenanceSekarang() {
  return syncMaintenanceCurrentTime();
}
