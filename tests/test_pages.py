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
    assert not re.search(r"<(link|script)[^>]+(href|src)=[\"']?(https?:)?//", html)


@pytest.mark.parametrize("path", ["vendor/tabler/tabler.min.css", "vendor/tabler/tabler.min.js",
                                  "vendor/tabler-icons/tabler-icons.min.css",
                                  "vendor/tabler-icons/fonts/tabler-icons.woff2"])
def test_vendored_assets_served(client, path):
    assert client.get(f"/static/{path}").status_code == 200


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


def test_scan_page_structure(alice_client):
    html = alice_client.get("/scan").get_data(as_text=True)
    assert 'id="scan-input"' in html and "autofocus" in html
    assert "btn-group" in html  # mode switch as segmented control
    for id_ in ["scan-zone", "scan-result", "scan-log", "mine", "mode-text", "log-empty", "scan-form"]:
        assert f'id="{id_}"' in html


def test_dashboard_stats(admin_client):
    html = admin_client.get("/dashboard").get_data(as_text=True)
    assert html.count('class="card card-sm') >= 4
    assert "datagrid" in admin_client.get("/assets/1").get_data(as_text=True)

@pytest.mark.parametrize("url", ["/admin/assets", "/admin/users", "/admin/audit"])
def test_list_pages_use_card_table(admin_client, url):
    assert "card-table" in admin_client.get(url).get_data(as_text=True)

def test_settings_tabs(admin_client):
    assert "nav-tabs" in admin_client.get("/admin/settings").get_data(as_text=True)


def test_reports_index_cards(admin_client):
    html = admin_client.get("/reports/").get_data(as_text=True)
    assert html.count('class="card card-link') >= 8


def test_print_rules():
    import pathlib
    css = (pathlib.Path(__file__).resolve().parent.parent / "app/static/css/app.css").read_text()
    assert "@media print" in css and ".navbar-vertical" in css


def test_old_macros_removed():
    import pathlib
    root = pathlib.Path(__file__).resolve().parent.parent
    assert not (root / "app/templates/_macros.html").exists()


def test_scan_zone_icon_on_scan_page(admin_client):
    # Tabler sizes `.icon` to ~20px, which made the large NFC glyph overlap the heading.
    html = admin_client.get("/scan").get_data(as_text=True)
    assert 'class="scan-zone-icon"' in html and '<div class="icon">' not in html


def test_scan_zone_icon_on_login_page(client):
    html = client.get("/login").get_data(as_text=True)
    assert 'class="scan-zone-icon"' in html and '<div class="icon">' not in html


def test_scan_zone_icon_on_tag_batch_page(admin_client):
    html = admin_client.get("/admin/tags/batch?which=all").get_data(as_text=True)
    assert 'id="batch-zone"' in html
    assert 'class="scan-zone-icon"' in html and '<div class="icon">' not in html


@pytest.mark.parametrize("url", ADMIN_PAGES)
def test_post_forms_have_csrf_token(admin_client, url):
    html = admin_client.get(url).get_data(as_text=True)
    for m in re.finditer(r"<form\b[^>]*\bmethod=[\"']post[\"'][^>]*>(.*?)</form>", html, re.I | re.S):
        assert 'name="_csrf_token"' in m.group(1), f"{url}: POST form without CSRF token"
