-- 1. Users
CREATE TABLE users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

-- 2. Events
CREATE TABLE events (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    event_date DATE NOT NULL,
    price NUMERIC(10,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),
    category VARCHAR(255) NOT NULL DEFAULT 'other',
    city VARCHAR(100) NOT NULL,
    venue VARCHAR(255) NOT NULL,
    created_by INTEGER REFERENCES users(id),
    image_url TEXT,
    has_seat BOOLEAN DEFAULT FALSE,
    total_seats INTEGER,
    event_time TIME
);

-- 3. Booking Orders
CREATE TABLE booking_orders (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    event_id INTEGER NOT NULL,
    total_amount NUMERIC(20,2) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ
);

-- 4. Bookings
CREATE TABLE bookings (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    event_id INTEGER NOT NULL REFERENCES events(id),
    seat_id VARCHAR(10),
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP,
    order_id INTEGER REFERENCES booking_orders(id),
    unit_price NUMERIC(10,2)
);

-- Prevent multiple active bookings for the same seat
CREATE UNIQUE INDEX unique_active_event_seat
ON bookings (event_id, seat_id)
WHERE status IN ('pending', 'confirmed');

-- 5. Payments
CREATE TABLE payments (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    booking_id INTEGER REFERENCES bookings(id),
    amount NUMERIC(10,2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    idempotency_key VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    refund_idempotency_key VARCHAR(255) UNIQUE,
    refund_status VARCHAR(255),
    refunded_at TIMESTAMP,
    order_id INTEGER REFERENCES booking_orders(id),

    UNIQUE (user_id, idempotency_key)
);

-- Prevent multiple active payments for one booking
CREATE UNIQUE INDEX one_active_payment_per_booking
ON payments (booking_id)
WHERE status IN ('pending', 'succeeded');

-- Prevent multiple active payments for one order
CREATE UNIQUE INDEX one_active_payment_per_order
ON payments (order_id)
WHERE status IN ('pending', 'succeeded');

-- 6. Refunds
CREATE TABLE refunds (
    id SERIAL PRIMARY KEY,
    payment_id INTEGER NOT NULL REFERENCES payments(id),
    order_id INTEGER NOT NULL REFERENCES booking_orders(id),
    booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id),
    amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'succeeded', 'failed')),
    idempotency_key VARCHAR(255) NOT NULL UNIQUE,
    gateway_refund_id VARCHAR(255),
    created_at TIMESTAMP DEFAULT NOW(),
    processed_at TIMESTAMP
);
