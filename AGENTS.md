# AGENTS.md

Playwright tests of a GeoMapFish 2.10 geoportal with the GeoGirafe frontend.

## Layout

- `install.ps1` / `install.sh`: install the geoportal in `my-super-gmf-app/` (Docker), served at https://app.localhost:5757 (`admin` / `admin`).
- `setup/`: files copied into the installed project (docker compose override, HAProxy, front config, MapServer, A0 print template, translations of the demo data), `pytree/` (LiDAR profiles, point cloud kept in `.cache/pointcloud`).
- `data/`: demo data loaded at install: `gmf_data.sql` (demo edit tables, OGC servers, themes, search entries, a background layer, and restriction areas with the users `est`, `ouest`, `multi`, password = username), `gmf_project.qgs` (QGIS Server project), `gmf_project_bis.qgs` (second project, OGC server `qgisserver_bis`).
- `tests/*.spec.ts`: one file per epic, tests named after their ticket (`#123 ...`). Features not implemented in GeoGirafe: `test.fixme` (except #59, which fails on purpose). Discarded tests: `tests-non-realisables.md`.
- `tests/support/`: helpers. `DEMO` in `helpers.ts` holds the names and coordinates of the demo data.

## Running

```powershell
npx tsc --noEmit -p .
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 [epic]
```

After a change to the themes in the database, flush the redis cache and restart the geoportal (`docker compose exec redis redis-cli FLUSHALL`, then `docker compose restart geoportal`).

## Rules

- Be concise, in code comments and in documents. Don't restate what a name already says; comment only the non-obvious (why, workarounds, GeoGirafe quirks), in one line when possible.
- Tests rely on the demo data of `data/`. Create features with the `testFeatures` fixture only: each worker has its own area and deletes only its own features (`details` starting with `pw-`).
- Tests run in parallel: never change data or server state that another test reads.
- To change the config or the themes, call `patchConfig` / `patchThemes` before `openApp`, instead of loading the page twice.
- A failure caused by GeoGirafe stays failing: don't adapt the test to hide it.
