import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    phone: text('phone').default(''),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('user'), // 'user' | 'admin'
    isActive: boolean('is_active').notNull().default(true),
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at'),
    favoriteRoutes: text('favorite_routes').default('[]'),
    recentSearches: text('recent_searches').default('[]'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_users_email').on(table.email)]
);

// 2. Admins
export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  department: text('department').notNull().default('Operations & Dispatch'),
  permissionsLevel: text('permissions_level').notNull().default('SUPER_ADMIN'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Stations
export const stations = pgTable(
  'stations',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    state: text('state').notNull(),
    zone: text('zone').notNull().default('NR'),
    platforms: integer('platforms').notNull().default(4),
    latitude: doublePrecision('latitude').default(28.6139),
    longitude: doublePrecision('longitude').default(77.209),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_stations_code').on(table.code)]
);

// 4. Trains
export const trains = pgTable(
  'trains',
  {
    id: serial('id').primaryKey(),
    trainNumber: text('train_number').notNull().unique(),
    name: text('name').notNull(),
    trainType: text('train_type').notNull().default('Superfast'), // Rajdhani | Shatabdi | Vande Bharat | Superfast | Express
    sourceStationId: integer('source_station_id')
      .references(() => stations.id)
      .notNull(),
    destinationStationId: integer('destination_station_id')
      .references(() => stations.id)
      .notNull(),
    departureTime: text('departure_time').notNull(), // HH:MM
    arrivalTime: text('arrival_time').notNull(), // HH:MM
    durationMinutes: integer('duration_minutes').notNull(),
    distanceKm: integer('distance_km').notNull(),
    operatingDays: text('operating_days').notNull().default('Mon,Tue,Wed,Thu,Fri,Sat,Sun'),
    isActive: boolean('is_active').notNull().default(true),
    isDemoData: boolean('is_demo_data').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_trains_number').on(table.trainNumber)]
);

// 5. Train Routes (Ordered intermediate stops)
export const trainRoutes = pgTable(
  'train_routes',
  {
    id: serial('id').primaryKey(),
    trainId: integer('train_id')
      .references(() => trains.id, { onDelete: 'cascade' })
      .notNull(),
    stationId: integer('station_id')
      .references(() => stations.id)
      .notNull(),
    stopOrder: integer('stop_order').notNull(),
    arrivalTime: text('arrival_time').notNull(),
    departureTime: text('departure_time').notNull(),
    haltMinutes: integer('halt_minutes').notNull().default(2),
    distanceFromSourceKm: integer('distance_from_source_km').notNull().default(0),
    platformNumber: text('platform_number').notNull().default('1'),
    dayNumber: integer('day_number').notNull().default(1),
  },
  (table) => [index('idx_train_routes_train').on(table.trainId, table.stopOrder)]
);

// 6. Train Schedules (Date-specific live simulation status)
export const trainSchedules = pgTable(
  'train_schedules',
  {
    id: serial('id').primaryKey(),
    trainId: integer('train_id')
      .references(() => trains.id, { onDelete: 'cascade' })
      .notNull(),
    journeyDate: text('journey_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('On Time'), // On Time | Delayed | Cancelled
    delayMinutes: integer('delay_minutes').notNull().default(0),
    currentStationCode: text('current_station_code').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('idx_train_schedule_date').on(table.trainId, table.journeyDate)]
);

// 7. Coaches
export const coaches = pgTable(
  'coaches',
  {
    id: serial('id').primaryKey(),
    trainId: integer('train_id')
      .references(() => trains.id, { onDelete: 'cascade' })
      .notNull(),
    coachCode: text('coach_code').notNull(), // e.g., A1, B1, S1, H1, C1
    travelClass: text('travel_class').notNull(), // 1A | 2A | 3A | SL | CC
    totalSeats: integer('total_seats').notNull(),
    coachOrder: integer('coach_order').notNull().default(1),
  },
  (table) => [uniqueIndex('idx_coach_train_code').on(table.trainId, table.coachCode)]
);

// 8. Seats
export const seats = pgTable(
  'seats',
  {
    id: serial('id').primaryKey(),
    coachId: integer('coach_id')
      .references(() => coaches.id, { onDelete: 'cascade' })
      .notNull(),
    seatNumber: integer('seat_number').notNull(),
    berthType: text('berth_type').notNull(), // LB | MB | UB | SL | SU | WS | MS | AS
    isWindow: boolean('is_window').notNull().default(false),
  },
  (table) => [uniqueIndex('idx_seat_coach_num').on(table.coachId, table.seatNumber)]
);

// 9. Saved Passengers
export const passengers = pgTable('passengers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  age: integer('age').notNull(),
  gender: text('gender').notNull(),
  berthPreference: text('berth_preference').default('No Preference'),
  seatPreference: text('seat_preference').default('Any'),
  contactPhone: text('contact_phone').default(''),
  contactEmail: text('contact_email').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Bookings
export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    pnr: text('pnr').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    trainId: integer('train_id')
      .references(() => trains.id)
      .notNull(),
    scheduleId: integer('schedule_id').references(() => trainSchedules.id),
    sourceStationId: integer('source_station_id')
      .references(() => stations.id)
      .notNull(),
    destinationStationId: integer('destination_station_id')
      .references(() => stations.id)
      .notNull(),
    journeyDate: text('journey_date').notNull(),
    travelClass: text('travel_class').notNull(),
    bookingStatus: text('booking_status').notNull().default('CONFIRMED'), // CONFIRMED | RAC | WL | CANCELLED | PENDING
    baseFare: doublePrecision('base_fare').notNull(),
    distanceFare: doublePrecision('distance_fare').notNull(),
    classCharge: doublePrecision('class_charge').notNull(),
    reservationCharge: doublePrecision('reservation_charge').notNull(),
    taxAmount: doublePrecision('tax_amount').notNull(),
    convenienceFee: doublePrecision('convenience_fee').notNull(),
    totalFare: doublePrecision('total_fare').notNull(),
    contactEmail: text('contact_email').notNull(),
    contactPhone: text('contact_phone').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_bookings_user').on(table.userId),
    index('idx_bookings_pnr').on(table.pnr),
    index('idx_bookings_train_date').on(table.trainId, table.journeyDate),
  ]
);

// 11. Booking Passengers
export const bookingPassengers = pgTable(
  'booking_passengers',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    passengerId: integer('passenger_id').references(() => passengers.id),
    trainId: integer('train_id')
      .references(() => trains.id)
      .notNull(),
    journeyDate: text('journey_date').notNull(),
    fullName: text('full_name').notNull(),
    age: integer('age').notNull(),
    gender: text('gender').notNull(),
    berthPreference: text('berth_preference').default('No Preference'),
    coachCode: text('coach_code').default(''),
    seatId: integer('seat_id').references(() => seats.id),
    seatNumber: integer('seat_number'),
    berthType: text('berth_type').default(''),
    passengerStatus: text('passenger_status').notNull().default('CNF'), // CNF | RAC | WL | CAN
    waitlistPosition: integer('waitlist_position'),
  },
  (table) => [index('idx_bp_train_date_seat').on(table.trainId, table.journeyDate, table.seatId)]
);

// 12. Payments
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    transactionId: text('transaction_id').notNull().unique(),
    paymentMethod: text('payment_method').notNull(), // UPI | DEBIT_CARD | CREDIT_CARD | NET_BANKING | DEMO_WALLET
    amount: doublePrecision('amount').notNull(),
    status: text('status').notNull().default('SUCCESS'), // SUCCESS | FAILED | REFUNDED | PENDING
    gatewayReference: text('gateway_reference').notNull(),
    isSimulated: boolean('is_simulated').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_payments_booking').on(table.bookingId)]
);

// 13. Cancellations
export const cancellations = pgTable('cancellations', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  cancellationRef: text('cancellation_ref').notNull().unique(),
  reason: text('reason').notNull().default('Change in travel plans'),
  originalAmount: doublePrecision('original_amount').notNull(),
  cancellationCharge: doublePrecision('cancellation_charge').notNull(),
  refundAmount: doublePrecision('refund_amount').notNull(),
  refundStatus: text('refund_status').notNull().default('PROCESSED'), // PROCESSED | PENDING
  cancelledAt: timestamp('cancelled_at').defaultNow().notNull(),
});

// 14. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').notNull().default('BOOKING'), // BOOKING | CANCELLATION | ALERT | SYSTEM
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_user').on(table.userId)]
);

// 15. Feedback
export const feedback = pgTable('feedback', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  rating: integer('rating').notNull().default(5),
  message: text('message').notNull(),
  status: text('status').notNull().default('NEW'), // NEW | REVIEWED
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. Seat Locks
export const seatLocks = pgTable(
  'seat_locks',
  {
    id: serial('id').primaryKey(),
    trainId: integer('train_id')
      .references(() => trains.id, { onDelete: 'cascade' })
      .notNull(),
    journeyDate: text('journey_date').notNull(),
    seatId: integer('seat_id')
      .references(() => seats.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lockToken: text('lock_token').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('idx_seat_lock_unique').on(table.trainId, table.journeyDate, table.seatId)]
);

// 17. Fare Rules
export const fareRules = pgTable('fare_rules', {
  id: serial('id').primaryKey(),
  travelClass: text('travel_class').notNull().unique(), // 1A | 2A | 3A | SL | CC
  className: text('class_name').notNull(),
  baseFare: doublePrecision('base_fare').notNull(),
  perKmRate: doublePrecision('per_km_rate').notNull(),
  reservationCharge: doublePrecision('reservation_charge').notNull(),
  superfastCharge: doublePrecision('superfast_charge').notNull(),
  gstPercent: doublePrecision('gst_percent').notNull(),
  convenienceFee: doublePrecision('convenience_fee').notNull(),
  cancellationFeePercent: doublePrecision('cancellation_fee_percent').notNull().default(15),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const trainsRelations = relations(trains, ({ one, many }) => ({
  sourceStation: one(stations, {
    fields: [trains.sourceStationId],
    references: [stations.id],
  }),
  destinationStation: one(stations, {
    fields: [trains.destinationStationId],
    references: [stations.id],
  }),
  routes: many(trainRoutes),
  coaches: many(coaches),
  schedules: many(trainSchedules),
}));

export const coachesRelations = relations(coaches, ({ one, many }) => ({
  train: one(trains, {
    fields: [coaches.trainId],
    references: [trains.id],
  }),
  seats: many(seats),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  user: one(users, {
    fields: [bookings.userId],
    references: [users.id],
  }),
  train: one(trains, {
    fields: [bookings.trainId],
    references: [trains.id],
  }),
  passengers: many(bookingPassengers),
  payments: many(payments),
}));
