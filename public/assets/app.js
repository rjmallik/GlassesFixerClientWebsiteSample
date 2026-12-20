// All American Eyeglass Repair · Hayward — draft. Router, language, status, forms, Shop View.
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const R = window.Rules;
  const DICT = window.I18N;
  let lang = document.documentElement.lang === 'es' ? 'es' : 'en';

  // ---------- Language ----------
  // English page copy is read from the HTML once, so index.html stays the single English source.
  $$('[data-i18n]').forEach((el) => { const k = el.dataset.i18n; if (!(k in DICT.en)) DICT.en[k] = el.innerHTML; });
  $$('[data-i18n-attr]').forEach((el) => el.dataset.i18nAttr.split(';').forEach((pair) => {
    const [attr, k] = pair.split(':'); if (!(k in DICT.en)) DICT.en[k] = el.getAttribute(attr) || '';
  }));

  function t(key, vars) {
    let s = (DICT[lang] && DICT[lang][key]) ?? DICT.en[key] ?? key;
    if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
    return s;
  }
  const locale = () => (lang === 'es' ? 'es-US' : 'en-US');

  function applyLang(next, persist) {
    lang = next;
    document.documentElement.lang = lang;
    if (persist) { try { localStorage.setItem('aaer.lang', lang); } catch (e) { /* private mode */ } }
    $$('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
    $$('[data-i18n-attr]').forEach((el) => el.dataset.i18nAttr.split(';').forEach((pair) => {
      const [attr, k] = pair.split(':'); el.setAttribute(attr, t(k));
    }));
    $$('[data-lang-toggle]').forEach((b) => { b.textContent = t('lang.switch'); b.lang = lang === 'en' ? 'es' : 'en'; });
    updateStatus(); markToday(); refreshSlots(); retranslateErrors();
    document.title = t('title.' + current.page) === 'title.' + current.page ? t('title.home') : (current.page === 'home' ? t('title.home') : t('title.' + current.page) + ' · All American Eyeglass Repair Hayward');
    if (current.page === 'shop' && shop.ready) shop.render();
    rerenderConfirmations();
  }

  // ---------- Time helpers ----------
  function fmtMinutes(m) {
    const d = new Date(Date.UTC(2000, 0, 1, Math.floor(m / 60), m % 60));
    return new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: m % 60 ? '2-digit' : undefined, timeZone: 'UTC' }).format(d);
  }
  const fmtHHMM = (s) => { const [h, m] = s.split(':').map(Number); return fmtMinutes(h * 60 + m); };
  function fmtDate(dateStr, opts) {
    const [y, mo, d] = dateStr.split('-').map(Number);
    return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...(opts || { weekday: 'long', month: 'long', day: 'numeric' }) }).format(new Date(Date.UTC(y, mo - 1, d)));
  }
  const weekdayName = (wd) => new Intl.DateTimeFormat(locale(), { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + wd)));

  // ---------- Open/closed status ----------
  function updateStatus() {
    const s = R.status();
    let text, state;
    if (s.open) {
      state = s.closingSoon ? 'soon' : 'open';
      text = t(s.closingSoon ? 'status.closingSoon' : 'status.openUntil', { t: fmtMinutes(s.closesAt) });
    } else {
      state = 'closed';
      const tt = fmtMinutes(s.opensAt);
      text = s.nextDay === 0 ? t('status.opensToday', { t: tt }) : s.nextDay === 1 ? t('status.opensTomorrow', { t: tt }) : t('status.opensDay', { d: weekdayName(s.nextWeekday), t: tt });
    }
    $$('[data-status]').forEach((el) => { el.dataset.state = state; $('.status-text', el).textContent = text; });
  }
  function markToday() {
    const wd = R.shopNow().weekday;
    $$('#hours-table tr').forEach((tr) => {
      const today = Number(tr.dataset.wd) === wd;
      tr.classList.toggle('today', today);
      const th = $('th', tr);
      if (today) { th.dataset.today = t('today'); tr.setAttribute('aria-current', 'date'); } else { tr.removeAttribute('aria-current'); }
    });
  }

  // ---------- Router ----------
  const PAGES = ['home', 'services', 'book', 'donate', 'visit', 'faq', 'shop'];
  const current = { page: 'home', hash: '' };

  function parse(hash) {
    const raw = (hash || '').replace(/^#\/?/, '');
    const [path, query] = raw.split('?');
    const page = path === '' ? 'home' : path.replace(/\/$/, '');
    return { page: PAGES.includes(page) ? page : 'home', params: new URLSearchParams(query || '') };
  }

  function scrollAllTop() {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    $$('[data-scroll-container]').forEach((el) => { el.scrollTop = 0; });
  }

  function render(hash) {
    const { page, params } = parse(hash);
    current.page = page; current.hash = hash;
    $$('.page').forEach((sec) => sec.classList.toggle('is-active', sec.dataset.page === page));
    $$('a[data-route]').forEach((a) => {
      if (a.dataset.route && a.dataset.route === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    closeMenu(false);
    // Mobile bar: on the Book page swap "Book" for "Directions".
    $('[data-mobile-book]').hidden = page === 'book';
    $('[data-mobile-dir]').hidden = page !== 'book';
    document.title = page === 'home' ? t('title.home') : t('title.' + page) + ' · All American Eyeglass Repair Hayward';

    // Any navigation shows the form, not an old confirmation (also when re-clicking the current page).
    showForm('book'); showForm('donate');
    if (page === 'book') {
      const svc = params.get('service');
      if (svc && R.SERVICES.includes(svc)) {
        const radio = $(`#book-form input[name="service"][value="${svc}"]`);
        if (radio) { radio.checked = true; clearErr($('#book-form'), 'service'); }
      }
    }
    if (page === 'shop') shop.enter();

    // Land at the very top, every time, then again after paint (images/fonts/animations).
    scrollAllTop();
    const h1 = $(`.page[data-page="${page}"] h1`);
    if (h1) h1.focus({ preventScroll: true });
    requestAnimationFrame(() => { scrollAllTop(); requestAnimationFrame(scrollAllTop); });
  }

  function navigate(hash, push) {
    if (!hash.startsWith('#')) hash = '#' + hash;
    if (push && hash !== location.hash) history.pushState(null, '', hash);
    render(hash);
  }

  // Only "#/..." (or an empty hash) is a page route; "#main" etc. are in-page anchors.
  const isRoute = (h) => h === '' || h === '#' || h.startsWith('#/');
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (e.target.closest('a.skip')) { // move focus into the current page without changing the route
      e.preventDefault();
      ($('.page.is-active h1') || $('#main')).focus();
      return;
    }
    const a = e.target.closest('a[href^="#/"]');
    if (!a) return;
    e.preventDefault();
    navigate(a.getAttribute('href'), true);
  });
  window.addEventListener('popstate', () => { if (isRoute(location.hash)) render(location.hash); });
  window.addEventListener('hashchange', () => { if (isRoute(location.hash) && location.hash !== current.hash) render(location.hash); });

  // ---------- Mobile menu ----------
  const menuBtn = $('#menu-toggle');
  const nav = $('#nav');
  function closeMenu(returnFocus) {
    if (!nav.classList.contains('open')) return;
    nav.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus) menuBtn.focus();
  }
  menuBtn.addEventListener('click', () => {
    const open = !nav.classList.contains('open');
    nav.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    if (open) { const first = $('a', nav); if (first) first.focus(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(true); });
  document.addEventListener('click', (e) => { if (nav.classList.contains('open') && !nav.contains(e.target) && !menuBtn.contains(e.target)) closeMenu(false); });
  const desktopNav = window.matchMedia('(min-width: 1101px)'); // same breakpoint as the CSS menu collapse
  desktopNav.addEventListener('change', (e) => { if (e.matches) closeMenu(false); });

  $$('[data-lang-toggle]').forEach((b) => b.addEventListener('click', () => applyLang(lang === 'en' ? 'es' : 'en', true)));

  // ---------- Form helpers ----------
  function setErr(form, field, code) {
    const p = $(`[data-err="${field}"]`, form);
    if (p) { p.textContent = t('err.' + code); p.dataset.code = code; }
    $$(`[name="${field}"]`, form).forEach((el) => el.setAttribute('aria-invalid', 'true'));
    const group = p && p.id ? $(`[aria-describedby~="${p.id}"].chips`, form) : null;
    if (group) group.setAttribute('aria-invalid', 'true');
  }
  function clearErr(form, field) {
    const p = $(`[data-err="${field}"]`, form);
    if (p) { p.textContent = ''; delete p.dataset.code; }
    $$(`[name="${field}"]`, form).forEach((el) => el.removeAttribute('aria-invalid'));
    const group = p && p.id ? $(`[aria-describedby~="${p.id}"].chips`, form) : null;
    if (group) group.removeAttribute('aria-invalid');
  }
  function clearAll(form) {
    $$('[data-err]', form).forEach((p) => clearErr(form, p.dataset.err));
    const sum = $('.form-error-summary', form); sum.hidden = true; sum.textContent = '';
  }
  function showErrors(form, errors) {
    clearAll(form);
    const fields = Object.keys(errors);
    fields.forEach((f) => setErr(form, f, errors[f]));
    const sum = $('.form-error-summary', form);
    sum.textContent = t('err.summary'); sum.dataset.code = 'summary'; sum.hidden = false;
    const first = $$('[data-err]', form).find((p) => fields.includes(p.dataset.err));
    const target = first && ($(`[name="${first.dataset.err}"]`, form));
    if (target) target.focus();
  }
  function showFormError(form, code) {
    const sum = $('.form-error-summary', form);
    sum.textContent = t('err.' + code); sum.dataset.code = code; sum.hidden = false; sum.focus && sum.scrollIntoView({ block: 'center' });
  }
  function retranslateErrors() {
    $$('[data-err][data-code]').forEach((p) => { p.textContent = t('err.' + p.dataset.code); });
    $$('.form-error-summary[data-code]').forEach((s) => { if (!s.hidden) s.textContent = t('err.' + s.dataset.code); });
  }
  function formData(form) {
    const out = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') { if (!out[el.name]) out[el.name] = []; if (el.checked) out[el.name].push(el.value); }
      else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; else if (!(el.name in out)) out[el.name] = ''; }
      else out[el.name] = el.value;
    }
    return out;
  }
  async function post(url, data) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }
  function showForm(which) {
    $(`#${which}-form`).hidden = false;
    $(`#${which}-confirm`).hidden = true;
  }
  // Live-clear an error once the field is fixed.
  $$('form.form').forEach((form) => {
    // Capture phase: clear first, so a field's own change handler can still set a new error.
    form.addEventListener('input', (e) => { if (e.target.name) clearErr(form, e.target.name); }, true);
    form.addEventListener('change', (e) => { if (e.target.name) clearErr(form, e.target.name); }, true);
  });

  // ---------- Booking ----------
  const bookForm = $('#book-form');
  const dateEl = $('#f-date');
  const timeEl = $('#f-time');
  function setDateBounds() { dateEl.min = R.shopNow().date; dateEl.max = R.lastBookable(); }
  setDateBounds();

  function refreshSlots() {
    const keep = timeEl.value;
    const date = dateEl.value;
    timeEl.innerHTML = '';
    const add = (v, label, disabled) => { const o = document.createElement('option'); o.value = v; o.textContent = label; if (disabled) o.disabled = true; timeEl.appendChild(o); };
    if (!date) { add('', t('f.time.pickDay')); return; }
    const slots = R.slotsFor(date);
    if (!slots.length) { add('', R.weekdayOf(date) === 0 ? t('err.sunday') : t('f.time.none')); return; }
    add('', t('f.time.choose'));
    slots.forEach((s) => add(s, fmtHHMM(s)));
    if (slots.includes(keep)) timeEl.value = keep;
  }
  dateEl.addEventListener('change', () => {
    refreshSlots();
    const { errors } = R.validateAppointment({ preferredDate: dateEl.value });
    if (errors.preferredDate && errors.preferredDate !== 'required') setErr(bookForm, 'preferredDate', errors.preferredDate);
  });
  refreshSlots();

  let lastBooking = null;
  bookForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = formData(bookForm);
    const { errors } = R.validateAppointment(data);
    if (Object.keys(errors).length) return showErrors(bookForm, errors);
    clearAll(bookForm);
    const btn = $('button[type="submit"]', bookForm);
    btn.disabled = true; const label = btn.innerHTML; btn.textContent = t('sending');
    try {
      const { status, body } = await post('/api/appointments', data);
      if (status === 201) {
        lastBooking = { ...body, frame: data.frameBrandModel };
        bookForm.reset(); clearAll(bookForm); refreshSlots();
        renderBookConfirm();
        bookForm.hidden = true;
        const c = $('#book-confirm'); c.hidden = false;
        scrollAllTop(); c.focus({ preventScroll: true });
      } else if (status === 400 && body.errors) showErrors(bookForm, body.errors);
      else showFormError(bookForm, status === 429 ? 'rate' : 'network');
    } catch (err) {
      showFormError(bookForm, 'network');
    } finally { btn.disabled = false; btn.innerHTML = label; }
  });
  function renderBookConfirm() {
    if (!lastBooking) return;
    const c = $('#book-confirm');
    $('[data-ref]', c).textContent = lastBooking.reference;
    const dl = $('[data-summary]', c); dl.innerHTML = '';
    const row = (k, v) => { if (!v) return; const dt = document.createElement('dt'); dt.textContent = t(k); const dd = document.createElement('dd'); dd.textContent = v; dl.append(dt, dd); };
    row('sum.service', t('svc.' + lastBooking.service));
    row('sum.when', fmtDate(lastBooking.preferredDate) + ' · ' + fmtHHMM(lastBooking.preferredTime));
    row('sum.frame', lastBooking.frame);
  }

  // ---------- Donation ----------
  const donForm = $('#donate-form');
  let lastDonation = null;
  donForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = formData(donForm);
    const { errors } = R.validateDonation(data);
    if (Object.keys(errors).length) return showErrors(donForm, errors);
    clearAll(donForm);
    const btn = $('button[type="submit"]', donForm);
    btn.disabled = true; const label = btn.innerHTML; btn.textContent = t('sending');
    try {
      const { status, body } = await post('/api/donations', data);
      if (status === 201) {
        lastDonation = body;
        donForm.reset(); clearAll(donForm);
        renderDonConfirm();
        donForm.hidden = true;
        const c = $('#donate-confirm'); c.hidden = false;
        scrollAllTop(); c.focus({ preventScroll: true });
      } else if (status === 400 && body.errors) showErrors(donForm, body.errors);
      else showFormError(donForm, status === 429 ? 'rate' : 'network');
    } catch (err) {
      showFormError(donForm, 'network');
    } finally { btn.disabled = false; btn.innerHTML = label; }
  });
  function renderDonConfirm() {
    if (!lastDonation) return;
    const c = $('#donate-confirm');
    $('[data-ref]', c).textContent = lastDonation.reference;
    $('[data-don-next]', c).textContent = t('don.next.' + lastDonation.dropoffPreference, { w: t('win.' + lastDonation.preferredWindow) });
  }
  function rerenderConfirmations() { renderBookConfirm(); renderDonConfirm(); }
  $$('[data-again]').forEach((b) => b.addEventListener('click', () => {
    const which = b.dataset.again;
    showForm(which);
    scrollAllTop();
    $(`#${which}-form input, #${which}-form select`).focus({ preventScroll: true });
  }));

  // ---------- Shop View (owner) ----------
  const shop = {
    ready: false, tab: 'calendar', weekStart: null, selected: null, rows: { appointments: [], donations: [] }, all: { appointments: [], donations: [] }, checklist: [], pendingDelete: null,

    async api(method, url, data) {
      const res = await fetch(url, { method, headers: data ? { 'Content-Type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined, credentials: 'same-origin' });
      if (res.status === 401) { this.signedOut(true); throw new Error('owner'); }
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    },
    async enter() {
      try {
        const s = await fetch('/api/owner/session', { credentials: 'same-origin' }).then((r) => r.json());
        if (s.owner) { this.showApp(); await this.loadAll(); } else this.signedOut(false);
      } catch (e) { this.signedOut(false); }
    },
    signedOut(expired) {
      this.ready = false;
      $('#shop-app').hidden = true;
      $('#shop-login').hidden = false;
      $('#err-key').textContent = expired ? t('shop.expired') : '';
    },
    showApp() {
      $('#shop-login').hidden = true; $('#shop-app').hidden = false; this.ready = true;
    },
    filters() {
      const q = new URLSearchParams();
      const st = $('#flt-status').value; const f = $('#flt-from').value; const to = $('#flt-to').value;
      if (st) q.set('status', st); if (f) q.set('from', f); if (to) q.set('to', to);
      return q;
    },
    filtered() { return !!($('#flt-status').value || $('#flt-from').value || $('#flt-to').value); },
    error(key) { const b = $('#shop-error'); if (!key) { b.hidden = true; return; } b.textContent = t(key); b.hidden = false; },
    async loadAll() {
      this.error(null);
      try {
        const q = this.tab === 'calendar' ? '' : this.filters().toString();
        // Both lists unfiltered (tab counts always mean "all new"), plus the filtered active list.
        const [a, d, c, f] = await Promise.all([
          this.api('GET', '/api/owner/appointments'),
          this.api('GET', '/api/owner/donations'),
          this.api('GET', '/api/owner/checklist'),
          q ? this.api('GET', `/api/owner/${this.tab}?${q}`) : null,
        ]);
        this.all = { appointments: a.rows, donations: d.rows };
        this.rows = { appointments: a.rows, donations: d.rows };
        if (f) this.rows[this.tab] = f.rows;
        this.checklist = c.items;
        this.render();
      } catch (e) { if (e.message !== 'owner') this.error('shop.loadErr'); }
    },
    statusOptions() {
      const sel = $('#flt-status'); const keep = sel.value;
      const list = this.tab === 'appointments' ? R.APPT_STATUSES : R.DON_STATUSES;
      sel.innerHTML = '';
      [['', t('st.all')]].concat(list.map((s) => [s, t('st.' + s)])).forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); });
      sel.value = list.includes(keep) ? keep : '';
    },
    render() {
      this.statusOptions();
      $$('.tabs [data-tab]').forEach((b) => { const on = b.dataset.tab === this.tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
      $('#panel-list').setAttribute('aria-labelledby', { calendar: 'tab-cal', appointments: 'tab-appts', donations: 'tab-dons' }[this.tab]);
      ['appointments', 'donations'].forEach((tb) => {
        const n = this.all[tb].filter((r) => r.status === 'new').length;
        const c = $(`[data-count="${tb}"]`); c.textContent = n ? t('shop.newCount', { n }) : '';
      });
      const nToday = this.todays().length;
      $('[data-count="calendar"]').textContent = nToday ? t('shop.todayCount', { n: nToday }) : '';
      this.renderOverview();
      const cal = this.tab === 'calendar';
      $('#filters').hidden = cal; $('#filter-note').hidden = cal;
      $('#filter-note').textContent = cal ? '' : t('shop.filterNote.' + this.tab);
      const panel = $('#panel-list'); panel.innerHTML = '';
      if (cal) { this.renderCalendar(panel); this.renderChecklist(); return; }
      const rows = this.rows[this.tab];
      if (!rows.length) {
        const f = this.filtered();
        panel.innerHTML = `<div class="empty"><strong></strong><span></span></div>`;
        $('.empty strong', panel).textContent = t(f ? 'shop.empty.filtered' : 'shop.empty.' + this.tab);
        $('.empty span', panel).textContent = t(f ? 'shop.empty.filteredP' : 'shop.empty.p');
      } else {
        const ul = document.createElement('ul'); ul.className = 'rows'; ul.setAttribute('role', 'list');
        rows.forEach((r) => ul.appendChild(this.tab === 'appointments' ? this.apptRow(r) : this.donRow(r)));
        panel.appendChild(ul);
      }
      this.renderChecklist();
    },
    // ----- Today overview + week calendar -----
    todays() { const d = R.shopNow().date; return this.all.appointments.filter((r) => r.preferredDate === d && r.status !== 'done'); },
    mondayOf(d) { const wd = R.weekdayOf(d); return wd === 0 ? R.addDays(d, 1) : R.addDays(d, 1 - wd); }, // Sunday → the coming week
    go(tab, status) {
      this.tab = tab; this.pendingDelete = null;
      $('#flt-status').value = status || ''; $('#flt-from').value = ''; $('#flt-to').value = '';
      if (tab === 'calendar') this.weekStart = this.mondayOf(R.shopNow().date);
      this.loadAll();
    },
    renderOverview() {
      const box = $('#shop-overview'); box.innerHTML = '';
      const card = (n, label, onClick) => {
        const b = this.el('button', 'ov-card'); b.type = 'button';
        b.append(this.el('strong', null, String(n)), this.el('span', null, label));
        b.addEventListener('click', onClick); box.append(b);
      };
      card(this.todays().length, t('ov.today'), () => this.go('calendar'));
      card(this.all.appointments.filter((r) => r.status === 'new').length, t('ov.new'), () => this.go('appointments', 'new'));
      card(this.all.donations.filter((r) => r.status === 'new').length, t('ov.don'), () => this.go('donations', 'new'));
    },
    renderCalendar(panel) {
      const today = R.shopNow().date;
      if (!this.weekStart) this.weekStart = this.mondayOf(today);
      const start = this.weekStart; const sat = R.addDays(start, 5);
      const short = { month: 'short', day: 'numeric' };
      const appts = this.all.appointments;

      const nav = this.el('div', 'cal-nav');
      const arrow = (txt, label, delta) => {
        const b = this.el('button', 'btn btn-ghost btn-sm cal-arrow', txt); b.type = 'button'; b.setAttribute('aria-label', label);
        b.addEventListener('click', () => { this.weekStart = R.addDays(this.weekStart, delta); this.render(); $('.cal-nav h2').focus(); });
        return b;
      };
      const title = this.el('h2', 'cal-title', `${fmtDate(start, short)} – ${fmtDate(sat, short)}`); title.tabIndex = -1;
      title.setAttribute('aria-live', 'polite');
      nav.append(arrow('‹', t('cal.prev'), -7), title, arrow('›', t('cal.next'), 7));
      if (start !== this.mondayOf(today)) {
        const now = this.el('button', 'btn btn-outline btn-sm', t('cal.thisWeek')); now.type = 'button';
        now.addEventListener('click', () => { this.weekStart = this.mondayOf(today); this.render(); });
        nav.append(now);
      }
      panel.append(nav, this.el('p', 'muted cal-hint', t('cal.hint')));

      const grid = this.el('div', 'cal-grid');
      let inWeek = 0;
      for (let i = 0; i < 6; i++) {
        const d = R.addDays(start, i);
        const col = this.el('section', 'cal-day' + (d === today ? ' is-today' : '') + (d < today ? ' is-past' : ''));
        col.setAttribute('aria-label', fmtDate(d) + (d === today ? ' · ' + t('today') : ''));
        const h = this.el('h3', 'cal-day-h');
        h.append(this.el('span', 'cal-wd', fmtDate(d, { weekday: 'short' })), this.el('span', 'cal-dn', fmtDate(d, short)));
        if (d === today) h.append(this.el('span', 'cal-today', t('today')));
        col.append(h);
        const hrs = R.HOURS[R.weekdayOf(d)];
        col.append(this.el('p', 'cal-hours', `${fmtMinutes(hrs[0])}–${fmtMinutes(hrs[1])}`));
        const items = appts.filter((r) => r.preferredDate === d).sort((a, b) => a.preferredTime.localeCompare(b.preferredTime));
        inWeek += items.length;
        if (!items.length) { col.classList.add('is-empty'); col.append(this.el('p', 'cal-none', t('cal.none'))); }
        items.forEach((r) => {
          const b = this.el('button', `cal-item st-${r.status}` + (r.isSample ? ' is-sample' : '')); b.type = 'button';
          b.setAttribute('aria-pressed', String(this.selected === r.id));
          b.append(this.el('strong', 'cal-time', fmtHHMM(r.preferredTime)), this.el('span', 'cal-name', r.name),
            this.el('span', 'cal-svc', t('svc.' + r.service)), this.el('span', 'cal-st', t('st.' + r.status) + (r.isSample ? ' · ' + t('shop.sample') : '')));
          b.addEventListener('click', () => {
            this.selected = this.selected === r.id ? null : r.id; this.pendingDelete = null; this.render();
            const det = $('#cal-detail'); if (det) { det.scrollIntoView({ block: 'nearest' }); det.focus({ preventScroll: true }); }
          });
          col.append(b);
        });
        grid.append(col);
      }
      panel.append(grid, this.el('p', 'muted cal-sunday', t('cal.sunday')));

      if (!inWeek) { // empty week: offer a jump to the next request
        const next = appts.filter((r) => r.preferredDate > sat && r.status !== 'done').sort((a, b) => (a.preferredDate + a.preferredTime).localeCompare(b.preferredDate + b.preferredTime))[0];
        if (next) {
          const b = this.el('button', 'btn btn-outline btn-sm', t('cal.nextReq', { d: fmtDate(next.preferredDate, { weekday: 'short', month: 'short', day: 'numeric' }) })); b.type = 'button';
          b.addEventListener('click', () => { this.weekStart = this.mondayOf(next.preferredDate); this.selected = next.id; this.render(); });
          panel.append(b);
        }
      }
      const sel = appts.find((r) => r.id === this.selected);
      if (sel) {
        const det = this.el('div', 'cal-detail'); det.id = 'cal-detail'; det.tabIndex = -1;
        det.append(this.el('h3', null, t('cal.selected')));
        const ul = this.el('ul', 'rows'); ul.setAttribute('role', 'list'); ul.append(this.apptRow(sel));
        det.append(ul); panel.append(det);
      }
    },
    el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
    head(r, name) {
      const h = this.el('div', 'row-head');
      h.append(this.el('span', 'row-name', name));
      if (r.isSample) h.append(this.el('span', 'badge badge-sample', t('shop.sample')));
      h.append(this.el('span', 'badge badge-' + r.status, t('st.' + r.status)));
      h.append(this.el('span', 'row-ref', r.reference));
      return h;
    },
    created(r) { return new Intl.DateTimeFormat(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: R.TZ }).format(new Date(r.createdAt)); },
    apptRow(r) {
      const li = this.el('li', 'row' + (r.isSample ? ' is-sample' : ''));
      const main = this.el('div', 'row-main');
      main.append(this.head(r, r.name));
      main.append(this.el('p', 'row-when', `${t('svc.' + r.service)} · ${fmtDate(r.preferredDate, { weekday: 'short', month: 'short', day: 'numeric' })}, ${fmtHHMM(r.preferredTime)}`));
      main.append(this.el('p', 'row-desc', r.photoDescription));
      const meta = [];
      if (r.frameBrandModel) meta.push(`${t('shop.frame')}: ${r.frameBrandModel}`);
      if (r.email) meta.push(r.email);
      if (r.notes) meta.push(`${t('shop.notes')}: ${r.notes}`);
      meta.push(`${t('shop.received')} ${this.created(r)}`);
      main.append(this.el('p', 'row-meta', meta.join(' · ')));
      li.append(main, this.side(r, 'appointments', R.APPT_STATUSES, r.phone));
      return li;
    },
    donRow(r) {
      const li = this.el('li', 'row' + (r.isSample ? ' is-sample' : ''));
      const main = this.el('div', 'row-main');
      main.append(this.head(r, r.donorName));
      main.append(this.el('p', 'row-when', `${t('shop.items', { n: r.quantity })}: ${r.itemTypes.map((x) => t('item.' + x)).join(', ')} · ${t('cond.' + r.condition)}`));
      main.append(this.el('p', 'row-desc', `${t('drop.' + r.dropoffPreference)} · ${t('win.' + r.preferredWindow)}`));
      const meta = [];
      if (r.notes) meta.push(`${t('shop.notes')}: ${r.notes}`);
      meta.push(`${t('shop.received')} ${this.created(r)}`);
      main.append(this.el('p', 'row-meta', meta.join(' · ')));
      const phone = /@/.test(r.contact) ? null : r.contact;
      const side = this.side(r, 'donations', R.DON_STATUSES, phone);
      if (!phone) { const a = this.el('a', 'btn btn-outline btn-sm', r.contact); a.href = 'mailto:' + r.contact; side.prepend(a); }
      li.append(main, side);
      return li;
    },
    side(r, table, statuses, phone) {
      const side = this.el('div', 'row-side');
      if (phone) {
        const digits = phone.replace(/\D/g, '');
        const ten = digits.length === 11 && digits[0] === '1' ? digits.slice(1) : digits;
        const pretty = ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : phone;
        const a = this.el('a', 'btn btn-primary btn-sm', `${t('shop.call')} ${pretty}`);
        a.href = ten.length === 10 ? 'tel:+1' + ten : 'tel:' + phone.replace(/[^\d+]/g, '');
        side.append(a);
      }
      const seg = this.el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', t('shop.f.status') || 'Status');
      statuses.forEach((s) => {
        const b = this.el('button', null, t('st.' + s)); b.type = 'button'; b.setAttribute('aria-pressed', String(r.status === s));
        b.addEventListener('click', () => this.setStatus(table, r, s));
        seg.append(b);
      });
      side.append(seg);
      if (this.pendingDelete === table + r.id) {
        const box = this.el('div', 'del-confirm'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', t('shop.deleteQ'));
        const yes = this.el('button', 'btn btn-danger btn-sm', t('shop.yesDelete')); yes.type = 'button';
        const no = this.el('button', 'btn btn-ghost btn-sm', t('shop.cancel')); no.type = 'button';
        yes.addEventListener('click', () => this.remove(table, r));
        no.addEventListener('click', () => { this.pendingDelete = null; this.render(); });
        side.append(this.el('p', 'row-meta', t('shop.deleteQ')), box); box.append(yes, no);
        setTimeout(() => no.focus(), 0);
      } else {
        const del = this.el('button', 'btn-text', t('shop.delete')); del.type = 'button';
        del.addEventListener('click', () => { this.pendingDelete = table + r.id; this.render(); });
        side.append(del);
      }
      return side;
    },
    async setStatus(table, r, s) {
      if (r.status === s) return;
      this.error(null);
      try {
        const { row } = await this.api('PATCH', `/api/owner/${table}/${r.id}`, { status: s });
        Object.assign(r, row);
        this.all[table].forEach((x) => { if (x.id === row.id) Object.assign(x, row); });
        const st = $('#flt-status').value;
        if (st && st !== row.status) this.rows[table] = this.rows[table].filter((x) => x.id !== r.id);
        this.render();
      } catch (e) { if (e.message !== 'owner') this.error('shop.saveErr'); }
    },
    async remove(table, r) {
      this.error(null);
      try {
        await this.api('DELETE', `/api/owner/${table}/${r.id}`);
        this.rows[table] = this.rows[table].filter((x) => x.id !== r.id);
        this.all[table] = this.all[table].filter((x) => x.id !== r.id);
        if (this.selected === r.id) this.selected = null;
        this.pendingDelete = null; this.render();
      } catch (e) { if (e.message !== 'owner') this.error('shop.saveErr'); }
    },
    renderChecklist() {
      const ul = $('#checklist'); ul.innerHTML = '';
      this.checklist.forEach((item) => {
        const li = this.el('li', item.done ? 'done' : '');
        const id = 'chk-' + item.key;
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = id; cb.checked = item.done;
        const lab = this.el('label', null, t('chk.' + item.key)); lab.htmlFor = id;
        const note = document.createElement('input'); note.type = 'text'; note.value = item.note; note.maxLength = 500;
        note.placeholder = t('shop.notePh'); note.setAttribute('aria-label', t('chk.' + item.key) + ' — ' + t('shop.notePh'));
        const state = this.el('p', 'save-state'); state.setAttribute('aria-live', 'polite');
        const save = async () => {
          state.textContent = t('shop.saving');
          try {
            await this.api('PUT', '/api/owner/checklist/' + item.key, { done: cb.checked, note: note.value });
            item.done = cb.checked; item.note = note.value; li.className = item.done ? 'done' : '';
            state.textContent = t('shop.saved');
          } catch (e) { state.textContent = ''; if (e.message !== 'owner') this.error('shop.saveErr'); cb.checked = item.done; }
        };
        cb.addEventListener('change', save);
        note.addEventListener('change', save);
        li.append(cb, lab, note, state);
        ul.append(li);
      });
    },
  };

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = $('#owner-key').value;
    const err = $('#err-key');
    if (!key) { err.textContent = t('err.required'); return; }
    err.textContent = '';
    try {
      const res = await fetch('/api/owner/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }), credentials: 'same-origin' });
      if (res.status === 200) { $('#owner-key').value = ''; shop.showApp(); await shop.loadAll(); $('#h-shop').focus({ preventScroll: true }); }
      else err.textContent = t(res.status === 429 ? 'err.rate' : 'err.badKey');
    } catch (e2) { err.textContent = t('err.network'); }
  });
  $('#logout').addEventListener('click', async () => {
    try { await fetch('/api/owner/logout', { method: 'POST', credentials: 'same-origin' }); } catch (e) { /* offline: cookie expires anyway */ }
    shop.rows = { appointments: [], donations: [] }; shop.all = { appointments: [], donations: [] }; $('#panel-list').innerHTML = '';
    shop.signedOut(false);
  });
  $$('.tabs [data-tab]').forEach((b) => b.addEventListener('click', () => {
    if (shop.tab === b.dataset.tab) return;
    shop.tab = b.dataset.tab; shop.pendingDelete = null; shop.selected = null;
    $('#flt-status').value = ''; $('#flt-from').value = ''; $('#flt-to').value = '';
    shop.loadAll();
  }));
  $('.tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = $$('.tabs [data-tab]'); const i = tabs.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault(); tabs[next].focus(); tabs[next].click();
  });
  ['#flt-status', '#flt-from', '#flt-to'].forEach((s) => $(s).addEventListener('change', () => shop.loadAll()));
  $('#flt-clear').addEventListener('click', () => { $('#flt-status').value = ''; $('#flt-from').value = ''; $('#flt-to').value = ''; shop.loadAll(); });

  // ---------- Start ----------
  applyLang(lang, false);
  render(location.hash);
  setInterval(() => {
    updateStatus(); markToday(); setDateBounds();
    if (dateEl.value && dateEl.value <= R.shopNow().date) refreshSlots(); // drop times that just passed
  }, 60e3);
  window.__aaer = { navigate, render, t }; // QA hook
})();
