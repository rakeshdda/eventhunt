# EventHunt 🎟️

Event ticket booking where two people can't book the same seat.

**Live:** https://eventhunt.tech
**Source Code:** https://github.com/rakeshdda/eventhunt

**Demo login:** `demo1@eventhunt.demo` / `DemoPassword`

Open a second browser window as `demo2@eventhunt.demo` / `DemoPassword` to watch seats lock in real time. Demo accounts skip the email OTP.

---

## Demo

_GIF coming soon._

## Why it's interesting

- **Concurrency:** Atomic Redis seat locking (`SET NX EX`) prevents multiple users from holding the same seat simultaneously. Locks expire automatically using TTL.
- **Payment idempotency:** Payments use an `Idempotency-Key`, enforced through a unique `(user_id, idempotency_key)` constraint. Retrying a completed request returns the existing payment result instead of creating another payment.
- **Partial refunds:** Each booking can be cancelled and refunded independently. Payment status changes to `refunded` only when the total successful refunds cover the original payment amount.
- **Refund idempotency:** Refund requests use idempotency keys. Successful requests return the existing result on retry, while failed refunds can be retried with a new key.
- **Transactional consistency:** PostgreSQL transactions and row-level locking help protect booking and refund operations from conflicting updates.
- **Authentication:** Email OTP verification, hashed OTPs, attempt lockouts, bcrypt password hashing, and httpOnly cookie-based JWT sessions.

## Features

- Browse events and filter by city.
- User registration and login with email OTP.
- Event creation and poster uploads.
- Interactive seat selection.
- Temporary seat locking with Redis.
- Checkout and booking confirmation.
- My Bookings and cancellation workflows.

## Architecture

```text
Browser
   |
   v
Express Application
   |
   +------ PostgreSQL (Neon)
   |
   +------ Redis
   |
   +------ Cloudinary
   |
   +------ Resend
```

The Express application serves both the frontend and backend API from the same origin.

## Design decisions

### Why Redis for seat locking?

Seat locks are temporary. Redis supports atomic operations such as `SET key value NX EX ttl`, ensuring that only one user can acquire a particular seat lock at a time.

### Why PostgreSQL as well?

Redis handles temporary locks, while PostgreSQL stores permanent booking information. The database remains the source of truth for confirmed bookings.

### What happens when a user abandons checkout?

Redis automatically expires the seat lock after its TTL, making the seat available again.

### Why use idempotency?

Payment and booking requests can be retried. Idempotency helps prevent duplicate processing when the same request is submitted more than once. A declined payment needs a fresh key, while a network error reuses the old one.

### Why one origin for frontend and API?

Express serves both, so httpOnly cookies work with `SameSite=Lax` and no CORS setup.

## Tech stack

- **Backend:** Node.js, Express
- **Database:** PostgreSQL (Neon)
- **Temporary storage and locking:** Redis
- **Frontend:** HTML, CSS, JavaScript
- **Image uploads:** Cloudinary
- **Email:** Resend
- **Deployment:** Render

## Run locally

Clone the repository and install dependencies:

```bash
git clone https://github.com/rakeshdda/eventhunt.git
cd eventhunt
npm install
```

Create a `.env` file using the environment variables listed below. Configure your PostgreSQL and Redis connections.

Create the database tables:

```bash
psql "$DATABASE_URL" -f schema.sql
```

Start the application:

```bash
npm start
```

Open http://localhost:3000 in your browser.

## Environment variables

| Variable                | Purpose                     |
| ----------------------- | --------------------------- |
| `DATABASE_URL`          | PostgreSQL connection       |
| `REDIS_URL`             | Redis connection            |
| `JWT_SECRET`            | JWT signing secret          |
| `OTP_SECRET`            | OTP hashing secret          |
| `RESEND_API_KEY`        | Email service API key       |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary account          |
| `CLOUDINARY_API_KEY`    | Cloudinary API key          |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret       |
| `DEMO_EMAILS`           | Demo accounts that skip OTP |

## Known limitations

- **Payments and refunds are simulated.** No real money moves; gateway responses are mocked.
- A server crash between the gateway response and the database update could leave a payment or refund in a `pending` state. A production system would use signed webhooks and a reconciliation job to recover these operations.
- **Free hosting:** The first request after inactivity can take 30+ seconds because of service spin-up.
- **Rate limiting:** Rate limits are stored in memory per application instance, while authentication lockouts are tracked per email.
