// Shared booking/donation rules. Loaded by the server (require) and the browser (<script>).
// One source of truth so client and server validation never drift.
(function (root) {
  const TZ = 'America/Los_Angeles';

  // 0 = Sunday. Times are minutes after midnight, shop-local.
  const HOURS = {
    0: null,
    1: [600, 1080], 2: [600, 1080], 3: [600, 1080], 4: [600, 1080], 5: [600, 1080],
    6: [720, 960],
  };

  const MAX_DAYS_AHEAD = 90; // booking window; owner to confirm (README)

  const SERVICES = ['temple', 'hinge', 'welding', 'nosepads', 'adjust', 'other'];
  const APPT_STATUSES = ['new', 'confirmed', 'done'];
  const DON_STATUSES = ['new', 'received'];
  const ITEM_TYPES = ['eyeglasses', 'sunglasses', 'readers', 'cases', 'other'];
  const CONDITIONS = ['good', 'worn', 'broken', 'mixed'];
  const DROPOFF = ['walkin', 'arrange'];
  const WINDOWS = ['weekday-early', 'weekday-late', 'saturday'];

  // "Now" in shop-local time, as { date: 'YYYY-MM-DD', minutes, weekday }.
  function shopNow(now) {
    const d = now || new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
    }).formatToParts(d).reduce((a, p) => { a[p.type] = p.value; return a; }, {});
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
    return {
      date: `${parts.year}-${parts.month}-${parts.day}`,
      minutes: Number(parts.hour) * 60 + Number(parts.minute),
      weekday: wd,
    };
  }

  // Date string n days after dateStr (calendar math in UTC, no time-zone drift).
  function addDays(dateStr, n) {
    const d = new Date(dateStr + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const lastBookable = (now) => addDays(shopNow(now).date, MAX_DAYS_AHEAD);

  function weekdayOf(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
    if (!m) return -1;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCMonth() !== +m[2] - 1) return -1; // 2026-02-31 etc.
    return d.getUTCDay();
  }

  // Bookable 30-minute start times for a date (last start 30 min before close).
  function slotsFor(dateStr, now) {
    const wd = weekdayOf(dateStr);
    if (wd < 0 || !HOURS[wd]) return [];
    const [open, close] = HOURS[wd];
    const n = shopNow(now);
    const out = [];
    for (let m = open; m <= close - 30; m += 30) {
      if (dateStr === n.date && m <= n.minutes) continue; // already past today
      out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    }
    return out;
  }

  // Open/closed status for the header pill.
  function status(now) {
    const n = shopNow(now);
    const today = HOURS[n.weekday];
    if (today && n.minutes >= today[0] && n.minutes < today[1]) {
      return { open: true, closesAt: today[1], closingSoon: today[1] - n.minutes <= 60 };
    }
    // Find the next opening.
    for (let i = 0; i < 8; i++) {
      const wd = (n.weekday + i) % 7;
      const h = HOURS[wd];
      if (!h) continue;
      if (i === 0 && n.minutes >= h[0]) continue;
      return { open: false, nextDay: i, nextWeekday: wd, opensAt: h[0] };
    }
    return { open: false };
  }

  const PHONE_RE = /^[\d\s().+-]{10,20}$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const s = (v) => (typeof v === 'string' ? v.trim() : '');

  // Returns { errors: {field: code}, value } — codes are translated in the UI.
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

  function validateAppointment(input, now) {
    input = obj(input);
    const v = {
      name: s(input.name).slice(0, 80),
      phone: s(input.phone).slice(0, 20),
      email: s(input.email).slice(0, 120),
      service: s(input.service),
      frameBrandModel: s(input.frameBrandModel).slice(0, 120),
      photoDescription: s(input.photoDescription).slice(0, 1000),
      preferredDate: s(input.preferredDate),
      preferredTime: s(input.preferredTime),
      notes: s(input.notes).slice(0, 1000),
    };
    const e = {};
    if (!v.name) e.name = 'required';
    if (!v.phone) e.phone = 'required';
    else if (!PHONE_RE.test(v.phone) || v.phone.replace(/\D/g, '').length < 10) e.phone = 'phone';
    if (v.email && !EMAIL_RE.test(v.email)) e.email = 'email';
    if (!SERVICES.includes(v.service)) e.service = 'required';
    if (!v.photoDescription) e.photoDescription = 'required';
    const wd = weekdayOf(v.preferredDate);
    const n = shopNow(now);
    if (!v.preferredDate) e.preferredDate = 'required';
    else if (wd < 0) e.preferredDate = 'date';
    else if (v.preferredDate < n.date) e.preferredDate = 'past';
    else if (v.preferredDate > lastBookable(now)) e.preferredDate = 'tooFar';
    else if (wd === 0) e.preferredDate = 'sunday';
    if (!e.preferredDate) {
      if (!v.preferredTime) e.preferredTime = 'required';
      else if (!slotsFor(v.preferredDate, now).includes(v.preferredTime)) {
        e.preferredTime = wd === 6 ? 'saturday' : (v.preferredDate === n.date ? 'pastTime' : 'hours');
      }
    }
    return { errors: e, value: v };
  }

  function validateDonation(input) {
    input = obj(input);
    const types = Array.isArray(input.itemTypes) ? input.itemTypes : (input.itemTypes ? [input.itemTypes] : []);
    const v = {
      donorName: s(input.donorName).slice(0, 80),
      contact: s(input.contact).slice(0, 120),
      itemTypes: types.map(s).filter((t) => ITEM_TYPES.includes(t)),
      quantity: /^\s*\d{1,4}\s*$/.test(String(input.quantity ?? '')) ? Number(input.quantity) : NaN,
      condition: s(input.condition),
      dropoffPreference: s(input.dropoffPreference),
      preferredWindow: s(input.preferredWindow),
      notes: s(input.notes).slice(0, 1000),
    };
    const e = {};
    if (!v.donorName) e.donorName = 'required';
    if (!v.contact) e.contact = 'required';
    else if (!EMAIL_RE.test(v.contact) && !(PHONE_RE.test(v.contact) && v.contact.replace(/\D/g, '').length >= 10)) e.contact = 'contact';
    if (!v.itemTypes.length) e.itemTypes = 'pickOne';
    if (!Number.isInteger(v.quantity) || v.quantity < 1 || v.quantity > 500) e.quantity = 'quantity';
    if (!CONDITIONS.includes(v.condition)) e.condition = 'required';
    if (!DROPOFF.includes(v.dropoffPreference)) e.dropoffPreference = 'required';
    if (!WINDOWS.includes(v.preferredWindow)) e.preferredWindow = 'required';
    return { errors: e, value: v };
  }

  const api = {
    TZ, HOURS, MAX_DAYS_AHEAD, SERVICES, APPT_STATUSES, DON_STATUSES, ITEM_TYPES, CONDITIONS, DROPOFF, WINDOWS,
    shopNow, addDays, lastBookable, weekdayOf, slotsFor, status, validateAppointment, validateDonation,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
