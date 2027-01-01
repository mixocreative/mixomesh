# tests/ — the map

313 files in one flat folder, so this is the map. The folder is flat **on purpose**: a test's
subject is in its filename, and the two kinds of test here are told apart by the filename too, not
by a directory. Read this before adding a file, because which kind you are writing decides how it
is named and which npm script will ever run it.

## Two kinds, and the naming tells you which

| Pattern | Kind | Runner | What it may assume |
|---|---|---|---|
| `<subject>.test.mjs` / `.test.ts` | **unit / node test** (258 files) | `npm test` → vitest + `node --test` | no browser, no GPU, no real engine unless it loads the vendored wasm itself |
| `browser-<subject>-smoke.mjs` and friends (34 files) | **browser walk** | its own `npm run test:<name>`, all of them in `npm run test:all` | a real Chrome over CDP, a real Babylon scene, real workers |
| everything else (21 files) | **harness**, not a test | imported by the two above | — |

A browser walk that is not named in `package.json` is a file nothing runs. Check the script list
before you believe a walk is covering something.

## The harness — read these before writing a walk

| File | Job |
|---|---|
| `cdp-harness.mjs` | the Chrome DevTools Protocol driver every `browser-*` walk is built on |
| `support-browser-kit.mjs` | the shared setup for support-generation walks (scene, object, armed tool) |
| `load-harness.mjs` · `env.mjs` · `hooks.mjs` · `register-hooks.mjs` | module loading, environment shims and the hook registration a node test needs before it imports `src/core/*` |
| `idb-stub.mjs` · `opfs-stub.mjs` · `jszip-stub.mjs` · `xml-dom.mjs` · `local-fetch.mjs` | stubs for browser APIs a node test cannot have. **A stub with no real behaviour is how a probe reports OK without measuring** — a stubbed `Matrix.Scaling` once had no `.m`, so every bake recorded ×1 and the check passed vacuously. Read what a stub actually returns before trusting a green test built on it |
| `failures-reporter.mjs` | collects failures so a long run names every one, not just the first |
| `scan-probe.mjs` · `webcodecs-probe.mjs` | capability probes: what this machine's Chrome can actually do |
| `listbridge-live-tunnel.mjs` · `listbridge-rehearsal.mjs` | the marketplace-publish bridge, driven against a tunnel and against a rehearsal |
| `consumers.mjs` · `consumers.py` | the external-consumer check: a published file read back by something that is not us |
| `fixtures/` | the meshes and projects the tests load (29 files, a data store — no map needed) |

## Where the subjects cluster

Grouped by what a failure here tells you. Counts are test files, not assertions.

| Cluster | Files named | What it guards |
|---|---|---|
| **print / export** | `export*`, `stl*`, `threemf*`, `print*`, `publish*`, `uv-transform*`, `zip-text` | the bytes that leave the app. The biggest cluster, and the one where a regression is unrecoverable: the user already sent the file to a printer |
| **persistence** | `persistence*`, `storage-adapter`, `project*`, `unload`, `viewer-projects` | a project saved and reopened is the same project |
| **import** | `import*`, `geometry*`, `mesh*`, `triangle*`, `weld`, `validator*`, `validation` | a file read in becomes a mesh with the transform the file meant |
| **supports** | `supports*`, `support-*` | the ported support generation (`src/supports/`), including the committed engine baseline |
| **scene + history** | `history`, `undo-trim`, `hierarchy*`, `selection*`, `transform*`, `split-join`, `boolean*` | the scene graph and that every command undoes exactly once |
| **listbridge** | `listbridge*` | marketplace publishing (6 files — it talks to someone else's service, so it is tested hardest) |
| **shell + i18n** | `i18n*`, `workspace*`, `viewer`, `touch`, `properties*`, `render*` | the UI vocabulary and the responsive shell |

## Fixtures — `tests/fixtures/` (29 tracked files, data)

Meshes and projects the tests load. Naming: `make-<name>.mjs` is a generator, and the file it writes sits beside it (`make-open-tetra.mjs` writes `open-tetra.glb`). Regenerate with `npm run fixtures` (open-tetra and textured-quad; `tests/hygiene.test.mjs` fails if a committed `.glb` drifts from its generator). The other generators run by hand with `node tests/fixtures/make-<name>.mjs`.

Not self-describing: `engine-baseline.json` is the committed output of the support engine, compared by `src/supports/engineBaseline.test.ts` and re-taken only with `UPDATE_BASELINE=1` after reading the diff. `support-golden-cube-overhang.json` is the golden result for `support-cube-overhang.glb`. `cults3d-introspection-sample.json` is a captured Cults3D API response. `cat-model-3mat.obj/.mtl` is a three-colour OBJ used by `consumers.mjs`. `obj-uv-sample.py` is an independent consumer: it reads an exported OBJ with trimesh (used by `browser-uv-transform-c04.mjs`). `units-*.3mf` come from `make-3mf-units.mjs`; the slicer-project 3MFs (`prusa-*`, `bambu-*`) are made from `make-slicer-helper-volumes.mjs` (the Prusa ones are re-saved by PrusaSlicer, see its header). `support-cubes.mjs` builds the support-spike cubes in code; `make-draco-torus.mjs`, `make-midtone-cube.mjs` and `make-quadrant-quad.mjs` write the `.glb` of the same name.

`tests/fixtures/real-scans/` is git-ignored: drop your own scans there for `npm run probe:scans`. No scans are committed.

## File index

Every file in this folder, grouped by the first word of its name. The cluster table above says what each cluster guards.

- **api** (11): `api-bridge.test.mjs`, `api-cancel-f08.test.mjs`, `api-dispatcher.test.mjs`, `api-events-f05.test.mjs`, `api-flag-b01.test.mjs`, `api-import-abort-f08.test.mjs`, `api-open-dirty-f04.test.mjs`, `api-project-saved-a05.test.mjs`, `api-request-id-f08.test.mjs`, `api-schema.test.mjs`, `api-server.test.mjs`
- **asset** (3): `asset-index.test.mjs`, `asset-resolve.test.mjs`, `asset-resolver-unit.test.mjs`
- **autosave** (6): `autosave-discard-w04.test.mjs`, `autosave-liveness-b02.test.mjs`, `autosave-recover-keeps-snapshot-mx02.test.mjs`, `autosave-salvage-offer-mx02.test.mjs`, `autosave-unreadable-b03.test.mjs`, `autosave-vs-save-a07.test.mjs`
- **boolean** (4): `boolean-core.test.mjs`, `boolean-guard.test.mjs`, `boolean-service.test.mjs`, `boolean-worker-caps.test.mjs`
- **browser** (35): `browser-3mf-orientation-c01.mjs`, `browser-base-color-l2f.mjs`, `browser-boolean-smoke.mjs`, `browser-boot-gate.mjs`, `browser-capture-no-offscreen-l2f.mjs`, `browser-draco-offline.mjs`, `browser-error-modal-l2f.mjs`, `browser-error-toast-l2f.mjs`, `browser-export-smoke.mjs`, `browser-gizmo-smoke.mjs`, `browser-group-repair-smoke.mjs`, `browser-opfs-tier-l2f.mjs`, `browser-outliner-hover-w08.mjs`, `browser-outliner-name-l2f.mjs`, `browser-publish-smoke.mjs`, `browser-pwa-smoke.mjs`, `browser-refinement-smoke.mjs`, `browser-repair-smoke.mjs`, `browser-settings-toggle-d01.mjs`, `browser-smoke.mjs`, `browser-support-engine-smoke.mjs`, `browser-support-layers-smoke.mjs`, `browser-support-live-smoke.mjs`, `browser-support-mode-smoke.mjs`, `browser-support-worker-shapes-smoke.mjs`, `browser-supports-export-smoke.mjs`, `browser-supports-features.mjs`, `browser-supports-lift0-smoke.mjs`, `browser-supports-persist-smoke.mjs`, `browser-supports-walk.mjs`, `browser-texture-reopen-l2.mjs`, `browser-ui-style-smoke.mjs`, `browser-uv-transform-c04.mjs`, `browser-video-check.mjs`, `browser-webgpu-check.mjs`
- **electron** (5): `electron-api-smoke.mjs`, `electron-api-throttle.test.mjs`, `electron-heap-flags.test.mjs`, `electron-security.test.mjs`, `electron-smoke.mjs`
- **export** (15): `export-bytes.test.mjs`, `export-context.test.mjs`, `export-gate-counts-l2f.test.mjs`, `export-gate-supports-mx04.test.mjs`, `export-gate.test.mjs`, `export-kit.mjs`, `export-known-defects-p44.test.mjs`, `export-pipe-formats.test.mjs`, `export-pipe-gating.test.mjs`, `export-pipe-misc.test.mjs`, `export-pipe-naming.test.mjs`, `export-pipe-repair.test.mjs`, `export-planner.test.mjs`, `export-tab-refinement.test.mjs`, `export-welded-seams-l2.test.mjs`
- **geometry** (4): `geometry-codec.test.mjs`, `geometry-engine.test.mjs`, `geometry-revisions.test.mjs`, `geometry-store.test.mjs`
- **history** (3): `history-pivot.test.mjs`, `history-release.test.mjs`, `history-retained-throws-thermo8.test.mjs`
- **i18n** (5): `i18n-check-b11.test.mjs`, `i18n-detect.test.mjs`, `i18n-no-dead-keys-d11.test.mjs`, `i18n-plural.test.mjs`, `i18n.test.mjs`
- **import** (8): `import-error-codes-thermo4.test.mjs`, `import-failure.test.mjs`, `import-flow.test.mjs`, `import-hint-desktop-app-l2f.test.mjs`, `import-hint-desktop-b17.test.mjs`, `import-metadata.test.mjs`, `import-normalizer.test.mjs`, `import-parity-r4.test.mjs`
- **launch** (4): `launch-args.test.mjs`, `launch-queue-full-f13.test.mjs`, `launch-queue.test.mjs`, `launch-requests.test.mjs`
- **listbridge** (16): `listbridge-change-account-f09.test.mjs`, `listbridge-cloudflared-download.test.mjs`, `listbridge-core.test.mjs`, `listbridge-create-idempotent-f01.test.mjs`, `listbridge-credentials-f03.test.mjs`, `listbridge-cults3d-runner.test.mjs`, `listbridge-cults3d-schema.test.mjs`, `listbridge-cults3d.test.mjs`, `listbridge-fake-platform.test.mjs`, `listbridge-live-tunnel.mjs`, `listbridge-rehearsal.mjs`, `listbridge-reload-b04.test.mjs`, `listbridge-runner.test.mjs`, `listbridge-s3.test.mjs`, `listbridge-tunnel.test.mjs`, `listbridge-upload.test.mjs`
- **load** (7): `load-dropped-supports-mx03.test.mjs`, `load-group-cycle-d04.test.mjs`, `load-group-repair-fail-b12.test.mjs`, `load-harness.mjs`, `load-imported-texture-a09.test.mjs`, `load-null-entry-c07.test.mjs`, `load-validates-w06.test.mjs`
- **mesh** (4): `mesh-import-worker.test.mjs`, `mesh-repair.test.mjs`, `mesh-stats-project-w03.test.mjs`, `mesh-stats.test.mjs`
- **mixo** (5): `mixo-primitive-glb.test.mjs`, `mixo-real-split.test.mjs`, `mixo-refinement-topology.test.mjs`, `mixo-refinement-worker.test.mjs`, `mixo-registration.test.mjs`
- **obj** (7): `obj-clamp-hint-r4.test.mjs`, `obj-import-resources.test.mjs`, `obj-material-names-c03.test.mjs`, `obj-mtllib-c02.test.mjs`, `obj-multimat-group-a10.test.mjs`, `obj-part-collision-c08.test.mjs`, `obj-solid-png-b06.test.mjs`
- **opfs** (4): `opfs-storage-adapter.test.mjs`, `opfs-stub.mjs`, `opfs-verified-write-l2f.test.mjs`, `opfs-write-swap-b05.test.mjs`
- **persistence** (5): `persistence-abort.test.mjs`, `persistence-load-guards.test.mjs`, `persistence-open.test.mjs`, `persistence-saveas.test.mjs`, `persistence.test.mjs`
- **preparse** (3): `preparse-estimate-thermo5.test.mjs`, `preparse-exact-count-w11.test.mjs`, `preparse-refusal.test.mjs`
- **print** (4): `print-cost.test.mjs`, `print-packaging.test.mjs`, `print-readiness.test.mjs`, `print-space.test.mjs`
- **progress** (4): `progress-format-r4.test.mjs`, `progress-locale-b11.test.mjs`, `progress-model-r4.test.mjs`, `progress-overlay.test.mjs`
- **properties** (3): `properties-copy-transform.test.mjs`, `properties-panel.test.mjs`, `properties-ratio.test.mjs`
- **publish** (5): `publish-client.test.mjs`, `publish-obj-zip-d03.test.mjs`, `publish-tab-unknown-f01.test.mjs`, `publish-tab.test.mjs`, `publish-update-files-d02.test.mjs`
- **save** (6): `save-dirty-race-a01.test.mjs`, `save-during-load-a08.test.mjs`, `save-heavy-document-w00.test.mjs`, `save-target-a08.test.mjs`, `save-texture-capture-a09.test.mjs`, `save-torn-document-a02.test.mjs`
- **settings** (3): `settings-damaged-b13.test.mjs`, `settings-scope-a11.test.mjs`, `settings-store.test.mjs`
- **stl** (3): `stl-encoder.test.mjs`, `stl-name-w13.test.mjs`, `stl-parse.test.mjs`
- **texture** (6): `texture-cap.test.mjs`, `texture-identity.test.mjs`, `texture-image-identity.test.mjs`, `texture-readback.test.mjs`, `texture-reopen-l2.test.mjs`, `texture-source.test.mjs`
- **threemf** (10): `threemf-bambu.test.mjs`, `threemf-components.test.mjs`, `threemf-geometry-r4.test.mjs`, `threemf-helper-volumes-c05.test.mjs`, `threemf-loader-materials.test.mjs`, `threemf-materials-ext.test.mjs`, `threemf-texture-unreadable-b14.test.mjs`, `threemf-tilestyle-r4.test.mjs`, `threemf-units-c06.test.mjs`, `threemf-xml.test.mjs`
- **transform** (3): `transform-commands.test.mjs`, `transform-limits-w07.test.mjs`, `transform-sheet.test.mjs`
- **triangle** (3): `triangle-budget.test.mjs`, `triangle-bvh.test.mjs`, `triangle-estimate.test.mjs`
- **other** (110): `adapter-routing.test.mjs`, `align-math.test.mjs`, `bed-fit.test.mjs`, `bed-placement.test.mjs`, `box-select.test.mjs`, `build-installer-e04.test.mjs`, `busy-signal-a04.test.mjs`, `capabilities-webkit-e03.test.mjs`, `capabilities.test.mjs`, `cdp-harness.mjs`, `clean-build.test.mjs`, `color-space.test.mjs`, `consumers.mjs`, `consumers.py`, `cults-introspect.test.mjs`, `diagnose-weld-mx01.test.mjs`, `dirty-single-truth-w14.test.mjs`, `dirty-tracking.test.mjs`, `display-names.test.mjs`, `drop-cancel-summary-b09.test.mjs`, `env.mjs`, `events-no-dead-d09.test.mjs`, `external-lane-f06.test.mjs`, `face-normal-pick.test.mjs`, `failures-reporter.mjs`, `flat-shading-round2.test.mjs`, `flat-shading.test.mjs`, `harness-integrity-e01.test.mjs`, `heavy-mesh-fixtures.test.mjs`, `heavy-pick.test.mjs`, `hierarchy-integrity.test.mjs`, `hierarchy.test.mjs`, `hooks.mjs`, `hygiene.test.mjs`, `idb-stub.mjs`, `job-activity.test.mjs`, `job-runner.test.mjs`, `jszip-stub.mjs`, `kv-damage-b13.test.mjs`, `kv-store.test.mjs`, `library-import.test.mjs`, `listing-shot.test.mjs`, `listings.test.mjs`, `local-fetch.mjs`, `logical-objects.test.mjs`, `modal-queue.test.mjs`, `no-orphan-exports-mx09.test.mjs`, `one-triangle-count-w02.test.mjs`, `opaque-file-registry.test.mjs`, `overlay-callers-b08.test.mjs`, `overlay-owner-b08.test.mjs`, `parent-commands.test.mjs`, `per-object-ratio.test.mjs`, `pivot-noop-commit-l2f.test.mjs`, `pivot-session.test.mjs`, `portable-project.test.mjs`, `printer-commands.test.mjs`, `printer-profile.test.mjs`, `printers-schema-d06.test.mjs`, `project-validator.test.mjs`, `pwa.test.mjs`, `refinement-commands.test.mjs`, `register-hooks.mjs`, `relink-asset.test.mjs`, `render-output.test.mjs`, `render-safe.test.mjs`, `repair-undo-w12.test.mjs`, `safety-commands.test.mjs`, `scale-relabel-reopen-w01.test.mjs`, `scale.test.mjs`, `scan-probe.mjs`, `selection-groups.test.mjs`, `selection-scope.test.mjs`, `serve-task.test.mjs`, `shader-identity.test.mjs`, `shader-live-update.test.mjs`, `slice-connector-service.test.mjs`, `snap-units.test.mjs`, `split-join.test.mjs`, `split-on-import.test.mjs`, `state-shape.test.mjs`, `stats-hud.test.mjs`, `status-guard.test.mjs`, `storage-adapter.test.mjs`, `storage-unavailable-i18n-d11.test.mjs`, `strict-export-clean-d13.test.mjs`, `style-new-scope.test.mjs`, `support-browser-kit.mjs`, `supports-export.test.mjs`, `supports-nothing-built.test.mjs`, `third-party-notices.test.mjs`, `touch-gestures.test.mjs`, `undo-trim-a06.test.mjs`, `unload-guard.test.mjs`, `uv-transform-export-c04.test.mjs`, `validation-cache.test.mjs`, `validator-group.test.mjs`, `validator.test.mjs`, `vendor-release.test.mjs`, `viewer-model.test.mjs`, `viewer-projects-b15.test.mjs`, `webcodecs-probe.mjs`, `weld.test.mjs`, `worker-import.test.mjs`, `worker-task.test.mjs`, `workspace-after-open-w05.test.mjs`, `workspace.test.mjs`, `world-size-l2f.test.mjs`, `xml-dom.mjs`, `zip-text-stream.test.mjs`

To list the names again: `git ls-files tests | grep -v /fixtures/ | sort`.


## Two things worth knowing before you trust a green run

**`npm run test:all` is sequential and browser-heavy.** A failure that passes when the suite is run
alone is usually contention, not a defect — but check it alone before concluding that. On
2026-11-13 a step that looked exactly like contention turned out to be clicking 27 px off target.

**Never pipe a run through `tail` or `head`.** The exit code becomes the pipe's, and the failing
check's name is the one line you needed. A 35-minute run was repeated for exactly this.

## Size debt in this folder

`browser-smoke.mjs` (2,839 lines) and `export.test.mjs` (1,982) are both over the cut limit. Their
next cut is written down in `../docs/size-debt.md`; neither is split yet, and the reason is there.
