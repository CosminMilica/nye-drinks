const SPREADSHEET_ID = '1sEfHn1uIk3fIhrAmTNuwAJ_7v2pAPlG-a3sV50TthBU';
const SHEET_NAME = 'Answers';
const HEADERS = ['key', 'tokenHash', 'name', 'picks', 'custom', 'amount', 'driver', 'avoid', 'bring', 'notes', 'updatedAt'];
const MAX_ROWS = 300;
const MAX_CUSTOM = 10;

function doGet() {
  const sheet = getSheet_();
  const guests = readRows_(sheet).filter(x => x.values[0]).map(x => toGuest_(x.values));
  return json_({ ok: true, guests });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_json' });
  }
  const key = String(body.key || '');
  const token = String(body.token || '');
  if (!/^g[0-9a-f]{16}$/.test(key) || !/^[0-9a-f]{32}$/.test(token)) {
    return json_({ ok: false, error: 'bad_identity' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const existing = rows.find(x => String(x.values[0]) === key);
    const tokenHash = hash_(token);
    if (existing && existing.values[1] !== tokenHash) return json_({ ok: false, error: 'not_yours' });

    if (body.action === 'delete') {
      if (existing) sheet.deleteRow(existing.row);
      return json_({ ok: true });
    }

    const g = cleanGuest_(body.guest);
    if (!g) return json_({ ok: false, error: 'bad_guest' });
    const row = [
      key, tokenHash, g.name, JSON.stringify(g.picks), JSON.stringify(g.custom),
      g.amount === null ? '' : g.amount, g.driver, g.avoid, g.bring, g.notes, new Date(),
    ];
    if (existing) {
      sheet.getRange(existing.row, 1, 1, row.length).setValues([row]);
    } else {
      if (rows.length >= MAX_ROWS) return json_({ ok: false, error: 'full' });
      sheet.appendRow(row);
    }
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readRows_(sheet) {
  const values = sheet.getDataRange().getValues();
  return values.slice(1).map((v, i) => ({ row: i + 2, values: v }));
}

function toGuest_(v) {
  return {
    key: String(v[0]),
    name: String(v[2]),
    picks: parse_(v[3], {}),
    custom: parse_(v[4], []),
    amount: v[5] === '' ? null : Number(v[5]),
    driver: v[6] === true || String(v[6]).toUpperCase() === 'TRUE',
    avoid: String(v[7]),
    bring: String(v[8]),
    notes: String(v[9]),
    updatedAt: v[10] instanceof Date ? v[10].toISOString() : String(v[10]),
  };
}

function cleanGuest_(g) {
  if (!g || typeof g !== 'object') return null;
  const name = text_(g.name, 40);
  if (!name) return null;
  const picks = {};
  if (g.picks && typeof g.picks === 'object') {
    Object.keys(g.picks).slice(0, 60).forEach(k => {
      const v = Number(g.picks[k]);
      if (/^[a-z]{1,20}$/.test(k) && (v === 1 || v === 2)) picks[k] = v;
    });
  }
  const custom = (Array.isArray(g.custom) ? g.custom : [])
    .map(c => ({ name: String((c && c.name) || '').trim().slice(0, 40), v: Number(c && c.v) }))
    .filter(c => c.name && (c.v === 1 || c.v === 2))
    .slice(0, MAX_CUSTOM);
  const amount = Number.isInteger(g.amount) && g.amount >= 0 && g.amount <= 3 ? g.amount : null;
  return {
    name, picks, custom, amount,
    driver: g.driver === true,
    avoid: text_(g.avoid, 200),
    bring: text_(g.bring, 200),
    notes: text_(g.notes, 500),
  };
}

function text_(value, max) {
  const s = String(value || '').trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function parse_(s, fallback) {
  try {
    return JSON.parse(s);
  } catch (err) {
    return fallback;
  }
}

function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
