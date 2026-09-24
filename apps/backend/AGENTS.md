# Backend agent instructions

## Architecture and request handling

- Keep domain code in its Nest module (`auth`, `account`, `admin`, `link`, `form`, `file`, `waitlist`). Controllers define transport/decorators; services own business rules and persistence; `common` is for genuinely cross-cutting helpers.
- `JwtAuthGuard` is a global guard: every route is protected by default. Use `@Public()` only for deliberately public endpoints. Use `@CurrentUser()`, `@Roles(...)`/`RolesGuard`, and `@RequireModule(...)`/`ModuleAccessGuard` instead of duplicating authorization checks.
- Every mutation must validate input at the controller boundary with the existing `ParseDto` helpers, `assertPlainObject`, `rejectUnknownKeys`, and typed parser functions. Keep deeper validation for nested/domain-specific payloads in the service. Do not pass an unchecked body into Prisma.
- Enforce ownership in service queries/mutations, not only in the frontend. Preserve the admin role hierarchy; administrators may not manage higher/equal roles except the established SUPER_ADMIN rule. Record sensitive admin mutations through the existing audit service.

## Security and data access

- Preserve the shared session model: httpOnly `noroset_session`, token-version revocation, scrypt password hashing, HMAC OTP hashing, throttled auth endpoints, and dev-only env defaults (no fail-closed production checks). Never log credentials, OTPs, tokens, or secrets.
- Use Prisma via `PrismaService` for application data access and typed Prisma inputs/selects. Avoid raw SQL; the existing health probe is the narrow exception and must remain parameterized. Use `$transaction` when related writes and audit records must be atomic.
- Keep controllers/services free of deployment secrets. Read runtime configuration from environment helpers and preserve the existing media/SSL spool boundaries rather than executing privileged host operations in request paths.

## Prisma and migrations

- PostgreSQL schema lives in `prisma/schema.prisma`; generated client changes require `npm run prisma:generate -w noroset-backend` (or the equivalent Prisma command).
- For schema changes, update the schema and add a new timestamped, descriptive directory under `prisma/migrations/` (current convention is `YYYYMMDDHHMMSS_description`). Review the generated SQL and keep migrations forward-only; never rewrite an applied migration.
- Apply committed migrations with `npm run prisma:migrate -w noroset-backend`. Use `prisma db push` only for explicitly disposable/local experiments, not as a substitute for a migration.

## Validation

- Run `npm run typecheck -w noroset-backend`, `npm run build -w noroset-backend`, and, against a running backend/database, `npm run test:smoke -w noroset-backend` (or `npm run smoke:backend`). The smoke script checks health/DB, DTO rejection, and the auth guard.
- Use `npm run seed:dev-admin -w noroset-backend` only for local/dev testing (dev-only; no production guard). There is no backend unit-test or lint script currently configured.
