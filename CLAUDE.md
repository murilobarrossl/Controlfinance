# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Decision authority (read first)

**The owner of Control Finance decides the business rules and the product behavior. Agents investigate, propose and
implement only within the limits the owner authorized.**

- Never decide alone: sync intervals and strategies; reconciliation deadlines and retries; data retention and deletion;
  important UI behavior; financial rules and calculations; bank-authorization flows; security, privacy and consent;
  architectural choices with operational or functional consequences.
- When one of these comes up: explain how it works today, show the real problem with evidence from the code, list the
  viable alternatives with pros, cons and consequences, give a justified recommendation, then **stop and wait for the
  owner's approval** before implementing.
- A request to fix a problem is not authorization to invent a new rule. Technical fixes inside approved rules are fine,
  declared as such.
- Never present a hypothetical problem as a proven bug. Never bury an important decision inside an implementation
  report. Always separate existing behavior, technical fix and new product decision.
- Rules written in this file or in the code by earlier agents are not presumed approved by the owner. Rules the owner
  explicitly approved are marked as such when recorded here.

## Reliability and automatic recovery (approved by the owner on 2026-11-29)

Permanent rule for the whole system, CPF and CNPJ. Control Finance must work reliably without making the user recover
internal failures of the app.

- Transient failures are handled automatically by the system, without the user reloading the page, logging out,
  reconnecting the bank or pressing a button. No "Tentar novamente" buttons as the recovery mechanism for internal
  failures.
- During refreshes and recoveries keep the last valid data, as long as it belongs to the current selection (bank,
  period, filter, page). Never show outdated data as current, nor missing data as absence of financial movements.
- No false promises of recovery and no messages that put the blame or the fix for internal failures on the user. Ask
  for user action only when it is really indispensable (e.g. a bank authorization).
- Prioritize prevention, stability, automatic recovery and continuity. Recovery must respect safety limits: no
  excessive requests, loops or overload of our API or of Polp.
- This is not about hiding failures but about preventing them and recovering automatically. It is not an
  authorization to change intervals, retries or business rules: those still need the owner's approval.

## Project overview

Control Finance is a personal finance web app: an ASP.NET Core 10 API backend (`backend/`) and a
React + Vite frontend (`frontend/`). Users track bank accounts, transactions and credit cards, synced
automatically via the Polp open-finance integration.

The `ControlFinance/` directory at repo root is stale (only contains `node_modules`, no source);
ignore it.

## Commands

### Backend (`backend/`, ASP.NET Core 10 / EF Core 10 / PostgreSQL)

```bash
dotnet restore                        # install packages
dotnet run                            # run the API (applies EF migrations on startup, one instance at a time via JobLockKeys.StartupMigrations)
dotnet build                          # build only
dotnet ef migrations add <Name>       # add a migration after changing a Model/AppDbContext
dotnet ef database update             # apply migrations manually
```

Swagger UI is served at `/swagger` in Development.

Migrated from .NET 8 to .NET 10 LTS on 2026-11-30 (P7). Startup `MigrateAsync` keeps the EF Core 10 default (owner
decision, 2026-11-30): it throws on `PendingModelChangesWarning`, so the API does not start while the model differs from
the snapshot; never suppress it, and add a migration only for a proven divergence (`BankBalanceObservationTests` checks
`HasPendingModelChanges`). `StartupDatabaseConnection` sets `GSS Encryption Mode=Disable` unless the connection string
sets it (Npgsql 10 tries GSSAPI first; Npgsql 8 and Supabase don't use it). `dotnet-ef` must be 10.x.

Tests live in `backend.Tests/` (xUnit, EF Core SQLite in-memory, references the API project):

```bash
dotnet test backend.Tests                                        # run all (from repo root)
dotnet test backend.Tests --filter "FullyQualifiedName~PolpSync" # run a subset
```

### Frontend (`frontend/`, React 19 + Vite)

```bash
npm run dev        # dev server (default http://localhost:5173)
npm run build       # production build
npm run lint         # ESLint
npm run preview      # preview a production build
```

There is no test runner configured (no Jest/Vitest).

### Local configuration

- Backend secrets go in `backend/appsettings.Local.json` (gitignored) or environment variables
  (double-underscore syntax, see `backend/.env.example`). `appsettings.json` in git only has
  placeholders. Required: `ConnectionStrings:DefaultConnection`, `JwtSettings:SecretKey` (32+
  chars), `Encryption:Key`, and for the Polp integration `Polp:ClientId`/`Polp:ClientSecret`/
  `Polp:WebhookToken`/`Polp:WebhookSigningSecret`. Outside Development, `ConfigSecrets.Validate`
  (`Program.cs`) refuses to start if any of these is missing, a placeholder, shorter than 32 chars
  or reused between keys. Polp counts as enabled only when ClientId/ClientSecret are not placeholders.
- Outside Development: `Cors:AllowedOrigins` must list exact https origins (no localhost/wildcard; dev origins live in
  `appsettings.Development.json`, arrays merge by index), `Polp:WebhookRequireSignature=false` is refused, and
  one explicit proxy choice is required (`ForwardedHeaders:KnownProxies`/`KnownNetworks`, `TrustAllProxies=true` or
  `NoProxy=true`; the API refuses to start without it);
  `AllowedHosts: *` only logs a warning.
- Frontend reads `VITE_API_URL` (see `frontend/.env.example`); defaults to
  `http://localhost:5080/api` if unset.
- Requires a local PostgreSQL instance (port 5432 by default).

## Architecture

### Backend request pipeline (`backend/Program.cs`)

Auth is **cookie-based**, not bearer-token-in-JS, despite still using JWTs internally:
- E-mail confirmation does not exist (owner decision of 2026-11-27, revoking the 2026-11-24 requirement before the first
  bank connection): registration opens the session immediately and the frontend goes to `/dashboard`; login, bank
  connection and every feature work with an unconfirmed e-mail; registration sends no e-mail.
- On login/register, `AuthController` issues the JWT inside an `httpOnly` `access_token` cookie
  (`SessionCookie`; `Path=/api`, `Secure` outside Development, `SameSite` from
  `Auth:CookieSameSite`, default `Lax`). JS never reads this cookie, and the JWT is never in a
  response body. Frontend and API should share the same registrable domain in production; with
  `SameSite=None` (different domains) browsers that block third-party cookies break login.
- `OnMessageReceived` in the JWT bearer handler falls back to reading the `access_token` cookie
  when there's no `Authorization` header, so the same auth scheme handles both cookie sessions and
  raw bearer tokens (Swagger, API clients).
- `OnTokenValidated` checks, per request: JTI revocation (`ITokenRevocationService`, makes logout
  real) and `SessionValidator` (user exists, is active, and the token's `tv` claim equals
  `User.TokenVersion`, which is what makes "logout from all devices" and account deletion end
  other sessions). Both use a 10s per-instance memory cache for reads (writes and export always query the DB),
  so on other instances a logged-out session can still read for up to 10 s.
- CSRF (`CsrfProtection`): every unsafe request authenticated by the cookie must send
  `X-CSRF-Token` equal to the `csrf` claim inside the JWT. The frontend gets that value from the
  body of `/auth/login`, `/auth/register` and `/auth/me` and keeps it in memory only
  (`api/client.js`). Not a double-submit cookie because the frontend can't read cookies of the API
  origin. Requests with an `Authorization` header are exempt (can't be forged cross-site).
- `ApiControllerBase.UserId` is the standard way controllers read the authenticated user's id from
  the `sub` claim; inherit from it rather than parsing claims manually.

### Data protection / encryption

- Sensitive columns (money amounts: `Balance`, `Amount`, `CreditLimit`, `UsedLimit`,
  `CurrentInvoiceAmount`; `Transaction.Name`; masked
  `BankAccount.Number`) are encrypted at rest with AES-256-GCM via
  `IEncryptionService`, wired in transparently as EF Core `ValueConverter`s in
  `AppDbContext.OnModelCreating`. Application code always reads/writes plaintext; only the DB
  columns (suffixed `...Encrypted`) hold ciphertext.
- The CPF/CNPJ number is **not stored**: only `DocumentHash` (HMAC-SHA256, used for CPF login,
  uniqueness and to check the document typed on the bank-connection screen) and `DocumentType`.
  `User.Document` is a legacy column being emptied by `PrivacyBackfill`; Polp gets the document
  typed by the user at connection time, in memory only (for a CNPJ connection also the operator CPF, which Polp requires; same rule).
- Because `Transaction.Name` is encrypted, report search and sort-by-name run in memory
  (`TransactionsController.GetReport`). Sort by name/amount streams the whole filtered history (no row cap, so totals,
  order and pages stay exact) reading only the sort/total columns, keeps just the first `offset + pageSize` rows in the
  same order (`ReportScanOrder`, ties by `Id`) and loads full rows only for the page, in one RepeatableRead snapshot;
  frequency and concurrency are bounded by the `Heavy` rate-limit band.
- Data minimization rules (see `RELATORIO_ADEQUACAO_PRIVACIDADE_CONTROL_FINANCE.md`): no Polp
  response bodies in logs or exception messages (only exception: a 422 from Polp is logged as a
  `PolpValidationSummary` with error code, field names and messages with every digit masked), no names/amounts in e-mails (Resend is a US
  provider), only last 4 digits of account numbers, auth URL not persisted. Phone and address are not collected
  (see "Address and phone collection postponed" below).
- Address and phone collection postponed (owner decision, 2026-11-30): registration has 3 steps (CPF/CNPJ, Seus dados,
  Senha) and settings show only name/e-mail; `RegisterRequestDto` has no address/phone, there are no routes to read or
  write them and no CEP lookup route, so ViaCEP is never called. E-mail is the only communication channel; no SMS. Kept
  for reuse, inactive: encrypted columns (`Address*Encrypted`, `PhoneEncrypted`), `UserAddress`, `UserPhone`,
  `PostalCodeLookupService`, `PostalCodeRateLimit` (registered in DI, unused) and the frontend `AddressFields`,
  `usePostalCodeLookup`, `utils/address.js`, `utils/phone.js`, `api/address.js`. Previously stored values (0 in the dev
  database on 2026-11-30) stay encrypted, unused, in the export and deleted with the account until the owner decides.
  Re-enabling either needs an approved operational purpose, Policy update and owner approval.
- Cookies/browser storage: only the session cookie and functional local/session storage (inventory in the privacy
  report, section R), so there is no cookie banner (owner instruction, 2026-11-27). Adding analytics, ads or any optional
  tracking requires a real prior-consent mechanism first plus Policy and Privacidade e dados updates.
- `PrivacyBackfill` runs on every startup (idempotent, batched) to convert pre-existing rows.
- Key ring (`EncryptionService`): optional versioned data keys (`Encryption:Keys:{id}` +
  `ActiveKeyId`, ciphertext prefix `cfk:{id}:`) and **independent** lookup-hash keys
  (`Encryption:LookupKeys:{id}` + `ActiveLookupKeyId`, prefix `cfh:{id}:`), HKDF-derived. Unprefixed
  values are legacy and read with `Encryption:Key`. Always look up hashed values with
  `ComputeLookupHashCandidates` (CPF is not stored, so hash rotation is lazy: re-hashed when the user
  types the document again). `EncryptionKeyRotation` (opt-in `Encryption:RotateOnStartup`) re-encrypts
  every `...Encrypted` column. Never remove a key before rotation finished.
- `RecurrenceDecision.NormalizedName` stores an HMAC
  (`RecurrenceKey`), never the plain normalized transaction name.
- Retention and access logs are opt-in config: `DataRetention:SyncedHistoryMonths` (skip at import +
  daily purge of old imported transactions), `AccessLog:Mode` (`Off` | `Authentication`, IP encrypted,
  purged after `AccessLog:RetentionDays`; rows have no FK to `Users` on purpose).
- Session checks skip the 10s cache for unsafe methods and `/api/account/export`
  (`SessionValidator`, `TokenRevocationService`).
- There is no lawyer or external legal review: legal questions are investigated and decided during
  development; unresolved ones are recorded as open risks in the privacy report.
- For employee/supplier data the company is controller and Control Finance is operator (Terms section 5, Privacy
  Policy section 1); counterparty HMACs are Control Finance's own processing under legitimate interest, assessed in
  `docs/lgpd-legitimo-interesse.md`. Changing the CNPJ modules or the payment matcher means updating the Policy,
  Terms, Privacidade e dados and that assessment.

### Domain model (`backend/Models`, `backend/Data/AppDbContext.cs`)

`User` → `BankAccount`, `Category`, `Transaction` (each cascade-deletes with the user). `Transaction` optionally links to a `BankAccount` and/or `Category` (`SetNull` on delete).
One login = one holder: the CPF **or** CNPJ given at registration (`User.DocumentType`); there is no
profile/sub-account dimension, so PF/PJ data isolation is plain `UserId` isolation. Bank connection only
accepts that same document (hash check) and refuses an institution whose Polp `type` doesn't serve it
(`DocumentTypes.InstitutionAccepts`). PF/PJ differences in the UI branch on `frontend/src/utils/holder.js`.
`BankAccount.Ownership` (Personal/Business/Mixed) is only a user-editable tag, not an isolation boundary.
`BankAccount.IsDefault` (CNPJ only, `PUT /api/bank-accounts/{id}/default`, `DELETE /api/bank-accounts/default`, set from the
account switcher menu) marks the company's default account: one per user (partial unique index + user-row lock),
only a non-card account of an `AUTHORISED` connection; the user-row lock is `FOR NO KEY UPDATE` so it never waits for
sync inserts (their FK `KEY SHARE`), while account deletion keeps `FOR UPDATE`; `/polp/integrations` returns `isDefault` only while the
connection is `AUTHORISED`, never promotes another account, and never changes the selected scope or any total. Automatic default (approved by the owner on 2026-11-30): every
sync of a CNPJ user (`PolpSyncService.CommitAsync`, all sync paths) runs `DefaultBankAccounts.AssignIfMissingAsync`, which
does nothing while an effective default exists (`HasEffectiveDefaultAsync`: `IsDefault` on an active account of an
`AUTHORISED` connection, same criterion as `/polp/integrations`); otherwise (never set, disconnected, authorization ended)
it picks among the non-card accounts of every `AUTHORISED` connection (corrente > pagamento > poupança, then oldest),
clears any stale `IsDefault` and never fails the sync. A valid default is never replaced automatically; manual change stays.
`PolpIntegration.AutoDefaultPending` is a legacy column no longer read or written. Changing the default refetches only `/polp/integrations`, never `bumpDataRefresh`.
`PolpIntegration` tracks an open-finance link
per user/institution. `ConsentRecord` is the append-only log of accepted Terms/Privacy versions and
bank-connection notices; existing users get `UserInfoDto.PendingPrivacyVersion` from `/auth/me`/login until they
acknowledge the current version in the dashboard notice (`POST /api/account/privacy-acknowledgement`, same log,
`Kind = privacy_notice` = ciência, never consent; `ConsentKinds.Manifestation` maps each kind to ciência / aceite
contratual / consentimento / declaração; a version that needs consent sets `LegalDocuments.PrivacyVersionRequiresConsent`
and must collect `ConsentKinds.SpecificConsent` per purpose in its own flow) (versions in `LegalDocuments.cs` and `frontend/src/legal/versions.js`,
must match). The monthly e-mail notice keeps consent as its legal basis (owner decision, 2026-11-30): every change of
`MonthlySummaryEnabled` in `PUT /api/account/notifications` appends, in the same transaction under the user-row lock, a
`SpecificConsent` (on) or `ConsentWithdrawal` (off) record with `Reference = ConsentPurposes.MonthlySummaryEmail` and
`Version = LegalDocuments.MonthlySummaryConsentVersion` (turning on requires the version the screen showed); no change,
no record. Sending still follows `MonthlySummaryEnabled`. Accounts that had it on without a recorded consent are
switched off by the data-only migration `DisableUnconsentedMonthlySummary` (owner decision, 2026-11-30): no
retroactive consent and no withdrawal record are written, accounts with a recorded consent are untouched, and the
affected users can turn it on again in Privacidade e dados. `Transaction` → `BankAccount` is `SetNull`, so deleting accounts must go through
`PolpDisconnectService.DeleteAccountsDataAsync` to avoid orphaned statements. Credit cards come only
from the bank (no manual cards or installments; migration `RemoveManualCardsAndInstallments`).

### Polp integration (open finance sync, API v2 / Celcoin)

`IPolpService`/`PolpService` talks to the Polp **v2** API (`Polp:BaseUrl`; testing uses
`.../api/v2/sandbox`, which fabricates data and never touches a real bank). Names kept from v1:
`PolpIntegration` is now a **consent** (`PolpIntegrationId` = consent UUID), `BankAccount.PolpAccountId`
is the account **or card** UUID. A credit card is still a `BankAccount` (`PolpAccountType =
CreditCardAccountDetector.CardType`), because v2 exposes cards as their own resource.

Flow: `PolpController.Connect` creates the consent (`avoidDuplicates`, `cliente_user_id` = local user
Guid, never e-mail) → user authorizes at the bank → `PolpSyncService.SyncOneAsync` runs **once** as
the initial backfill. After that sync is **webhook-driven**: Polp syncs on its own schedule and calls
`POST /api/polp/webhook/{Polp:WebhookToken}` (`PolpWebhookController` → `PolpWebhookProcessor`). The
request must pass two independent checks before the body is parsed: the URL token (constant time,
`WebhookTokenPrevious` allows rotation, 404 if wrong) and `X-Webhook-Signature: sha256=<hex>`, an
HMAC-SHA256 of the raw body with `Polp:WebhookSigningSecret` (401 if missing/invalid; 503 if the
secret isn't configured). That signature contract is documented by Polp only for the legacy v1 webhooks
(polp.com.br/docs/webhooks/signed); for v2 (provider Celcoin) it is unconfirmed. Owner decision (2026-11-26): keep the
HMAC check as is until Polp confirms the v2 contract and the real webhook configuration (signing enabled, secret
issued by Polp); do not disable it, change secrets or reconciliation intervals meanwhile. The payload is only a notice (`event`, `resource`, `resource_id`,
`query_parameters`) and Polp signs no timestamp, so nothing in it is trusted: unknown ids are ignored,
the date window is rebuilt field by field (`PolpQueryWindow`) and data always comes from the
authenticated API. There is no "sync now"; the only on-demand call
is `POST /api/polp/accounts/{id}/balance-sync`, limited across instances by `PolpBalanceSyncLimiter` (1 min per account
plus the route budget below, kept in `PolpApiCooldowns`; a 429 there would pause every Polp call). Regulatory monthly limits per CPF/institution apply:
reconnecting the same CPF burns them, hence `avoidDuplicates`.

Polp call budget (approved by the owner on 2026-11-24): Polp documents 10 req/s and 240 req/min per `x-api-client`
(all users together) and 30 req/min on each detail route (`accounts/{id}`, `credit-cards/{id}`, `bills/{id}`, `loans/{id}`,
investment details) and on `balance/sync` (polp.com.br/docs/celcoin/rate-limits). Every HTTP call goes through
`PolpRetryHandler` → `PolpRequestBudget`, a GCRA in `PolpApiCooldowns` shared by all instances (`PersistentRateLimit`):
80% margin (192/min, at most ~8/s; 24/min per detail route), user-initiated calls (`PolpCallClass.Interactive`: HTTP
requests and the inbox interactive lane) capped at 50% of the budget and first in line for the burst; sync and
maintenance always keep the rest and use 100% when nobody is interacting. A call that finds no slot waits (5 s in a user
request or interactive check, 1 min in the background) and then fails as `PolpRateLimitedException` with
`RequestWasSent = false` (shown to the user as temporary capacity, never as a bank refusal). The inbox worker
runs two lanes (`PolpInboxLane`): `Interactive` (priority -1: `consents` webhooks and `internal.consent-status`, one short
GET each) never waits behind a backfill of the `Bulk` lane (High, then Low).
Consent recognition is event-driven, never scheduled (approved by the owner on 2026-11-24): the `consents` webhook is
the main path; a status check (`PolpConsentStatusRequests`, queued as `internal.consent-status`) is requested only on
login, `/auth/me`, the user returning to the connection tab (`POST integrations/{id}/status-check`) or a resume
(`POST integrations/{id}/authorization`, synchronous because the auth URL is never stored). At most one Polp query per
pending consent every 10 s (a minimum interval, not a schedule). `GET integrations/{id}` only reads the local DB and
separates `waiting_user_input` / `syncing` / `sync_failed` / `active`; the frontend leaves the connection screen on
authorization, not on backfill. There is no periodic job for pending authorizations: if the webhook is lost and the user
never comes back, the consent stays AWAITING locally (Polp itself expires it after 1 h).
Connect (approved by the owner on 2026-11-24): at most 2 AWAITING consents updated in the last hour per user; 10 connects/h per user, persistent;
one connect in flight per user (`connect-lock` lease). A 409 for the same bank returns `integrationId` and the frontend
resumes that consent instead of creating another.
Interactive consent checks (approved by the owner on 2026-11-24): `internal.consent-status` rows in `PolpWebhookEvents`
(`PolpConsentStatusRequests.RequestAsync`, under advisory lock `JobLockKeys.ConsentCheckQueue`) carry `OwnerKey` (hash of
the user), `SourceKey` (server-keyed HMAC of the IP, IPv6 by /64, never the IP; cleared when the row is Done/Dead) and
`ExpiresAt`. Limits: 1 waiting per consent (reuses the existing one), 2 waiting per user, 500 waiting in total
(`Polp:InteractiveCheckCapacity`, metrics in meter `ControlFinance.Polp`), valid 2 min (expired rows become Dead without
calling Polp), 3 attempts in total, only transient failures retried (after the 10 s interval), waiting for budget or for
the circuit never consumes an attempt, and the HTTP handler does a single attempt (`PolpCallContext.SingleAttempt`).
Fair claim (`PostgresFairClaimSql`): each row's turn is the larger of its position in its user's queue and in its
source's queue, in-flight rows first, so one account or many accounts on one IP get one turn per round; no IP quota.
The synchronous resume (`POST integrations/{id}/authorization`, approved by the owner on 2026-11-24 to be protected with
the same rules) takes a slot in that same queue (`StartResumeAsync`: a `Processing` row with a short lease covering the
5 s budget wait plus one HTTP attempt): it counts in the per-consent, per-user and total limits, takes over a waiting check
of the same consent instead of calling twice, answers 429 while another call for that consent is in flight, and under
contention yields to waiting rows with a smaller turn (same fair rule, no new number). The queue lock is held only to
decide and write the slot, never during the HTTP call; `FinishResumeAsync` runs in `finally` (clears the IP code); if it
fails the lease expires and the row is expired or reprocessed as a normal check. A failure of the shared control fails
closed for Polp calls (budget) and answers "temporary capacity" for checks.
One capacity policy for every user-initiated Polp call (approved by the owner on 2026-11-24): consent creation
(`StartConsentAsync`) and both balance routes take a slot through `PolpInteractiveSlots` (an `internal.interactive-call`
row in the same queue table, in flight only, deleted on release or when its lease expires); checks and resume use the
queue rows above. The single fairness rule (`PolpInteractiveSlots.MustYieldAsync`): when someone is waiting with a
smaller turn, or the interactive budget (or the balance route limiter) has no immediate slot, an owner or source that
already has an operation in flight answers 503 `capacity`; without contention nothing changes. The 2-per-user and
500-total limits still apply only to checks/resumes. `OwnerKey` and `SourceKey` are cleared when a row finishes or
expires (data minimization).
Outside Development the API refuses to start without an explicit proxy choice (`ForwardedHeaders:KnownProxies`/
`KnownNetworks`, `TrustAllProxies=true` or `NoProxy=true`): the client IP decides login limits and source fairness, and
behind an unconfigured proxy every user would look like one IP. `TrustAllProxies` is only safe if the API is unreachable
without the proxy; that is infrastructure, not verifiable from the repository.
IP code cleanup: cleared in the same UPDATE that finishes, discards or expires a row; expiry (`ExpireInteractiveAsync`,
also for rows whose processing died after `ExpiresAt`) runs before every interactive claim, at worker start and on every
enqueue/resume; the daily `PolpInboxCleanupService` also clears leftovers on finished rows. With database, workers and
API all down, nothing can delete it until one of them is back.
Monitoring (meter `ControlFinance.Polp`, no alerting exists): budget reservations and waits by class/route/outcome,
HTTP attempts by outcome (`success`, `rejected`, `rate_limited`, `provider_error`, `timeout`, `network`), queue
depth/owner share/source share, check wait time, requested/finished results, connect results, circuit transitions
(also logged) and `control_errors` by component (logged at most once a minute per instance). Tags never carry ids,
institutions, IPs or HMACs.
Circuit breaker (`PolpCheckCircuit`, table `PolpCircuitStates`): 10 consecutive outages (network, timeout, 5xx; never
4xx, 404, validation or 429) open it for 30 s; then one probe (lease) closes it on success or reopens on failure. It
gates only interactive checks and resume, never webhooks, sync, revocation or deletion. The status API exposes
`verification` = `pending` | `capacity` | `unavailable`; resume and connect answer 503 with `code` `capacity` or
`provider_unavailable` (the frontend shows the message of a 503 that carries a `code`; other 5xx stay generic).
Privacy Policy 2026-11-24 describes the IP code for connection, check, resume and balance, kept while the operation waits
or runs and removed when it ends or expires, without promising an exact deadline (LIA in
`docs/lgpd-legitimo-interesse.md`, 1.1).

Transactions are never created or freely edited by the user: `TransactionsController` has no POST and
no `PUT {id}` (guarded by a test). Users only personalize `Name`/`CategoryId` (`PUT {id}/details`, which
the sync respects) and `IsFixed`; `DELETE {id}` only removes legacy manual rows (no Polp id in
`Description`). Upsert is by Polp transaction id (`Transaction.Description`, per `BankAccountId`); the id is stable
when a card purchase moves from open to billed. A missing amount or `credit_debit_type` never overwrites the
stored value or type (a new transaction without them is not imported until it comes complete), and Polp enrichment
never replaces or demotes a CNPJ the bank sent (`CounterpartyCnpjFromBank`). `counterparty` and `category_ref` arrive later (a new
webhook) and only fill name/category that were never edited. `category_ref` maps to app categories by
top-level group (`PolpCategoryMap`). `execution_status` `PARTIAL_SUCCESS` never blocks the user. Card
closing/due day come from bills (`bill_closing_date`/`due_date`), not from the card resource.
Investments and reserved balances ("caixinhas") are imported (`Services/Investments`, encrypted JSON
columns, purged by the history retention, included in the export and listed in the privacy policy).
Loan contracts (CPF only): CPF consents request `CREDIT_OPERATIONS` (`PolpService.ProductsFor`); older consents
get it only by reconnecting (recreate). `PolpLoanImportService` mirrors `GET /consents/{id}/loans` into
`LoanContracts` (minimized encrypted JSON) on backfill, reconcile and `loans` webhooks (a contract missing from the list
is removed only after `GET /loans/{id}` answers 404; empty or partial lists never delete); `GET /api/loans` is
read-only and contracts never enter totals. Loan proceeds in the statement (`LOAN_DISBURSEMENTS*`) are
`PolpMovementKind.LoanDisbursement`: for CPF the credit ones count as income (`TransferDetection.CountedInTotals`,
used by aggregates, details and the dashboard summary); for CNPJ they stay out of totals. Proceeds and loan payments
(Polp `LOAN_*` except card bills, plus the legacy auto names "Empréstimos"/"Empréstimos recebidos") are reported in
the category "Empréstimo" (`TransferDetection.CategoryBucket`); the Relatórios totals still leave proceeds out. Migration `LoanContracts` is schema-only (an earlier
local version wiped every bank connection and was applied only to the dev database); migrations must never
delete bank data or queue consent revocations.
Financings are out of scope. Any new imported data must also be described in the Privacy
Policy and the Privacidade e dados screen (bump `PRIVACY_VERSION` in both places).

Disconnecting (`DELETE /api/polp/integrations/{id}`, `PolpDisconnectService`) deletes local data
of that connection immediately, marks it `DISCONNECT_PENDING` (ignored by every sync path) and revokes the
consent (`DELETE /consents/{id}`); failures are retried hourly by `PendingDisconnectRetryService`.
An authorization ended at the bank (`PolpAuthorizationEnd.EndedStatuses`: REVOKED, EXPIRED, REJECTED, terminal
locally) is not a disconnect: its accounts get `IsActive = false` (every read of bank data must filter `IsActive`;
investment/reserve reads exclude ended statuses), `AuthorizationEndedAt` is stamped, and after
`PolpAuthorizationEnd.Retention` (30 days, written in the connection notice, Privacy Policy and Privacidade e dados)
`PurgeEndedConnectionsAsync` runs the same `DisconnectAsync`, only after Polp confirms the consent is still ended.
Employees, suppliers, marks and costs are never deleted by it. Disconnect also deletes a savings goal whose linked
investments/caixinhas all came from that connection (goals mixing banks stay; approved by the owner); `PlanningController.LoadAsync` never
returns links to resources of an ended or pending connection. In the frontend, `AccountContext.connections` holds only
non-ended connections (selectors, empty states, Investimentos); `knownConnections` (with ended ones) is used only by
Privacidade e dados, where an ended connection can be deleted at once.
`DeleteAccountsDataAsync` (every path that removes bank accounts: disconnect, ended-authorization purge, single
account delete) also deletes the cash closings that used those accounts (scope = the account, an item pointing to
one of its transactions, or an all-accounts closing with balances from its first balance reading on) and nulls
`PayeePaymentMarkEvents.BankPaidAmount` in the months its transactions covered; marks and mark events stay. The Open Finance partnership framing
(RC 1/2020 arts. 36-38, RC 21/2026) is unconfirmed pending Polp/Celcoin (privacy report, section N).
Account deletion (`POST /api/account/deletion`) asks Polp to revoke every consent of the user (any
status); inside the deletion transaction it locks the user row and queues every consent Polp did not
confirm in `PendingProviderDeletion` (technical id only, retried hourly, never dropped). A consent
created by a `Connect` racing the deletion is queued too (`QueueOrphanConsentAsync`). Before calling Polp, `AccountDeletionService` puts the
account in the inactivity flow's started state (`IsActive = false`, `TokenVersion + 1`, `InactivityDeletionClaimedAt`,
`InactivityNoticeStage = DeletionStartedStage`), so an interrupted user-requested deletion is resumed by
`InactiveAccountService` and the account is never usable again. The legacy v1 API is announced by Polp as discontinued on
2026-11-28; migration `PolpV2Consents` deleted all v1 data (test connections only).

### Employees (Folha de pagamento, CNPJ only)

`EmployeesController` (`api/employees`) is guarded by `[BusinessHolderOnly]` (`Controllers/Filters`), which
reads `User.DocumentType` from the DB on every request (403 for non-CNPJ); every query also filters by
`UserId`. Employee data is administrative input typed by the company (allowed manual entry: it never
creates transactions or payments). Name, CPF, gross salary, Pix key, branch and account are encrypted
columns; uniqueness uses per-company HMACs (`EmployeeKeys.CpfLookupInput`/`PixLookupInput` include the
company id, so the same CPF never correlates across companies or with a login's `DocumentHash`). The API
only returns masks for CPF, Pix key and account; the full Pix key only via
`GET {id}/payment-methods/{methodId}/pix-key`, loaded by the employee detail ("Dados de pagamento").
Employees and suppliers have up to `PayeePayment.MaxMethodsPerPayee` payment methods each
(`EmployeePaymentMethods`/`SupplierPaymentMethods`, same columns via the unmapped base `PayeePaymentMethod`,
composite FK `(UserId, EmployeeId|SupplierId)`, Pix hash unique per company), managed by
`POST/PUT/DELETE {id}/payment-methods` with shared parsing in `PayeePayment.ParseMethod`/`Assign`/`Views`;
the detail screens show full Pix keys via `{id}/payment-methods/{methodId}/pix-key`. Quick registration (`POST`) and `PUT {id}` take only the five
core fields (name, CPF, role, gross salary, admission; empty CPF on edit keeps it); department and employment
type go through `PUT {id}/classification` (`EmploymentType` is nullable: never presumed CLT); payment data
through `{id}/payment-methods`. Terminating keeps the record (`/termination`,
`/reactivation`); `DELETE {id}` permanently removes an employee only when already terminated (409 otherwise). Name search/sort run in memory after the status/department filter
(names are encrypted), capped at `MaxEmployeesPerCompany`. `GrossSalary` is the informed gross salary,
never presented as total cost: INSS, FGTS and encargos are not calculated (13º/férias exist only as typed costs).

### Suppliers (Fornecedores, CNPJ only)

`SuppliersController` (`api/suppliers`) mirrors employees: `[BusinessHolderOnly]`, `UserId` isolation,
encrypted legal/trade name, document and payment data, per-company HMAC (`SupplierKeys`) against duplicate
CPF/CNPJ or Pix key, no active/inactive status (`DELETE {id}` removes permanently), 25 per page. Payment rules shared
by both live in `PayeeKeys` (normalization, masks) and `PayeePayment` (Pix/bank parsing and masked views);
the frontend shares `PaymentFields`, `PaymentDialogs`, `RecordDetailParts`, `useRegistryData` and the
`registry-*`/`record-detail-*` styles. Suppliers have **no payment tracking at all** (no paid status, filter,
counter, marks, amounts or bank matching; migration `RemoveSupplierPaymentStatus` dropped them): they are a registry of
contacts and payment methods only. Employee payment status (list check, `payment=paid|unpaid` filter, detail) uses
`PayeePaymentStatus` + `SupplierPaymentMatcher.MatchEmployee` over the month's paid outgoing Polp
transactions (`PolpMovementKind.None`). Polp v2 sends no Pix key or end-to-end id, only `partie_*` (recipient
bank, branch, number, check digit, person type, CPF/CNPJ), so matching uses exact bank identifiers only, never names:
`Transaction.CounterpartyCpfHash` (per-company HMAC = `EmployeeKeys.CpfLookupInput`, computed by the sync from
`partie_cnpj_cpf` for CNPJ logins and debits only, cleared on incoming rows; plain CPF never stored) equal to the employee's CPF or to one of their CPF-type
Pix keys (a CPF key is the holder's CPF); a present CPF decides alone. Without any document and not `PESSOA_JURIDICA`,
`CounterpartyAccountHash` equal to a registered TED account. Each payment method also has the CPF/CNPJ of who
receives (`HolderDocumentType`/`HolderDocument`, encrypted, required for TED and e-mail/phone/random Pix keys, taken
from the key itself for CPF/CNPJ keys, null in old methods, never presumed): a bank document equal to a method holder
identifies the employee too, unless the bank also sends an account that differs from that TED method's account. A
holder CNPJ only counts when the CNPJ came from the bank (`Transaction.CounterpartyCnpjFromBank`, set by the sync,
details version 5). The Pix key itself is never comparable (Polp does not send it). Ambiguity = nothing. On top of it, the user's manual
decision for the month (`EmployeePaymentMarks`, one row per employee and `ReferenceMonth` = 1st of
the month in the user's time zone, unique index, history kept) wins: final paid = mark ?? bank. Marks never touch
transactions; the source (`Bank` | `ManualPaid` | `ManualUnpaid`) is returned by `GET/PUT {id}/payment-month` and the
UI never shows a manual mark as bank-confirmed. The PUT carries the month shown and gets 409 after the month turns.
Filters: `payment=paid|unpaid`; list `paymentStatus` = `Bank` | `Manual` | null.
Every mark change appends a `PayeePaymentMarkEvents` row (audit only, never updated, previous/new status, bank
amount at the time encrypted) in the same `SaveChanges`; the mark's `Version` is a concurrency token, so events are
ordered and "previous" is always the real one. Events have no FK to the payee (survive its deletion), cascade with
`Users`, are in the export. "Pago no mês" (`BankPaidAmount`, list and `payment-month`) is only the decimal sum of the
month's bank-identified transactions (`PayeeMonthStatus`). A bank CPF hash wins over a CNPJ on the same row (that CNPJ can only be
Polp enrichment, since the sync clears the hash when the bank sends a CNPJ), so Pix to e-mail/phone/random keys is
identified when the bank sends the recipient CPF. The only paid amount is the bank one: the manual mark is status
only, with no amount (migration `EmployeeMarksWithoutAmount` dropped it; old declared values survive only in
`PayeePaymentMarkEvents.Previous/NewManualAmount`, never written again). UI: the bank amount is a field in "Dados
principais"; the manual "Pago este mês" checkbox is a quiet control at the end of the page (`usePaymentMonth` +
`PaymentMonthToggle`). Card transactions are
never evidence (their CNPJ comes only from Polp enrichment); the bank's `partie_cnpj_cpf` CNPJ overrides the enriched one.
Polp v2 exposes no transaction status, refund type or link to an original transaction, so reversals are not netted.
"Identified bank payment" never means salary fully paid, and its absence is not "overdue".
Custos adicionais e encargos (`PayrollController`, `api/payroll`, `[BusinessHolderOnly]`): nothing is calculated;
every amount is typed by the company. One table, `PayrollObligations`: `EmployeeCost` = free-named employee cost
(`Description` encrypted, `Amount` nullable = not informed, `POST/PUT/DELETE employees/{id}/costs`, max 50 per
employee); every employee gets "13º salário" and "Férias" once, without amount (`EmployeeCostDefaults.Seed`: on
creation (`GET employees/{id}` is read-only and never seeds); `Employee.CostsSeeded`
makes sure a deleted cost never comes back). Migration `EmployeeCosts` discarded the old 13º/férias rows (and their
links and events) without conversion. Costs are only title + value (modal "Adicionar custo"/edit) and have no bank
links (migration `RemoveEmployeeCostLinks`). "Total cadastrado" sums only informed amounts. Payroll charges (Inss/Fgts/Irrf/OtherCharge), the "Encargos da folha" page and `PayrollObligationPayments`
were removed (migration `RemovePayrollCharges`); do not recreate them. Every cost change appends
`PayrollObligationEvents` (no FK, name and amounts encrypted). Both tables are in the export.
Form fields in business modals use `components/ui/FormDialog/FormField.jsx` (`TextField`, `MoneyField`,
`DateField`): every text input gets a concrete example as placeholder from `utils/fieldExamples.js`
(`example="role"` or a literal); labels always stay. Pix examples follow the selected key type.

### Fechamento de caixa (Fluxo de caixa, CNPJ only)

`CashClosingsController` (`api/cash-flow/closings`, `[BusinessHolderOnly]`) closes/reopens one day per scope
(`ScopeAccountId`, `Guid.Empty` = all accounts). A closing is immutable (`CashClosing` + `CashClosingItem` snapshot of every
Polp transaction of the day: id, type, kind, encrypted amount, no FK to `Transactions`); reopening only stamps
`ReopenedAt` (`Version` concurrency token) and closing again creates a new row, so history is kept. One active closing per
day/scope via a partial unique index. Close sends the totals the user saw (409 if a sync changed them); close and reopen only for
the current day in the user's time zone (past days are read-only); the history stays in the DB/export, not in the UI. Totals follow the aggregates rule (`PolpMovementKind.None` only); opening/closing balances come only from
`BankBalanceObservation` (last reading of the previous day / of the day, null if any cash account lacks one), never
rebuilt from transactions. They are point readings (time returned per account), so the day shows a reconciliation:
balance change vs posted cash-account movements (incl. transfers/bills/loans), leftover shown as an unexplained difference. Late or corrected Polp data never touches the closing: `CashClosingLedger.Adjustments` diffs
snapshot vs current (`added`/`changed`/`removed`, each with its income/expense delta, so closing + deltas = current).
Purged with the synced-history retention (which also nulls the bank amount of older mark events) and when an account it
used is removed (see Polp disconnect), included in the export. The page is day-only; month/year comparison lives
at the bottom (`CashAnalysis`) and `fluxo-de-caixa/mes/:month` (`CashMonth`) details a month.

### Impostos (CNPJ only)

`TaxesController` (`GET api/taxes?year&month[&bankAccountId]`, `[BusinessHolderOnly]`; the page shows the account
selector like the other account-scoped pages, so the filtered account is always visible) lists bank payments identified as
taxes, one query per year over `TaxPaymentDetection.IdentifiedTaxPayments` (paid account debits, `PolpMovementKind.None`,
never cards). Always requires `PolpTaxPayment` (`category_ref = GOVERNMENT_AND_NON_PROFIT_TAX_PAYMENT`, Polp's AI
classification, never enough alone) **plus** one bank fact: `Transaction.TaxAuthority` (bank-sent `partie_cnpj_cpf` equal
to a verified authority CNPJ: Receita Federal, INSS; a CNPJ alone never identifies a tax) or bank type
`CONVENIO_ARRECADACAO` (also utilities, so never alone). Both flags are written by the sync (details version 6, migration
`TaxPayments`). Names/descriptions never decide; never add an authority CNPJ without an official source. Polp sends
no DARF/DAS/GPS revenue code, so the specific tax is never shown, only the authority. Read-only: no totals elsewhere change;
"identified bank payment" never means the obligation is settled, and its absence never means unpaid. Display (owner decision,
2026-12-01, desktop and mobile): a month or year with nothing identified shows R$ 0,00 under labels that say "identificados
pelo banco"; while the bank sync is running (skeleton) or delayed (pending text, "—" in the month list) a zero is never shown.

### Other backend services

- `ApiRateLimit` (approved direction by the owner on 2026-11-29; every value provisional and configurable under
  `RateLimiting:Api` until hosting is sized): the ASP.NET global limiter covers every route, in memory per instance
  (capacity protection; business limits that must survive restarts stay persistent where they are). Bands by endpoint
  metadata (`[RateLimitBand]`, `[EncryptedScan]`) or by default (authenticated GET = Read, other authenticated = Write,
  no session = Anonymous keyed by `NetworkSource`, `investments-read` policy = Investments): per-user/source concurrency,
  then lanes (`Http`, plus separate `PriorityLane` for logout/deletion/disconnect and `WebhookLane` so HTTP peaks never
  block them; `HeavyLane` on top for decrypting report scans), then a sliding window last (only admitted requests consume
  it). Rejections share one contract: 429 `rate_limited` (user excess) or 503 `capacity` (lane full), `Retry-After` and
  `retryAfterSeconds`. Webhook has no window, only its lane. Startup warns when lanes + `WorkerConnectionReserve` exceed
  `Database:MaxPoolSize`. Frontend: `apiFetch` records `Retry-After` of 429/503 (`apiPausedFor`), periodic reads skip
  their turn until then, nothing is retried automatically (writes never).
- `UserOperationRateLimit`: per-user in-memory ASP.NET rate limits on data export (5/h) and full Pix key
  reveal (60/10 min), with their own 429 response. Employee/supplier writes run under the user-row lock (`LockedAsync`),
  so limits are atomic; only a real unique violation (`DatabaseFailure.IsUniqueViolation`) is a 409.
- `RateLimitService` (persistent and shared across instances, approved by the owner on 2026-11-24): limits login,
  registration and account-deletion attempts by identifier (5) and by IP (100) per fixed 15-minute window that starts
  at the first attempt (a window renewed on every failure let shared networks pile up sparse typos until everyone was
  locked). Counters live in `PolpApiCooldowns` (`Attempts` column, `PersistentRateLimit.CountAttemptAsync`, one atomic
  statement), keyed by a server-keyed HMAC of the IP and of the typed identifier (never the raw values). The IP is
  normalized by `NetworkSource` (approved by the owner on 2026-11-24): IPv6 grouped by /64, IPv4 and IPv4-mapped IPv6
  by address; the same helper feeds the Polp queue `SourceKey`. Login (approved by the owner on 2026-11-29,
  `BeginLoginAsync`): 5 attempts per account + source and 100 per source per 15 min block; above 20 attempts of the
  account across all sources in the window, one attempt per 30 s (shared GCRA, no 15-min block of the owner); an attempt
  refused by that pace does not count for the pair or the account; the identifier is parsed once
  (`RateLimitService.ParseLoginIdentifier`) so case or document punctuation never splits counters, and the account lookup
  uses that same parsed value: with `@` only by e-mail, digits plus `. - / space` only by `DocumentHash`, anything else
  finds no account (still counted, dummy BCrypt); no IP history is kept. E-mail and CPF/CNPJ of the same account keep
  separate counters (approved by the owner on 2026-11-30): a shared counter would let a lockout caused through the
  e-mail show up on a CPF attempt and reveal which CPF belongs to that e-mail; the accepted cost is at most twice the
  attempts for someone alternating both, with the same limits and intervals. Registration and account deletion keep 5 per
  identifier and 100 per source (`BeginAsync`). Every attempt
  reserves its slot before the password is checked (`BeginAsync`), so concurrent requests cannot pass the limit together;
  a successful login clears its pair counter and refunds only its own source and account slots, never their failures; a successful
  registration clears the identifier counter but keeps its IP slot (approved by the owner on 2026-11-29: preventive limit on
  mass account creation, 100 registrations per source per 15 min, same counter as the attempts). A database failure
  propagates (no attempt without the control). Expired counters are deleted at most once a minute by login traffic and by
  the daily `PolpInboxCleanupService`. Privacy Policy 2026-11-24 describes this storage. A blocked registration still
  answers the generic 400 (no enumeration).
- `ScheduledEmailService` / `EmailService`: background hosted service sending transactional email
  (via Resend): one aggregated due-date reminder per user (opt-out) and an opt-in monthly notice,
  both without names or amounts.
- `AccountController`: data export (JSON), e-mail preferences, account deletion. The deletion itself lives in
  `AccountDeletionService` (idempotent), shared with the inactivity job.
- Inactivity: `User.LastActivityAt` is written only by login and by `OnTokenValidated` after a valid session
  (`UserActivity`, at most every 12 h: memory cache + conditional UPDATE that also resets the notice fields; never
  from webhooks/jobs). It fails closed: if the write can't be confirmed (one retry on transient errors) the request
  gets 503 (`ActivityNotRecordedException`, treated as transient by `DatabaseFailure`) and login issues no token, so
  the app is never used without recorded activity; the cache is set only after the DB confirmed it. `InactiveAccountService` (daily, `JobLockKeys.InactiveAccounts`, index on `LastActivityAt`)
  e-mails notices 90/30/7 days before `LastActivityAt + 3 years`; a notice counts only after Resend accepts it, a late
  notice pushes `InactivityDeletionAt` to keep its lead, and no e-mail config means no notices and so no deletion.
  Deletion is two-phase: a conditional UPDATE claims the account (3 years + 12 h without activity, all three notices
  for the same `LastActivityAt` via `InactivityNoticeEpoch`, announced date past; sets `IsActive = false`,
  `TokenVersion + 1`, `InactivityDeletionClaimedAt`); only claims older than 1 h are deleted, after `ConfirmAsync`
  re-checks everything under a row lock and gives the account back on any mismatch. A successful confirmation sets
  `InactivityNoticeStage = DeletionStartedStage` (4) in the same transaction, before any destructive step: from then
  on the account is never given back and `AccountDeletionService` is only resumed (activity no longer resets it).
  A claim still not started after 7 days (persistent confirmation failure) is undone: account active again, data
  intact, notice sequence restarted, which also voids the old attempt. Max 50 per round, one scope per account. Access logs survive (no FK); consent records go with the account.
- `TokenRevocationService`: backs the logout flow described above.
- Data-change notices (SSE, `Services/DataChanges.cs`, `GET /api/data-changes/stream`): every background write of
  bank data (`PolpSyncService.ApplyAsync`, consent status change, investment pages with data or a new availability,
  loan contracts that changed, disconnect, on-demand balance) calls `DataChanges.SignalAsync` inside its transaction:
  it increments `UserDataVersions.Version` and runs `pg_notify`, both visible only on commit. Transport between
  instances approved by the owner on 2026-11-30: one session connection per instance only for `LISTEN`
  (`ConnectionStrings:Notifications`, direct or session pooler; the transaction pooler drops `LISTEN`); without it,
  `DataChangeInterceptor` delivers only to streams on the same instance. The stream carries only the version number,
  the user comes only from the token, it is revalidated (revocation + `TokenVersion`) on every notice, closes at the
  token expiry or `DataChanges:StreamLifetimeMinutes` (default 15), sends a comment every 25 s, and has its own rate-limit
  band/lane (`Stream`). Frontend `hooks/useDataChangeStream.js` (in `AccountContext`) keeps the stream open only while
  the tab is visible; the first version of the session also triggers one `refreshData()` (covers a commit between the
  pages' first read and the stream opening), later a different one becomes one `refreshData()` (bursts coalesced
  for 1 s, skipped if another refresh happened after it arrived); reconnects compare the version, so changes made
  while disconnected or hidden are recovered. No Polp call, interval or business rule is involved.

### Frontend structure (`frontend/src`)

- Routing in `App.jsx` (`react-router-dom` v7). Only the home page is in the initial bundle;
  every other route (auth, dashboard pages, legal pages) is `lazy()`-loaded per route.
- `AuthContext` holds the current user in memory only; there is no client-readable session token to
  persist. On mount it calls `GET /api/auth/me` to discover whether a session cookie is already
  valid. `ProtectedRoute` gates dashboard/bank-connection routes on this.
- `api/client.js`'s `apiFetch` is the single fetch wrapper: sends cookies (`credentials:
  "include"`), attaches the CSRF header on unsafe methods, and redirects to `/loginemail` on a 401
  from any non-auth endpoint (session expired/revoked). All `api/*.js` modules build on this.
- CPF and CNPJ share one dashboard layout. `layouts/DashboardLayout/navigation.js` picks the tabs by
  holder type (`utils/holder.js`, `documentType` from `/auth/me`; unknown type = CPF experience). CNPJ gets
  the mobile drawer docked as a collapsible desktop sidebar (`.dashboard-layout--business`). Routes of
  one environment are 404 for the other: `BusinessOnlyRoute` / `PersonalOnlyRoute` (`routes/HolderRoute.jsx`;
  Categorias and Investimentos are CPF-only, so shared pages must not link there for CNPJ);
  `pages/dashboard/empresa/*` holds the business pages (`BusinessModule` is the shared scaffold; until a
  module is built it shows "Em preparação" and "Ainda não disponível.", never a fake "no records" state).
  Shared pages branch on the holder internally (Receitas e despesas is one page for both: CPF always
  sees the month; CNPJ picks Dia | Mês | Ano, defined in `utils/periods.js` as ranges for the same
  aggregates endpoint; a period still in progress (current month or year) is compared from its start to today against
the same span of the previous period, with both labels naming that span (`compareMonth`/`compareYear`); closed periods
compare whole against whole). The
  transaction list stays in Relatórios. `GET /transactions/report` still accepts `excludeTransfers`. Business endpoints added later must check `DocumentType` server-side too.
- Bank-dependent pages with nothing to show render `components/dashboard/NoBankAccount` (page title + card in the
  Cartões style): no AUTHORISED bank → "Conectar banco"; syncing/delayed/failed come from `accountsSync` of
  `/investments/connections` (`SyncedLocally` + latest `Backfill` inbox event: `Dead` = failed; no event, `Done`
  without `SyncedLocally` or `Pending` after a failed attempt = delayed), never from `lastSyncedAt`, which the
  investment import also stamps while the account backfill is still running. `AccountContext.bankStatus` is the single criterion
  (`loading | error | none | authorizing | syncing | delayed | partial_failed | failed | connected`; only Polp `AUTHORISED`
  counts as connected, `AWAITING_AUTHORIZATION` is `authorizing`); `noBankConnected` (loaded, nothing AUTHORISED) lets
  Cartões skip its request. The failed state has no "Conectar banco" button (recovery is automatic). Approved by the
  owner on 2026-11-29: skeletons only while syncing (never while delayed); `BankSyncStatus` next to the title shows one
  state, by priority failure (partial sync failure or failed silent refresh) > delayed > syncing; silent refreshes
  (`refreshData`, `utils/refreshKey.js` `failedRefresh`, `hooks/useRefreshFailure.js`) keep the last valid data of the
  same selection on failure and are retried on the existing 60 s accounts poll; reloads after a user action
  (`version`, `reloadKey`) never keep the old state. The tab refresh fires when any connection reaches `done` from
  another state (not on the first read of the session).
- `pages/dashboard/*` are the authenticated app screens (income/expenses, reports, categories,
  investments, cards); `pages/home/sections/*` compose the public marketing landing page.
- Savings goals and the emergency reserve live on the server (`PlanningController`,
  `SavingsGoals`/`EmergencyReserves`, names and amounts encrypted). They used to be in
  `localStorage` (namespaced by `cf_current_user_id`); `api/planning.js` `loadPlanning` imports any
  leftover browser copy once via `POST /api/planning/import` (never overwrites server data) and only
  then deletes it locally. `utils/investmentStorage.js`/`emergencyReserveStorage.js` only read that
  legacy copy now.
- Mobile reformulation, intentional removals (owner decisions, 2026-12-01; do not restore): no on-demand balance button
  (`BalanceSyncButton` is desktop only) and no "Atualizar dados" in Investimentos on the phone; Cartões mobile drops the
  complementary texts (bill cycle, "Atualizado em", "Soma de N cartões") but keeps the stale-data alerts of
  `BankSyncStatus`; Relatórios mobile has no sync date; Categorias mobile has no donut and no central total. These apply
  to the phone only; the desktop keeps them. Employee payment on the phone never shows "Não pago" without a manual mark:
  no badge and "Nenhum pagamento identificado" when the bank identified nothing.
- Investimentos: one block per product type, each item opens its own page (`InvestmentDetail.jsx`). The app is a
  mirror of the bank: it never calculates applied amount, yield, profitability, average price or appreciation (Polp v2
  sends none of them for any product), only shows bank fields (balances, quantity, unit prices, taxes, contract terms,
  movements, position history). Mobile Investimentos (owner decisions, 2026-12-01; `InvestimentosMobile.jsx`): three
  separate summary cards, Reserva de emergência (existing rule), Aplicações and Caixinhas (per-currency sums of the
  loaded catalog via `summarize`; never added together, "há mais a carregar" while a page cursor remains); product
  cards carry a sparkline from `POST /api/investments/history-series` (DB observations only, never Polp; up to 50
  resources, last 24 observations each plus a `truncated` flag), drawn with the detail chart's point rule
  (`useHistorySeries`), neutral color, no variation figure, and no chart with fewer than two dated balances. The old projection code (`InvestmentProjection`, `InvestmentYieldChart`,
  `investmentRates`, `useReferenceRates`) was removed; `GET /api/market/reference-rates` still exists in the backend
  with no frontend consumer. The financing simulator has no prefilled rate. Older text below about projections is historical. Polp sends no rate for investments, so projections only use a real rule: poupança's legal
  rule (Selic meta), Tesouro Selic's indexer (Selic efetiva) or the rate the user typed
  (`InvestmentRateProfile`, per `BankAccount`). Official rates come from the Banco Central SGS
  (`ReferenceRatesService`, `GET /api/market/reference-rates`, series 432/1178/4389); if unavailable,
  no projection, never a hardcoded rate. The emergency reserve is automatic only: caixinhas (reserved
  balances) whose user-given name contains "reserva", "emergência" or "colchão" (`EmergencyReserveNames`, computed in
  `PlanningController.LoadAsync`); applications never enter, there is no manual marking, and a caixinha already linked
  to a goal stays in the goal. Migration `AutomaticEmergencyReserve` dropped the old manual links.

## Conventions

- **NEVER add a button, dialog, form or flow to register a bank account or credit card manually**
  ("Cadastrar conta manual", "Adicionar cartão", etc.). The whole product is automatic: accounts and
  cards come only from the bank via Polp. The only way to add an account is "Conectar banco".
  The backend has no endpoint to create or edit an account's name/balance either (only ownership
  tag and delete); don't add one back.

- Backend comments are in Portuguese and are used specifically to explain *why* a non-obvious
  security/infra decision was made (cookie flags, CSRF exemptions, forwarded-headers trust, index
  choices): match that style when touching this code rather than describing *what* the code does.
- Migrations never delete audit trails (`*Events`), user choices or bank data unless the product owner decided it
  and the decision is recorded here; the existing ones (`RemoveSupplierPaymentStatus`, `EmployeeCosts`,
  `RemoveEmployeeCostLinks`, `AutomaticEmergencyReserve`, `RemovePayrollCharges`) were such decisions, applied
  only to the dev database. `DisableUnconsentedMonthlySummary` (2026-11-30, turns off the monthly notice without a
  recorded consent) is also an owner decision, prepared but not yet applied to any database.
- Migration IDs up to `20261120050000_InactivityDeletionClaim` include hand-written future dates and are all applied in
  the dev database (two old IDs, `20261101022723_AddPerformanceIndexes` and `20261109190000_AddTransactionInstallmentInfo`,
  remain only in its history after renames; EF ignores them). A new migration must sort after that ID: if `dotnet ef
  migrations add` produces an earlier timestamp, rename the new, unapplied migration (`MigrationOrderTests` enforces it).
  Only the last migration needs a `.Designer.cs` (for `migrations remove`); older ones without it are discovered by their
  `[Migration]`/`[DbContext]` attributes.
- When adding a new encrypted column, add it via a value converter in `AppDbContext.OnModelCreating`
  (column name suffixed `Encrypted`) and generate a migration; don't encrypt/decrypt manually in
  controllers/services.
