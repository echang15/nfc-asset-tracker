/* Interactive demo of the NFC Equipment Tracker, for GitHub Pages.
 * Everything runs in the browser with made-up data; nothing is saved.
 * The behaviour mirrors the real app (app/services.py scan_tag). */
(function () {
  "use strict";

  const ORG = "Willow Court (demo)";
  const IDLE_SECONDS = 60;
  const HOUR = 3600 * 1000;

  // ---------------------------------------------------------------- data
  const STAFF = [
    { id: "maria", name: "Maria Lopez", role: "admin", title: "Care manager" },
    { id: "james", name: "James Carter", role: "user", title: "Caregiver" },
    { id: "aisha", name: "Aisha Khan", role: "user", title: "Nurse" },
  ];

  function freshState() {
    const now = Date.now();
    const eq = (tag, name, category, location, status, holder, dueHours, borrowedHoursAgo) => ({
      tag, name, category, location, status, holder: holder || null,
      due: dueHours == null ? null : now + dueHours * HOUR,
      since: borrowedHoursAgo == null ? null : now - borrowedHoursAgo * HOUR,
    });
    return {
      user: null,
      view: "login",
      mode: "auto",
      session: [],
      equipment: [
        eq("WC-01", "Wheelchair #1", "Mobility", "Front lobby", "available"),
        eq("WC-02", "Wheelchair #2", "Mobility", "Front lobby", "checked_out", "james", -5, 53),
        eq("WK-01", "Walker #1", "Mobility", "Wing A storage", "available"),
        eq("LF-01", "Patient lift #1", "Lifts", "Wing B storage", "checked_out", "aisha", 20, 4),
        eq("SC-01", "Shower chair #1", "Bathing", "Wing A storage", "maintenance"),
        eq("TB-01", "Video-call tablet #1", "Tablets", "Activity room", "available"),
        eq("OX-01", "Pulse oximeter #1", "Clinical", "Nurses' station", "available"),
        eq("BP-01", "Blood pressure monitor #1", "Clinical", "Nurses' station", "checked_out", "maria", 40, 8),
      ],
      history: [
        { t: now - 4 * HOUR, action: "check_out", tag: "LF-01", who: "aisha" },
        { t: now - 6 * HOUR, action: "check_in", tag: "TB-01", who: "james" },
        { t: now - 8 * HOUR, action: "check_out", tag: "BP-01", who: "maria" },
        { t: now - 26 * HOUR, action: "check_in", tag: "WK-01", who: "aisha" },
        { t: now - 53 * HOUR, action: "check_out", tag: "WC-02", who: "james" },
      ],
    };
  }
  let S = freshState();

  const TRAY_EQUIPMENT = ["WC-01", "WC-02", "WK-01", "LF-01", "SC-01", "TB-01", "OX-01"];
  const LOAN_DAYS = { Mobility: 3, Lifts: 1, Bathing: 2, Tablets: 2, Clinical: 1 };

  // ------------------------------------------------------------- helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const person = (id) => STAFF.find((p) => p.id === id);
  const item = (tag) => S.equipment.find((e) => e.tag === tag);
  const isLate = (e) => e.status === "checked_out" && e.due && e.due < Date.now();
  const fmt = (t) => new Date(t).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const fmtLong = (t) => new Date(t).toLocaleString([], { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const STATUS = { available: "Available", checked_out: "Borrowed", maintenance: "Being repaired", lost: "Missing", retired: "Retired" };
  const badge = (e) => `<span class="badge ${e.status}">${STATUS[e.status]}</span>${isLate(e) ? ' <span class="badge overdue">Late</span>' : ""}`;

  function beep(ok) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = beep.ctx || (beep.ctx = new Ctx());
      const play = (freq, start, dur) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.frequency.value = freq; osc.type = ok ? "sine" : "square"; gain.gain.value = 0.06;
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + start); osc.stop(ctx.currentTime + start + dur);
      };
      if (ok) { play(880, 0, 0.09); play(1320, 0.1, 0.12); } else { play(220, 0, 0.25); }
    } catch (e) { /* sound is optional */ }
  }

  function markStep(name) {
    const li = document.querySelector(`#steps [data-step="${name}"]`);
    if (li) li.classList.add("done");
  }

  // ------------------------------------------------------- scan handling
  // Returns { ok, result, message, item?, user? } like the real /api/scan.
  function scan(uid) {
    // Staff badge
    const badgeUser = uid.startsWith("badge:") ? person(uid.slice(6)) : null;
    if (badgeUser) {
      if (S.user && S.user.id === badgeUser.id) {
        return { ok: true, result: "badge", message: "That's your badge. Tap an equipment tag to borrow or return it.", user: badgeUser };
      }
      S.user = badgeUser; S.view = "scan"; S.session = [];
      markStep("badge");
      if (badgeUser.role === "admin") markStep("admin_ready");
      return { ok: true, result: "badge", message: `Welcome, ${badgeUser.name}.`, user: badgeUser, switched: true };
    }
    if (!S.user) {
      return { ok: false, result: "error", message: "Please sign in first: tap your staff badge on the reader." };
    }
    const e = item(uid.replace(/^asset:/, ""));
    if (!e) {
      markStep("problem");
      return {
        ok: false, result: "unknown",
        message: "This tag is not registered. " + (S.user.role === "admin"
          ? "You can register it as new equipment." : "Please ask an administrator to register it."),
      };
    }
    const me = S.user;
    if (e.status === "checked_out") {
      const holder = person(e.holder);
      if (S.mode === "out") {
        return fail(e, `${e.name} is already borrowed by ${holder.name}. To return it, switch to \u201cReturn only\u201d or \u201cAutomatic\u201d.`);
      }
      if (holder.id !== me.id && me.role !== "admin") {
        return fail(e, `${e.name} is borrowed by ${holder.name}. Only they or an administrator can return it.`);
      }
      e.status = "available"; e.holder = null; e.due = null; e.since = null;
      S.history.unshift({ t: Date.now(), action: "check_in", tag: e.tag, who: holder.id, by: me.id });
      markStep("return");
      let msg = `${e.name} (${e.tag}) has been returned. Thank you.`;
      if (holder.id !== me.id) msg += ` Returned on behalf of ${holder.name}.`;
      return { ok: true, result: "checked_in", message: msg, item: e };
    }
    if (e.status === "available") {
      if (S.mode === "in") return fail(e, `${e.name} is not borrowed right now, so there is nothing to return.`);
      e.status = "checked_out"; e.holder = me.id; e.since = Date.now();
      e.due = Date.now() + (LOAN_DAYS[e.category] || 3) * 24 * HOUR;
      S.history.unshift({ t: Date.now(), action: "check_out", tag: e.tag, who: me.id });
      markStep("borrow");
      return { ok: true, result: "checked_out", message: `${e.name} (${e.tag}) is now borrowed by ${me.name}. Please return it by ${fmtLong(e.due)}.`, item: e };
    }
    markStep("problem");
    return fail(e, `${e.name} is marked \u201c${STATUS[e.status]}\u201d and cannot be borrowed. Please tell an administrator.`);
  }
  const fail = (e, message) => ({ ok: false, result: "error", message, item: e });

  // ------------------------------------------------------------ overlay
  const overlay = $("#scan-overlay");
  let overlayTimer = null;
  const svg = (p) => `<svg class="ov-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICONS = {
    checked_out: svg('<circle cx="12" cy="12" r="10"/><path d="M8 16l8-8"/><path d="M9 8h7v7"/>'),
    checked_in: svg('<circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-7"/>'),
    badge: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    unknown: svg('<circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17.5h.01"/>'),
    error: svg('<circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6"/><path d="M9 9l6 6"/>'),
  };
  const TITLES = { checked_out: "Borrowed", checked_in: "Returned", badge: "Welcome", unknown: "Tag not recognised", error: "Can't do that" };

  function hideOverlay() { clearTimeout(overlayTimer); overlay.className = "scan-overlay"; }
  function showOverlay(d) {
    const seconds = d.ok ? 4 : 10;
    $("[data-icon]", overlay).innerHTML = ICONS[d.result] || ICONS.error;
    $(".ov-title", overlay).textContent = d.result === "badge" && !d.switched ? "That's your badge" : TITLES[d.result];
    const it = $("[data-item]", overlay);
    it.textContent = d.item ? d.item.name : (d.user ? d.user.name : "");
    it.hidden = !it.textContent;
    $(".ov-msg", overlay).textContent = d.message;
    const register = d.result === "unknown" && S.user && S.user.role === "admin"
      ? `<button class="btn large" type="button" data-register>Register this tag</button>` : "";
    $("[data-actions]", overlay).innerHTML = register + `<button class="btn large" type="button" data-ok>OK</button>`;
    overlay.className = "scan-overlay show " + d.result;
    const bar = $("[data-progress]", overlay);
    bar.style.transition = "none"; bar.style.transform = "scaleX(1)";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      bar.style.transition = `transform ${seconds}s linear`; bar.style.transform = "scaleX(0)";
    }));
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(hideOverlay, seconds * 1000);
  }
  overlay.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-register]")) {
      $(".ov-msg", overlay).textContent = "In the real app this opens the \u201cAdd equipment\u201d form with the tag already filled in.";
      clearTimeout(overlayTimer); overlayTimer = setTimeout(hideOverlay, 6000);
      return;
    }
    hideOverlay();
  });

  // ------------------------------------------------------------ rendering
  const screen = $("#screen");

  function displayControls() {
    const size = document.documentElement.dataset.size || "normal";
    const hc = document.documentElement.dataset.contrast === "high";
    const b = (v, label) => `<button type="button" data-size="${v}" aria-label="${label}" title="${label}" aria-pressed="${size === v}">A</button>`;
    return `<div class="display-controls" role="group" aria-label="Display settings"><span class="label">Text size</span>
      ${b("normal", "Normal text")}${b("large", "Large text")}${b("xlarge", "Extra large text")}
      <button type="button" data-contrast-toggle aria-label="High contrast" title="High contrast" aria-pressed="${hc}"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg></button></div>`;
  }

  function topbar() {
    const u = S.user, admin = u.role === "admin";
    const link = (view, label, cls = "") => `<a href="#" data-view="${view}" class="${cls} ${S.view === view ? "active" : ""}">${label}</a>`;
    return `<header class="topbar">
      <span class="brand">${esc(ORG)}</span>
      <div class="user"><span><strong>${esc(u.name)}</strong>${admin ? ' <span class="badge admin">Admin</span>' : ""}</span>
        ${displayControls()}
        <button class="linklike" type="button" data-signout>Sign out</button></div>
      <nav aria-label="Main">${link("scan", "Borrow / Return", "nav-primary")}${link("mine", "My items")}
        ${admin ? link("overview", "Overview") + link("equipment", "Equipment") : ""}</nav>
    </header>`;
  }

  function kioskBar() {
    const u = S.user;
    return `<header class="kiosk-bar"><span class="brand">${esc(ORG)}</span>
      <span class="who">Signed in as <strong>${esc(u.name)}</strong></span>
      <div class="bar-actions">
        ${u.role === "admin" ? '<a class="bar-link" href="#" data-view="overview">Overview</a>' : ""}
        <a class="bar-link" href="#" data-view="mine">My items</a>
        ${displayControls()}
        <button class="signout" type="button" data-signout>Sign out</button>
      </div></header>`;
  }

  function viewLogin() {
    return `<main><div class="auth-wrap" style="margin-top:2vh">
      <h2 style="text-align:center;font-size:1.75rem">${esc(ORG)}</h2>
      <div class="card">
        <div class="scan-zone ready listening" style="padding:1.75rem 1.25rem">
          <svg class="scan-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="10" height="14" rx="2"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/><path d="M21 4a11.5 11.5 0 0 1 0 16"/></svg>
          <h2>Tap your badge</h2>
          <p class="lead">Hold your ID badge on the reader.</p>
          <p class="demo-hint" style="margin:1rem 0 0">Demo: click one of the <strong>staff badges</strong> in the tag tray.</p>
        </div>
        <div class="divider">Or sign in with your username and password</div>
        <p class="muted" style="text-align:center;margin:0">(Password sign-in is turned off in this demo.)</p>
      </div>
      <div class="auth-display">${displayControls().replace('class="display-controls"', 'class="display-controls on-light"')}</div>
    </div></main>`;
  }

  function mineList() {
    const mine = S.equipment.filter((e) => e.holder === S.user.id);
    return { mine, html: mine.length ? mine.map((e) => `<li><span class="item-name">${esc(e.name)}</span> <span class="muted">${e.tag}</span><br>
      Due back ${fmt(e.due)} ${isLate(e) ? '<span class="badge overdue">Late</span>' : ""}</li>`).join("")
      : '<li class="muted">You have nothing borrowed.</li>' };
  }

  function viewScan() {
    const modes = [["auto", "Automatic", "Borrow if it's here, return if it's out"], ["out", "Borrow only", "Take equipment"], ["in", "Return only", "Bring equipment back"]];
    const modeText = { auto: "borrow or return", out: "borrow", in: "return" }[S.mode];
    const { mine, html } = mineList();
    const log = S.session.length ? S.session.map((l) => `<li><span class="time">${new Date(l.t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span><span class="badge ${l.cls}">${l.label}</span> ${l.what}</li>`).join("")
      : '<li class="muted">Nothing yet.</li>';
    return `<main><div class="scan-layout">
      <div><div class="card">
        <div class="mode-switch" role="radiogroup" aria-label="What do you want to do?">
          ${modes.map(([v, n, d]) => `<label><input type="radio" name="mode" value="${v}" ${S.mode === v ? "checked" : ""}><span class="mode-name">${n}</span><span class="mode-desc">${d}</span></label>`).join("")}
        </div>
        <div class="scan-zone ready listening">
          <svg class="scan-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="10" height="14" rx="2"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/><path d="M21 4a11.5 11.5 0 0 1 0 16"/></svg>
          <h2>Hold the tag on the reader</h2>
          <p class="lead">Tap the equipment's tag on the reader to <strong>${modeText}</strong> it.</p>
        </div>
        <p class="idle-note">This screen signs you out automatically after ${IDLE_SECONDS} seconds without activity. Someone else can take over by tapping their badge.</p>
      </div></div>
      <div>
        <div class="card"><h2>What you have (${mine.length})</h2><ul class="scan-log">${html}</ul></div>
        <div class="card"><h2>Since you signed in</h2><ul class="scan-log">${log}</ul></div>
      </div>
    </div></main>`;
  }

  function txTable(rows) {
    if (!rows.length) return '<p class="empty">Nothing has happened yet.</p>';
    return `<div class="table-wrap"><table><thead><tr><th>When</th><th>What happened</th><th>Equipment</th><th>Staff member</th></tr></thead><tbody>
      ${rows.map((h) => { const e = item(h.tag); return `<tr><td style="white-space:nowrap">${fmt(h.t)}</td>
        <td><span class="badge ${h.action}">${h.action === "check_out" ? "Borrowed" : "Returned"}</span></td>
        <td><a href="#" data-view="equipment">${e.tag}</a> <span class="muted">${esc(e.name)}</span></td><td>${esc(person(h.who).name)}</td></tr>`; }).join("")}
      </tbody></table></div>`;
  }

  function viewMine() {
    const { mine } = mineList();
    const mineHistory = S.history.filter((h) => h.who === S.user.id);
    return `<main><h1>My items</h1>
      <div class="card"><h2>What you have borrowed</h2>
      ${mine.length ? `<div class="table-wrap"><table><thead><tr><th>Equipment</th><th>Category</th><th>Borrowed on</th><th>Due back</th></tr></thead><tbody>
        ${mine.map((e) => `<tr class="${isLate(e) ? "overdue" : ""}"><td><strong>${e.tag}</strong> ${esc(e.name)}</td><td>${e.category}</td><td>${fmt(e.since)}</td><td>${fmt(e.due)} ${isLate(e) ? '<span class="badge overdue">Late</span>' : ""}</td></tr>`).join("")}
      </tbody></table></div>` : '<p class="empty">You have nothing borrowed.</p>'}</div>
      <div class="card"><h2>Your history</h2>${txTable(mineHistory)}</div></main>`;
  }

  function viewOverview() {
    const all = S.equipment, count = (s) => all.filter((e) => e.status === s).length;
    const late = all.filter(isLate);
    const soon = all.filter((e) => e.status === "checked_out" && !isLate(e) && e.due - Date.now() < 48 * HOUR);
    const stat = (cls, v, label, view) => `<a class="stat ${cls}" href="#" data-view="${view || "equipment"}"><div class="value">${v}</div><div class="label">${label}</div></a>`;
    const small = (rows, dueLabel) => rows.length ? `<div class="table-wrap"><table><thead><tr><th>Equipment</th><th>Borrowed by</th><th>${dueLabel}</th></tr></thead><tbody>
      ${rows.map((e) => `<tr><td><strong>${e.tag}</strong> ${esc(e.name)}</td><td>${esc(person(e.holder).name)}</td><td>${fmt(e.due)}</td></tr>`).join("")}</tbody></table></div>` : "";
    return `<main><div class="page-head"><h1>Overview</h1><div class="actions">
        <button class="btn primary" type="button" data-view="scan">Borrow / Return screen</button></div></div>
      <div class="stats">
        ${stat("info", all.length, "All equipment")}${stat("success", count("available"), "Available")}
        ${stat("", count("checked_out"), "Borrowed now")}${stat("danger", late.length, "Late")}
        ${stat("warning", count("maintenance"), "Being repaired")}${stat("", STAFF.length, "Staff accounts")}
      </div>
      <div class="grid grid-2">
        <div class="card"><h2>Late: not returned on time</h2>${small(late, "Was due") || '<p class="empty">Nothing is late.</p>'}
          <h2>Due back in the next 2 days</h2>${small(soon, "Due back") || '<p class="empty">Nothing is due soon.</p>'}</div>
        <div class="card"><h2>Recent activity</h2>${txTable(S.history.slice(0, 8))}</div>
      </div></main>`;
  }

  let filterText = "";
  function equipmentRows() {
    const q = filterText.trim().toLowerCase();
    const rows = S.equipment.filter((e) => !q || (e.tag + " " + e.name + " " + e.category + " " + e.location).toLowerCase().includes(q));
    return rows.length ? rows.map((e) => `<tr class="${isLate(e) ? "overdue" : ""}"><td class="nowrap"><strong>${e.tag}</strong></td><td>${esc(e.name)}</td><td>${e.category}</td><td>${esc(e.location)}</td>
      <td>${badge(e)}</td><td>${e.holder ? `${esc(person(e.holder).name)}<br><span class="muted">${fmt(e.due)}</span>` : ""}</td>
      <td><span class="badge badge-ok">Tagged</span></td></tr>`).join("")
      : '<tr><td colspan="7" class="empty">No equipment matches your search.</td></tr>';
  }
  function viewEquipment() {
    return `<main><div class="page-head"><h1>Equipment</h1><div class="actions">
        <button class="btn primary" type="button" data-demo-only>+ Add equipment</button>
        <button class="btn" type="button" data-demo-only>Write NFC tags</button></div></div>
      <div class="filters"><input type="search" id="eq-search" value="${esc(filterText)}" placeholder="Search by name, ID, category or location" aria-label="Search equipment"></div>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>Name</th><th>Category</th><th>Location</th><th>Status</th><th>Borrowed by / due back</th><th>NFC tag</th></tr></thead>
      <tbody id="eq-rows">${equipmentRows()}</tbody></table></div></main>`;
  }

  function render() {
    if (!S.user) S.view = "login";
    let html;
    if (S.view === "login") html = viewLogin();
    else if (S.view === "scan") html = kioskBar() + viewScan();
    else html = topbar() + ({ mine: viewMine, overview: viewOverview, equipment: viewEquipment }[S.view])();
    screen.innerHTML = html;
    screen.classList.toggle("kiosk-bg", S.view === "scan");
    renderTray();
  }

  function renderTray() {
    $("#badge-tags").innerHTML = STAFF.map((p) => `<button class="tag-btn badge-card" type="button" data-uid="badge:${p.id}">
      <span class="chip" aria-hidden="true">${p.name.split(" ").map((w) => w[0]).join("")}</span>
      <span><span class="t-name">${esc(p.name)}</span><span class="t-sub">${p.title}${p.role === "admin" ? " · Administrator" : ""}</span></span></button>`).join("");
    $("#equipment-tags").innerHTML = TRAY_EQUIPMENT.map((tag) => {
      const e = item(tag);
      const state = e.status === "checked_out" ? `Borrowed by ${person(e.holder).name.split(" ")[0]}` : STATUS[e.status];
      return `<button class="tag-btn" type="button" data-uid="asset:${tag}">
        <span class="chip" aria-hidden="true">NFC</span>
        <span><span class="t-name">${esc(e.name)}</span><span class="t-sub">${tag} · ${state}</span></span></button>`;
    }).join("") + `<button class="tag-btn unknown" type="button" data-uid="04FF19C2A0">
        <span class="chip" aria-hidden="true">?</span>
        <span><span class="t-name">Unknown tag</span><span class="t-sub">Not registered yet</span></span></button>`;
  }

  // ---------------------------------------------------------- interaction
  function tap(uid, btn) {
    activity();
    const reader = $("#reader");
    reader.classList.add("hit"); setTimeout(() => reader.classList.remove("hit"), 400);
    if (btn) { btn.classList.remove("tapping"); void btn.offsetWidth; btn.classList.add("tapping"); }
    const d = scan(uid);
    beep(d.ok);
    if (S.user && d.result !== "badge") {
      const cls = d.result === "checked_out" ? "check_out" : d.result === "checked_in" ? "check_in" : "lost";
      const label = { checked_out: "Borrowed", checked_in: "Returned", unknown: "Not recognised", error: "Problem" }[d.result];
      S.session.unshift({ t: Date.now(), cls, label, what: d.item ? `<span class="item-name">${esc(d.item.name)}</span> <span class="muted">${d.item.tag}</span>` : "Unknown tag" });
      if (S.view !== "scan") S.view = "scan";
    }
    render();
    showOverlay(d);
    // On narrow screens the tray is below the device: bring the result into view.
    const r = $("#device").getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) $("#device").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-uid]");
    if (t) { tap(t.dataset.uid, t); return; }
    const v = ev.target.closest("[data-view]");
    if (v && screen.contains(v)) {
      ev.preventDefault(); activity();
      S.view = v.dataset.view; if (S.view === "overview") markStep("admin");
      render(); screen.scrollTop = 0; return;
    }
    if (ev.target.closest("[data-signout]")) { signOut(); return; }
    if (ev.target.closest("[data-demo-only]")) {
      showOverlay({ ok: true, result: "badge", switched: true, message: "This button opens a form in the real app. It's switched off in the demo.", user: { name: "Demo only" } });
      $(".ov-title", overlay).textContent = "Not in the demo";
      return;
    }
    const sz = ev.target.closest(".display-controls [data-size]");
    if (sz) { document.documentElement.dataset.size = sz.dataset.size; markStep("display"); render(); return; }
    if (ev.target.closest(".display-controls [data-contrast-toggle]")) {
      const r = document.documentElement; r.dataset.contrast = r.dataset.contrast === "high" ? "normal" : "high";
      markStep("display"); render(); return;
    }
  });
  screen.addEventListener("change", (ev) => {
    if (ev.target.name === "mode") { S.mode = ev.target.value; render(); }
  });
  screen.addEventListener("input", (ev) => {
    if (ev.target.id === "eq-search") { filterText = ev.target.value; $("#eq-rows").innerHTML = equipmentRows(); }
  });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") hideOverlay(); });

  function signOut() {
    S.user = null; S.view = "login"; S.session = []; idleWarning.hidden = true;
    hideOverlay(); render();
  }

  $("#reset-demo").addEventListener("click", () => {
    S = freshState(); filterText = "";
    document.querySelectorAll("#steps li").forEach((li) => li.classList.remove("done"));
    document.documentElement.dataset.size = "normal"; document.documentElement.dataset.contrast = "normal";
    hideOverlay(); idleWarning.hidden = true; render();
  });

  // Automatic sign-out with a visible countdown (only while signed in).
  const idleWarning = $("#idle-warning");
  let lastActivity = Date.now();
  function activity() { lastActivity = Date.now(); idleWarning.hidden = true; }
  ["keydown", "click", "touchstart"].forEach((e) => $("#device").addEventListener(e, activity, { passive: true }));
  $("[data-stay]", idleWarning).addEventListener("click", activity);
  setInterval(() => {
    if (!S.user) { idleWarning.hidden = true; return; }
    const left = Math.ceil(IDLE_SECONDS - (Date.now() - lastActivity) / 1000);
    if (left <= 0) { signOut(); return; }
    if (left <= 20) {
      $("[data-count]", idleWarning).textContent = left === 1 ? "1 second" : `${left} seconds`;
      idleWarning.hidden = false;
    }
  }, 250);

  document.documentElement.dataset.size = "normal";
  document.documentElement.dataset.contrast = "normal";
  render();
})();
