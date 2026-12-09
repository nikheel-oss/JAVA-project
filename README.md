# RailVista — Railway Reservation Simulation System

An educational full-stack Railway Reservation Simulation platform built with React, TypeScript, Tailwind CSS, Express.js, Drizzle ORM, Cloud SQL (PostgreSQL), and Firebase Authentication.

> **Educational Simulation Notice:** RailVista is strictly an academic and educational demonstration system. Demonstration train schedules, simulated payment gateways, and generated PDF tickets are not connected to any official railway booking system.

---

## Key Modules

1. **Authentication & Security**
   - Google Sign-In via Firebase Auth (`signInWithPopup`) + Email/Password registration and login (`bcryptjs` + JWT).
   - Forgot Password & Reset Password simulation flow, Change Password, and First-Run Admin Claim setup.
   - Role-based authorization (`user` and `admin`) and strict per-user booking privacy.
   - Helmet headers, CORS configuration, and API rate limiting (`express-rate-limit`).

2. **Train Search, Schedules & Route Visualization**
   - Autocomplete station search by station name, city, or code across 16 seeded Indian railway hubs.
   - Intermediate-segment search, time window filters, train type filters, class & fare filters, and sorting.
   - Dedicated Train Details modal with ordered station timeline, platform/halt info, and SVG corridor map.

3. **Interactive Seat Selection & Concurrency Safety**
   - Visual coach layouts for `1A`, `2A`, `3A`, `SL`, and `CC` (berth types: LB, MB, UB, SL, SU, WS, MS, AS).
   - Transactional 10-minute server seat locks (`seat_locks`) and PostgreSQL `pg_advisory_xact_lock` to prevent double-booking.
   - RAC and Waiting List (`WL`) simulation modes.

4. **Server-Side Fare Engine & Simulated Payment Gateway**
   - Authoritative server-side fare computation (`baseFare`, `distanceFare`, `superfastCharge`, `reservationCharge`, `GST`, `convenienceFee`).
   - Demo-only payment methods (`UPI`, `Debit Card`, `Credit Card`, `Net Banking`, `Demo Wallet`) with optional simulated bank decline testing.

5. **Digital Tickets, PNR Enquiry & Cancellations**
   - Unique 10-digit PNR generation, embedded QR verification payload, printable layout, and real client-side PDF download (`jsPDF`).
   - Self-service ticket cancellation with automatic seat release and simulated refund calculation.

6. **Admin Operations Console**
   - Chart.js analytics (daily bookings & class distribution), KPI summary, popular corridors.
   - Manage trains, stations, coaches/seats, live simulation status, users, fare rules, bookings, and feedback.

---

## Project Structure

```text
├── server.ts                   # Express API server & Vite middleware
├── src/
│   ├── db/
│   │   ├── schema.ts           # 17 normalized PostgreSQL tables (Drizzle ORM)
│   │   ├── index.ts            # pg.Pool connection & Drizzle instance
│   │   ├── drizzle.config.ts   # Drizzle Kit configuration
│   │   └── seed.ts             # Idempotent stations, trains, coaches, seats, fares seed
│   ├── lib/
│   │   ├── firebase.ts         # Firebase Web Auth client
│   │   ├── firebase-admin.ts   # Firebase Admin ID token verifier
│   │   └── fare.ts             # Authoritative server-side fare calculator
│   ├── middleware/
│   │   └── auth.ts             # Unified Firebase + JWT auth & role guards
│   ├── context/
│   │   └── AuthContext.tsx     # In-memory auth session & Light/Dark theme state
│   ├── utils/
│   │   └── pdfTicket.ts        # QR code & jsPDF e-ticket generator
│   └── components/             # Modular UI views (Home, Search, Booking, PNR, User, Admin)
```

---

## Local Development & Verification

1. Install dependencies:
   ```bash
   npm install
   ```
2. Push schema to Cloud SQL PostgreSQL (or configured `SQL_*` database):
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
3. Start development server on port 3000:
   ```bash
   npm run dev
   ```
4. Type-check and build production bundle:
   ```bash
   npm run lint
   npm run build
   ```
