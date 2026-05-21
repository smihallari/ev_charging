# EV Charging Station Booking System

A cloud-ready RESTful backend (Spring Boot 3 / Java 17) for discovering EV charging
stations, inspecting connector availability, and reserving charging slots — with
JWT authentication, role-based access control, database-enforced concurrency
protection, and per-request logging suitable for a multi-instance PaaS deployment.

Built for **CCS3341 Cloud Computing** (University of York / CITY College).

---

## Tech stack

| Concern            | Choice                                              |
|--------------------|-----------------------------------------------------|
| Language / runtime | Java 17 (LTS)                                       |
| Framework          | Spring Boot 3.2.5 (Web, Data JPA, Security, Validation) |
| Database           | PostgreSQL                                          |
| Schema migrations  | Flyway                                              |
| Auth               | Spring Security + stateless JWT (jjwt 0.12.5)       |
| Password hashing   | BCrypt                                              |
| Client             | Plain HTML + CSS + vanilla JS, Leaflet.js + OpenStreetMap |
| Build              | Maven                                               |
| PaaS               | Heroku (+ Heroku Postgres add-on)                   |

---

## Architecture at a glance

```
Browser (Leaflet map + JS)  ──HTTP/JSON──►  Spring Boot REST API  ──JPA──►  PostgreSQL
        Bearer JWT                          (stateless, N dynos)            (Flyway schema)
```

- **Stateless tokens.** The JWT carries the user's `role` claim. The auth filter
  builds authorities straight from the token — no session, no per-request DB hit —
  so any dyno can serve any request and the service scales horizontally.
- **Database-enforced concurrency.** A PostgreSQL `GiST EXCLUDE` constraint
  (`btree_gist`) makes it physically impossible to persist two overlapping
  `CONFIRMED` bookings on the same connector, even under simultaneous requests
  hitting different instances. The application also does a friendly pre-check, but
  the database is the final authority.
- **Flyway owns the schema.** Hibernate runs in `validate` mode and only checks
  that the entity mapping matches the migrated tables.

---

## Domain model

- **User** — `username`, BCrypt `password`, `fullName`, `role` (`DRIVER` | `ADMIN`), `enabled`.
- **ChargingStation** — `name`, `address`, `latitude`, `longitude`; has many connectors.
- **Connector** — `type` (`TYPE2` | `CCS` | `CHADEMO` | `TESLA`), optional `powerKw`, belongs to a station.
- **Booking** — `user`, `connector`, `date`, `startTime`, `endTime`, derived
  `startsAt`/`endsAt` timestamps, `status` (`CONFIRMED` | `CANCELLED` | `COMPLETED`),
  `@Version` for optimistic locking.

The booking keeps both the display fields (date / start / end) required by the
spec **and** absolute `starts_at` / `ends_at` timestamps used by the exclusion
constraint and overlap queries.

---

## Business rules enforced

- A driver can only view / modify / cancel **their own** bookings (ownership check
  in the service; admins bypass it).
- A connector cannot be double-booked for an overlapping window (app pre-check +
  DB exclusion constraint → HTTP 409).
- A driver cannot create overlapping bookings for the same period.
- Bookings can be modified or cancelled **only before** the slot begins and only
  while `CONFIRMED`.
- Cancelling is a soft state change (`CONFIRMED` → `CANCELLED`) that frees the slot;
  admins additionally have a hard-delete.

---

## API summary

All `/api/**` endpoints except `/api/auth/**` require a `Bearer` token.

| Method & path                          | Access            | Purpose                                  |
|----------------------------------------|-------------------|------------------------------------------|
| `POST /api/auth/register`              | public            | Self-register (always creates a DRIVER)  |
| `POST /api/auth/login`                 | public            | Obtain a JWT                             |
| `GET  /api/stations`                   | authenticated     | List stations                            |
| `GET  /api/stations/{id}`              | authenticated     | Station details                          |
| `POST/PUT/DELETE /api/stations[/{id}]` | ADMIN             | Manage stations                          |
| `GET  /api/connectors?stationId=`      | authenticated     | List a station's connectors              |
| `GET  /api/connectors/{id}/availability?date=` | authenticated | Occupied slots for a connector on a date |
| `POST/PUT/DELETE /api/connectors[/{id}]` | ADMIN           | Manage connectors                        |
| `POST /api/bookings`                   | authenticated     | Create a booking                         |
| `GET  /api/bookings/me`                | authenticated     | The caller's own bookings                |
| `GET  /api/bookings`                   | ADMIN             | All bookings                             |
| `GET  /api/bookings/{id}`              | owner or ADMIN    | One booking                              |
| `PUT  /api/bookings/{id}`              | owner or ADMIN    | Modify (before start, if CONFIRMED)      |
| `DELETE /api/bookings/{id}`            | owner or ADMIN    | Cancel (soft)                            |
| `DELETE /api/bookings/{id}/purge`      | ADMIN             | Hard-delete                              |

### Quick curl walkthrough

```bash
BASE=http://localhost:8080

# 1. Log in as the seeded driver and capture the token
TOKEN=$(curl -s -X POST $BASE/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"driver01","password":"driver123"}' | jq -r .token)

# 2. Browse stations
curl -s $BASE/api/stations -H "Authorization: Bearer $TOKEN" | jq

# 3. Create a booking (connector 2, tomorrow 14:00–15:00)
curl -s -X POST $BASE/api/bookings \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"connectorId":2,"date":"2026-05-21","startTime":"14:00","endTime":"15:00"}' | jq

# 4. View my bookings
curl -s $BASE/api/bookings/me -H "Authorization: Bearer $TOKEN" | jq
```

---

## Seeded accounts

The Flyway seed (`V2__seed_data.sql`) creates these users (passwords are real
BCrypt hashes):

| Username  | Password   | Role   |
|-----------|------------|--------|
| `admin`   | `admin123` | ADMIN  |
| `driver01`| `driver123`| DRIVER |
| `driver02`| `driver123`| DRIVER |

It also seeds 4 Thessaloniki charging stations with real coordinates, 8 connectors,
and one demo booking for `driver01` (tomorrow, 10:00–11:00) so the map and
availability views have data on first run.

---

## Running locally

### 1. Start PostgreSQL (Docker)

```bash
docker run --name evpg -e POSTGRES_DB=evcharging \
  -e POSTGRES_USER=evuser -e POSTGRES_PASSWORD=evpass \
  -p 5432:5432 -d postgres:16
```

The default datasource in `application.properties` points at exactly this DB, so no
extra config is needed. (Flyway creates the `btree_gist` extension automatically in
`V1`.)

### 2. Run the app

```bash
./mvnw spring-boot:run      # or: mvn spring-boot:run
```

Then open **http://localhost:8080/login.html**, sign in as `driver01` / `driver123`,
and the map loads.

### 3. Build a runnable jar

```bash
mvn clean package
java -jar target/ev-charging-booking.jar
```

---

## Deploying to Heroku

```bash
# one-time
heroku create your-app-name
heroku addons:create heroku-postgresql:essential-0 -a your-app-name
heroku config:set JWT_SECRET="$(openssl rand -base64 48)" -a your-app-name

# deploy
git push heroku main
```

What happens automatically:

- The **Heroku Java buildpack** detects Maven, runs `mvn package`, and reads
  `system.properties` to pin Java 17.
- The **Procfile** boots the jar on the platform-assigned `$PORT`.
- The Postgres add-on injects `JDBC_DATABASE_URL` / `_USERNAME` / `_PASSWORD`, which
  `application.properties` consumes via placeholders.
- **Flyway runs migrations on startup**, creating the schema, the `btree_gist`
  exclusion constraint, and the seed data — so the cloud DB is ready with no manual
  step.

Open it with `heroku open` and append `/login.html`.

### Externalised configuration

Nothing environment-specific is hard-coded. Every deployment-dependent value is read
from an environment variable with a sensible local fallback:

| Variable                            | Purpose                              |
|-------------------------------------|--------------------------------------|
| `PORT`                              | HTTP port (Heroku-assigned)          |
| `JDBC_DATABASE_URL/_USERNAME/_PASSWORD` | Postgres connection (add-on)     |
| `JWT_SECRET`                        | HMAC signing key (≥ 32 bytes)        |
| `JWT_EXPIRATION_MINUTES`            | Token lifetime                       |
| `DB_POOL_SIZE`                      | Hikari pool size                     |
| `DYNO`                              | Instance identifier (for logging)    |

### Multi-instance execution

The service is stateless: authentication state lives entirely in the signed JWT, so
requests can be load-balanced across any number of dynos with no sticky sessions.
Scale out with:

```bash
heroku ps:scale web=3 -a your-app-name
```

Correctness under that fan-out is guaranteed by the database exclusion constraint
rather than by any in-process lock — two dynos racing to book the same slot will
both pass their local pre-check, but only one `INSERT` can satisfy the constraint;
the other is rejected and surfaced as a 409.

---

## Request logging

`RequestLoggingFilter` runs at highest precedence and logs, for every request:
**timestamp, HTTP method, requested URI (with query string), response status,
processing time (ms), and instance identifier**. The instance id (resolved from
`DYNO`, else hostname) is also put in the SLF4J MDC so it appears in every log line.
This satisfies the Task 4 logging requirement and makes it possible to attribute log
lines to a specific dyno in `heroku logs --tail`.

---

## Demonstrating concurrency (for the video cast)

`scripts/concurrency-test.sh` fires N identical booking requests simultaneously and
shows that exactly one returns `201 Created` while the rest return `409 Conflict`:

```bash
./scripts/concurrency-test.sh http://localhost:8080 2 2026-05-21 10
# → 1 success (201), 9 conflicts (409)
```

---

## Project layout

```
src/main/java/eu/citycollege/evcharging/
├── config/      SecurityConfig, InstanceInfo
├── controller/  Auth, Station, Connector, Booking REST endpoints
├── domain/      JPA entities + enums
├── dto/         request/response records
├── exception/   typed exceptions + @RestControllerAdvice handler
├── logging/     RequestLoggingFilter
├── repository/  Spring Data JPA repositories
├── security/    JwtService, JwtAuthenticationFilter, handlers
└── service/     business logic (Auth, Station, Connector, Booking)
src/main/resources/
├── db/migration/  V1 schema (+ GiST constraint), V2 seed data
├── static/        login.html, index.html, app.js, styles.css
└── application.properties
Procfile · system.properties · pom.xml
```

> **Note on the frontend:** the client is intentionally minimal — a working
> Leaflet map, login, station/availability browsing, and booking/cancel flows —
> and is meant to be expanded. The assessment weight and the "juicy" engineering
> sit in the server, the concurrency guarantee, and the cloud deployment.
