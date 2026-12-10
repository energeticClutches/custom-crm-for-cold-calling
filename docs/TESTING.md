# Testing

> **No tests exist yet.** This file describes the planned strategy. Results will be recorded here as modules are built.

## Planned tooling

- **Vitest** for unit and database integration tests (`tests/unit`, `tests/integration`).
- **Playwright** (`_electron` launcher) for end-to-end tests against the built Electron app (`tests/e2e`).
- Integration tests run against a temporary database file, never the real user database.
- Fixtures use synthetic data only.

## Planned coverage

**Unit:** input validation, date calculations, follow-up status, reminder scheduling (incl. month-end, leap year, DST), duplicate detection and normalisation, daily metrics, EOD calculations, template personalisation.

**Integration:** lead create/update, call creation, follow-up creation, reminder persistence, meeting creation, migrations, backup and restore.

**End-to-end:** import a lead → open profile → log DNP call → log connected call → schedule follow-up → create reminder → close app → reopen after due time → missed reminder shown → mark completed → generate EOD. Plus minimise-and-notify behaviour.

**Packaged build:** install, launch from Start Menu, data persists across restart and reinstall.

## Results

None yet.
