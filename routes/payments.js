const express = require("express");

const authenticateToken = require("../middleware/auth");

const pool = require("../db");
const router = express.Router();

const fakeGateway = async () => {
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("GATEWAY CHARGED");

  return Math.random() > 0.2;
};

const fakeRefundGateway = async function (refundKey) {
  console.log("Processing refund with key:", refundKey);

  await new Promise((resolve) => setTimeout(resolve, 1000));

  return {
    success: true,
    refundId: refundKey,
  };
};

async function refundPayment(client, payment) {
  if (
    payment.refund_status === "succeeded" ||
    payment.status === "refunded" ||
    payment.redund_status === "failed"
  ) {
    return {
      paymentId: payment.id,
      bookingId: payment.booking_id,
      amount: payment.amount,
      status: "refunded",
    };
  }

  if (payment.status !== "succeeded") {
    throw new Error("PAYMENT_NOT_REFUNDABLE");
  }

  const refundKey =
    payment.refund_idempotency_key || `refund:payment:${payment.id}`;

  await client.query(
    `UPDATE payments
     SET refund_idempotency_key = $2,
         refund_status = 'pending'
     WHERE id = $1`,
    [payment.id, refundKey],
  );

  const gatewayResult = await fakeRefundGateway(refundKey);

  if (!gatewayResult.success) {
    await client.query(
      `UPDATE payments
       SET refund_status = 'failed'
       WHERE id = $1`,
      [payment.id],
    );

    return {
      paymentId: payment.id,
      bookingId: payment.booking_id,
      amount: payment.amount,
      status: "refund_failed",
    };
  }

  await client.query(
    `UPDATE payments
     SET status = 'refunded',
         refund_status = 'succeeded',
         refunded_at = NOW()
     WHERE id = $1`,
    [payment.id],
  );

  return {
    paymentId: payment.id,
    bookingId: payment.booking_id,
    amount: payment.amount,
    status: "refunded",
  };
}

router.post("/", authenticateToken, async function (req, res) {
  const userId = req.user.userId;
  const idempotencyKey = req.get("Idempotency-Key");
  const { booking_id } = req.body;

  if (!idempotencyKey) {
    return res.status(400).json({
      message: "idempotency-key is required",
    });
  }

  if (!booking_id) {
    return res.status(400).json({
      message: "booking_id is required",
    });
  }

  try {
    const bookingResult = await pool.query(
      `SELECT b.id, b.event_id, b.status, e.price
      FROM bookings b
      JOIN events e ON e.id = b.event_id
      WHERE b.id = $1 AND b.user_id =$2`,
      [booking_id, userId],
    );

    if (bookingResult.rows.length === 0) {
      return res.status(404).json({
        message: "Booking not found",
      });
    }

    const booking = bookingResult.rows[0];
    const amount = booking.price;

    const previousPayment = await pool.query(
      `SELECT id, booking_id, amount, status
      FROM payments
      WHERE user_id =$1 AND idempotency_key=$2`,
      [userId, idempotencyKey],
    );

    if (previousPayment.rows.length > 0) {
      const payment = previousPayment.rows[0];

      if (Number(payment.booking_id) !== Number(booking_id)) {
        return res.status(409).json({
          message: "Idempotency key was already used for a differet booking",
        });
      }

      if (payment.status === "pending") {
        return res.status(409).json({
          message: "Payment in progress",
        });
      }

      return res.status(200).json({
        message: "Existing payment recors found",
        paymentId: payment.id,
        bookingId: payment.booking_id,
        amount: payment.amount,
        status: payment.status,
        replayed: true,
      });
    }

    if (booking.status !== "pending") {
      return res.status(409).json({
        message: "Booking is not pending; payment cannot be done",
      });
    }

    const eventCheck = await pool.query(
      `SELECT id 
      FROM events
      WHERE id =$1
      AND event_date > CURRENT_DATE`,
      [booking.event_id],
    );

    if (eventCheck.rows.length === 0) {
      return res.status(409).json({
        message: "Bookings are closed for this event",
      });
    }

    const result = await pool.query(
      `INSERT INTO payments (user_id, booking_id, amount, idempotency_key)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id, idempotency_key) DO NOTHING
      RETURNING id`,
      [userId, booking.id, amount, idempotencyKey],
    );

    if (result.rows.length === 0) {
      const existingPayment = await pool.query(
        `SELECT id, booking_id, amount, status
        FROM payments 
        WHERE user_id =$1
        AND idempotency_key= $2`,
        [userId, idempotencyKey],
      );

      if (existingPayment.rows.length === 0) {
        return res.status(409).json({
          message: "Payment operation could not be found",
        });
      }

      const payment = existingPayment.rows[0];

      if (Number(payment.booking_id) !== Number(booking_id)) {
        return res.status(409).json({
          message: "Idempotency key was already used for a different booking",
        });
      }

      if (payment.status === "pending") {
        return res.status(409).json({
          message: "Payment in progress",
        });
      }

      return res.status(200).json({
        message: "Existing payment record found",
        paymentId: payment.id,
        bookingId: payment.booking_id,
        amount: payment.amount,
        status: payment.status,
        replayed: true,
      });
    }

    const paymentId = result.rows[0].id;
    const paid = await fakeGateway();

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const bookingCheck = await client.query(
        `SELECT id, status
        FROM bookings
         WHERE id = $1 AND user_id = $2
           FOR UPDATE`,
        [booking.id, userId],
      );

      if (
        bookingCheck.rows.length === 0 ||
        bookingCheck.rows[0].status !== "pending"
      ) {
        await client.query("ROLLBACK");

        if (paid) {
          await pool.query(
            `UPDATE payments
            SET status ='refunded'
            WHERE id =$1 AND status='pending'`,
            [paymentId],
          );
        } else {
          await pool.query(
            `UPDATE payments
            SET status ='failed'
            WHERE id =$1 AND status ='pending'`,
            [paymentId],
          );
        }

        return res.status(409).json({
          message: paid
            ? "Booking cancelled during payment; payment refunded"
            : "Booking is no longer panding; payment cannot be done",
        });
      }

      await client.query(
        `UPDATE payments 
        SET status =$1 WHERE id =$2 AND status ='pending'`,
        [paid ? "succeeded" : "failed", paymentId],
      );

      if (paid) {
        await client.query(
          `UPDATE bookings 
          SET status= 'confirmed',
              expires_at = NULL
          WHERE id =$1`,
          [booking.id],
        );
      }

      await client.query("COMMIT");
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Rollback failed:", rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }

    return res.status(paid ? 201 : 402).json({
      message: paid ? "Payment successful" : "Payment declined",
      paymentId: result.rows[0].id,
      bookingId: booking.id,
      amount: amount,
      status: paid ? "succeeded" : "failed",
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        message: "This booking alredy has an active payment",
      });
    }

    console.error(error);
    return res.status(500).json({
      message: "failed to create payment record",
    });
  }
});

router.post("/:paymentId/refund", authenticateToken, async function (req, res) {
  const paymentId = req.params.paymentId;
  const userId = req.user.userId;
  let client;

  try {
    client = await pool.connect();
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT id, user_id, booking_id, amount, status,
      refund_idempotency_key, refund_status
      FROM payments
      WHERE id=$1 AND user_id=$2
      FOR UPDATE`,
      [paymentId, userId],
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        message: "Payment not found",
      });
    }

    const payment = result.rows[0];

    if (payment.status !== "succeeded" && payment.status !== "refunded") {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: "Only successful payment can be refunded",
        status: payment.status,
      });
    }

    const refund = await refundPayment(client, payment);

    await client.query("COMMIT");

    return res.status(refund.status === "refund_failed" ? 502 : 200).json({
      message:
        refund.status === "refund_failed"
          ? "Refund failed; you can retry"
          : "Refund processed successfully",
      paymentId: payment.id,
      bookingId: payment.booking_id,
      amount: payment.amount,
      status: refund.status,
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Refund error:", rollbackError);
      }
    }
    console.error("Refund error:", error);
    return res.status(500).json({
      message: "Refund failed",
    });
  } finally {
    if (client) {
      client.release();
    }
  }
});
module.exports = router;
module.exports.refundPayment = refundPayment;
