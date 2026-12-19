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
    assert "table-responsive" in html and "<th>A</th>" in html and "Nothing" in html


def test_stat_card_and_link(app):
    src = '{% import "components/ui.html" as ui %}{{ ui.stat("Assets", 5, "box", href=h) }}'
    plain = render(app, src, h=None)
    assert 'class="card card-sm' in plain and "<a " not in plain and "Assets" in plain
    linked = render(app, src, h="/x")
    assert '<a class="card card-sm' in linked and 'href="/x"' in linked


def test_tx_table_empty(app):
    html = render(app, '{% import "components/tables.html" as t %}{{ t.tx_table([]) }}')
    assert "No activity yet." in html


def test_page_header_title_prints(app):
    # Only the actions are hidden in print; the title must stay visible.
    html = render(app, '{% import "components/ui.html" as ui %}{{ ui.page_header("Report") }}')
    assert '<div class="page-header">' in html


def test_secondary_button_is_plain(app):
    html = render(app, '{% import "components/ui.html" as ui %}{{ ui.button("Import", tone="secondary") }}')
    assert 'class="btn"' in html and "btn-secondary" not in html


def test_checkbox_field_value_and_checked(app):
    src = '{% import "components/forms.html" as forms %}{{ forms.checkbox_field("L", "n", checked=True) }}'
    html = render(app, src)
    assert 'value="1"' in html and " checked" in html
