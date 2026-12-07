# Standard adoption
- Source: zageabb/Application-Standard
- Baseline: Application Design & Development Standard v1.0 proposed (2026-10-21)
- Adoption date: 2026-11-12
- Profile: P6 specialist design tool, with P3 web-editor characteristics
- Approved variance for planning: local-first Flask/JavaScript rather than P1 React/MUI/FastAPI
- Excludes private/corporate references, confidential assets and screenshot-derived unapproved tokens
- Reassess when runtime/dependencies selected and when standard changes
- Runtime compliance: NOT YET VALIDATED


## Pending standard adoption: x-spreadsheet extension (2026-11-15)

- Branch `feature/x-spreadsheet-object` syncs the canonical ScreenCraft object catalogue **v1.1.0** from `Application-Standard` with `x-spreadsheet`.
- .scraft **container format remains v1**; the new object is an optional extension rather than a new core required field.
- This is not evidence of a live embedded Univer engine. Production adoption requires editor/export tests and PR review.
- Re-review catalogue hash and central version at merge to detect drift.

## Explicit tab ownership adoption (2026-12-07)
- Canonical Application-Standard PR #7 merged at `c3c0a8d78a26d9d31c57a166257813a89bc6afdc`.
- Pinned catalogue 1.2.0, source blob `0a4db5578219e23bae50b46673917899340d1b68`, 40 object definitions.
- Explicit tab archives use SCRAFT 1.1.0; legacy indexed tabs remain supported.
- Unsupported custom state policies remain metadata with warnings. Adoption is not a production deployment.
