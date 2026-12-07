"""Phase 6 SCRAFT-1 validation and non-destructive compatibility diagnostics.

The canonical contract is maintained in zageabb/Application-Standard.
Errors block import; warnings are informational and must not rewrite the document.
"""
from __future__ import annotations

from datetime import datetime
from hashlib import sha256
from pathlib import PurePosixPath
import re

CORE_TYPES = frozenset("text button input select checkbox table image container tabs modal".split())
EDITOR_EXTENSIONS = frozenset("x-card x-grid x-flex x-toolbar x-date x-number x-textarea x-kpi x-record-detail x-time x-radio x-toggle x-file-upload x-search x-menu x-breadcrumbs x-tree x-list x-pagination x-schema-map x-timeline x-file-preview x-diagram x-spreadsheet".split())
KNOWN_CATALOGUE = frozenset("""x-card x-grid x-flex x-splitter x-sidebar x-accordion x-number x-date x-time x-radio x-toggle x-file-upload x-search x-textarea x-editable-grid x-tree x-list x-record-detail x-kpi x-chart x-pagination x-menu x-breadcrumbs x-toolbar x-wizard x-schema-map x-timeline x-file-preview x-diagram x-spreadsheet""".split())
ACTION_TYPES = frozenset("navigate back show_modal close_modal toggle_visibility set_mock_field add_mock_row delete_mock_row message toggle_container collapse_container expand_container".split())
PERSISTENCE = frozenset(("seed-reset", "session-persisted", "project-shared"))
MAX_DEPTH = 64
MAX_SEED_ROWS = 1000


class ContractError(ValueError):
    """Invalid or unsafe SCRAFT document."""


def _require(condition, message):
    if not condition:
        raise ContractError(message)


def _ident(value, path):
    _require(isinstance(value, str) and 0 < len(value) <= 200, f"{path} must be a nonempty identifier")
    return value


def _depth(value, limit=MAX_DEPTH):
    stack = [(value, 1)]
    while stack:
        item, depth = stack.pop()
        _require(depth <= limit, "JSON nesting depth limit exceeded")
        if isinstance(item, dict):
            stack.extend((v, depth + 1) for v in item.values())
        elif isinstance(item, list):
            stack.extend((v, depth + 1) for v in item)


def _unique(values, label):
    _require(len(values) == len(set(values)), f"Duplicate {label}")


def _timestamp(value, label):
    _require(isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)", value) is not None, f"Invalid UTC {label}")
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ContractError(f"Invalid UTC {label}") from exc


def _image_mime(path):
    return {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}.get(PurePosixPath(path).suffix.lower())



def validate_tab_ownership(nodes, version, warnings, sid):
    """Validate opt-in stable tab pages without changing legacy indexed tabs."""
    containers = {}
    for node in nodes:
        props = node.get("props")
        if node.get("type") != "tabs" or not isinstance(props, dict) or "pages" not in props:
            continue
        nid = node["id"]
        _require(tuple(map(int, version.split("."))) >= (1, 1, 0),
                 f"Explicit tabs require SCRAFT 1.1.0: {nid}")
        _require("tab_labels" not in props, f"Conflicting tab representations: {nid}")
        pages = props["pages"]
        _require(isinstance(pages, list) and 1 <= len(pages) <= 100
                 and all(isinstance(page, dict) for page in pages), f"Invalid tab pages: {nid}")
        ids = [_ident(page.get("id"), "tab page.id") for page in pages]
        _unique(ids, f"tab page IDs on {nid}")
        for page in pages:
            _require(isinstance(page.get("label"), str) and len(page["label"]) <= 200,
                     f"Invalid tab label: {nid}")
            for flag in ("enabled", "visible"):
                _require(flag not in page or isinstance(page[flag], bool), f"Invalid tab {flag}: {nid}")
            _require("icon" not in page or isinstance(page["icon"], str), f"Invalid tab icon: {nid}")
        available = [page["id"] for page in pages if page.get("enabled", True) and page.get("visible", True)]
        _require(props.get("default_tab") in available, f"Invalid default tab: {nid}")
        for key, allowed in (("position", ("top", "bottom", "left", "right")),
                             ("appearance", ("standard", "underline", "segmented")),
                             ("scroll_mode", ("independent", "inherited"))):
            _require(key not in props or props[key] in allowed, f"Invalid tab {key}: {nid}")
        for key in ("preserve_state", "remember_selection", "lazy_load"):
            _require(key not in props or isinstance(props[key], bool), f"Invalid tab {key}: {nid}")
        containers[nid] = ids
        for option in ("remember_selection", "lazy_load", "preserve_state"):
            if option in props:
                warnings.append(f"Screen {sid}: tab option {option} on {nid} is retained as metadata; custom state policy is not supported.")
    for node in nodes:
        parent = node.get("parent_id")
        if parent in containers:
            _require(node.get("tab_id") in containers[parent], f"Invalid or missing tab ownership: {node['id']}")
            _require("tab_index" not in (node.get("props") or {}), f"Conflicting tab index: {node['id']}")
        else:
            _require("tab_id" not in node, f"Tab ownership requires an explicit tabs parent: {node['id']}")


def validate_contract(manifest: dict, app: dict, assets: dict | None = None, *, verify_assets: bool = False):
    """Return warnings for safe unsupported features; raise for invalid references/security.

    verify_assets=False is used when validating JSON prior to pack creation.
    When importing a ZIP, verify_assets=True enforces declared asset integrity.
    """
    _require(isinstance(manifest, dict) and isinstance(app, dict), "Manifest and application must be objects")
    _depth(manifest)
    _depth(app)
    warnings = []
    _require(manifest.get("format") == "screencraft", "Not a screencraft document")
    version = manifest.get("format_version", "")
    _require(isinstance(version, str) and re.fullmatch(r"1\.\d+\.\d+", version) is not None, "Unsupported .scraft major version")
    if tuple(int(x) for x in version.split("."))[1] > 1:
        warnings.append(f"Version {version} uses a newer v1 minor revision; unknown optional fields are retained.")
    _require(manifest.get("entry") == "application.json", "Invalid manifest entry")
    _ident(manifest.get("document_id"), "document_id")
    _require(type(manifest.get("document_revision")) is int and manifest["document_revision"] > 0, "Invalid document_revision")
    _require(isinstance(manifest.get("name"), str), "Invalid manifest name")
    for key in ("created_at", "updated_at"):
        _timestamp(manifest.get(key), key)
    provenance = manifest.get("source_repository")
    if provenance is not None:
        _require(isinstance(provenance, dict), "Invalid source_repository")
        for key, value in provenance.items():
            if isinstance(value, str):
                _require(not re.search(r"(?i)(?:https?://[^/\s]*@|(?:token|password|secret|key)=)", value),
                         "Credentials or userinfo forbidden in source_repository")
    _ident(app.get("application_id"), "application_id")
    _require(isinstance(app.get("name"), str), "Invalid application name")
    _ident(app.get("start_screen"), "start_screen")
    _ident(app.get("default_theme"), "default_theme")
    screens = app.get("screens")
    _require(isinstance(screens, list) and 1 <= len(screens) <= 100, "Document must have 1–100 screens")
    _require(all(isinstance(s, dict) for s in screens), "Invalid screen object")
    screen_ids = [_ident(s.get("id"), "screen.id") for s in screens]
    _unique(screen_ids, "screen IDs")
    _require(app["start_screen"] in screen_ids, "Missing start screen")
    order = app.get("screen_order")
    _require(isinstance(order, list) and len(order) == len(screen_ids)
             and all(isinstance(i, str) for i in order) and set(order) == set(screen_ids),
             "screen_order must contain every screen exactly once")
    for screen in screens:
        if "shared_navigation_hidden" in screen:
            _require(isinstance(screen["shared_navigation_hidden"], bool),
                     f"Invalid shared_navigation_hidden on {screen['id']}")
    shared = app.get("shared_navigation")
    if shared is not None:
        _require(isinstance(shared, dict), "shared_navigation must be an object")
        for flag in ("enabled", "collapsible", "initial_collapsed", "mobile_collapsed"):
            if flag in shared:
                _require(isinstance(shared[flag], bool), f"Invalid shared navigation {flag}")
        _require(shared.get("position", "left") in ("left", "right", "top"),
                 "Invalid shared navigation position")
        items = shared.get("items", [])
        _require(isinstance(items, list) and len(items) <= 100 and all(isinstance(i, dict) for i in items),
                 "Invalid shared navigation items")
        nav_ids = [_ident(item.get("id"), "shared navigation item.id") for item in items]
        _unique(nav_ids, "shared navigation item IDs")
        nav_map = {item["id"]: item for item in items}
        for item in items:
            _require(isinstance(item.get("label"), str) and len(item["label"]) <= 200,
                     "Invalid shared navigation label")
            target = item.get("target_screen")
            if target:
                _require(target in screen_ids, "Invalid shared navigation screen target")
            hidden = item.get("hidden_on", [])
            _require(isinstance(hidden, list) and all(s in screen_ids for s in hidden),
                     "Invalid shared navigation hidden_on screens")
            parent = item.get("parent_id")
            seen = {item["id"]}
            while parent:
                _require(parent in nav_map and parent not in seen,
                         "Invalid shared navigation nesting")
                seen.add(parent)
                parent = nav_map[parent].get("parent_id")
    themes = app.get("themes", {})
    _require(isinstance(themes, dict), "themes must be an object")
    if app["default_theme"] not in themes:
        warnings.append("Default theme has no matching theme definition.")
    components = app.get("components", [])
    _require(isinstance(components, list), "components must be an array")
    component_ids = [_ident(c.get("id"), "component.id") for c in components if isinstance(c, dict)]
    _require(len(component_ids) == len(components), "Invalid component definition")
    _unique(component_ids, "component IDs")
    datasets = app.get("datasets", [])
    _require(isinstance(datasets, list), "datasets must be an array")
    _require(all(isinstance(d, dict) for d in datasets), "Invalid dataset definition")
    dataset_ids = [_ident(d.get("id"), "dataset.id") for d in datasets]
    _unique(dataset_ids, "dataset IDs")
    for dataset in datasets:
        did = dataset["id"]
        cols = dataset.get("columns", [])
        rows = dataset.get("rows", [])
        _require(isinstance(cols, list) and all(isinstance(c, dict) for c in cols), f"Invalid dataset columns: {did}")
        names = [_ident(c.get("id"), f"dataset {did} column") for c in cols]
        _unique(names, f"columns in dataset {did}")
        _require(isinstance(rows, list) and len(rows) <= MAX_SEED_ROWS and all(isinstance(r, dict) for r in rows),
                 f"Invalid seed rows or >{MAX_SEED_ROWS} records in dataset {did}")
        _require(dataset.get("persistence", "seed-reset") in PERSISTENCE, f"Invalid persistence in dataset {did}")
    assets = assets or {}
    declared = app.get("assets", [])
    _require(isinstance(declared, list), "assets must be an array")
    declared_paths = set()
    asset_ids = []
    for item in declared:
        _require(isinstance(item, dict), "Invalid asset declaration")
        path = item.get("path")
        _require(isinstance(path, str) and path.startswith("assets/")
                 and "/" not in path[len("assets/"):] and ".." not in PurePosixPath(path).parts
                 and _image_mime(path), "Invalid declared asset path")
        declared_paths.add(path)
        if item.get("id") is not None:
            asset_ids.append(_ident(item["id"], "asset.id"))
        if "media_type" in item and item["media_type"]:
            _require(item["media_type"] == _image_mime(path), f"Asset media type mismatch: {path}")
        if verify_assets:
            _require(path in assets, f"Missing packaged asset: {path}")
        if "sha256" in item and item["sha256"]:
            checksum = item["sha256"]
            _require(isinstance(checksum, str) and re.fullmatch("[0-9a-f]{64}", checksum), f"Invalid SHA-256: {path}")
            if verify_assets:
                _require(sha256(assets[path]).hexdigest() == checksum, f"Asset checksum mismatch: {path}")
    _unique(asset_ids, "asset IDs")
    _require(len(declared_paths) == len(declared), "Duplicate declared asset path")
    if verify_assets:
        for path in assets:
            if path not in declared_paths:
                warnings.append(f"Unreferenced packaged asset retained: {path}")
    for screen in screens:
        sid = screen["id"]
        viewport = screen.get("viewport")
        _require(isinstance(viewport, dict) and all(type(viewport.get(d)) is int and viewport[d] > 0 for d in ("width", "height")),
                 f"Invalid viewport in screen {sid}")
        _require(isinstance(screen.get("layout", {}), dict), f"Invalid screen layout: {sid}")
        nodes = screen.get("nodes", [])
        _require(isinstance(nodes, list) and len(nodes) <= 500 and all(isinstance(n, dict) for n in nodes),
                 f"Invalid nodes collection: {sid}")
        ids = [_ident(n.get("id"), f"screen {sid} node") for n in nodes]
        _unique(ids, f"node IDs in {sid}")
        idmap = {n["id"]: n for n in nodes}
        for node in nodes:
            nid = node["id"]
            kind = _ident(node.get("type"), f"node {nid} type")
            if kind not in CORE_TYPES | KNOWN_CATALOGUE:
                warnings.append(f"Screen {sid}: {kind} is preserved as an inactive placeholder (node {nid}).")
            for key in ("props", "layout", "style", "bindings", "accessibility"):
                if key in node:
                    _require(isinstance(node[key], dict), f"Invalid {key} on node {nid}")
            if "responsive" in node:
                _require(isinstance(node["responsive"], list), f"Invalid responsive rules on {nid}")
            parent = node.get("parent_id")
            visited = {nid}
            while parent is not None:
                _require(isinstance(parent, str) and parent in idmap and parent not in visited,
                         f"Invalid node hierarchy on {nid}")
                visited.add(parent)
                parent = idmap[parent].get("parent_id")
            p = node.get("props") or {}
            if kind == "x-spreadsheet":
                # Declarative design metadata only. Never interpret workbook_ref as a URL or executable path.
                _require(p.get("engine", "univer") == "univer", f"Unsupported spreadsheet engine on {nid}")
                _require(p.get("mode", "read-only") in ("read-only", "editable"), f"Invalid spreadsheet mode on {nid}")
                reference = p.get("workbook_ref", "")
                _require(isinstance(reference, str) and len(reference) <= 200, f"Invalid workbook reference on {nid}")
                _require(not any(c in reference for c in "/\\\\:?&#") and not any(ord(c) < 32 for c in reference),
                         f"Workbook reference must be an opaque identifier on {nid}")
                for flag in ("show_formula_bar", "show_sheet_tabs", "show_ribbon", "allow_xlsx_import", "allow_xlsx_export"):
                    _require(flag not in p or isinstance(p[flag], bool), f"Invalid spreadsheet flag {flag} on {nid}")
                ref_dataset = (node.get("bindings") or {}).get("dataset_id")
                if ref_dataset:
                    _require(isinstance(ref_dataset, str), f"Invalid spreadsheet dataset binding on {nid}")
                    if ref_dataset not in dataset_ids:
                        warnings.append(f"Screen {sid}: spreadsheet {nid} refers to a missing sample dataset.")
                warnings.append(f"Screen {sid}: spreadsheet {nid} is a design-only preview; no live Univer provider is attached.")
            if kind == "table" and p.get("dataset_id") and p["dataset_id"] not in dataset_ids:
                warnings.append(f"Screen {sid}: table {nid} refers to missing sample dataset {p['dataset_id']}.")
            if kind in ("x-diagram", "x-schema-map"):
                key = "tables" if kind == "x-schema-map" else "nodes"
                entries = p.get(key, [])
                links = p.get("links", [])
                _require(isinstance(entries, list) and len(entries) <= 100 and
                         all(isinstance(x, dict) for x in entries),
                         f"Invalid diagram node collection on {nid}")
                _require(isinstance(links, list) and len(links) <= 200 and
                         all(isinstance(x, dict) for x in links),
                         f"Invalid diagram links on {nid}")
                ids = [_ident(x.get("id"), f"diagram {nid} node") for x in entries]
                _unique(ids, f"diagram IDs on {nid}")
                for link in links:
                    if link.get("source") not in ids or link.get("target") not in ids:
                        warnings.append(f"Screen {sid}: diagram {nid} references an unknown node.")
            if kind == "x-timeline" and p.get("dataset_id") and p["dataset_id"] not in dataset_ids:
                warnings.append(f"Screen {sid}: timeline {nid} has no matching dataset.")
            if kind == "x-file-preview" and p.get("asset"):
                if p["asset"] not in declared_paths:
                    warnings.append(f"Screen {sid}: file preview {nid} references a missing packaged image.")
            if kind == "x-menu":
                items = p.get("items", [])
                _require(isinstance(items, list) and len(items) <= 100 and all(isinstance(x, dict) for x in items),
                         f"Invalid menu items on {nid}")
                menu_ids = [_ident(x.get("id"), "menu item.id") for x in items]
                _unique(menu_ids, f"menu item IDs on {nid}")
                for item in items:
                    if item.get("target_screen") and item["target_screen"] not in screen_ids:
                        warnings.append(f"Screen {sid}: menu {nid} has a missing navigation target.")
                    if item.get("parent_id") and item["parent_id"] not in menu_ids:
                        warnings.append(f"Screen {sid}: menu {nid} has an invalid nesting parent.")
            if kind == "x-search" and p.get("target_table_id"):
                target = idmap.get(p["target_table_id"])
                if not target or target["type"] not in ("table", "x-editable-grid"):
                    warnings.append(f"Screen {sid}: search {nid} targets missing table/grid.")
            if kind in ("x-radio", "select"):
                options = p.get("options", [])
                _require(isinstance(options, list) and len(options) <= 100,
                         f"Invalid options on {nid}")
            if kind == "x-file-upload" and p.get("accept"):
                accept = p["accept"]
                _require(isinstance(accept, str) and len(accept) <= 300,
                         f"Invalid accept filter on {nid}")
            if kind == "x-record-detail":
                source = p.get("source_table_id")
                if source:
                    linked = idmap.get(source)
                    if not linked or linked.get("type") not in ("table", "x-editable-grid"):
                        warnings.append(f"Screen {sid}: record detail {nid} has missing source table {source}.")
                    elif linked.get("props", {}).get("dataset_id") != p.get("dataset_id"):
                        warnings.append(f"Screen {sid}: record detail {nid} source table uses another dataset.")
                if p.get("dataset_id") and p["dataset_id"] not in dataset_ids:
                    warnings.append(f"Screen {sid}: record detail {nid} uses missing dataset.")
            if kind == "image" and p.get("asset") and p["asset"] not in assets and p["asset"] not in declared_paths:
                warnings.append(f"Screen {sid}: image {nid} refers to missing packaged asset.")
            action = node.get("action") or {}
            _require(isinstance(action, dict), f"Invalid action on {nid}")
            if action:
                kind_action = action.get("type")
                _require(kind_action in ACTION_TYPES, f"Unsupported executable action on {nid}")
                if kind_action == "navigate":
                    _require(action.get("target_screen") in screen_ids, f"Missing navigation target from {nid}")
                if kind_action in ("toggle_container", "collapse_container", "expand_container"):
                    target = action.get("target_node")
                    _require(target in idmap and idmap[target]["type"] in (
                        "container","x-card","x-grid","x-flex","x-toolbar","x-sidebar","x-splitter"
                    ), f"Invalid container action target on {nid}")
                if kind_action in ("show_modal", "close_modal", "toggle_visibility") and action.get("target_node"):
                    _require(action["target_node"] in idmap, f"Missing action target on {nid}")
                if kind_action in ("add_mock_row", "delete_mock_row", "set_mock_field"):
                    _require(action.get("dataset_id") in dataset_ids, f"Missing action dataset on {nid}")
        validate_tab_ownership(nodes, version, warnings, sid)
    return warnings
