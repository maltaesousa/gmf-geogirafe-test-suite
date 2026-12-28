# GeoMapFish / GeoGirafe test suite

## Requirements

Installation of the geoportal (requires Docker Desktop, git and Python with `pyyaml`), settings in `.env`:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

The application then runs at https://app.localhost:5757 (`admin` / `admin`). Add `-Force` to reinstall.

The first installation downloads a point cloud from sitn.ne.ch and converts it (`.cache/pointcloud`, 1.1 GB). It is reused by the next ones, delete this folder to update it.

The database can be browsed at https://app.localhost:5757/pg_admin

Playwright tests (one file per epic in `tests/`, discarded tests in `tests-non-realisables.md`):

```powershell
npm install
npx playwright install chromium
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1            # all the epics, report: npx playwright show-report
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 editing    # one epic
```
