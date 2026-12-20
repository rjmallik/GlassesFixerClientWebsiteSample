# All American Eyeglass Repair · Hayward: draft site (v5)

**Sample website for client.** This is a draft prepared for the shop owner to review. It is not official and not live. All customer entries in it are labeled Sample.

## Run it

```bash
cd ~/Sites/aaer-hayward && node server.js
```

Open http://localhost:5177. You need Node 22.5 or later, and nothing to install: it uses the built-in `node:sqlite`.

- **Data:** stored in `data/aaer.db`. On first run it adds 3 sample appointments and 2 sample donations, each labeled "Sample".
- **Owner key:** generated on first run into `data/owner-key.txt` (file mode 600). You can override it with `OWNER_KEY=...`.
- **Shop View:** open `#/shop`, or use the "Shop View (owner)" link in the footer.
- **Fresh demo:** stop the server, delete `data/aaer.db*`, and start it again. The samples come back and the key stays the same.

## Files

| File | What it does |
|---|---|
| `server.js` | HTTP server, SQLite storage, server-side validation, owner sessions (HttpOnly, SameSite=Strict cookie), CSP, noindex |
| `lib/rules.js` | Hours, Sunday and Saturday rules, time slots, validation. The browser and the server load the same file |
| `public/index.html` | All pages, with the English copy |
| `public/assets/i18n.js` | Spanish copy, plus strings that JavaScript builds |
| `public/assets/app.js` | Router, scroll-to-top, open/closed status, forms, Shop View |
| `public/assets/site.css` | Styles |

## 1. Critique of v4 (most important first)

1. **No reason to book instead of call.** The hero led with the shop name and generic buttons. It did not show price, time or "free quote" up front. Those three facts are why someone with broken glasses picks this shop.
2. **The booking form felt like a form to fill in.** It was nine fields in one column with no grouping, and the time picker did not react to the day chosen. Now it has three numbered steps (what broke → when → contact), repair "chips", and a time list built from the chosen day.
3. **Open/closed status was easy to miss on mobile.** It sat in the header, which collapses. Now it leads the home hero and the mobile menu, and the Call/Book bar stays at the bottom of the screen.
4. **The confirmation pages did not say clearly enough that this is only a request.** Now they show the reference, a summary, "the shop calls or texts to confirm", and a draft note that no alert reaches the shop yet.
5. **Generic look.** It read like a chain template. Now it uses cream paper, navy ink and brick red, with serif headings. Image slots now hold real images, none presented as the shop (Dec 18, 2026): the home hero is an original illustration (`public/assets/img/hero-bench.svg`), the temple-arm section uses a CC BY 2.0 photo by MIKI Yoshihito (Flickr 8063033936, cropped, credited, captioned "not taken at the shop"), and Visit shows an OpenStreetMap map of 21181 Foothill Blvd with a pin (© OpenStreetMap contributors). No photos of the actual shop are online under a license that allows reuse; the chain's site is © and Google/Yelp photos belong to their uploaders. Never stock photos of people wearing glasses.
6. **Shop View was a list, not a front desk.** Now it has tabs with "new" counts, one-tap Call, a New/Confirmed/Done toggle, a two-step delete, filter notes, empty states, and a save status on each checklist item.
7. **Spanish read like a word-for-word translation.** It is now rewritten for local readers, using words like "patita", "presupuesto gratis" and "puede venir sin cita".

## 2. What changed (v5)

- Redesigned all six public pages and the Shop View.
- Price band on Services: Hayward $40–$80, plus the chain's guidance ($40–$90 everyday, $55–$120 designer), always with "free quote first". There are no prices per service, because none are verified.
- Fixed Call/Book bar at the bottom on mobile. On the Book page, "Book" becomes "Directions".
- Pages fade in using opacity only. Scroll-to-top runs before paint and again on the next two frames. Turned off for users who prefer reduced motion.
- Without JavaScript, every page shows stacked on one page. The `#/services` links still jump to their section, and both forms post normally and get a plain confirmation page from the server.
- Owner session is an HttpOnly cookie. Every list, update and delete call returns 401 without it. Logins and submissions are rate-limited. Owner writes require JSON.

## 3. QA report (Dec 17, 2026; Chrome engine in the Claude desktop browser pane)

| # | Check | Result |
|---|---|---|
| 1 | Desktop nav: each of 6 items clicked from the bottom of the page lands at y=0 on the right page | Pass (6/6) |
| 2 | Re-click the current page's nav item while scrolled | Pass |
| 3 | Footer links ×6, logo, hero status pill, header status pill, hero Book button, service card Book button: all from scrolled-to-bottom | Pass (12/12) |
| 4 | Back / back / forward, each from scrolled-to-bottom: right page at y=0 | Pass |
| 5 | `aria-current` on desktop nav, mobile menu and footer; heading gets focus without scrolling | Pass |
| 6 | Real mouse clicks (not script clicks) on nav and on the submit button | Pass |
| 7 | Mobile 390px: each menu item from the bottom of the page lands at y=0; menu closes after a tap and on Escape (focus returns to Menu) | Pass |
| 8 | Mobile 390px: horizontal overflow on all 7 pages (scrollWidth = 390) | Pass |
| 9 | Tap targets ≥ 44px (menu links are 54px) | Pass, after fixing the footer phone link |
| 10 | No overlay over the header: closed mobile menu is `visibility: hidden`; no layout shift in the header (fixed height, status pill has a min width) | Pass |
| 11 | Booking, empty form: 5 inline errors, summary at the top, focus on the first error | Pass |
| 12 | Booking, Sunday: inline error, no times offered; server also refuses | Pass |
| 13 | Booking, Saturday: only 12:00–3:30 starts; server refuses 17:00 with `saturday` | Pass |
| 14 | Booking, past date: inline error; `min` set to today; server refuses with `past` | Pass |
| 15 | Booking saved: reference `AAER-XXXXX`, summary, next step, draft note; form reset; page at top | Pass |
| 16 | Service preselection from the Services cards (welding, nose pads) | Pass |
| 17 | Donation: empty form gives 7 errors; quantity 0 and a bad contact give specific errors; saved pledge `DON-XXXXX` with drop-off instructions; form reset | Pass |
| 18 | EN→ES→EN: whole UI incl. status, errors, confirmation; choice survives reload | Pass |
| 19 | Shop View, not signed in: login shown, no rows in the page; wrong key refused; API calls 401 (list, PATCH, DELETE, forged cookie) | Pass |
| 20 | Shop View, owner: sample rows labeled; New count badges; tap-to-call; status change; status/date filters; empty filtered state; Clear filters; save error shown when offline (status stays unchanged); two-step delete with cancel; checklist saves | Pass |
| 21 | No-JS form path: a form post to `/api/appointments` returns a 201 confirmation page | Pass (checked with curl) |
| 22 | Console: no JavaScript errors (only the 400/401 responses the tests caused on purpose) | Pass |

**Second QA pass (Dec 17, 2026): 9 bugs found and fixed, then re-tested.**

| # | Bug found | Fix | Re-test |
|---|---|---|---|
| 23 | "Skip to content" sent you to the Home page from any page (`#main` was read as a route) | Only `#/…` hashes are routes; skip link focuses the current page's heading | Pass |
| 24 | Malformed or `null` JSON crashed the request (500); `null` login also 500 | Body parser returns 400 for bad JSON and always hands validation an object | Pass (400 / 401) |
| 25 | Body over 64 KB: connection dropped, no response | Returns 413 | Pass |
| 26 | Requests for any future date accepted (2099) | 90-day booking window, server + `max` on the date field + EN/ES error | Pass |
| 27 | Donation quantity "5abc" saved as 5 | Whole numbers only | Pass |
| 28 | Shop View tab counts dropped to blank when a status filter was on | Counts always come from the unfiltered lists ("4 new") | Pass |
| 29 | Tablet widths (981–1100px): any resize event (e.g. browser bar hiding) closed the open menu | Closes only when the desktop nav comes back (same 1100px breakpoint as the CSS) | Pass |
| 30 | Spanish header overflowed at 320–344px (Menu pushed off-screen) | Brand shrinks on narrow phones | Pass (no overflow, all pages, EN + ES, menu open) |
| 31 | Re-clicking "Book" after a request kept the old confirmation on screen | Any navigation shows a fresh form | Pass |

Smaller fixes: no-JS error page names the fields in words, `HEAD /` and `/index.html` work, Shop View tabs use arrow keys, landmark/tab labels translated to Spanish, sign-out clears an old "session expired" note.

Full regression after the fixes: all route links from the bottom of the page land at y=0 on the right page; back/forward; `aria-current`; booking (Sunday, far date, saved with summary + draft note, form reset); donation (bad quantity, saved); Shop View (wrong key, owner sign-in, filter + status change, arrow keys, sign-out, owner API 401 when signed out); no overflow and no tap target under 44px at 320 and 390px in both languages. QA used a temporary owner key; the server now runs with the real key again and the temporary key is refused.

**Shop View calendar (added Dec 17, 2026).** Shop View now opens on a **Calendar** tab, ahead of Repair requests and Donations:
- Three summary cards at the top: requests for today, requests to confirm, donations pledged. Each one opens the matching view (the "to confirm" card opens Repair requests filtered to New).
- A Mon–Sat week of requested times, with the day's hours, today outlined, and each request colored by status (blue New, green Confirmed, grey Done; samples dashed). Previous/next week, "This week", and a "Next request: …" jump when a week is empty.
- Tapping a request opens its full card under the calendar: tap-to-call, New/Confirmed/Done, delete. Changes update the calendar, counts and cards at once.
- On phones the days stack, past days with nothing on them are hidden, and the tabs sit in one compact row.
- The calendar shows requested times only; the hint says a time is booked only once the owner confirms it with the customer.

| # | Calendar check | Result |
|---|---|---|
| 32 | Opens first; filters hidden; week Dec 14–19 with today marked; sample + test requests on the right days and times | Pass |
| 33 | Tap a request → detail card with Call link; Confirm → item turns green, "to confirm" card and tab badge drop by one; back to New restores them | Pass |
| 34 | Next/previous week, "This week", empty-week jump to the next request (opens its detail) | Pass |
| 35 | Summary card → Repair requests filtered to New | Pass |
| 36 | Spanish: tabs, cards, dates (lun 14 dic), times (5:30 p.m.), hint, arrow labels | Pass |
| 37 | 320 / 390 / 1280px, EN + ES: no overflow, no tap target under 44px, all three tabs | Pass |
| 38 | Sample bug found: "Sample customer C" was seeded at 4 PM on a Saturday (shop closes at 4). Sample times now always land on weekdays; the existing row was moved to the next weekday | Fixed |

**Not tested directly:**
- A real phone: 390px was tested as an emulated viewport in a Chrome-based pane, not on iOS Safari.
- Firefox.
- A screen reader.
- Browsing with JavaScript turned off. The no-JS path was checked through its markup and with curl only.
- The session expiring after 12 hours.

All QA test rows were deleted afterwards. The database holds only the 5 samples.

## 4. Needs the owner's OK before launch

These also appear as the checklist in Shop View.

1. **Payment methods.** Listings say cards and mobile pay; reviews say cash only. The site says only "confirmed when you book".
2. **Hours,** especially Saturday 12–4 and whether the shop opens on time.
3. **Price ranges and any warranty wording.** The site uses $40–$80 for Hayward and the chain's ranges, and makes no warranty claim.
4. **Donation partner,** if any. None is named.
5. **Who gets booking alerts** (phone or email). The draft sends no alerts.
6. **Real photos from the owner:** storefront, counter, repair bench, before/after. They replace the illustration and the example photo; the map can stay.
7. **Domain:** allamericaneyeglasshayward.com. Not bought.
8. **Whether the chain's national phone number should also appear.**
9. **Whether "send a photo for a quote" should become a real photo upload.** The data model only has a text description, so the form asks customers to describe what a photo would show.
10. **How far ahead people may request a time.** The draft allows 90 days.
