// All American Eyeglass Repair — Hayward. DRAFT demo server.
// No dependencies: Node 22.5+ (built-in http + node:sqlite).
//   node server.js            → http://localhost:5177
//   PORT=8080 OWNER_KEY=... node server.js
'use strict';
process.removeAllListeners('warning'); // silence node:sqlite "experimental" notice
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const Rules = require('./lib/rules');

const PORT = Number(process.env.PORT) || 5177;
const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
fs.mkdirSync(DATA, { recursive: true });

// ---------- Owner key ----------
// Taken from OWNER_KEY, else generated once into data/owner-key.txt (git-ignored, mode 600).
const KEY_FILE = path.join(DATA, 'owner-key.txt');
let OWNER_KEY = process.env.OWNER_KEY;
if (!OWNER_KEY) {
  if (!fs.existsSync(KEY_FILE)) {
    fs.writeFileSync(KEY_FILE, crypto.randomBytes(9).toString('base64url') + '\n', { mode: 0o600 });
  }
  OWNER_KEY = fs.readFileSync(KEY_FILE, 'utf8').trim();
}

// ---------- Database ----------
const db = new DatabaseSync(process.env.DB_PATH || path.join(DATA, 'aaer.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '',
    service TEXT NOT NULL, frameBrandModel TEXT NOT NULL DEFAULT '',
    photoDescription TEXT NOT NULL,
    preferredDate TEXT NOT NULL, preferredTime TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    isSample INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS donations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT UNIQUE NOT NULL,
    donorName TEXT NOT NULL, contact TEXT NOT NULL,
    itemTypes TEXT NOT NULL, quantity INTEGER NOT NULL,
    condition TEXT NOT NULL, dropoffPreference TEXT NOT NULL,
    preferredWindow TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    isSample INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS checklist (
    key TEXT PRIMARY KEY, done INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
`);

const CHECKLIST_KEYS = ['payment', 'saturday', 'pricing', 'donationPartner', 'alerts', 'photos', 'domain', 'nationalNumber'];
for (const k of CHECKLIST_KEYS) db.prepare('INSERT OR IGNORE INTO checklist (key) VALUES (?)').run(k);

const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newReference(prefix, table) {
  for (;;) {
    let r = '';
    for (const b of crypto.randomBytes(5)) r += REF_ALPHABET[b % REF_ALPHABET.length];
    const ref = `${prefix}-${r}`;
    if (!db.prepare(`SELECT 1 FROM ${table} WHERE reference = ?`).get(ref)) return ref;
  }
}

const addDays = Rules.addDays;
function nextWeekday(from, n) { // n-th Mon–Fri after `from` (sample times are weekday hours)
  let d = from, c = 0;
  while (c < n) { d = addDays(d, 1); if (Rules.weekdayOf(d) % 6 !== 0) c++; }
  return d;
}

// Seed demo rows once, all marked isSample so they never pass for customers.
if (!db.prepare("SELECT value FROM meta WHERE key = 'seeded'").get()) {
  const today = Rules.shopNow().date;
  const now = Date.now();
  const ins = db.prepare(`INSERT INTO appointments (reference,name,phone,email,service,frameBrandModel,photoDescription,preferredDate,preferredTime,notes,status,isSample,createdAt)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?)`);
  const sat = (() => { let d = today; do { d = addDays(d, 1); } while (Rules.weekdayOf(d) !== 6); return d; })();
  ins.run('AAER-SMPL1', 'Sample customer A', '(555) 010-0101', '', 'temple', 'Ray-Ban RB5154 (sample)',
    'Sample: left temple arm snapped at the hinge, arm is missing.', nextWeekday(today, 1), '10:30', 'Sample row for the demo.', 'new', new Date(now - 3600e3).toISOString());
  ins.run('AAER-SMPL2', 'Sample customer B', '(555) 010-0102', 'sample-b@example.com', 'hinge', 'Oakley sunglasses (sample)',
    'Sample: hinge is loose and the arm swings freely; screw may be stripped.', sat, '13:00', 'Sample row for the demo.', 'confirmed', new Date(now - 7200e3).toISOString());
  ins.run('AAER-SMPL3', 'Sample customer C', '(555) 010-0103', '', 'nosepads', 'Unknown metal frame (sample)',
    'Sample: one nose pad fell off; the other is yellowed.', nextWeekday(today, 2), '16:00', 'Sample row for the demo.', 'new', new Date(now - 10800e3).toISOString());
  const dins = db.prepare(`INSERT INTO donations (reference,donorName,contact,itemTypes,quantity,condition,dropoffPreference,preferredWindow,notes,status,isSample,createdAt)
    VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`);
  dins.run('DON-SMPL1', 'Sample donor A', '(555) 010-0201', 'eyeglasses,readers', 6, 'mixed', 'walkin', 'weekday-early', 'Sample row for the demo.', 'new', new Date(now - 5400e3).toISOString());
  dins.run('DON-SMPL2', 'Sample donor B', 'sample-donor@example.com', 'sunglasses,cases', 3, 'good', 'arrange', 'saturday', 'Sample row for the demo.', 'received', new Date(now - 86400e3).toISOString());
  db.prepare("INSERT INTO meta (key, value) VALUES ('seeded', '1')").run();
}

// ---------- Owner sessions ----------
const sessions = new Map(); // token -> expiresAt
const SESSION_MS = 12 * 3600e3;
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function isOwner(req) {
  const t = cookies(req).aaer_owner;
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// Simple per-IP throttles (in memory; demo scale).
const buckets = new Map();
function throttled(req, kind, limit, windowMs) {
  const key = kind + ':' + (req.socket.remoteAddress || '');
  const now = Date.now();
  const b = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  b.push(now); buckets.set(key, b);
  return b.length > limit;
}

// ---------- HTTP helpers ----------
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow', // draft: keep it out of search until the owner approves
};
function send(res, code, body, type, extra) {
  res.writeHead(code, { 'Content-Type': type, ...SECURITY_HEADERS, ...(extra || {}) });
  res.end(body);
}
const json = (res, code, obj, extra) => send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store', ...(extra || {}) });

// Resolves { form, data } with data always a plain object. Rejects with .status 400 (bad JSON) or 413 (too big).
class BodyError extends Error { constructor(status) { super('body ' + status); this.status = status; } }
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; let tooBig = false; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 64 * 1024) tooBig = true; else chunks.push(c); });
    req.on('end', () => {
      if (tooBig) return reject(new BodyError(413));
      const raw = Buffer.concat(chunks).toString('utf8');
      const ct = req.headers['content-type'] || '';
      if (ct.includes('application/json')) {
        let data;
        try { data = raw ? JSON.parse(raw) : {}; } catch (e) { return reject(new BodyError(400)); }
        return resolve({ form: false, data: data && typeof data === 'object' && !Array.isArray(data) ? data : {} });
      }
      const p = new URLSearchParams(raw); const data = {};
      for (const k of new Set(p.keys())) { const all = p.getAll(k); data[k] = all.length > 1 ? all : all[0]; }
      resolve({ form: true, data });
    });
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
function serveStatic(req, res, urlPath) {
  const map = { '/': 'public/index.html', '/index.html': 'public/index.html', '/lib/rules.js': 'lib/rules.js' };
  const rel = map[urlPath] || (urlPath.startsWith('/assets/') ? 'public' + urlPath : null);
  if (!rel) return false;
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(path.join(ROOT, 'public')) && file !== path.join(ROOT, 'lib/rules.js')) return false;
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  send(res, 200, req.method === 'HEAD' ? undefined : fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream',
    { 'Cache-Control': 'no-cache' });
  return true;
}

// Plain HTML result page for the no-JavaScript form path.
function fallbackPage(title, bodyHtml) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · All American Eyeglass Repair Hayward (draft)</title><link rel="stylesheet" href="/assets/site.css"></head><body class="fallback"><main class="wrap fallback-main"><h1>${title}</h1>${bodyHtml}<p><a class="btn" href="/">Back to the site</a></p><p class="draft-note">Draft site prepared for shop review — not official until the owner approves.</p></main></body></html>`;
}
const FIELD_LABELS = {
  name: 'your name', phone: 'mobile phone', email: 'email', service: 'repair type', photoDescription: 'damage description',
  preferredDate: 'preferred day', preferredTime: 'preferred time', donorName: 'your name', contact: 'phone or email',
  itemTypes: 'items', quantity: 'how many', condition: 'condition', dropoffPreference: 'drop-off', preferredWindow: 'best window',
};
const fieldList = (errors) => Object.keys(errors).map((k) => esc(FIELD_LABELS[k] || k)).join(', ');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Rows ----------
const apptOut = (r) => ({ ...r, isSample: !!r.isSample });
const donOut = (r) => ({ ...r, isSample: !!r.isSample, itemTypes: r.itemTypes ? r.itemTypes.split(',') : [] });

function listRows(table, q) {
  const where = []; const args = [];
  const statuses = table === 'appointments' ? Rules.APPT_STATUSES : Rules.DON_STATUSES;
  if (q.get('status') && statuses.includes(q.get('status'))) { where.push('status = ?'); args.push(q.get('status')); }
  const dateCol = table === 'appointments' ? 'preferredDate' : 'substr(createdAt,1,10)';
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get('from') || '')) { where.push(`${dateCol} >= ?`); args.push(q.get('from')); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get('to') || '')) { where.push(`${dateCol} <= ?`); args.push(q.get('to')); }
  const sql = `SELECT * FROM ${table} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY createdAt DESC, id DESC`;
  return db.prepare(sql).all(...args);
}

// ---------- Router ----------
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const m = req.method;

  if ((m === 'GET' || m === 'HEAD') && serveStatic(req, res, p)) return;
  if (m === 'GET' && p === '/healthz') return json(res, 200, { ok: true });

  // --- Public: appointment request ---
  if (m === 'POST' && p === '/api/appointments') {
    if (throttled(req, 'submit', 20, 10 * 60e3)) return json(res, 429, { error: 'rate' });
    const { form, data } = await readBody(req);
    const { errors, value } = Rules.validateAppointment(data);
    if (Object.keys(errors).length) {
      if (form) return send(res, 400, fallbackPage('Please check your request', `<p>Some details were missing or outside shop hours: ${fieldList(errors)}. Go back and fix them, or call <a href="tel:+15108867705">(510) 886-7705</a>.</p>`), MIME['.html']);
      return json(res, 400, { errors });
    }
    const reference = newReference('AAER', 'appointments');
    db.prepare(`INSERT INTO appointments (reference,name,phone,email,service,frameBrandModel,photoDescription,preferredDate,preferredTime,notes,status,isSample,createdAt)
      VALUES (?,?,?,?,?,?,?,?,?,?,'new',0,?)`).run(reference, value.name, value.phone, value.email, value.service, value.frameBrandModel,
      value.photoDescription, value.preferredDate, value.preferredTime, value.notes, new Date().toISOString());
    if (form) return send(res, 201, fallbackPage('Request received', `<p>Your reference is <strong>${reference}</strong>.</p><p>This is a request, not a confirmed booking. The shop will call or text you to confirm a time.</p>`), MIME['.html']);
    return json(res, 201, { reference, preferredDate: value.preferredDate, preferredTime: value.preferredTime, service: value.service });
  }

  // --- Public: donation pledge ---
  if (m === 'POST' && p === '/api/donations') {
    if (throttled(req, 'submit', 20, 10 * 60e3)) return json(res, 429, { error: 'rate' });
    const { form, data } = await readBody(req);
    const { errors, value } = Rules.validateDonation(data);
    if (Object.keys(errors).length) {
      if (form) return send(res, 400, fallbackPage('Please check your pledge', `<p>Some details were missing: ${fieldList(errors)}. Go back and fix them.</p>`), MIME['.html']);
      return json(res, 400, { errors });
    }
    const reference = newReference('DON', 'donations');
    db.prepare(`INSERT INTO donations (reference,donorName,contact,itemTypes,quantity,condition,dropoffPreference,preferredWindow,notes,status,isSample,createdAt)
      VALUES (?,?,?,?,?,?,?,?,?,'new',0,?)`).run(reference, value.donorName, value.contact, value.itemTypes.join(','), value.quantity,
      value.condition, value.dropoffPreference, value.preferredWindow, value.notes, new Date().toISOString());
    if (form) return send(res, 201, fallbackPage('Pledge received', `<p>Your reference is <strong>${reference}</strong>. Bring your eyewear to 21181 Foothill Blvd, Hayward during open hours and mention this reference at the counter.</p>`), MIME['.html']);
    return json(res, 201, { reference, dropoffPreference: value.dropoffPreference, preferredWindow: value.preferredWindow });
  }

  // --- Owner auth ---
  if (m === 'GET' && p === '/api/owner/session') return json(res, 200, { owner: isOwner(req) });
  if (m === 'POST' && p === '/api/owner/login') {
    if (throttled(req, 'login', 8, 15 * 60e3)) return json(res, 429, { error: 'rate' });
    const { data } = await readBody(req);
    if (!data.key || !safeEqual(data.key, OWNER_KEY)) return json(res, 401, { error: 'badKey' });
    const token = crypto.randomBytes(24).toString('base64url');
    sessions.set(token, Date.now() + SESSION_MS);
    return json(res, 200, { owner: true }, { 'Set-Cookie': `aaer_owner=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}` });
  }
  if (m === 'POST' && p === '/api/owner/logout') {
    sessions.delete(cookies(req).aaer_owner);
    return json(res, 200, { owner: false }, { 'Set-Cookie': 'aaer_owner=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
  }

  // --- Owner-only data: everything below is refused without a valid session ---
  if (p.startsWith('/api/owner/')) {
    if (!isOwner(req)) return json(res, 401, { error: 'owner' });
    if (m !== 'GET' && !(req.headers['content-type'] || '').includes('application/json') && m !== 'DELETE') return json(res, 415, { error: 'json' });

    let mm;
    if (m === 'GET' && p === '/api/owner/appointments') return json(res, 200, { rows: listRows('appointments', url.searchParams).map(apptOut) });
    if (m === 'GET' && p === '/api/owner/donations') return json(res, 200, { rows: listRows('donations', url.searchParams).map(donOut) });
    if ((mm = /^\/api\/owner\/(appointments|donations)\/(\d+)$/.exec(p))) {
      const [, table, id] = mm;
      const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(id));
      if (!row) return json(res, 404, { error: 'missing' });
      if (m === 'PATCH') {
        const { data } = await readBody(req);
        const allowed = table === 'appointments' ? Rules.APPT_STATUSES : Rules.DON_STATUSES;
        if (!allowed.includes(data.status)) return json(res, 400, { error: 'status' });
        db.prepare(`UPDATE ${table} SET status = ? WHERE id = ?`).run(data.status, Number(id));
        const out = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(id));
        return json(res, 200, { row: table === 'appointments' ? apptOut(out) : donOut(out) });
      }
      if (m === 'DELETE') {
        db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(Number(id));
        return json(res, 200, { deleted: Number(id) });
      }
    }
    if (m === 'GET' && p === '/api/owner/checklist') return json(res, 200, { items: db.prepare('SELECT key, done, note FROM checklist').all().map((r) => ({ ...r, done: !!r.done })) });
    if ((mm = /^\/api\/owner\/checklist\/([a-zA-Z]+)$/.exec(p)) && m === 'PUT') {
      if (!CHECKLIST_KEYS.includes(mm[1])) return json(res, 404, { error: 'missing' });
      const { data } = await readBody(req);
      db.prepare('UPDATE checklist SET done = ?, note = ? WHERE key = ?').run(data.done ? 1 : 0, String(data.note || '').slice(0, 500), mm[1]);
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'missing' });
  }

  if (p.startsWith('/api/')) return json(res, 404, { error: 'missing' });
  send(res, 404, fallbackPage('Page not found', '<p>That page does not exist.</p>'), MIME['.html']);
}

http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (err instanceof BodyError) { if (!res.headersSent) json(res, err.status, { error: err.status === 413 ? 'tooLarge' : 'json' }); return; }
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: 'server' });
  });
}).listen(PORT, () => {
  console.log(`AAER Hayward draft running at http://localhost:${PORT}`);
  console.log(process.env.OWNER_KEY ? 'Owner key: from OWNER_KEY.' : `Owner key: see ${path.relative(process.cwd(), KEY_FILE)}`);
});
