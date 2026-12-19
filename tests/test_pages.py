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
