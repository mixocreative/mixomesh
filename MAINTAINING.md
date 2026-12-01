# Maintaining MIXOMESH

For a human with no AI tools. Start with [README.md](README.md). This file is what to run before you push, what is known to be rough, and the rules the code follows.

## Run the gate

CI (`.github/workflows/deploy.yml`) runs steps 1 to 5 on every push to `main` or `master`. Run all of them before pushing, in this order. Times are from a Windows 11 machine with Node 22.15.1.

| # | Command | Time | Checked while writing this |
|---|---|---|---|
| 1 | `npm run lint` | 10 s | ran, passed |
| 2 | `npm run typecheck` | 10 s | ran, passed |
| 3 | `npm test` | about 1 min | ran, passed (269 vitest tests plus the node tests) |
| 4 | `npm run i18n:check` | 1 s | ran, passed (1006 keys) |
| 5 | `npm run build` | not timed | not run here: it wipes `dist/`, which another session may be using |
| 6 | `node scripts/vendor-geometry.mjs --check` | 1 s | ran, passed. Needed only when `vendor/` or `public/vendor/mixo-geocore` changed |

When the change touches the viewport, import or export, also run the browser walks. Not run while writing this: they launch Chrome or Edge and a Vite server.

- `npm run test:boot-gate`, `test:browser`, `test:export`, `test:repair`, `test:group`; or everything with `npm run test:all` (sequential and long; see `tests/README.md`).
- `npm run test:consumers` re-reads exported files with PrusaSlicer, trimesh and pymeshlab. It needs `pip install trimesh pymeshlab pillow`. `SKIP_CONSUMERS=1` prints UNVERIFIED instead of failing.
- A release installer: `build-installer.cmd` runs `npm test`, the real-artefact gates, the build and electron-builder (see the README).

`npm test` writes every failing test to `.tmp/last-test-failures.txt`. Do not pipe a test run through `head` or `tail`: the exit code becomes the pipe's, and the failing name is the line you needed.

A change to the geometry engine (mixo-geocore) must also be checked on real scans (`npm run probe:scans`, scans in the git-ignored `tests/fixtures/real-scans/`). A run without scans is "not done", not "passed": an engine change once rejected valid customer scans that synthetic shapes could not show.

## The vendored engine

`vendor/mixo-geocore/` and `public/vendor/mixo-geocore/` are **generated**. `npm run vendor:geometry` copies them from the mixo-geocore repo (default `S:\ai\mixo-geocore`; `--release v<N>` downloads a release instead). `node scripts/vendor-geometry.mjs --check` verifies the hashes in `SOURCE.json` and the engine version. Never edit them here: fix the bug in mixo-geocore and re-vendor. The runtime refuses an engine whose version differs from the one in `vendor/mixo-geocore/host/geometryVersion.js`. The source maps are in the mixo-geocore repo. There is no `vendor:check` npm script; use the `--check` command.

## Rules the code follows

These are also in `AGENTS.md`, which is written for AI tools. They are the working rules for anyone.

1. All state changes go through `StateManager.dispatch()`. UI code never mutates scene objects directly.
2. Every reversible action is a Command pushed to `HistoryManager`.
3. Modules talk through the typed events in `src/core/events.js`. No raw event-name strings.
4. Use Babylon.js built-ins before writing custom geometry, scene or IO code (Blueprint section 0.4).
5. Chrome and Edge get the full app. Safari/WebKit works through the browser-storage (OPFS) tier. Firefox and other engines are blocked with a message by one start-up check (`detectEngine` / `engineGate` in `capabilities.js`). No other fallback paths.
6. Export format is always the user's explicit choice. A printer profile applies suggested defaults as one undoable step and may show hints, but must never hide or disable a format, or throw away texture data.
7. One mesh has one shader. Import splits a multi-material mesh into single-material siblings that share one `logicalObjectId`; validation and export join them again by that id.
8. Marketplace publishing (Cults3D) is desktop-only. Secrets stay encrypted in the Electron main process, never in the renderer or in logs (ADR 0004).
9. The automation API (named pipe plus job files) validates paths in the main process, passes only opaque tokens to the renderer and gates destructive operations behind consent (ADR 0005).
10. Style: ES modules, named exports, functions over classes (except Commands), constants in UPPER_SNAKE_CASE at the top, no `console.log` and no `TODO` in committed code, async UI entry points wrapped in `safeAsync` (Blueprint 14.1). Operator-visible strings come from `src/i18n` through `t()`.
11. `Blueprint.md` is the rebuild spec. A change that alters a contract (new schema field, event, persisted key, module) updates it in the same commit.

The code principle used across the owner's projects: a module is clean when its output is narrower than its input (extract jobs, not hubs); keep pure rules in plain modules with tests; comments say why and name the trap; docs change in the same commit as the code; debt not taken is written down with its reason. `docs/size-debt.md` applies it to long files.

## Large-file debt

`docs/size-debt.md` is the register with the measurements and reasons (written 2026-11-14). The numbers below are from 2026-12-02. Regenerate the table with:

```
git ls-files | grep -E '\.(js|mjs|cjs|ts|tsx|css|py|html)$' | grep -v -e '^vendor/' -e '^public/vendor/' | xargs wc -l | awk '$1>600 && $2!="total"' | sort -rn
```

`Blueprint.md` (7,000+ lines) is a document and is not counted. `src/i18n/locales/*.json` are string tables.

| File | Lines |
|---|---|
| `tests/browser-smoke.mjs` | 2648 |
| `src/core/InputManager.js` | 1203 |
| `src/ui/print/PublishTab.js` | 1045 |
| `src/core/ShaderLibrary.js` | 977 |
| `src/ui/PropertiesPanel.js` | 948 |
| `src/styles/components/print.css` | 940 |
| `electron/main.cjs` | 912 |
| `src/ui/AssetPanel.js` | 881 |
| `tests/listbridge-runner.test.mjs` | 864 |
| `src/ui/ScenePanel.js` | 861 |
| `src/core/print/PrintPipeline.js` | 839 |
| `src/ui/ShaderPanel.js` | 814 |
| `electron/listbridge/jobs.cjs` | 809 |
| `src/core/persist/ProjectLoader.js` | 796 |
| `src/core/scene/PivotSession.js` | 760 |
| `src/core/SceneManager.js` | 738 |
| `tests/split-join.test.mjs` | 722 |
| `tests/persistence-load-guards.test.mjs` | 717 |
| `src/ui/Outliner.js` | 712 |
| `src/core/print/ThreeMFWriter.js` | 711 |
| `src/ui/ContextMenu.js` | 706 |
| `src/core/repair/MeshRepair.js` | 686 |
| `src/core/scene/CameraRig.js` | 685 |
| `src/ui/PrintPanel.js` | 678 |
| `tests/storage-adapter.test.mjs` | 675 |
| `electron/ApiServer.cjs` | 668 |
| `tests/scan-probe.mjs` | 655 |
| `src/styles/components/viewport.css` | 649 |
| `tests/listbridge-tunnel.test.mjs` | 642 |
| `src/core/commands/HierarchyCommands.js` | 637 |
| `src/core/MeshValidator.js` | 629 |
| `tests/export-context.test.mjs` | 626 |
| `tests/hierarchy.test.mjs` | 621 |
| `src/supports/live/liveGeneration.ts` | 621 |
| `electron/listbridge/filehosts/tunnel.cjs` | 604 |

### Next cuts

Rule 1 first: before cutting, count what the new module would need handed in. If that is nearly as much as it returns, do not cut. Entries marked "unmeasured" are candidates read from the file's section layout, not measured.

| File | Next cut | Trigger |
|---|---|---|
| `tests/browser-smoke.mjs` | Not cuttable as it stands: it is one ordered session. It needs each area to build its own scene, which is a rewrite. See `docs/size-debt.md` | someone asks for that rewrite |
| `src/core/InputManager.js` | Take the pure predicates (`_isDoubleClick`, `_buildKey`, `_isTypingTarget`, `_isViewportKeyTarget`, `_canvasLocal`, about 60 lines) for the tests they would buy, not for the size | a change to key handling |
| `src/ui/print/PublishTab.js` | Give the tab a view-model (one function from its state to a plain object). Then the HTML builders become pure and cuttable | a second publish platform view |
| `src/core/ShaderLibrary.js`, `src/ui/PropertiesPanel.js` | Already cut once (`docs/size-debt.md`). What is left is sections that share state | measure first |
| `src/core/print/PrintPipeline.js` | The readiness block (`getPrintReadiness`, `supportReadiness` and the small `_partTextures`, `_minThickness`, `_watertightVerdict` helpers, about 130 lines) into `print/PrintReadiness.js`. Unmeasured: check how much module state it reads | a second consumer of readiness, or a change to its rules |
| `src/core/persist/ProjectLoader.js` | The schema migration ladder (`migrate`, `_migrateTo34`, `_migrateTo35`) and the `resolveLoaded*` helpers into `persist/SchemaMigration.js`. They take a document and return one, so the boundary looks narrow. Unmeasured | the next schema bump |
| `src/ui/PrintPanel.js` | The export-gate functions (`exportGateCanAutoFix`, `exportGateActions`, `exportGateHtml`, about 60 lines, already exported) into `ui/print/ExportGate.js`. Unmeasured | a second place that shows the gate |
| `electron/main.cjs` | The three smoke harnesses (`_runSecuritySmoke`, `_runSaveSmoke`, `_runLaunchSmoke`, about 185 lines, used only under `MIXO_SMOKE`) into `electron/smoke.cjs`. Each takes the window; check what module state they read | a fourth smoke mode |
| `src/ui/AssetPanel.js` | Separate the card menu (build, open, close, key handling) from the tree and grid rendering. Unmeasured: the menu may share too much state with the grid to pay | a change to the card actions |

The rest are in the 600 to 1000 band that `docs/size-debt.md` names with no cut owed, grouped by reason:

- **Tests** (the `tests/*` files in the table): long because they hold many independent cases. Cut at a case boundary when a new case needs different setup, as `export.test.mjs` was split.
- **Style sheets** (`src/styles/components/print.css`, `viewport.css`): one concern each. Split by panel if a panel needs its own file.
- **Services and panels** (the remaining `src/` and `electron/` files): one job each by their header comment, no named cut. The trigger is a routine change that makes you read unrelated code in the same file.
- **Generated or third-party**: none counted, `vendor/` and `public/vendor/` are excluded above.

## Known rough edges

- The three files `docs/size-debt.md` marks "NOT takeable" stay over the limit by decision (rule 1 before size). The reason and the shape change that would allow a cut are written there.
- `tests/consumers.mjs` has a `KNOWN` table of defects the external readers found and that are not fixed. They print as KNOWN, not as failures.
- `tests/fixtures/engine-baseline.json` has a `sunk-pair` row that reads `tips 33 / verdict blocked` on purpose. Read `src/supports/README.md` before re-taking the baseline.
- The Windows installer is unsigned, so Windows SmartScreen warns on first run.
- macOS desktop is deferred. Firefox is blocked at start-up.
- The README's Verify section lists a subset of the walks; `test:all` in `package.json` is the full list.
- `HANDOFF.md` (638 lines) and `BUILDLOG.md` are history, not guides. `docs/handoff/` and `docs/superpowers/` are dated records and are not edited to match later code.

## Decisions

> Doc scope decided 2026-12-02 (owner: "easy for human coding without reliant on ai"). Fable (decider) and
> Codex (second opinion) voted. Data/fixture/asset folders: one provenance README at the parent, no per-file
> map — Fable (b), Codex (a: per-file map); Fable's call taken. Third-party code: one parent entry with upstream
> and version — Fable (b), Codex (a). vendor/ copies: documented in the consumer, maps stay at the source —
> both (b). Large-file debt: every file listed, written next cuts for the top files, the rest grouped by
> reason — Fable (b), Codex (a: a cut per file). Docs added only as new files where someone else's
> uncommitted work is in the tree — both (a).

## Pending pointer edits

`AGENTS.md` and `CLAUDE.md` had someone else's uncommitted edits (a code-graph tool section) when this was written, so they were not touched. When they are clean, add one line to each: "Human docs: README.md (quick start) and MAINTAINING.md (gate, debt, rules)."
