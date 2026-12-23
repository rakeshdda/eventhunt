const express = require("express");

const authenticateToken = require("../middleware/auth");

const redisClient = require("../redis");
const pool = require("../db");
const { refundPayment } = require("./payments");

const router = express.Router();

router.get(
  "/events/:eventId/seats",
  authenticateToken,
  async function (req, res) {
    try {
      const eventId = req.params.eventId;
      const userId = req.user.userId;

      const eventResult = await pool.query(
        `SELECT id, total_seats
      FROM events
      WHERE id =$1 AND has_seat =TRUE`,
        [eventId],
      );

      if (eventResult.rows.length === 0) {
        return res.status(404).json({
          message: "Seating event not found",
        });
      }

      const totalSeats = eventResult.rows[0].total_seats;

      const bookingResult = await pool.query(
        `SELECT seat_id
         FROM bookings 
         WHERE event_id = $1
         AND (
           status ='confirmed'
         OR (status ='pending' AND expires_at > NOW()))`,
        [eventId],
      );

      const bookedSeats = new Set(
        bookingResult.rows.map(function (booking) {
          return String(booking.seat_id);
        }),
      );

      const seats = [];

      const seatIds = [];

      for (let i = 1; i <= totalSeats; i++) {
        seatIds.push(String(i));
      }

      const keys = seatIds.map(function (seatId) {
        return `seat:${eventId}:${seatId}`;
      });

      const owners = await redisClient.mGet(keys);

      for (let i = 0; i < totalSeats; i++) {
        const seatId = seatIds[i];

        let status = "available";

        if (bookedSeats.has(seatId)) {
          status = "confirmed";
        } else {
          const owner = owners[i];

          if (owner !== null) {
            if (String(owner) === String(userId)) {
              status = "selected";
            } else {
              status = "locked";
            }
          }
        }

        seats.push({
          seat_id: seatId,
          status: status,
        });
      }
      return res.json({
        event_id: eventId,
        total_seats: totalSeats,
        seats: seats,
      });
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Failed to fetch seat availability",
      });
    }
  },
);

router.post(
  "/events/:eventId/seats/:seatId/lock",
  authenticateToken,
  async function (req, res) {
    try {
      const eventId = req.params.eventId;
      const seatId = req.params.seatId;
      const userId = req.user.userId;

      const eventCheck = await pool.query(
        `SELECT id
        FROM events
        WHERE id =$1
        AND event_date > CURRENT_DATE`,
        [eventId],
      );
      if (eventCheck.rows.length === 0) {
        return res.status(409).json({
          message: "Booking for this event is closed",
        });
      }

      const client = await pool.connect();

      try {
        await client.query("BEGIN");

        await client.query(
          `UPDATE bookings
        SET status ='expired'
        WHERE event_id =$1
        AND seat_id=$2
        AND status ='pending'
        AND expires_at <= NOW()`,
          [eventId, seatId],
        );

        await client.query(
          `UPDATE booking_orders bo
         SET status ='expired'
         WHERE bo.status ='pending'

         AND EXISTS (
         SELECT 1 FROM 
         bookings b 
         WHERE b.order_id = bo.id
         )
         
         AND NOT EXISTS (
         SELECT 1
         FROM bookings b
         WHERE b.order_id =bo.id
         AND b.status <> 'expired'
         )
         AND EXISTS (
         SELECT 1 
         FROM bookings b
         WHERE b.order_id = bo.id
         AND b.event_id =$1
         AND b.seat_id =$2
         )`,
          [eventId, seatId],
        );

        const booking = await client.query(
          `SELECT id
        FROM bookings
        WHERE event_id =$1
        AND  seat_id= $2
        AND status IN ('pending', 'confirmed')
        LIMIT 1`,
          [eventId, seatId],
        );

        await client.query("COMMIT");

        if (booking.rows.length > 0) {
          return res.status(409).json({
            message: "This seat is already booked",
          });
        }
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }

      const result = await redisClient.set(
        `seat:${eventId}:${seatId}`,
        req.user.userId,
        {
          EX: 180,
          NX: true,
        },
      );

      if (result === "OK") {
        const ttl = await redisClient.ttl(`seat:${eventId}:${seatId}`);

        return res.status(200).json({
          message: "Seat locked successfully",
          expiresIn: ttl,
        });
      }

      const owner = await redisClient.get(`seat:${eventId}:${seatId}`);

      if (String(owner) === String(userId)) {
        const ttl = await redisClient.ttl(`seat:${eventId}:${seatId}`);

        return res.status(200).json({
          message: "You already hold this seat",
          expiresIn: ttl,
        });
      }

      return res.status(409).json({
        message: "Seat is already locked",
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({
        message: "Failed to lock seat",
      });
    }
  },
);

router.get("/events/:eventId/seats/:seatId/lock", async function (req, res) {
  try {
    const eventId = req.params.eventId;
    const seatId = req.params.seatId;

    const owner = await redisClient.get(`seat:${eventId}:${seatId}`);

    if (owner == null) {
      return res.status(200).json({
        locked: false,
      });
    }

    const ttl = await redisClient.ttl(`seat:${eventId}:${seatId}`);

    return res.status(200).json({
      locked: true,
      expiresIn: ttl,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      message: "Failed to check seat lock",
    });
  }
});

router.delete(
  "/events/:eventId/seats/:seatId/lock",
  authenticateToken,
  async function (req, res) {
    try {
      const eventId = req.params.eventId;
      const seatId = req.params.seatId;
      const userId = req.user.userId;

      const owner = await redisClient.get(`seat:${eventId}:${seatId}`);

      if (owner === null) {
        return res.status(404).json({
          message: "Seat is currently not locked",
        });
      }

      if (String(owner) !== String(userId)) {
        return res.status(403).json({
          message: "You dont own this seat lock",
        });
      }

      await redisClient.del(`seat:${eventId}:${seatId}`);

      return res.status(200).json({
        message: "Seat lock deleted succesfully",
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({
        message: "Failed to release seat lock",
      });
    }
  },
);

router.post(
  "/events/:eventId/book",
  authenticateToken,
  async function (req, res) {
    const eventId = req.params.eventId;
    const userId = req.user.userId;

    let client;
    try {
      client = await pool.connect();

      await client.query("BEGIN");

      const eventCheck = await client.query(
        `SELECT id, has_seat, price
        FROM events
        WHERE id=$1
        AND event_date > CURRENT_DATE
        AND has_seat =FALSE
        FOR UPDATE`,
        [eventId],
      );

      if (eventCheck.rows.length === 0) {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message: "This event is not available for booking",
        });
      }

      const event = eventCheck.rows[0];

      const orderResult = await client.query(
        `INSERT INTO booking_orders
        (user_id, event_id, total_amount, status, expires_at)
        VALUES ($1, $2, $3, 'pending', NOW() + INTERVAL '10 minutes')
        RETURNING id, user_id, event_id, total_amount, status, expires_at`,
        [userId, eventId, event.price],
      );

      const order = orderResult.rows[0];

      const bookingResult = await client.query(
        `INSERT INTO bookings
      (user_id, event_id, seat_id, order_id, unit_price,  status, expires_at)
      VALUES ($1, $2, NULL, $3, $4, 'pending', NOW() + INTERVAL '10 minutes')
      RETURNING id, user_id, event_id, seat_id, order_id, unit_price,  status, expires_at`,
        [userId, eventId, order.id, event.price],
      );

      const booking = bookingResult.rows[0];

      await client.query("COMMIT");

      return res.status(201).json({
        message: "Booking is created successfully",
        order: order,
        booking: booking,
      });
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (Error) {
          console.error("Rollback failed:", Error);
        }
      }
      console.error(error);

      return res.status(500).json({
        message: "Failed to create booking order",
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  },
);

router.post(
  "/bookings/:id/cancel",
  authenticateToken,
  async function (req, res) {
    const userId = req.user.userId;
    const bookingId = Number(req.params.id);

    if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({
        message: "Invalid booking ID",
      });
    }

    let client;

    try {
      client = await pool.connect();
      await client.query("BEGIN");

      const result = await client.query(
        `SELECT id , order_id, status
        FROM bookings
        WHERE id =$1 AND user_id =$2`,
        [bookingId, userId],
      );

      if (result.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({
          message: "Booking not found",
        });
      }

      let booking = result.rows[0];

      if (booking.status === "cancelled") {
        await client.query("ROLLBACK");
        return res.status(200).json({
          message: "Booking is already cancelled",
        });
      }

      if (booking.status === "confirmed") {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message:
            "This booking is confirmed, use the payment refund endpoint to request a refund.",
        });
      }

      if (booking.status !== "pending") {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message: `Cannot cancel booking with status '${booking.status}'`,
        });
      }

      let cancelledBookings;

      if (booking.order_id !== null) {
        const orderResult = await client.query(
          `SELECT id
          FROM booking_orders
          WHERE id=$1
          FOR UPDATE`,
          [booking.order_id],
        );

        if (orderResult.rows.length === 0) {
          throw new Error("Booking order not found");
        }

        const orderBookings = await client.query(
          `SELECT id, status
          FROM bookings
          WHERE order_id =$1 AND user_id =$2
          ORDER BY id
          FOR UPDATE`,
          [booking.order_id, userId],
        );

        const hasConfirmedBooking = orderBookings.rows.some(function (item) {
          return item.status === "confirmed";
        });

        if (hasConfirmedBooking) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            message:
              "This order contains confirmed bookings. Use the payment refund endpoint for confirmed bookings.",
          });
        }

        const updateResult = await client.query(
          `UPDATE bookings
            SET status ='cancelled',
            expires_at =NULL
            WHERE order_id =$1
            AND user_id =$2
            AND status ='pending'
            RETURNING id`,
          [booking.order_id, userId],
        );

        cancelledBookings = updateResult.rows.map(function (item) {
          return item.id;
        });

        await client.query(
          `UPDATE booking_orders
           SET status = 'cancelled'
          WHERE id = $1
           AND status = 'pending'`,
          [booking.order_id],
        );
      } else {
        const updateResult = await client.query(
          `UPDATE bookings 
          SET status ='cancelled',
          expires_at =NULL
          WHERE id =$1
          AND user_id =$2
          AND status ='pending'
          RETURNING id`,
          [booking.id, userId],
        );

        cancelledBookings = updateResult.rows.map(function (item) {
          return item.id;
        });
      }

      await client.query("COMMIT");

      return res.status(200).json({
        message: "booking order cancelled successfully",
        status: "cancelled",
        cancelledBookingIds: cancelledBookings,
      });
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Rollback failed:", rollbackError);
        }
      }
      console.error(error);

      return res.status(500).json({
        message: "Failed to cancel booking",
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  },
);

router.post(
  "/events/:eventId/checkout",
  authenticateToken,
  async function (req, res) {
    const eventId = req.params.eventId;
    const userId = req.user.userId;
    const seatIds = req.body.seatIds;

    let client;

    try {
      if (
        !Array.isArray(seatIds) ||
        seatIds.length === 0 ||
        seatIds.some(function (id) {
          return typeof id !== "string" || id.trim() === "";
        }) ||
        new Set(seatIds).size !== seatIds.length
      ) {
        return res.status(400).json({
          message: "Please provide valid unique seat IDs",
        });
      }

      const eventResult = await pool.query(
        `SELECT id, price
        FROM events
        WHERE id =$1
        AND has_seat =TRUE
        AND event_date > CURRENT_DATE`,
        [eventId],
      );

      if (eventResult.rows.length === 0) {
        return res.status(409).json({
          message: "Event is not available for booking",
        });
      }

      const ticketPrice = Number(eventResult.rows[0].price);
      const totalAmount = ticketPrice * seatIds.length;

      const redisKeys = seatIds.map(function (seatId) {
        return `seat:${eventId}:${seatId}`;
      });

      const owners = await redisClient.mGet(redisKeys);

      const allLocksOwned = owners.every(function (owner) {
        return String(owner) === String(userId);
      });

      if (!allLocksOwned) {
        return res.status(403).json({
          message: "You must hold the lock for every selected seat",
        });
      }

      client = await pool.connect();
      await client.query("BEGIN");

      const orderResult = await client.query(
        `INSERT INTO booking_orders
      (user_id, event_id, total_amount, status,  expires_at)
      VALUES ($1, $2, $3 , 'pending', NOW() + INTERVAL '10 minutes')
      RETURNING id, user_id, event_id, total_amount, status, expires_at`,
        [userId, eventId, totalAmount],
      );

      const order = orderResult.rows[0];

      const bookings = [];

      for (const seatId of seatIds) {
        const bookingResult = await client.query(
          `INSERT INTO bookings
        (user_id, event_id, seat_id, order_id, unit_price, status, expires_at)
        VALUES($1, $2, $3, $4, $5, 'pending', NOW() + INTERVAL '10 minutes')
        RETURNING  id, seat_id, order_id, unit_price, status, expires_at`,
          [userId, eventId, seatId, order.id, ticketPrice],
        );
        bookings.push(bookingResult.rows[0]);
      }

      const newOwners = await redisClient.mGet(redisKeys);

      const verifyOwners = newOwners.every(function (owner) {
        return String(owner) === String(userId);
      });

      if (!verifyOwners) {
        throw new Error("One or more seat locks expired during checkout");
      }

      await client.query("COMMIT");

      const lockOwner = await redisClient.mGet(redisKeys);

      const keysToDelete = [];

      for (let i = 0; i < redisKeys.length; i++) {
        if (String(lockOwner[i]) === String(userId)) {
          keysToDelete.push(redisKeys[i]);
        }
      }

      if (keysToDelete.length > 0) {
        await redisClient.del(keysToDelete);
      }

      return res.status(201).json({
        message: "Checkout order created successfully",
        order: order,
        bookings: bookings,
      });
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (Error) {
          console.error("Rollback failed:", Error);
        }
      }

      console.error(error);

      if (error.code === "23505") {
        return res.status(409).json({
          message: "One or more selected seat are already booked",
        });
      }

      return res.status(500).json({
        message: "Failed to create checkout order",
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  },
);

router.get("/bookings/my", authenticateToken, async function (req, res) {
  const userId = req.user.userId;

  try {
    const result = await pool.query(
      `SELECT 
      b.id AS booking_id,
      b.order_id,
      b.event_id,
      b.seat_id,
      b.unit_price,
      b.status AS booking_status,
      b.created_at AS booking_created_at,
      
      bo.total_amount,
      bo.status AS order_status,
      
      e.title AS event_title,
      e.event_date,
      e.event_time,
      e.venue,
      e.city,
      e.image_url,
      
      p.id AS payment_id,
      p.amount AS payment_amount,
      p.status AS payment_status,
      
      r.id AS refund_id,
      r.amount AS refund_amount,
      r.status AS refund_status,
      r.processed_at AS refund_processed_at
      
      FROM bookings b
      
      JOIN events e ON e.id= b.event_id
      
      LEFT JOIN booking_orders bo
      ON bo.id = b.order_id
      
      LEFT JOIN LATERAL(
      SELECT id, amount, status
      FROM payments
      WHERE order_id = b.order_id
      AND user_id = b.user_id
      ORDER BY
      CASE
        WHEN status IN ('succeeded', 'refunded') THEN 0
        WHEN status ='pending' THEN 1
        ELSE 2
      END,
       id DESC
      LIMIT 1
      ) p ON true
       
      LEFT JOIN refunds r
       ON r.booking_id = b.id
       
       WHERE b.user_id = $1
       
       ORDER BY e.event_date DESC, b.created_at DESC`,
      [userId],
    );

    return res.status(200).json({
      bookings: result.rows,
    });
  } catch (error) {
    console.error("Failed to fetch user bookings:", error);

    return res.status(500).json({
      message: "Failed to fetch bookings",
    });
  }
});

module.exports = router;
