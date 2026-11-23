# GeoMapFish / GeoGirafe test suite

Installation du géoportail (Docker Desktop, git et Python avec `pyyaml` requis), paramètres dans `.env` :

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

L'application tourne ensuite sur https://app.localhost:5757 (`admin` / `admin`). Ajouter `-Force` pour réinstaller.

On peut consulter la base de données sur https://app.localhost:5757/pg_admin

Tests Playwright (un fichier par epic dans `tests/`, tests écartés dans `tests-non-realisables.md`) :

```powershell
npm install
npx playwright install chromium
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1            # tous les epics, rapport : npx playwright show-report
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 editing    # un epic
```
