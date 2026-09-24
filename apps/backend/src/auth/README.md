# Auth module

Backend path: `apps/backend/src/auth`

Simple email/username + password authentication over `ns_users`. There is no
OTP/SMS, phone-first flow, or server-side session/token-revocation table —
those are explicitly out of scope of the core data model
(`noroset-database-implementation.md`, §5). Access tokens are stateless,
HMAC-signed JWT-like tokens (see `../common/security.ts`) with a 7-day
expiry; "logout" simply discards the client's copy.

## Register

```http
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "at-least-10-chars-with-letter-and-number",
  "username": "optional-3-to-50-chars",
  "firstName": "علی",
  "lastName": "رضایی",
  "phoneNumber": "09120000000",
  "gender": "male"
}
```

`gender`: `male` | `female` | `other` | `unspecified`. The new row is created
with `status = 'active'` immediately (no email/phone verification step in
this simplified flow) and `platform_role = 'user'`, unless the email matches
`BOOTSTRAP_ADMIN_EMAIL`, in which case it is created as `super_admin`.

Response sets the shared `noroset_session` httpOnly cookie and also returns
`accessToken` for non-cookie clients.

## Login

```http
POST /auth/login
Content-Type: application/json

{ "identifier": "user@example.com", "password": "..." }
```

`identifier` may be the email or the username.

## Current user

```http
GET /auth/me
Authorization: Bearer <accessToken>
```

## Logout

```http
POST /auth/logout
```
