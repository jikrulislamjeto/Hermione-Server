# Kindora — API Server

Express + MongoDB REST API for **Kindora**, a social development events platform. The server owns event and participation data, verifies Better Auth-issued JWTs using the client's public JWKS, and enforces validation, ownership, and duplicate-join rules. It never trusts client-supplied creator identity.

- **Client repository:** `E:\PH_14_Projects\Hermione-client` (Next.js 16 + Better Auth)
- **Base URL (local):** `http://localhost:5000`

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js 20+ (ES modules, tested on Node 24) |
| Framework | Express 5 |
| Database | MongoDB (official `mongodb` driver — no ODM) |
| Auth | Bearer JWT verification via `jose` against Better Auth JWKS (`EdDSA` / Ed25519) |
| Middleware | `cors` (origin allowlist), `express.json` (1 MB limit), custom error handler |
| Tests | Node's built-in test runner (`node --test`) + live integration script |

---

## Project Structure

```
index.js                          # Entry point: connect DB, start HTTP server
src/
  app.js                          # Express app: CORS, JSON, health routes, routers, error handlers
  config/
    env.js                        # Reads + validates environment variables
    db.js                         # MongoDB connection, collections, index creation
  middleware/
    auth.js                       # requireAuth / optionalAuth / verifyToken (JWKS)
    error.js                      # 404 handler + centralised error handler
  validators/
    event.validator.js            # EVENT_TYPES, event payload and profile payload validation
  services/
    event.serializer.js           # Public response shapes (no private fields)
  controllers/
    event.controller.js           # Create, list, recent, details, update, delete
    joined.controller.js          # Join event, list joined events
    user.controller.js            # Get/update current user profile
  routes/
    event.routes.js               # /api/events
    joined.routes.js              # /api/joined-events
    user.routes.js                # /api/users
  utils/
    http.js                       # HttpError, asyncHandler, URL/ObjectId helpers
test/
  unit.test.js                    # Validator, serializer and helper unit tests
scripts/
  e2e.mjs                         # Live end-to-end integration test (creates + cleans its own data)
  seed-events.mjs                 # Idempotent sample-event seeder using the real auth + API flow
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in real values:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `MONGODB_URI` | Yes | — | MongoDB connection string. The server exits on start if missing. |
| `DB_NAME` | No | `hermionedb` | Database name. Must match the Better Auth database used by the client. |
| `PORT` | No | `5000` | Port the Express server listens on. |
| `BETTER_AUTH_URL` | No | `http://localhost:3000` | Origin of the Next.js client. JWKS is fetched from `${BETTER_AUTH_URL}/api/auth/jwks`. |
| `CORS_ORIGIN` | No | `http://localhost:3000` | Comma-separated list of allowed browser origins. |
| `JWT_ALGORITHMS` | No | `EdDSA` | Comma-separated accepted JWT algorithms (Better Auth JWT plugin signs with EdDSA). |
| `JWT_ISSUER` | No | value of `BETTER_AUTH_URL` | Expected `iss` claim. |
| `JWT_AUDIENCE` | No | value of `BETTER_AUTH_URL` | Expected `aud` claim. |
| `SEED_ORGANIZER_NAME` | No | `Kindora Community Team` | Organizer display name used by `npm run seed`. |
| `SEED_ORGANIZER_EMAIL` | For seeding | — | Organizer email used by `npm run seed` (created on first run, signed in on later runs). |
| `SEED_ORGANIZER_PASSWORD` | For seeding | — | Organizer password used by `npm run seed` (must meet Better Auth rules: uppercase, lowercase, 6+ characters). |

> Never commit `.env`. Only `.env.example` is tracked.

---

## Installation & Running

```bash
npm install
npm run dev      # node --watch index.js
# or
npm start
```

On startup the server connects to MongoDB, ensures indexes, logs `Connected to MongoDB database "hermionedb"`, and listens on `PORT`.

**Important:** The client (`next dev` / `next start`) must be reachable at `BETTER_AUTH_URL` so this server can fetch the JWKS from `/api/auth/jwks` when verifying tokens.

### Scripts

| Script | Purpose |
| --- | --- |
| `npm start` | Start the API server. |
| `npm run dev` | Start with file watching. |
| `npm test` | Run unit tests (`node --test`, no DB or servers needed). |
| `npm run test:e2e` | Run the live integration suite against the running client (port 3000) and server (port 5000). |
| `npm run seed` | Create six realistic upcoming sample events through Better Auth + the real event API. Idempotent: skips titles the organizer already has upcoming. Requires both servers running and the `SEED_ORGANIZER_*` variables. |

### Sample Events (`npm run seed`)

The seeder signs up (or signs in) the organizer account via `${CLIENT_URL}/api/auth`, requests a Better Auth JWT, and calls `POST /api/events` with that bearer token — so every sample event has a real MongoDB `_id`, creator snapshot, and validation history like any user-created event. Nothing is hardcoded in the frontend. Run it after both the client and server are up:

```bash
npm run seed
```

Use `CLIENT_URL` / `API_URL` to override the default `http://localhost:3000` and `http://localhost:5000` endpoints.

---

## API Documentation

All responses are JSON. Errors use the shape:

```json
{ "message": "Human readable error", "errors": { "field": "Field-level message (optional)" } }
```

Authenticated endpoints expect:

```http
Authorization: Bearer <Better Auth JWT>
```

`EVENT_TYPES` accepted values: `Cleanup`, `Plantation`, `Donation`, `Blood Donation`, `Food Distribution`, `Neighborhood Improvement`, `Education`, `Other`.

### Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Service check → `{ "status": "ok", "service": "Kindora API" }` |
| `GET` | `/api/health` | Public | Same as `/` |

### Events

#### `POST /api/events` — Create an event

- **Auth:** Required. Creator fields (`creatorId`, `creatorName`, `creatorEmail`, `creatorImage`) are taken from the verified token/user record, never from the request body.
- **Body:**

```json
{
  "title": "Winter Clothes Distribution — Mirpur 10",
  "description": "Collecting and distributing warm clothes to families in need.",
  "eventType": "Donation",
  "thumbnail": "https://example.com/cover.jpg",
  "location": "Mirpur 10, Dhaka",
  "eventDate": "2027-01-15T10:00:00.000Z"
}
```

- **Validation:** `title` 3–120 chars; `description` 10–3000 chars; `eventType` must be in `EVENT_TYPES`; `thumbnail` valid `http(s)` URL or safe local path starting with `/events/` (no `..`, `//`, query/hash, or other schemes); `location` 2–160 chars; `eventDate` valid ISO date in the future. Strings are trimmed.
- **Responses:** `201` `{ message, event }` · `400` validation errors · `401` missing/invalid token.

#### `GET /api/events` — List events

- **Auth:** Optional. Public listing returns **upcoming** events (`eventDate >= now`) sorted ascending by event date.
- **Query parameters:**
  - `search` — case-insensitive regex match on `title`, `location`, or `description` (user input is regex-escaped).
  - `type` — exact event type filter.
  - `mine=true` — **requires auth** (`401` if no valid token); returns all events created by the authenticated user (including past ones), sorted ascending by event date.
- **Response:** `200` array of event objects.

```json
[
  {
    "id": "6b33f7bf5e7a13beec8defee",
    "title": "Winter Clothes Distribution — Mirpur 10",
    "description": "Collecting and distributing warm clothes to families in need.",
    "eventType": "Donation",
    "thumbnail": "https://example.com/cover.jpg",
    "location": "Mirpur 10, Dhaka",
    "eventDate": "2027-01-15T10:00:00.000Z",
    "creatorId": "6b33f5f782b0703a3faaf15b",
    "creatorName": "Amina Rahman",
    "creatorEmail": "amina@example.com",
    "creatorImage": "https://example.com/amina.jpg",
    "participantCount": 0,
    "createdAt": "2026-12-30T10:00:00.000Z",
    "updatedAt": "2026-12-30T10:00:00.000Z"
  }
]
```

#### `GET /api/events/recent` — Six nearest upcoming events

- **Auth:** Public.
- **Behaviour:** `events.find({ eventDate: { $gte: now } }).sort({ eventDate: 1 }).limit(6)` — used by the home page.
- **Response:** `200` array of up to 6 event objects.

#### `GET /api/events/:id` — Event details

- **Auth:** Optional. When a valid Bearer token is supplied, `isJoined` reflects that user.
- **Responses:** `200`:

```json
{
  "event": { "...": "event object" },
  "participants": [
    { "userId": "6b33f5f782b0703a3faaf15b", "name": "Rafiq Hasan", "image": null, "joinedAt": "2026-12-30T11:00:00.000Z" }
  ],
  "isJoined": false
}
```

- **Errors:** `400` invalid ObjectId · `404` event not found.

#### `PATCH /api/events/:id` — Update an event

- **Auth:** Required; **owner only** (`creatorId === req.user.id`).
- **Body:** Any subset of `title`, `description`, `eventType`, `thumbnail`, `location`, `eventDate`. Provided fields are validated with the same rules as creation; an `eventDate` in the past is rejected. An empty body returns `400` (`errors.form`).
- **Responses:** `200` `{ message, event }` · `400` invalid id/validation · `401` · `403` not owner · `404` not found.

#### `DELETE /api/events/:id` — Delete an event

- **Auth:** Required; **owner only**.
- **Behaviour:** Deletes the event and cascades removal of its `joined_events` records.
- **Responses:** `200` `{ message }` · `400` invalid id · `401` · `403` not owner · `404` not found.

#### `POST /api/events/:id/join` — Join an event

- **Auth:** Required. The participant identity is derived from the token.
- **Behaviour:** Rejects past events (`400`), missing events (`404`), and duplicate joins (`409`, also enforced by the unique `{ eventId, userId }` index with duplicate-key handling). On success inserts into `joined_events` and increments `participantCount`.
- **Responses:** `201` `{ message, participantCount }` · `400` invalid id or past event · `401` · `404` · `409` already joined.

### Joined Events

#### `GET /api/joined-events` — Current user's joined events

- **Auth:** Required.
- **Behaviour:** Loads `joined_events` for `req.user.id`, resolves the live event documents, adds `joinedAt`, and sorts ascending by `eventDate`. Deleted events are excluded automatically.
- **Response:** `200` array of event objects with an extra `joinedAt` field.

### Users

#### `GET /api/users/me` — Current user profile

- **Auth:** Required.
- **Response:** `200` `{ user }` where `user = { id, name, email, image, createdAt }`. No password or account fields are exposed, and there is no public user-listing endpoint.

#### `PATCH /api/users/me` — Update current user profile

- **Auth:** Required.
- **Body:** `name` (2–80 chars) and/or `image` (valid `http(s)` URL, or `null`/empty string to clear). At least one field is required. Only the authenticated user's record is modified.
- **Side effects:** Denormalised `creatorName`/`creatorImage` on the user's events and `userName`/`userImage` on their `joined_events` rows are updated so event and participant lists stay in sync.
- **Responses:** `200` `{ message, user }` · `400` validation · `401`.

---

## Authentication & JWT Verification

1. The Next.js client uses **Better Auth** with the **JWT plugin** (EdDSA / Ed25519 key pair). Public keys are published at `${BETTER_AUTH_URL}/api/auth/jwks`; short-lived tokens are issued at `${BETTER_AUTH_URL}/api/auth/token` (requires the session cookie).
2. `src/middleware/auth.js` creates a remote JWKS resolver with `jose.createRemoteJWKSet` and verifies each Bearer token with `jwtVerify`, checking signature, `issuer`, `audience`, and `exp` (algorithms restricted by `JWT_ALGORITHMS`).
3. The verified `sub` claim is used to look up the user in Better Auth's `user` collection (`_id` as ObjectId or a string `id`). Missing/invalid/expired tokens or deleted users receive `401`.
4. `requireAuth` guards all mutating and private routes; `optionalAuth` enriches `GET /api/events/:id` with `isJoined`. Identity is **always** derived from the token — never from request bodies.
5. Ownership checks prevent non-owners from updating or deleting events (`403`).

---

## Database Collections & Indexes

| Collection | Managed by | Purpose |
| --- | --- | --- |
| `user`, `session`, `account`, `verification` | Better Auth (client) | Auth identities and sessions. Server only reads `user`. |
| `events` | Server | Event documents with creator snapshot and `participantCount`. |
| `joined_events` | Server | One document per participant per event (includes `joinedAt` and snapshot fields). |

Indexes created on startup:

- `events`: `{ eventDate: 1 }`, `{ creatorId: 1, eventDate: 1 }`, `{ eventType: 1, eventDate: 1 }`
- `joined_events`: `{ eventId: 1 }`, `{ userId: 1 }`, **unique** `{ eventId: 1, userId: 1 }` (`unique_event_user`)

---

## Testing

```bash
npm test          # 11 unit tests: validators, serializers, HTTP helpers (no network/DB)
npm run test:e2e  # 65 live checks: auth, JWT, events, joins, ownership, profile
```

`npm run test:e2e` expects the Next.js client on `http://localhost:3000` and this server on `http://localhost:5000`, reads `MONGODB_URI`/`DB_NAME` from `.env`, and cleans up every test user/event it creates. It verifies:

- Password policy (uppercase + min length), signup/login, duplicate email rejection, session persistence, invalid credentials, token issuance, JWT `iss`/`aud`/`exp`, JWKS availability, logout invalidating token issuance.
- `401` for missing/invalid tokens on protected endpoints, create validation (past date, invalid type), creator fields from JWT.
- `GET /api/events/recent` limit of 6, ascending sort, exclusion of past events; public listing excludes past events; search/type filters.
- Event details for visitors and joined users, participant list, participant count, duplicate join `409`, joining past events rejected.
- Joined events sorted by event date with `joinedAt`.
- Ownership: other users get `403` on update/delete; owner can update/delete; invalid id `400`; unknown id `404`; `mine=true` scoping.
- Profile read/update, no password field exposed, validation errors, propagation to event/participant displays, isolation between users.
- Event deletion cascade and logout.

---

## Deployment

1. Provision a MongoDB database (e.g. MongoDB Atlas) and allow access from your hosting provider.
2. Deploy this Express server to a Node-compatible host (Render, Railway, Fly.io, a VPS, etc.). Set environment variables:
   - `MONGODB_URI`, `DB_NAME`
   - `BETTER_AUTH_URL=https://<your-client-domain>`
   - `CORS_ORIGIN=https://<your-client-domain>`
   - `JWT_ALGORITHMS=EdDSA`
   - `PORT` (if required by the host; many hosts inject it automatically)
3. Start command: `npm start` (Node 20+).
4. Deploy the Next.js client with `NEXT_PUBLIC_API_URL=https://<your-api-domain>` and the same `BETTER_AUTH_URL=https://<your-client-domain>` so JWT `iss`/`aud` match on both sides.
5. Ensure the API host allows outbound HTTPS to the client's `/api/auth/jwks` endpoint, and that the client origin is in `CORS_ORIGIN`.
6. Verify `GET https://<your-api-domain>/api/health` returns `{ "status": "ok" }`.

---

## Notes & Limitations

- Google OAuth is configured on the **client** (Better Auth). The server needs no Google credentials; it only verifies Better Auth JWTs.
- No event image upload endpoint is provided; `thumbnail` is a validated `http(s)` URL or safe local `/events/...` path (served from the client's `public/events/` folder) stored as-is.
- A `joined_events` row keeps a snapshot of event fields for convenience, but `GET /api/joined-events` resolves live event documents so updated or deleted events are reflected correctly.
- There is no public endpoint to list all users or fetch arbitrary profiles; only the authenticated user's own profile is exposed.
