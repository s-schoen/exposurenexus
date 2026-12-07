# API Architecture

The API is an executable adapter over shared backend capabilities, as established
by [ADR-0004](adr/0004-shared-backend-capabilities.md).

## Ownership

- `@exposurenexus/backend` owns business behavior, canonicalization, business
  validation, transactions, private persistence, database types, migrations, and
  reusable object-storage infrastructure.
- The API owns HTTP routes, cookies, authentication and permission middleware,
  event decorators, error translation, environment configuration, and startup.
- `@exposurenexus/contracts` owns client-safe serialized shapes, declarative
  Zod schemas, and primitive constraints. It does not own business invariants,
  backend commands, database records, password hashes, or session persistence.

Routes validate serialized request shape and require permissions before calling
capabilities. Backend capabilities enforce business meaning and invariants for
every caller. Commands requiring audit attribution receive an explicit user ID
such as `performedBy`, never Hono context or a generic execution context.

## Runtime And Capability Interfaces

Executable composition constructs one opaque runtime around its database and
logger, then selects capabilities through strict package subpaths:

```ts
import { createBackendRuntime } from "@exposurenexus/backend";
import { createAssets } from "@exposurenexus/backend/assets";
import { createAuthentication } from "@exposurenexus/backend/authentication";
import { createFindings } from "@exposurenexus/backend/findings";
import { createIdentity } from "@exposurenexus/backend/identity";
import { createStatistics } from "@exposurenexus/backend/statistics";
import { createVulnerabilities } from "@exposurenexus/backend/vulnerabilities";

const runtime = createBackendRuntime({ database, logger });
const identity = createIdentity(runtime);
const authentication = createAuthentication(runtime, {
  sessionLifetimeHours,
  sessionHmacSecret,
});
const assets = createAssets(runtime);
const findings = createFindings(runtime);
const vulnerabilities = createVulnerabilities(runtime);
const statistics = createStatistics(runtime);

const outcome = await assets.inventory.create({ asset, performedBy: userId });
```

The root exports runtime construction and application errors; it does not
import or initialize every capability. Each capability subpath owns its factory
and caller-facing commands, results, and operation-specific mutation outcomes.
The runtime keeps database access, logging, and per-runtime memoization private.
Constructing assets, findings, vulnerabilities, or statistics does not require
authentication configuration. These factories memoize their capabilities
independently within the runtime. The `/import-sources` capability uses
`createImportSources(runtime, storage, configuration = {})`, borrowing an explicit
`ObjectStorage` handle and snapshotting its bound bucket and import policy per
factory call. `ImportSourcesConfiguration` has only optional `maxSizeBytes` and
`retentionPolicy`; it has no SDK settings. There is no compatibility constructor
or `ImportSources.close()`. The capability needs no authentication configuration;
the API composes it for registration and one-shot byte upload, and the worker for
reading stored input. The `/ingestions` factory
`createIngestions(runtime, importSources)` provides
`submit(UploadImportSourceCommand)`, orchestrating upload and atomic submission
without exposing persistence or a transaction callback. Its `process(ingestionId)`
loads the ingestion and reads its linked source's bytes; `record` writes the
worker's ingestion plan and completes the ingestion with its counts in one
transaction, and `fail` records a failure code. `list` and `get` read ingestion
history for the API. See [Import Sources](import-sources.md)
for separate real-storage construction and caller-owned shutdown.

Callers use these interfaces:

| Capability      | Interfaces                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| Identity        | `users`, `roles`, `authorization`                                                                             |
| Authentication  | Credential and session operations                                                                             |
| Assets          | `inventory`, `customFields`                                                                                   |
| Findings        | Finding, observation, and catalog-link operations                                                             |
| Vulnerabilities | Vulnerability catalog operations                                                                              |
| Statistics      | Finding statistics                                                                                            |
| Import Sources  | Metadata registration, one-shot upload, streamed creation/read, lookup, and byte deletion                     |
| Ingestions      | Upload, durable ingestion/outbox submission, processing input, recording plans, and reading ingestion history |

Shared infrastructure uses the strict `@exposurenexus/backend/database` and
`@exposurenexus/backend/object-storage` subpaths. `createObjectStorage(config)`
constructs a bucket-bound handle without a database, backend runtime, environment
lookup, or startup I/O. The composing caller owns its client lifetime and may
share the handle across capabilities, closing it only after consumers and read
streams stop. Borrowing capabilities never close storage; `close()` does not drain
work. Both API and worker require valid storage configuration at startup, with no
connectivity or bucket probe. The API closes its handle after HTTP, tracked upload
work, and relay settlement. The worker retains storage while accepted reads drain,
then closes it. Both clean up acquired resources on startup failure and preserve
bounded shutdown. General backend runtime construction does not require S3
configuration. See [Object Storage](object-storage.md).

There are no wildcard exports or compatibility imports. Repository contracts,
dependency objects, lookup ports, persistence records, transaction types, and raw
S3 SDK clients and commands stay private. Routes, middleware, event decorators,
and handlers must not query Kysely or use repositories directly.
Database access outside backend is limited to executable composition, migration
invocation, jobs persistence composition, and test infrastructure.

## Backend Feature Organization

Backend feature implementation lives under `packages/backend/src/features/`.
Authentication, identity, assets, findings, vulnerabilities, statistics, import
sources, and ingestions are top-level features. Identity groups users, roles, and authorization; assets groups
inventory and custom fields. Each feature colocates its behavior, private
persistence, table types, error catalogs, rules, and adjacent tests. Commands and
outcomes belong to the feature or subfeature that implements them.

Findings own observations and finding-vulnerability link mutations because their
transactions, projections, and audit updates are coupled. Asset projections and
audit handling stay at the assets level because both subfeatures use them. Shared
security-identifier canonicalization helpers stay private at package level. The
existing canonicalizing `assetIdentifierSchema` and `weaknessSchema` are exposed
through `/assets` and `/findings`, respectively, for worker candidate normalization.
This is the narrow export-policy extension recorded in
[ADR-0004](adr/0004-shared-backend-capabilities.md#candidate-normalization-refinement),
not a public interface to the underlying helpers or other rule schemas.

Reusable byte storage lives at `packages/backend/src/object-storage/`, outside
the import-source feature. It owns SDK access, object I/O, exact-byte counting,
backpressure, cancellation, and upload settlement. Import sources own provenance,
metadata, key generation, size/retention policy, finalization, and compensation
decisions; they translate typed storage failures rather than expose SDK or storage
error details. `RegisterImportSourceCommand`, `CreateImportSourceCommand`,
`ImportSource`, and persisted source metadata use one `sizeBytes` field: declared while incomplete and verified when
availability is established. Import sources enforce `maxSizeBytes` and pass the
declaration as `ObjectStorageWriteCommand.expectedSizeBytes`, relying on storage's
exact-write guarantee and failure `reason` without a second feature-owned byte
counter or observed-size bookkeeping. Storage error `actualSize` remains transient:
it is known only for fully observed input and is `null` for overruns or interrupted
input. Import sources do not persist it. The size constraint remains a nonnegative
safe integer. The forward `20260914-import-source-scanner` migration adds nullable
scanner `source` metadata, preserving historical input with unknown scanner as `null`.
The forward `20260915-import-source-upload-attempt` migration adds nullable
`uploadStartedAt`: only unused registrations remain eligible for a durable atomic
claim. Claims survive failed transfers, cancellation, interruption, and cleanup;
losing or repeated uploads cannot write or compensate another attempt's bytes.

`UploadImportSourceCommand` carries only `importSourceId`, `performedBy`, a Node
`Readable` body, optional numeric `contentLength`, and required `AbortSignal`.
Registered metadata supplies the size and policy rather than request overrides.
Import sources pass the signal to storage's optional write signal and use the
registered length for exact verification, including chunked input without
`Content-Length` and zero-byte input. No transaction stays open during transfer.

Import sources reject recorded-bucket mismatches before byte reads or deletes with
`import_source.bucket_mismatch`, kind `conflict`, and only `{ sourceId: string }`
in details. A mismatch performs no object I/O or metadata mutation. Unavailable
reads still return `import_source.not_available`; already-deleted deletion remains
a no-op. Source/ingestion metadata lookup stays independent of the bound bucket.
Bucket equality does not validate endpoint/account continuity: operators must
supply the correct original endpoint, account, and bucket for historical objects.
There is no handle registry, historical routing, or relocation.

Separate entrypoints do not imply independent persistence: identity changes can
revoke authentication sessions in the same transaction, and findings can use
vulnerability persistence internally. These dependencies remain private; apps do
not orchestrate business transactions through repositories.

Database infrastructure aggregates feature-owned table types through type-only
imports and retains one chronological migration chain. Import sources own the
optional, unique ingestion reference and expose metadata lookup by ingestion ID.
After durable upload, ingestions privately create the ingestion, guard and link its
available unlinked source, and create the outbox job in one transaction. The narrow
jobs dependency includes its event contract, `JobService`, and transaction-bound
PostgreSQL persistence for this atomicity, not transport, handlers, or delivery
policy. The root `ApplicationError` similarly aggregates feature- and infrastructure-owned error
catalogs through type-only imports. No generic feature framework or separate
workspace packages are required.

Standalone scanner-to-candidate normalization lives in
`../apps/worker/src/classification`, reusing backend canonicalizers and existing
contract shapes without a backend runtime. It has no database, network, or clock
reads; logging is its only side effect. A normalizer is registered for each scanner
source, and the worker's ingestion pipeline runs it on every ingestion.

## API Adaptation

The API container decorates mutation capabilities with API-local event adapters
and injects the relevant interfaces into routes. Findings and vulnerabilities
have separate decorators; observation events remain in the findings decorator.
Statistics goes directly to its route without an event decorator. Decorators consume backend
mutation outcomes, emit API events, and return route-facing values. They preserve
transaction-produced before-and-after facts without database rereads.

Routes pass `requestEventContext(c)` to these decorators for actor and request
correlation. Event context stays in the API; decorators pass only backend
commands to capabilities. See [API Event Bus](api-eventbus.md).

Authentication handles credentials and sessions; identity authorization resolves
current RBAC permissions. API middleware enforces access and owns request
annotation. See [API Authentication](api-authentication.md).

`POST /api/findings/import` validates strict JSON registration metadata and requires
authentication, CSRF protection, and `import:write`. It calls import sources'
`register` with the authenticated user as `performedBy`, leaving reservation and
policy in backend. The `201` response contains only `importSourceId` in the API
`data` envelope alongside `correlationId`. No bytes, ingestion, or job are created;
the ordinary API timeout applies. See [registration](import-sources.md#register-a-scan-upload).

`PUT /api/findings/import/:importSourceId/content` requires the same authentication,
CSRF, and current permission checks, with creator enforcement in backend. The route
adapts a raw body to a Node `Readable`, validates optional `Content-Length`, and calls
`Ingestions.submit` with the authenticated actor and request cancellation signal.
No metadata override, multipart parsing, scanner translation, or imported
observations are involved. Only durable source availability and successful
submission return `202` with `{ importSourceId, ingestionId, jobId }` in `data`;
this does not promise publication or execution. See [upload and submission](import-sources.md#upload-and-submit).

`GET /api/ingestions` and `GET /api/ingestions/:ingestionId` require authentication and
`import:read`, which a migration grants to the built-in viewer, editor and admin roles;
custom roles need it granted by hand. They call `Ingestions.list` and `Ingestions.get`.
The list returns every ingestion in the standard array envelope, newest `createdAt` first
with `id` as tiebreaker, without pagination or server-side filters. Both reply with the
`ingestionSchema` from `@exposurenexus/contracts/model/ingestion`: `status`,
`failureCode`, `processedAt`, `source`, `createdAt`, `createdBy` (a user profile id) and
`importSource`, a `{ id, originalFilename, sizeBytes, mimeType }` summary that is `null`
for historical ingestions without a linked source, and `counts`: `{ candidates, skipped,
observations, createdFindings, updatedFindings, reopenedFindings, unresolvedAssets,
unresolvedFindings }` for an ingestion completed with stored counts, otherwise `null`.
`candidates` is computed as `observations + unresolvedAssets + unresolvedFindings`. Storage location and retention stay
private. An unknown id returns 404 (`ingestion.not_found`) and a malformed id returns 400.

Upload middleware uses `IMPORT_SOURCE_UPLOAD_TIMEOUT_MS` (default `300000`) instead
of ordinary `API_TIMEOUT_MS` (default `5000`, including registration). It aborts the
transfer on deadline or disconnection, awaits settlement, and prevents submission
that has not begun. Server `requestTimeout` is the upload deadline plus `60000` ms
so the application timer handles cancellation first; `headersTimeout` keeps its
existing default. The app tracks upload work independently of socket lifetime and
cancels and awaits it during bounded shutdown before storage or database closure.
Later abort or submission failure never deletes durably available input, even if a
commit outcome is ambiguous; committed effects cannot be retracted by a lost response.

## Application Errors

Backend throws typed `ApplicationError`s from the package root. The API maps
them according to [ADR-0001](adr/0001-service-application-errors.md):
`validation` → 400, `missing` → 404, `denied` → 403, `conflict` → 409,
and `unexpected` → 500. Non-unexpected errors expose their message;
unexpected errors expose only `internal server error`. Public reasons require
an explicit API allowlist; internal details are never serialized by default.
Intentional absence and authentication rejection retain their explicit result
contracts; adapters preserve existing nullable HTTP-facing behavior.

## Database Lifecycle

`@exposurenexus/backend/database` provides connection construction, the aggregate
database type, and `migrateToLatest(database, logger)`. Backend owns the migration
files, including the application migration integrating the jobs table.

Executable apps read environment variables and own database/pool lifecycle.
The API creates its PostgreSQL resources, runs backend migrations, bootstraps
the initial admin through identity, then starts serving. It closes the pool on
startup failure and during shutdown. The runtime does not manage resource
lifecycle.

The import HTTP flow registers metadata, then accepts a one-shot upload and
atomically submits ingestion work. The UI's **Import scan** dialog uses the same two
requests, and its imports pages read the ingestion endpoints.
The worker uses an undecorated backend runtime as a trusted system caller and checks
required migrations without applying them. Its complete real handler set activates
consumption automatically and calls `Ingestions.process`, not direct queries.
The worker runs the [ingestion pipeline](../apps/worker/README.md) and records its
plan through `Ingestions.record`; execution remains `pending` on success and
failure, and the ingestion status is the domain record. Duplicate deliveries find
the ingestion no longer `pending` and write nothing, without changing source
metadata or deleting bytes, even for `temporary` input. Retained inputs and abandoned
registrations accumulate. Execution-state orchestration and cleanup remain deferred.
Queue infrastructure remains in apps and the jobs package;
see [Job Queue](job-queue.md).

## HTTP Update Semantics

API routes use `PUT` for full replacement of the addressed resource or
subresource. A `PUT` payload contains the complete client-editable state for
that target:

- omitted mutable fields are invalid;
- nullable mutable fields must be sent as either a value or `null`;
- server-owned and immutable fields are not accepted in the payload;
- collection subresources are replaced by the submitted collection, not patched
  or appended to.

Partial core metadata updates use `PATCH` with a separate schema and explicit
merge rules. The asset update payload must contain at least one editable field;
omitted fields remain unchanged and a no-op does not advance audit metadata.

Import-source content is a write-once subresource, not a replacement endpoint.
Its PUT sends the entire registered file, but every claimed attempt consumes the
ID permanently and later PUTs receive `409`. Recovery requires a new registration
and upload; there is no same-ID retry or request deduplication.

## Tests

Backend tests own business behavior, persistence, transactions, and migrations.
API tests own HTTP adaptation, authorization middleware, cookies, event
decorators, error translation, and composition. Route doubles should implement
the full interface consumed by the route. Update commands, outcomes,
decorators, routes, and their tests together when changing a capability boundary.
