# Tabler UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle all 26 templates on a vendored Tabler design system with a reusable Jinja component layer, without changing behaviour.

**Architecture:** Tabler CSS/JS and Tabler Icons webfont are copied into `app/static/vendor/` and linked from `base.html`. A set of Jinja macros in `app/templates/components/` wraps Tabler markup; page templates are rewritten to use them. `app/static/css/app.css` keeps only app-specific styles (scan zone states, print rules).

**Tech Stack:** Flask 3, Jinja2, Tabler 1.8.4 (Bootstrap 5), Tabler Icons webfont 3.60.0, pytest.

**Spec:** `docs/superpowers/specs/2026-12-19-tabler-ui-redesign-design.md`

## Global Constraints

- No runtime internet: no `http://` or `https://` URLs in any `<link href>` or `<script src>`; no remote fonts.
- No build step for users or template edits.
- Tabler pinned: `@tabler/core` 1.8.4, `@tabler/icons-webfont` 3.60.0; each vendored with its LICENSE.
- Layout: dark vertical **sidebar** for signed-in users; admins see Scan, My items, Dashboard, Assets, Users, Reports, Settings; regular users see only Scan and My items. Signed-out pages use a centered single-card layout.
- No new features, routes or data changes. No JS framework. No dark mode.
- Keep every element id and `data-*` hook used by `scanner.js` and page inline scripts.
- Status colours (one mapping, everywhere): available=green, checked_out=blue, overdue=red, maintenance=yellow, lost=red outline, retired=secondary/grey; check_out=blue, check_in=green.
- Existing tests must keep passing. Run tests with `.venv/bin/python -m pytest -q`.

## Review Focus

1. **Shared laptop at a small window size (≤ 1024 px wide):** the sidebar collapses to a hamburger and the scan card stays fully visible without horizontal scrolling. Checked manually in Task 9.
2. **Scan focus:** after a scan, a switch of mode, or a closed modal, keyboard focus returns to `#scan-input`; keyboard-type readers type into it. Test in Task 5 (autofocus present); manual check in Task 9.
3. **Programming modal:** opens on "Program tag", Cancel closes it and cancels the job, the success/error state shows, and it can be reopened a second time (Bootstrap modal reuse). Test in Task 4 (markup hooks); manual in Task 9.
4. **Printing a report:** sidebar, buttons and filters are hidden; the table fits the page width. Test in Task 8 (print CSS rule exists); manual in Task 9.
5. **Long values** (asset names, notes, 40-character serials) in tables wrap or scroll inside `.table-responsive` and don't stretch the page. Manual check in Task 9 with a long-named asset.

---

### Task 1: Test harness and page-render smoke test

**Files:**
- Create: `requirements-dev.txt` (`-r requirements.txt`, `pytest>=8`)
- Create: `tests/test_pages.py`

**Interfaces:**
- Produces: `ADMIN_PAGES`, `USER_PAGES` lists and `test_no_external_assets` used as the regression net by every later task.

- [ ] **Step 1: Install dev deps:** `.venv/bin/python -m pip install -r requirements-dev.txt`. Expected: pytest installed.
- [ ] **Step 2: Write `tests/test_pages.py`**

```python
import re
import pytest

ADMIN_PAGES = ["/dashboard", "/my-items", "/scan", "/assets/1", "/admin/users", "/admin/users/new",
               "/admin/users/2", "/admin/assets", "/admin/assets/new", "/admin/assets/1/edit",
               "/admin/assets/1/checkout", "/admin/assets/import", "/admin/categories",
               "/admin/locations", "/admin/settings", "/admin/audit", "/admin/tags/batch",
               "/account/password", "/reports/", "/reports/checked-out", "/reports/overdue",
               "/reports/history", "/reports/utilization", "/reports/user-activity",
               "/reports/inventory", "/reports/idle", "/reports/warranty"]
USER_PAGES = ["/scan", "/my-items", "/assets/1", "/account/password"]

@pytest.mark.parametrize("url", ADMIN_PAGES)
def test_admin_pages_render(admin_client, url):
    assert admin_client.get(url).status_code == 200

@pytest.mark.parametrize("url", USER_PAGES)
def test_user_pages_render(alice_client, url):
    assert alice_client.get(url).status_code == 200

def test_login_page_renders(client):
    assert client.get("/login").status_code == 200

@pytest.mark.parametrize("url", ["/dashboard", "/scan", "/reports/history"])
def test_no_external_assets(admin_client, url):
    html = admin_client.get(url).get_data(as_text=True)
    assert not re.search(r'<(link|script)[^>]+(href|src)="https?://', html)
```

- [ ] **Step 3: Run:** `.venv/bin/python -m pytest -q`. Expected: all pass (baseline on the current UI). If a URL 404s because the route differs, fix the list, not the app.
- [ ] **Step 4: Commit** `git add requirements-dev.txt tests/test_pages.py && git commit -m "test: add page-render smoke tests"`

### Task 2: Vendor Tabler and Tabler Icons

**Files:**
- Create: `app/static/vendor/tabler/{tabler.min.css,tabler.min.js,LICENSE}`
- Create: `app/static/vendor/tabler-icons/{tabler-icons.min.css,fonts/tabler-icons.woff2,LICENSE}`
- Modify: `README.md` (new "Vendored UI libraries" section)
- Test: `tests/test_pages.py`

- [ ] **Step 1: Add failing test**

```python
@pytest.mark.parametrize("path", ["vendor/tabler/tabler.min.css", "vendor/tabler/tabler.min.js",
                                  "vendor/tabler-icons/tabler-icons.min.css",
                                  "vendor/tabler-icons/fonts/tabler-icons.woff2"])
def test_vendored_assets_served(client, path):
    assert client.get(f"/static/{path}").status_code == 200
```

- [ ] **Step 2: Run** `.venv/bin/python -m pytest tests/test_pages.py -q -k vendored`. Expected: 4 FAIL (404).
- [ ] **Step 3: Download** with `npm pack @tabler/core@1.8.4 @tabler/icons-webfont@3.60.0` into a scratch dir (or `curl https://registry.npmjs.org/<pkg>/-/<name>-<ver>.tgz`), extract, copy `dist/css/tabler.min.css`, `dist/js/tabler.min.js`, `dist/tabler-icons.min.css` and `dist/fonts/tabler-icons.woff2` plus each `LICENSE`. Open `tabler-icons.min.css` and drop the `@font-face` `src` entries for files you did not copy (keep woff2 only) so the browser makes no requests that return 404. Check `tabler.min.css` has no `@import url(http...)` (Google Fonts); remove it if present.
- [ ] **Step 4: README:** a short section listing both packages, versions and the update steps from Step 3.
- [ ] **Step 5: Run** the full suite. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "chore: vendor Tabler 1.8.4 and Tabler Icons 3.60.0"`

### Task 3: Component macros

**Files:**
- Create: `app/templates/components/ui.html`, `app/templates/components/forms.html`, `app/templates/components/tables.html`
- Create: `tests/test_components.py`

**Interfaces (Produces; later tasks import as `{% import "components/ui.html" as ui with context %}`, etc.):**
- `ui.html`: `csrf()`; `page_header(title, subtitle=None, pretitle=None)` with `caller()` for the actions slot (call with `{% call ui.page_header(...) %}...{% endcall %}`; `caller` is optional, check `caller is defined`); `card(title=None, footer=None, body=True)` + `caller()`; `stat(label, value, icon, tone="primary", href=None)`; `badge(text, tone="secondary", outline=False)`; `status_badge(asset)`; `action_badge(tx)`; `button(label, icon=None, tone="primary", href=None, type="button", size=None, attrs="")` where `tone` maps to `btn-{tone}`, `"ghost"` to `btn-ghost-secondary`, and `attrs` is raw extra attributes (e.g. `'data-program-asset="5"'`), passed through `|safe`; `empty_state(title, text=None, icon="mood-empty", action=None)` where `action` is a `(label, href)` tuple; `alert(text, tone="info", dismissible=True)`; `icon(name, cls="")` outputs `<i class="ti ti-{name} {cls}"></i>`.
- `STATUS_TONES = {"available": "green", "checked_out": "blue", "maintenance": "yellow", "lost": "red", "retired": "secondary"}` and `ACTION_TONES = {"check_out": "blue", "check_in": "green"}` set at the top of `ui.html`; `status_badge` uses `outline=True` for `lost` and adds a red "Overdue" badge when `asset.is_overdue`. Badge markup: `<span class="badge bg-{tone}-lt">` (outline: `badge badge-outline text-{tone}`).
- `forms.html`: `field(label, name, value="", type="text", help=None, required=False, placeholder=None, attrs="")`, `select_field(label, name, options, selected=None, help=None, blank=None)` where `options` is a list of `(value, label)`; `textarea_field(label, name, value="", rows=3, help=None)`; `checkbox_field(label, name, checked=False, help=None)`; `filter_bar(action)` + `caller()` (GET form, `row g-2 align-items-end`); `date_filters(start, end)`. Every field outputs `<label class="form-label">` + `form-control`/`form-select`/`form-check`; `required` adds `class="form-label required"` and the `required` attribute; `help` renders `<small class="form-hint">`.
- `tables.html`: `data_table(headers, empty=None)` + `caller()` renders `<div class="table-responsive"><table class="table table-vcenter card-table">` with `<thead>` from `headers` (list of strings) and the caller's rows as `<tbody>`; `pager(pagination, endpoint)`; `csv_link(endpoint)`; `tx_table(transactions, show_user=True, show_asset=True, compact=False)`. These keep the exact output text of the current `_macros.html` versions (e.g. "No activity yet.", "Page X of Y (N total)", "Export CSV", "Print").

- [ ] **Step 1: Write `tests/test_components.py`** rendering macros with `app.jinja_env.from_string(...)` inside `app.test_request_context()`:

```python
def render(app, src, **ctx):
    with app.test_request_context():
        return app.jinja_env.from_string(src).render(**ctx)

def test_badge_tones(app):
    html = render(app, '{% import "components/ui.html" as ui %}{{ ui.badge("Hi", "green") }}')
    assert 'class="badge bg-green-lt"' in html and "Hi" in html

def test_status_badge_lost_outline_and_overdue(app):
    class A: status = "lost"; is_overdue = True
    html = render(app, '{% import "components/ui.html" as ui %}{{ ui.status_badge(a) }}', a=A())
    assert "badge-outline" in html and "text-red" in html and "Overdue" in html

def test_page_header_actions(app):
    html = render(app, '{% import "components/ui.html" as ui %}{% call ui.page_header("Assets") %}<a id="x"></a>{% endcall %}')
    assert "Assets" in html and 'id="x"' in html

def test_button_link_and_attrs(app):
    html = render(app, '{% import "components/ui.html" as ui %}{{ ui.button("Go", icon="plus", href="/a", attrs=\'data-k="1"\') }}')
    assert '<a' in html and 'href="/a"' in html and 'btn btn-primary' in html and 'ti-plus' in html and 'data-k="1"' in html

def test_required_field(app):
    html = render(app, '{% import "components/forms.html" as f %}{{ f.field("Name", "name", required=True, help="Shown") }}')
    assert 'form-label required' in html and ' required' in html and 'form-hint' in html and 'name="name"' in html

def test_select_field_selected(app):
    html = render(app, '{% import "components/forms.html" as f %}{{ f.select_field("Role", "role", [("a","A"),("b","B")], selected="b") }}')
    assert '<option value="b" selected>' in html

def test_data_table_empty(app):
    html = render(app, '{% import "components/tables.html" as t %}{% call t.data_table(["A"], empty="Nothing") %}{% endcall %}')
    assert "table-responsive" in html and "<th>A</th>" in html
```

- [ ] **Step 2: Run** `.venv/bin/python -m pytest tests/test_components.py -q`. Expected: FAIL (template not found).
- [ ] **Step 3: Implement** the three macro files per the Interfaces block. For `data_table`, render the `empty` text in an `empty_state` when the caller output is blank (`caller()|trim == ""`).
- [ ] **Step 4: Run** the full suite. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: add Tabler component macros"`

### Task 4: Base layout, auth pages and programming modal

**Files:**
- Modify: `app/templates/base.html`, `app/templates/auth/login.html`, `app/templates/auth/setup.html`, `app/templates/auth/change_password.html`, `app/static/js/scanner.js` (modal open/close, ~lines 170–200), `app/static/css/app.css`
- Test: `tests/test_pages.py`

**Interfaces:**
- Consumes: Task 3 macros.
- Produces: `base.html` blocks `title`, `content`, `scripts` (unchanged names) and new `layout` block: templates for signed-out pages set `{% set single_page = true %}` before `{% block content %}` (auth templates) to get the centered layout. Modal element `#program-dialog` keeps `data-icon`, `data-title`, `data-msg`, `data-cancel`, `data-close`.

- [ ] **Step 1: Add failing tests**

```python
def test_admin_sidebar(admin_client):
    html = admin_client.get("/dashboard").get_data(as_text=True)
    assert "navbar-vertical" in html and "tabler.min.css" in html
    for label in ["Scan", "My items", "Dashboard", "Assets", "Users", "Reports", "Settings"]:
        assert f">{label}<" in html

def test_user_sidebar_limited(alice_client):
    html = alice_client.get("/scan").get_data(as_text=True)
    assert ">Scan<" in html and ">My items<" in html and ">Dashboard<" not in html and ">Settings<" not in html

def test_login_single_page(client):
    html = client.get("/login").get_data(as_text=True)
    assert "page-center" in html and "navbar-vertical" not in html

def test_program_modal_hooks(admin_client):
    html = admin_client.get("/dashboard").get_data(as_text=True)
    for hook in ['id="program-dialog"', "data-icon", "data-title", "data-msg", "data-cancel", "data-close"]:
        assert hook in html
```

Nav labels must be wrapped so the text node is exactly the label, e.g. `<span class="nav-link-title">Scan</span>`.

- [ ] **Step 2: Run** these tests. Expected: FAIL.
- [ ] **Step 3: Rewrite `base.html`:** `<link>` to `vendor/tabler/tabler.min.css`, `vendor/tabler-icons/tabler-icons.min.css`, then `css/app.css`; `<script>` for `vendor/tabler/tabler.min.js` (end of body, before `{% block scripts %}`) and `js/scanner.js` (keep in head; it must not depend on DOM-ready ordering it doesn't already handle). Signed in: Tabler `page` > `aside.navbar.navbar-vertical.navbar-expand-lg[data-bs-theme=dark]` with brand (`org_name`), collapse toggler, nav items with icons (scan: `nfc`, my items: `briefcase`, dashboard: `layout-dashboard`, assets: `devices`, users: `users`, reports: `chart-bar`, settings: `settings`) and the active-state rules copied from the current topbar; user dropdown in the sidebar footer (name, admin badge, "Password", "Sign out" POST form with csrf). Content in `page-wrapper` > `page-body` > `container-xl`. Flashes become `ui.alert(msg, tone)` mapping categories `danger/success/warning/info`, `message` to `info`. Signed out or `single_page`: `page page-center` > `container container-tight py-4` with org name heading. Modal: Tabler `modal modal-blur` > `modal-dialog modal-sm modal-dialog-centered` > `modal-content` with a status bar, hooks unchanged.
- [ ] **Step 4: Update `scanner.js` modal handling:** create `bootstrap.Modal.getOrCreateInstance(dlg, {backdrop: "static", keyboard: false})` and call `.show()` / `.hide()` instead of setting `dlg.className`; reset the `ok`/`err` classes on `modal-content` each time it opens; keep the warning text but use `class="alert alert-warning mt-3"` instead of `flash-msg warning`. After hiding, `document.getElementById("scan-input")?.focus()`.
- [ ] **Step 5: Restyle auth templates** with `ui.card`, `forms.field`, `ui.button`. Login: badge section (keeps the `scan-zone ready` block and `#badge_uid` input) and password section separated by a `hr-text` "or" divider; keep `next` hidden inputs and every existing message text.
- [ ] **Step 6: Run** the full suite. Expected: PASS.
- [ ] **Step 7: Commit** `git commit -m "feat: Tabler base layout, sidebar, auth pages and modal"`

### Task 5: Scan station and tag batch programming

**Files:**
- Modify: `app/templates/scan/scan.html`, `app/templates/admin/tag_batch.html`, `app/static/css/app.css` (scan styles)
- Test: `tests/test_pages.py`

- [ ] **Step 1: Add failing test**

```python
def test_scan_page_structure(alice_client):
    html = alice_client.get("/scan").get_data(as_text=True)
    assert 'id="scan-input"' in html and "autofocus" in html
    assert "btn-group" in html  # mode switch as segmented control
    for id_ in ["scan-zone", "scan-result", "scan-log", "mine", "mode-text", "log-empty", "scan-form"]:
        assert f'id="{id_}"' in html
```

- [ ] **Step 2: Run.** Expected: FAIL on `btn-group`.
- [ ] **Step 3: Rewrite `scan.html`:** `row row-cards` with `col-lg-8` scan card and `col-lg-4` side cards ("Items you have", "This session") as Tabler `list-group list-group-flush`. Mode switch: `btn-group w-100` of `input.btn-check` radios (`name="mode"`, values `auto/out/in`, same labels) + `label.btn`. Scan zone: large `ti-nfc` icon (4rem), heading, `#scan-input` as `form-control form-control-lg`. Keep the inline script; change only class strings it writes: result stays `"scan-result show " + data.result`, and list items it appends use `list-group-item`. In `app.css` style `.scan-zone` states (`ready` = primary tint, and the result classes the script sets) with large type (result ≥ 1.5rem) and full-card colour.
- [ ] **Step 4: Rewrite `tag_batch.html`** as a card with a progress header (`progress` bar: done / total) and the existing zone; keep ids and the `ready` class toggling; replace the emoji icon with `<i class="ti ti-nfc">` where the script sets `icon.textContent` (use `icon.className` = `"ti ti-nfc"` / `"ti ti-circle-check text-green"` / `"ti ti-alert-triangle text-red"` instead).
- [ ] **Step 5: Run** the full suite. Expected: PASS (includes `test_tag_programming.py`).
- [ ] **Step 6: Commit** `git commit -m "feat: restyle scan station and batch tag programming"`

### Task 6: Dashboard, asset detail and My items

**Files:**
- Modify: `app/templates/main/dashboard.html`, `app/templates/main/asset_detail.html`, `app/templates/main/my_items.html`
- Test: `tests/test_pages.py`

- [ ] **Step 1: Add failing test**

```python
def test_dashboard_stats(admin_client):
    html = admin_client.get("/dashboard").get_data(as_text=True)
    assert html.count('class="card card-sm') >= 4   # stat tiles
    assert "datagrid" in admin_client.get("/assets/1").get_data(as_text=True)
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement:** `ui.stat` renders `card card-sm` with an avatar icon in `bg-{tone}-lt`. Dashboard: stat row (`row row-deck row-cards`, `col-sm-6 col-lg-3`) using the existing stats and hrefs, then overdue / due soon / recent activity cards in `col-lg-6` columns with `tables.data_table` and `tables.tx_table`. Asset detail: `page_header` (pretitle = asset tag, title = name, status badges, edit / check out / check in / extend / program-tag actions with their existing forms and `data-*` attributes), details as Tabler `datagrid` (`datagrid-item` > `datagrid-title` + `datagrid-content`), history via `tx_table`. My items: holdings table with overdue badges, history via `tx_table`, `empty_state` when nothing is held.
- [ ] **Step 4: Run** the full suite. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: restyle dashboard, asset detail and my items"`

### Task 7: Admin list pages and forms

**Files:**
- Modify: `app/templates/admin/{assets,users,categories,locations,audit,asset_form,user_form,settings,_settings_nav,asset_checkout,asset_import}.html`
- Test: `tests/test_pages.py`

- [ ] **Step 1: Add failing test**

```python
@pytest.mark.parametrize("url", ["/admin/assets", "/admin/users", "/admin/audit"])
def test_list_pages_use_card_table(admin_client, url):
    assert "card-table" in admin_client.get(url).get_data(as_text=True)

def test_settings_tabs(admin_client):
    assert "nav-tabs" in admin_client.get("/admin/settings").get_data(as_text=True)
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Lists:** each page = `page_header` (primary action button, e.g. "New asset" with `plus` icon; Import / Program tags as secondary) + card containing `forms.filter_bar` (search and existing filter selects, same param names) in `card-body`, then `tables.data_table`, then `tables.pager` in `card-footer`. Categories and locations keep their inline add/edit forms, as a card form beside the table (`col-lg-4` / `col-lg-8`).
- [ ] **Step 4: Forms:** card with fields in `row` / `col-md-6` pairs, actions in `card-footer` (`Save` primary, `Cancel` ghost link). Every input keeps its `name`, current value and validation behaviour. Settings: `_settings_nav.html` becomes `card-header` `nav nav-tabs card-header-tabs` with the same links and active rules; the reader-bridge status shows as a coloured status dot (`status-dot status-dot-animated bg-green` when connected).
- [ ] **Step 5: Run** the full suite. Expected: PASS (form-post tests in `test_app.py` prove names are intact).
- [ ] **Step 6: Commit** `git commit -m "feat: restyle admin lists and forms"`

### Task 8: Reports, print styles and cleanup

**Files:**
- Modify: `app/templates/reports/*.html` (8 files), `app/static/css/app.css`
- Delete: `app/templates/_macros.html` (after `grep -rn "_macros" app/templates` returns nothing)
- Test: `tests/test_pages.py`

- [ ] **Step 1: Add failing tests**

```python
def test_reports_index_cards(admin_client):
    html = admin_client.get("/reports/").get_data(as_text=True)
    assert html.count('class="card card-link') >= 8

def test_print_rules():
    css = open("app/static/css/app.css").read()
    assert "@media print" in css and ".navbar-vertical" in css

def test_old_macros_removed():
    import os
    assert not os.path.exists("app/templates/_macros.html")
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Reports index:** grid (`col-md-6 col-lg-4`) of `card card-link` tiles, each with an icon, title and the one-line description from the README table. Each report: `page_header` with `tables.csv_link` in the actions slot, filter card (`forms.filter_bar`, `forms.date_filters`), table card. Overdue days and percentages keep their text; use red text for overdue counts.
- [ ] **Step 4: `app.css`:** remove every rule now covered by Tabler (topbar, cards, buttons, tables, badges, forms, flashes, old modal); keep scan-zone/result styles; add `@media print { .navbar-vertical, .page-header .btn-list, .filter-card, .btn, .alert { display: none !important } .page-wrapper { margin: 0 !important } .card { border: 0; box-shadow: none } }` (match the class names used in Tasks 4–8).
- [ ] **Step 5: Delete `_macros.html`;** run the full suite. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "feat: restyle reports, add print styles, remove old macros"`

### Task 9: Manual verification in the browser

- [ ] **Step 1:** Start `.venv/bin/python run.py` (port 5050) and sign in as an admin.
- [ ] **Step 2:** Screenshot and look at: login, dashboard, assets list, asset form, asset detail, scan (ready, a check-out, an unknown tag error), batch programming, reports index, one report, settings. Each must render fully styled with icons (no squares where icons should be).
- [ ] **Step 3:** Work through Review Focus 1–5: resize to 1024 px and 768 px wide; scan twice with the keyboard (type a UID + Enter) without clicking; open the program-tag modal, Cancel, open it again; print preview a report; create an asset with a 120-character name and notes and view the list and detail.
- [ ] **Step 4:** Check the browser network panel: no requests leave 127.0.0.1, no 404s.
- [ ] **Step 5:** Fix what you find (add a test where the fix is testable), run the full suite, commit `fix: ...` per issue.
