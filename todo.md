# Project TODO

- [x] Review the supplied requirements attachment and align terminology with the product scope
- [x] Establish the currency-pair and forecast-horizon domain model
- [x] Add persistent exchange-rate observation and forecast-run tables to the Drizzle schema
- [x] Generate and apply the database migration, then verify the schema
- [x] Implement normalized exchange-rate history retrieval with a resilient upstream-data strategy
- [x] Implement the documented lightweight forecast method with reproducible inputs and outputs
- [x] Add tRPC procedures for history, forecast runs, pair metadata, and refresh/load actions
- [x] Add backend tests for normalization, forecasting, persistence boundaries, and API validation
- [x] Build the responsive analytics dashboard shell and navigation
- [x] Build the current-rate, direction, confidence-range, and forecast-summary cards
- [x] Build the historical-versus-forecast interactive chart
- [x] Add currency-pair and forecast-horizon selectors
- [x] Add assumptions, methodology, timestamp, stored-run, loading, and error states
- [x] Add a clear informational-only forecast disclaimer
- [x] Verify frontend-backend integration in the browser at desktop and mobile widths
- [x] Run typecheck, tests, and production build; resolve defects
- [x] Save the final project checkpoint and provide the runnable project to the user

- [x] Replace placeholder forecast refresh with a real reload, recalculation, and persistence action
- [x] Add backend tests for history fallback, forecast caching, persistence boundaries, and router validation
- [x] Add a dedicated confidence-range metric card to the dashboard

- [x] Add automatic daily freshness detection and refresh behavior to the dashboard
- [x] Refresh on tab focus and at the next UTC day boundary without using unsafe in-process intervals
- [x] Add tests and verification for freshness detection and preserve existing forecast behavior

- [x] Add a one-shot UTC-midnight boundary trigger with cleanup and re-arming for tabs that remain open
- [x] Include client freshness tests in the standard Vitest command and verify day rollover coverage

- [x] Export the exact persisted exchange-rate observations used by the project
- [x] Export persisted forecast-run records and prediction details, if present
- [x] Create a data dictionary and reproducibility note identifying live versus stored data
- [x] Validate row counts, date ranges, pair coverage, and CSV readability before delivery

- [ ] Prepare a VS Code-ready source package with frontend, backend, schema, migrations, tests, and lockfile
- [ ] Add a safe `.env.example` and local setup instructions for required variables and API behavior
- [ ] Install and verify project dependencies, typecheck, tests, and production build
- [ ] Package the complete project archive without secrets, node_modules, or generated deployment artifacts
