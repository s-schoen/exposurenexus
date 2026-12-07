# ExposureNexus

ExposureNexus is a fullstack open-source CTEM application for managing security findings imported from different
sources.

## Tech Stack

- `pnpm` Monorepo
  - `apps/api`: API Server based on Hono
  - `apps/ui`: React frontend
  - `apps/worker`: Queue worker that runs the scan ingestion pipeline
  - `packages/backend`: Shared server-side capabilities and persistence for the API and worker
  - `packages/contracts`: Shared API contracts common to both apps
  - `packages/jobs`: Durable job model, outbox relay, and RabbitMQ producer and consumer

## Commands

- Always use `pnpm`, NEVER use `npm` or `yarn`
- Use `pnpm lint` to run Oxlint with type-aware checks across the repository
- Use `pnpm format:check` to verify Oxfmt formatting
- Use `pnpm format` to format the repository with Oxfmt
- Use `pnpm build` to build all workspaces and check for TypeScript errors
- Use `pnpm test` to run the unit tests of every workspace
- Use `pnpm test:ui:e2e` to run the UI end-to-end tests with Playwright
- Use `pnpm dev:ui:mock` to run the UI against mocked API responses, without a backend
- Use `pnpm dev:api` to run the API in watch mode
- Use `pnpm dev:worker` to run the worker in watch mode
- Use `pnpm dev:ui` to run the UI dev server against a running API

## Agent skills

### Issue tracker

Issues are tracked as local markdown under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the default five-state triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context repo: root `CONTEXT.md` plus the topic docs in `docs/`. The repo keeps no ADRs. See
`docs/agents/domain.md`.
