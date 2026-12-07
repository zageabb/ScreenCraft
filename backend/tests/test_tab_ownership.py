import copy
import pytest
from screencraft.package import starter_app, make_document, read_document, FormatError


def explicit():
    app = starter_app()
    app["screens"][0]["nodes"] = [
        {"id":"tabs","type":"tabs","parent_id":None,
         "props":{"pages":[{"id":"a","label":"Internal"},{"id":"b","label":"Market"}],"default_tab":"a"}},
        {"id":"estimate","type":"text","parent_id":"tabs","tab_id":"a"},
        {"id":"nested","type":"tabs","parent_id":"tabs","tab_id":"b",
         "props":{"pages":[{"id":"a","label":"Evidence"}],"default_tab":"a"}},
        {"id":"evidence","type":"text","parent_id":"nested","tab_id":"a"},
        {"id":"shared","type":"text","parent_id":None},
    ]
    return app


def test_explicit_roundtrip_and_reorder():
    app = explicit()
    manifest, restored, _ = read_document(make_document(app))
    assert manifest["format_version"] == "1.1.0"
    assert restored == app
    assert restored["screen_order"] == ["home"]
    app["screens"][0]["nodes"][0]["props"]["pages"].reverse()
    new_manifest, restored, _ = read_document(make_document(app, manifest=manifest))
    assert restored == app
    assert new_manifest["document_id"] == manifest["document_id"]
    assert restored["screens"][0]["nodes"][1]["tab_id"] == "a"


def test_legacy_tabs_roundtrip_unchanged():
    app = starter_app()
    app["screens"][0]["nodes"] = [
        {"id":"tabs","type":"tabs","parent_id":None,"props":{"tab_labels":["One","Two"]}},
        {"id":"label","type":"text","parent_id":"tabs","props":{"tab_index":1}},
    ]
    manifest, restored, _ = read_document(make_document(app))
    assert manifest["format_version"] == "1.0.0"
    assert restored == app


@pytest.mark.parametrize("change", [
    lambda n: n[0]["props"]["pages"].append({"id":"a","label":"Duplicate"}),
    lambda n: n[0]["props"].update(default_tab="missing"),
    lambda n: n[0]["props"]["pages"][0].update(enabled=False),
    lambda n: n[0]["props"]["pages"][0].update(visible=False),
    lambda n: n[0]["props"]["pages"][0].update(visible="yes"),
    lambda n: n[0]["props"].update(tab_labels=["Legacy"]),
    lambda n: n[0]["props"].update(pages=[]),
    lambda n: n[1].pop("tab_id"),
    lambda n: n[1].update(tab_id="missing"),
    lambda n: n[1].update(props={"tab_index":0}),
    lambda n: n[3].update(tab_id="b"),
    lambda n: n[4].update(tab_id="a"),
    lambda n: n[0]["props"].update(position="invalid"),
])
def test_invalid_ownership_rejected(change):
    app = explicit()
    change(app["screens"][0]["nodes"])
    with pytest.raises(FormatError):
        make_document(app)


def test_preserve_future_minor_version():
    app = explicit()
    manifest, restored, _ = read_document(make_document(app, manifest={"format_version":"1.5.0"}))
    assert manifest["format_version"] == "1.5.0"
    assert restored == app

def test_supported_minor_has_no_future_version_warning():
    from screencraft.conformance import validate_contract
    for version, expected in [("1.1.0", False), ("1.2.0", True)]:
        manifest, app, assets = read_document(make_document(explicit(), manifest={"format_version": version}))
        warnings = validate_contract(manifest, app, assets, verify_assets=True)
        assert any("newer v1 minor" in warning for warning in warnings) is expected
