const SPREADSHEET_ID = '1sEfHn1uIk3fIhrAmTNuwAJ_7v2pAPlG-a3sV50TthBU';
const GUESTS_SHEET = 'Answers';
const GUEST_HEADERS = ['key', 'tokenHash', 'name', 'picks', 'custom', 'amount', 'driver', 'avoid', 'bring', 'notes', 'updatedAt'];
const LIST_SHEET = 'Shopping';
const LIST_HEADERS = ['id', 'item', 'qty', 'category', 'who', 'done', 'note', 'updatedAt'];
const CATEGORIES = ['Bubbly', 'Wine', 'Beer & cider', 'Spirits', 'Zero proof & mixers', 'Food & extras', 'Other'];
const MAX_GUESTS = 300;
const MAX_ITEMS = 200;
const MAX_CUSTOM = 10;

function doGet() {
  const ss = book_();
  const guests = readRows_(sheet_(ss, GUESTS_SHEET, GUEST_HEADERS, false)).filter(x => x.values[0]).map(x => toGuest_(x.values));
  const list = readRows_(sheet_(ss, LIST_SHEET, LIST_HEADERS, true)).filter(x => x.values[0]).map(x => toItem_(x.values));
  return json_({ ok: true, guests, list });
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
    const ss = book_();
    switch (body.action) {
      case 'save': return saveGuest_(ss, key, token, body.guest);
      case 'delete': return deleteGuest_(ss, key, token);
      case 'item_save': return saveItems_(ss, [body.item]);
      case 'items_add': return saveItems_(ss, Array.isArray(body.items) ? body.items.slice(0, 50) : []);
      case 'item_delete': return deleteItem_(ss, String(body.id || ''));
      default: return json_({ ok: false, error: 'bad_action' });
    }
  } finally {
    lock.releaseLock();
  }
}

// ---------- guests ----------

function saveGuest_(ss, key, token, raw) {
  const sheet = sheet_(ss, GUESTS_SHEET, GUEST_HEADERS, false);
  const rows = readRows_(sheet);
  const existing = rows.find(x => String(x.values[0]) === key);
  const tokenHash = hash_(token);
  if (existing && existing.values[1] !== tokenHash) return json_({ ok: false, error: 'not_yours' });
  const g = cleanGuest_(raw);
  if (!g) return json_({ ok: false, error: 'bad_guest' });
  const row = [
    key, tokenHash, g.name, JSON.stringify(g.picks), JSON.stringify(g.custom),
    g.amount === null ? '' : g.amount, g.driver, g.avoid, g.bring, g.notes, new Date(),
  ];
  if (existing) {
    sheet.getRange(existing.row, 1, 1, row.length).setValues([row]);
  } else {
    if (rows.length >= MAX_GUESTS) return json_({ ok: false, error: 'full' });
    sheet.appendRow(row);
  }
  return json_({ ok: true });
}

function deleteGuest_(ss, key, token) {
  const sheet = sheet_(ss, GUESTS_SHEET, GUEST_HEADERS, false);
  const existing = readRows_(sheet).find(x => String(x.values[0]) === key);
  if (existing && existing.values[1] !== hash_(token)) return json_({ ok: false, error: 'not_yours' });
  if (existing) sheet.deleteRow(existing.row);
  return json_({ ok: true });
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

// ---------- shopping list ----------

function saveItems_(ss, raws) {
  const items = raws.map(cleanItem_).filter(Boolean);
  if (!items.length) return json_({ ok: false, error: 'bad_item' });
  const sheet = sheet_(ss, LIST_SHEET, LIST_HEADERS, true);
  const rows = readRows_(sheet);
  let count = rows.filter(x => x.values[0]).length;
  const now = new Date().toISOString();
  for (const it of items) {
    const row = [it.id, it.item, it.qty, it.category, it.who, String(it.done), it.note, now];
    const existing = rows.find(x => String(x.values[0]) === it.id);
    if (existing) {
      sheet.getRange(existing.row, 1, 1, row.length).setValues([row]);
    } else {
      if (count >= MAX_ITEMS) return json_({ ok: false, error: 'full' });
      sheet.appendRow(row);
      count++;
    }
  }
  return json_({ ok: true });
}

function deleteItem_(ss, id) {
  if (!/^i[0-9a-f]{12}$/.test(id)) return json_({ ok: false, error: 'bad_item' });
  const sheet = sheet_(ss, LIST_SHEET, LIST_HEADERS, true);
  const existing = readRows_(sheet).find(x => String(x.values[0]) === id);
  if (existing) sheet.deleteRow(existing.row);
  return json_({ ok: true });
}

function cleanItem_(it) {
  if (!it || typeof it !== 'object') return null;
  const id = String(it.id || '');
  const item = text_(it.item, 60);
  if (!/^i[0-9a-f]{12}$/.test(id) || !item) return null;
  return {
    id, item,
    qty: text_(it.qty, 30),
    category: CATEGORIES.indexOf(it.category) >= 0 ? it.category : 'Other',
    who: text_(it.who, 40),
    done: it.done === true,
    note: text_(it.note, 120),
  };
}

function toItem_(v) {
  return {
    id: String(v[0]),
    item: String(v[1]),
    qty: String(v[2]),
    category: String(v[3]),
    who: String(v[4]),
    done: String(v[5]).toLowerCase() === 'true',
    note: String(v[6]),
    updatedAt: String(v[7]),
  };
}

// ---------- helpers ----------

function book_() {
  return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
}

function sheet_(ss, name, headers, plainText) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (plainText) sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat('@');
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readRows_(sheet) {
  const values = sheet.getDataRange().getValues();
  return values.slice(1).map((v, i) => ({ row: i + 2, values: v }));
}

function text_(value, max) {
  const s = String(value == null ? '' : value).trim().slice(0, max);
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
