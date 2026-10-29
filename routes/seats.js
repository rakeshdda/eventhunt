const express = require("express");

const authenticateToken = require("../middleware/auth");

const redisClient = require("../redis");
const pool = require("../db");
const { refundPayment } = require("./payments");

const router = express.Router();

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

      const booking = await pool.query(
        `SELECT id
        FROM bookings
        WHERE event_id =$1
        AND  seat_id= $2
        AND status IN ('pending', 'confirmed')
        LIMIT 1`,
        [eventId, seatId],
      );

      if (booking.rows.length > 0) {
        return res.status(409).json({
          message: "This seat is already booked",
        });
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
        return res.status(200).json({
          message: "Seat locked successfully",
        });
      }

      const owner = await redisClient.get(`seat:${eventId}:${seatId}`);

      if (String(owner) === String(userId)) {
        return res.status(200).json({
          message: "You already hold this seat",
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
  "/events/:eventId/seats/:seatId/confirm",
  authenticateToken,
  async function (req, res) {
    const eventId = req.params.eventId;
    const seatId = req.params.seatId;
    const userId = req.user.userId;

    let client;

    try {
      const eventCheck = await pool.query(
        `SELECT id
        FROM events
        WHERE id =$1
        AND event_date > CURRENT_DATE`,
        [eventId],
      );
      if (eventCheck.rows.length === 0) {
        return res.status(409).json({
          message: "This event has already started or does not exist",
        });
      }

      const existingBooking = await pool.query(
        `SELECT id
         FROM bookings
         WHERE event_id = $1
         AND seat_id = $2
         AND status IN ('pending', 'confirmed')
          LIMIT 1`,
        [eventId, seatId],
      );

      if (existingBooking.rows.length > 0) {
        return res.status(409).json({
          message: "This seat is already booked",
        });
      }
      const owner = await redisClient.get(`seat:${eventId}:${seatId}`);

      if (owner === null || String(owner) !== String(userId)) {
        return res.status(403).json({
          message: "You do not own this seat lock",
        });
      }

      client = await pool.connect();

      await client.query("BEGIN");

      const result = await client.query(
        `INSERT INTO bookings (user_id, event_id, seat_id, status, expires_at)
      VALUES ($1, $2, $3, $4, NOW() + INTERVAL '6 hours')
      RETURNING id, user_id, event_id, seat_id, status, created_at, expires_at`,
        [userId, eventId, seatId, "pending"],
      );

      const bookingDetails = await client.query(
        `SELECT 
                b.id AS booking_id,
                b.user_id,
                u.name AS user_name,
                b.event_id,
                e.title AS event_name,
                b.seat_id,
                b.status,
                b.created_at,
                b.expires_at
            FROM bookings b
            JOIN users u ON b.user_id = u.id
            JOIN events e ON b.event_id = e.id
            WHERE b.id = $1`,
        [result.rows[0].id],
      );

      await client.query("COMMIT");

      const currentOwner = await redisClient.get(`seat:${eventId}:${seatId}`);

      if (String(currentOwner) === String(userId)) {
        await redisClient.del(`seat:${eventId}:${seatId}`);
      }

      return res.status(201).json({
        message: "Booking confirmed",
        booking: bookingDetails.rows[0],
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

      if (error.code === "23505") {
        return res.status(409).json({
          message: "This seat already has an active booking",
        });
      }

      return res.status(500).json({
        message: "Failed to confirm booking",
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
    const bookingId = req.params.id;

    let client;

    try {
      client = await pool.connect();
      await client.query("BEGIN");

      const result = await client.query(
        `SELECT id, event_id, seat_id, status
        FROM bookings
        WHERE id =$1 AND user_id= $2
        FOR UPDATE`,
        [bookingId, userId],
      );

      if (result.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({
          message: "Booking not found",
        });
      }

      const booking = result.rows[0];

      const paymentResult = await client.query(
        `SELECT id, booking_id, amount, status, refund_idempotency_key, refund_status
         FROM payments
         WHERE booking_id = $1
        AND user_id = $2
        AND status = 'succeeded'
        FOR UPDATE`,
        [booking.id, userId],
      );

      const payment = paymentResult.rows[0];

      if (booking.status === "cancelled") {
        await client.query("ROLLBACK");
        return res.status(200).json({
          message: "Booking already cancelled",
        });
      }

      if (booking.status !== "pending" && booking.status !== "confirmed") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message: `Cannot cancel booking with status '${booking.status}'`,
        });
      }

      await client.query(
        `UPDATE bookings
        SET status ='cancelled'
        WHERE id =$1`,
        [booking.id],
      );

      let refund = null;

      if (payment) {
        refund = await refundPayment(client, payment);
      }

      await client.query("COMMIT");

      const owner = await redisClient.get(
        `seat:${booking.event_id}:${booking.seat_id}`,
      );

      if (owner !== null && String(owner) === String(userId)) {
        await redisClient.del(`seat:${booking.event_id}:${booking.seat_id}`);
      }

      return res.status(200).json({
        message: refund
          ? "Booking cancelled successfully and refund initiated"
          : "Booking cancelled successfully",
        bookingId: booking.id,
        status: "cancelled",
        refund: refund,
      });
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.log("Rollback failed:", rollbackError);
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

module.exports = router;
