# AI handover — screen versus tab page

Proposed SCRAFT 1.1 contract; canonical source is zageabb/Application-Standard PR #7. A .scraft archive is a declarative design, not a production application or executable data source.

## Interpretation rules
- Enumerate application screens using `screens` and `screen_order`; only these IDs are screen navigation targets.
- A `tabs` node with `props.pages` defines ordered local content pages. Each descriptor has a stable ID, label and optional visible/enabled/icon metadata. These page IDs are scoped to the container, not globally unique or routes.
- A direct child of an explicit tabs node has `parent_id` equal to the container ID and `tab_id` equal to one of its page IDs. Recursively traverse normal parent relationships for descendants. Nested tab containers own their own pages. Never infer ownership from labels, coordinates or order. Do not create a screen for a tab.
- Render sibling objects, including headers, history, activity panels and commercial summaries, outside the local page switch. Preserve their state and the screen navigation history.
- Select the valid default page; skip hidden/disabled pages for runtime navigation. Preserve input values and mock dataset state during switches. Additional state policies, conditional business logic, API bindings and permissions are descriptive requirements, not implemented production behaviour. Do not silently invent or enable them.
- Legacy `tab_labels` / numeric `props.tab_index` retain their existing semantics. Do not silently rewrite older documents; offer explicit conversion and verify resulting ownership.
- Modals, drawers, accordions, wizards, splitters and shared/conditional containers are also local composition unless explicit screen navigation is authored. Unsupported types or behaviours must be reported; they are not evidence of working implementations.
- Keep actions, mock datasets, external integrations and real business authorization separate. Report missing contracts as proposed requirements and preserve unrecognized safe metadata. Never execute embedded code or treat a mock dataset or a visibility flag as a production permission.

## Example (synthetic)

```json
{"id":"results","type":"tabs","parent_id":null,"props":{"pages":[{"id":"internal","label":"Internal"},{"id":"market","label":"Market"}],"default_tab":"internal"}}
```

```json
{"id":"estimate","type":"text","parent_id":"results","tab_id":"internal","props":{"text":"Estimate"}}
```

Both objects belong to the same screen. The result must have one screen route, one tab container and two local selectable pages; the estimate is visible only in Internal. A shared sibling remains visible during every tab switch. Reordering pages must not change node ownership. Duplicating a page requires fresh node IDs and remapping internal references. Validate imported references and report unsupported options before handing a design to a developer.

## Acceptance
Use the actual archive and screen hierarchy, not screenshots alone, to produce the route map and component tree. Compare editor Preview and offline HTML behaviour with the authored document. The real-world Should Cost Intelligence conversion remains a separate acceptance task; the example above is synthetic and contains no private application source or business data.
