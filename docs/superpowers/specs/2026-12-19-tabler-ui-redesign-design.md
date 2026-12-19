# UI redesign with Tabler: design

Date: 2026-12-19
Status: draft, awaiting approval

## Intent

Make the asset tracker look like a polished, professional product instead of a
hand-styled internal tool, and replace copy-pasted markup with reusable
components so every page looks consistent and new pages are quick to build.

## Goals

- Every page (26 templates) restyled on one consistent design system.
- A reusable component layer: Jinja macros for the building blocks pages are
  made of, so page templates describe *what* is on the page, not the markup.
- The scan station stays fast and readable at a glance on a shared laptop,
  arm's length away: large status feedback, clear colour for success/failure.
- Keep every current feature and behaviour; this is a visual and structural
  change only.

## Non-goals

- No new features, routes, or data changes.
- No JavaScript framework (React, htmx, etc.); pages stay server-rendered.
- No dark mode in this pass (Tabler supports it later via `data-bs-theme`).

## Anti-goals (would count as failure even if it looks good)

- Anything that needs internet at runtime (CDN links, web fonts from Google).
- Anything that adds a build step for users or for editing templates.
- Breaking the scan, badge-login, or tag-programming flows, including the
  class names `scanner.js` relies on (`modal show`, `ok`, `err`, `flash-msg`,
  `flash`) unless the JS is updated with them.
- Breaking the print view of reports.

## Constraints

- Offline, no build step: README promise.
- Flask + Jinja2 templates; existing tests (`tests/`) assert on page text, not
  markup, and must keep passing.
- Must work in current Chrome, Edge, Safari, Firefox on Windows and macOS.

## Approaches considered

1. **Tabler, vendored (chosen).** MIT-licensed admin-dashboard theme on
   Bootstrap 5, shipped as prebuilt CSS/JS. Copied into `app/static/vendor/`,
   works offline with no build. Has stat cards, tables, forms, badges, modals,
   alerts and nav layouts ready-made, plus Tabler Icons. Trade-off: verbose
   Bootstrap markup (hidden behind macros) and ~500 KB CSS (irrelevant locally).
2. **Tailwind + daisyUI via the standalone CLI, output committed.** Most
   design freedom, small CSS. Rejected: every template edit needs a rebuild or
   styles silently go missing, and more of the look must be designed by hand.
3. **Custom design system in plain CSS.** Full control, no dependencies.
   Rejected: most work to reach a professional result.

The user picked Tabler.

## Design

### Assets

- `app/static/vendor/tabler/` : `tabler.min.css`, `tabler.min.js` from
  `@tabler/core` 1.8.4 (pinned), plus its LICENSE.
- `app/static/vendor/tabler-icons/` : `tabler-icons.min.css` and the woff2
  font from `@tabler/icons-webfont` 3.60.0 (pinned), plus LICENSE. Icons are
  used as `<i class="ti ti-<name>"></i>`.
- System font stack (Tabler default); no remote fonts.
- `app/static/css/app.css` shrinks to app-specific overrides only (scan zone,
  print rules, small tweaks), loaded after Tabler.
- A short note in the README on where the vendored files came from and how to
  update them (download the npm tarball, copy `dist/` files).

### Layout (`base.html`)

- **Admins:** Tabler vertical **sidebar** layout (dark sidebar, light content):
  brand/org name at top; nav items with icons: Scan, My items, Dashboard,
  Assets, Users, Reports, Settings. User menu (name, admin badge, change
  password, sign out) at the bottom of the sidebar / top-right dropdown.
  Collapses to a hamburger on narrow screens.
- **Regular users:** same shell with only Scan and My items, so the scan station
  is uncluttered.
- **Signed-out pages** (login, first-run setup): Tabler centered "page-single"
  card layout with the org name.
- Page header block: title, optional subtitle/breadcrumb, actions area on the
  right (buttons), via a `page_header()` macro.
- Flash messages become Tabler dismissible alerts with icons.
- The tag-programming dialog becomes a Tabler modal with the same element ids
  / `data-*` hooks `scanner.js` uses. Bootstrap's `.modal` is `display:none`
  and is not shown by adding `show` alone, so `scanner.js` switches to
  `bootstrap.Modal` (from `tabler.min.js`) to open/close it, keeping its
  `ok`/`err` state classes (builder's call).
- The scan page's inline script toggles state classes on `#scan-zone`
  (`ready`, success/error); those stay as app-specific classes styled in
  `app.css`.

### Component macros (`app/templates/components/`)

Split by area, imported where needed; existing `_macros.html` helpers are
moved here (and `_macros.html` removed once nothing imports it).

| Macro | Purpose |
|---|---|
| `page_header(title, subtitle=None)` + `caller()` for actions | Page title row |
| `card(title=None, actions=None)` + `caller()` | Card with optional header |
| `stat(label, value, icon, tone, href)` | Dashboard KPI tile |
| `badge(text, tone)`, `status_badge(asset)`, `action_badge(tx)` | Consistent status colours |
| `button(label, icon, tone, href=None, type='button', size)` | Buttons and button-links |
| `field(label, name, value, type, help, required, ...)`, `select_field`, `textarea_field`, `checkbox_field` | Form controls with label, help text and error state |
| `data_table(columns)` + `caller()` | Responsive table wrapper with header row and empty state |
| `empty_state(title, text, icon, action)` | "Nothing here yet" panels |
| `filter_bar()` + `caller()` | Search/filter row above lists |
| `pager(pagination, endpoint)`, `csv_link(endpoint)`, `date_filters(start, end)`, `tx_table(...)` | Existing helpers, restyled |
| `csrf()` | Unchanged |

Status colours (one mapping, used everywhere): available = green,
checked out = blue, overdue = red, maintenance = yellow, lost = red outline,
retired = grey; check-out = blue, check-in = green.

### Page groups

- **Dashboard:** row of `stat` tiles with icons, then cards for overdue, due
  soon, recent activity in a two-column grid.
- **List pages** (assets, users, categories, locations, audit): `page_header`
  with primary action, `filter_bar`, `data_table`, `pager`, `empty_state`.
- **Forms** (asset, user, settings, checkout, import, change password): card
  with grouped fields in a responsive two-column grid, primary/secondary
  buttons in the card footer. Settings keeps its sub-navigation as Tabler tabs.
- **Detail pages** (asset detail): header with status badge and actions,
  key/value "datagrid" card, history via `tx_table`.
- **Reports:** index as a grid of cards (icon, title, one-line description);
  each report uses `page_header` with CSV/Print actions, filter bar, table.
  Print stylesheet hides sidebar, buttons and filters.
- **Scan station:** large central scan card with a big icon and state colour
  (ready / success / error) that fills the card, mode switch as a Tabler
  segmented control, result message in large type; right column with "Items
  you have" and "This session" lists. Element ids used by the inline script
  stay the same.
- **Tag batch programming:** same flow, restyled as a stepper/progress card.
- **Login / setup:** centered card; badge login and password login as two
  clearly separated sections (or tabs).

### Testing

- Existing pytest suite must pass (add `pytest` to a dev requirements file
  if missing).
- Smoke test: every route renders (200) for admin and regular user.
- Manual check in a browser: screenshots of login, dashboard, assets list,
  asset form, asset detail, scan (ready, success, error), a report, print
  preview, and the programming modal.

## Left to the builder

- Exact icon choice per nav item and stat tile.
- Exact spacing, column widths and which fields pair up in two-column forms.
- Whether the user menu lives in the sidebar footer or a top-right dropdown.
- Order of migration (suggested: vendor assets + base layout + components,
  then scan, dashboard, lists, forms, reports, auth).
