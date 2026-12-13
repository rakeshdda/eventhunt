const express = require("express");

const authenticateToken = require("../middleware/auth");

const pool = require("../db");
const router = express.Router();

const fakeGateway = async () => {
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log("GATEWAY CHARGED");

  return Math.random() > 0.2;
};

const fakeRefundResults = new Map();

async function fakeRefundGateway(refundKey) {
  if (fakeRefundResults.has(refundKey)) {
    console.log("Returning existing gateway refund:", refundKey);
    return fakeRefundResults.get(refundKey);
  }

  console.log("Processing refund with key:", refundKey);

  await new Promise(function (resolve) {
    setTimeout(resolve, 1000);
  });

  const result = {
    success: true,
    refundId: refundKey,
  };

  fakeRefundResults.set(refundKey, result);

  return result;
}

async function refundPayment(client, payment) {
  if (payment.refund_status === "succeeded" || payment.status === "refunded") {
    return {
      paymentId: payment.id,
      orderId: payment.order_id,
      amount: payment.amount,
      status: "refunded",
    };
  }

  if (payment.refund_status === "pending") {
    return {
      paymentId: payment.id,
      orderId: payment.order_id,
      amount: payment.amount,
      status: "refund_pending",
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
      orderID: payment.order_id,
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
  const { order_id } = req.body;

  if (!idempotencyKey) {
    return res.status(400).json({
      message: "idempotency-key is required",
    });
  }

  if (!order_id) {
    return res.status(400).json({
      message: "order_id is required",
    });
  }

  try {
    const orderResult = await pool.query(
      `SELECT bo.id,
      bo.user_id,
      bo.event_id,
      bo.total_amount,
      bo.status,
      bo.expires_at,
      e.event_date
      FROM booking_orders bo
      JOIN events e ON e.id =bo.event_id
      WHERE bo.id =$1 AND bo.user_id =$2`,
      [order_id, userId],
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    const order = orderResult.rows[0];
    const amount = Number(order.total_amount);

    const previousPayment = await pool.query(
      `SELECT id, order_id, amount, status
      FROM payments
      WHERE user_id =$1 AND idempotency_key=$2`,
      [userId, idempotencyKey],
    );

    if (previousPayment.rows.length > 0) {
      const payment = previousPayment.rows[0];

      if (Number(payment.order_id) !== Number(order_id)) {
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
        orderId: payment.order_id,
        amount: payment.amount,
        status: payment.status,
        replayed: true,
      });
    }

    if (order.status !== "pending") {
      return res.status(409).json({
        message: "Order is not pending, payment cannot be done",
      });
    }

    const eventCheck = await pool.query(
      `SELECT id 
      FROM events
      WHERE id =$1
      AND event_date > CURRENT_DATE`,
      [order.event_id],
    );

    if (eventCheck.rows.length === 0) {
      return res.status(409).json({
        message: "Bookings are closed for this event",
      });
    }

    const bookingResult = await pool.query(
      `SELECT id, status
      FROM bookings
      WHERE order_id =$1
      AND user_id =$2`,
      [order.id, userId],
    );

    const allBookingsPending = bookingResult.rows.every(function (booking) {
      return booking.status === "pending";
    });

    if (bookingResult.rows.length === 0 || !allBookingsPending) {
      return res.status(409).json({
        message: "Order has no valid pending bookings",
      });
    }

    const result = await pool.query(
      `INSERT INTO payments (user_id, order_id, amount, idempotency_key)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id, idempotency_key) DO NOTHING
      RETURNING id`,
      [userId, order.id, amount, idempotencyKey],
    );

    if (result.rows.length === 0) {
      const existingPayment = await pool.query(
        `SELECT id, order_id, amount, status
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

      if (Number(payment.order_id) !== Number(order_id)) {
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
        orderId: payment.order_id,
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
         WHERE order_id = $1 AND user_id = $2
         FOR UPDATE`,
        [order.id, userId],
      );

      const allBookingsPending =
        bookingCheck.rows.length > 0 &&
        bookingCheck.rows.every(function (booking) {
          return booking.status === "pending";
        });

      if (!allBookingsPending) {
        await client.query("ROLLBACK");

        await pool.query(
          `UPDATE payments
          SET status =$1
          WHERE id =$2 AND status ='pending'`,
          [paid ? "succeeded" : "failed", paymentId],
        );

        if (paid) {
          const paymentResult = await client.query(
            `SELECT id, order_id, amount, status,
            refund_status, refund_idempotency_key
            FROM payments
            WHERE id= $1`,
            [paymentId],
          );

          const payment = paymentResult.rows[0];

          const refund = await refundPayment(client, payment);

          return res.status(409).json({
            message:
              refund.status === "refunded"
                ? "Order is invalid;payment successfully refunded"
                : refund.status === "refund_pending"
                  ? "Order is invalid; refund is pending"
                  : "Order is invalid ; refund failed and needs retry",
            paymentId: payment.id,
            orderId: payment.order_id,
            amount: payment.amount,
            refundStatus: refund.status,
          });
        }
        return res.status(409).json({
          message: "Order is no longer valid; payment declined",
          paymentId: paymentId,
          orderId: order.id,
          status: "failed",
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
          WHERE order_id =$1
          AND user_id =$2`,
          [order.id, userId],
        );

        await client.query(
          `UPDATE booking_orders
           SET status = 'confirmed',
           expires_at = NULL
           WHERE id = $1
           AND user_id = $2
           AND status = 'pending'`,
          [order.id, userId],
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
      paymentId: paymentId,
      orderId: order.id,
      amount: amount,
      status: paid ? "succeeded" : "failed",
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        message: "This booking already has an active payment",
      });
    }

    console.error(error);
    return res.status(500).json({
      message: "failed to create payment record",
    });
  }
});

router.post(
  "/:paymentId/refunds",
  authenticateToken,
  async function (req, res) {
    const paymentId = req.params.paymentId;
    const userId = req.user.userId;
    const bookingId = req.body.booking_id;
    const idempotencyKey = req.get("Idempotency-key");

    let client;

    if (!bookingId || !Number.isInteger(Number(bookingId))) {
      return res.status(400).json({
        message: "Valid booking_id is required",
      });
    }

    if (!idempotencyKey) {
      return res.status(400).json({
        message: "Idempotency-Key header is required",
      });
    }

    try {
      client = await pool.connect();
      await client.query("BEGIN");

      const result = await client.query(
        `SELECT 
            p.id AS payment_id,
            p.user_id AS payment_user_id,
            p.order_id,
            p.amount AS payment_amount,
            p.status AS payment_status,
            b.id AS booking_id,
            b.status AS booking_status,
            b.unit_price
        FROM payments p
        JOIN booking_orders bo
        ON bo.id =p.order_id
        AND bo.user_id =p.user_id
        JOIN bookings b
        ON b.order_id =bo.id
        AND b.user_id =bo.user_id
        AND b.event_id =bo.event_id
        WHERE p.id =$1
        AND p.user_id=$2
        AND b.id =$3
        FOR UPDATE OF p, b`,
        [paymentId, userId, bookingId],
      );

      if (result.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({
          message: "Payment or booking not found",
        });
      }

      const payment = result.rows[0];
      let refundId = null;

      const keyCheck = await client.query(
        `SELECT id, payment_id, booking_id, status
        FROM refunds
         WHERE idempotency_key = $1`,
        [idempotencyKey],
      );

      if (keyCheck.rows.length > 0) {
        const existing = keyCheck.rows[0];

        if (
          Number(existing.payment_id) !== Number(paymentId) ||
          Number(existing.booking_id) !== Number(bookingId)
        ) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            message: "Idempotency key was used for another refund",
          });
        }

        if (existing.status === "succeeded") {
          await client.query("ROLLBACK");
          return res.status(200).json({
            message: "Refund already processed",
            refundId: existing.id,
            status: "succeeded",
            replayed: true,
          });
        }

        if (existing.status === "failed") {
          await client.query("ROLLBACK");
          return res.status(502).json({
            message: "This refund failed. Use a new idempotency key to retry.",
            refundId: existing.id,
            status: "failed",
          });
        }

        refundId = existing.id;
      }

      if (payment.payment_status !== "succeeded") {
        await client.query("ROLLBACK");

        return res.status(409).json({
          message: "Only successful payment can be refunded",
        });
      }

      if (payment.booking_status !== "confirmed") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message: "Only confirmed bookings can be refunded",
        });
      }

      if (payment.unit_price === null) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message: "Booking price is not available",
        });
      }

      const previousRefunds = await client.query(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM refunds
         WHERE payment_id = $1
         AND status IN ('pending', 'succeeded')
         AND ($2::integer IS NULL OR id <> $2)`,
        [paymentId, refundId],
      );

      const alreadyRefunded = Number(previousRefunds.rows[0].total);

      const refundAmount = Number(payment.unit_price);
      const paymentAmount = Number(payment.payment_amount);

      if (alreadyRefunded + refundAmount > paymentAmount) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message: "Refund exceeds the remaining payment amount",
        });
      }

      const existingRefundResult = await client.query(
        `SELECT id, status, idempotency_key
        FROM refunds
        WHERE booking_id =$1
        FOR UPDATE`,
        [bookingId],
      );

      if (existingRefundResult.rows.length > 0) {
        const existingRefund = existingRefundResult.rows[0];

        if (existingRefund.status === "succeeded") {
          await client.query("ROLLBACK");
          return res.status(409).json({
            message: "This booking has already been refunded",
          });
        }

        if (existingRefund.status === "pending") {
          if (
            Number(existingRefund.id) !== Number(refundId) ||
            existingRefund.idempotency_key !== idempotencyKey
          ) {
            await client.query("ROLLBACK");
            return res.status(409).json({
              message: "A refund is already being processed",
            });
          }
        } else if (existingRefund.status === "failed") {
          await client.query(
            `UPDATE refunds
       SET status = 'pending',
           idempotency_key = $2,
           gateway_refund_id = NULL,
           processed_at = NULL
       WHERE id = $1`,
            [existingRefund.id, idempotencyKey],
          );

          refundId = existingRefund.id;
        }
      } else {
        const refundResult = await client.query(
          `INSERT INTO refunds
     (payment_id, order_id, booking_id, amount, status, idempotency_key)
     VALUES ($1, $2, $3, $4, 'pending', $5)
     RETURNING id`,
          [
            paymentId,
            payment.order_id,
            bookingId,
            payment.unit_price,
            idempotencyKey,
          ],
        );

        refundId = refundResult.rows[0].id;
      }

      await client.query("COMMIT");
      client.release();
      client = null;

      let gatewayResult;

      try {
        gatewayResult = await fakeRefundGateway(idempotencyKey);
      } catch (gatewayError) {
        console.error("Refund gateway error:", gatewayError);

        return res.status(202).json({
          message: "Refund submitted; gateway result is pending",
          refundId: refundId,
          paymentId: paymentId,
          bookingId: bookingId,
          status: "pending",
        });
      }

      if (!gatewayResult.success) {
        await pool.query(
          `UPDATE refunds
          SET status ='failed',
          processed_at =NOW()
          WHERE id=$1 AND status ='pending'`,
          [refundId],
        );

        return res.status(502).json({
          message: "Refund failed; you can retry",
          refundId: refundId,
          status: "failed",
        });
      }

      const finalizeClient = await pool.connect();

      try {
        await finalizeClient.query("BEGIN");

        const paymentResult = await finalizeClient.query(
          `SELECT amount
          FROM payments
          WHERE id = $1
          FOR UPDATE`,
          [paymentId],
        );

        const refundUpdate = await finalizeClient.query(
          `UPDATE refunds
            SET status = 'succeeded',
            gateway_refund_id = $2,
             processed_at = NOW()
           WHERE id = $1
           AND status = 'pending'
          RETURNING payment_id, booking_id, amount`,
          [refundId, gatewayResult.refundId],
        );

        if (refundUpdate.rows.length === 0) {
          await finalizeClient.query("ROLLBACK");

          return res.status(409).json({
            message: "Refund is no longer pending",
            refundId: refundId,
          });
        }

        const refund = refundUpdate.rows[0];

        await finalizeClient.query(
          `UPDATE bookings
            SET status = 'cancelled',
             expires_at = NULL
           WHERE id = $1`,
          [refund.booking_id],
        );

        const refundTotalResult = await finalizeClient.query(
          `SELECT COALESCE(SUM(amount), 0) AS total
          FROM refunds
           WHERE payment_id = $1
          AND status = 'succeeded'`,
          [refund.payment_id],
        );

        const totalRefunded = Number(refundTotalResult.rows[0].total);
        const paymentAmount = Number(paymentResult.rows[0].amount);

        if (totalRefunded >= paymentAmount) {
          await finalizeClient.query(
            `UPDATE payments
            SET status = 'refunded'
              WHERE id = $1
             AND status = 'succeeded'`,
            [refund.payment_id],
          );
        }

        await finalizeClient.query("COMMIT");

        return res.status(200).json({
          message: "Refund processed successfully",
          refundId: refundId,
          paymentId: refund.payment_id,
          bookingId: refund.booking_id,
          amount: refund.amount,
          status: "succeeded",
          paymentStatus:
            totalRefunded >= paymentAmount ? "refunded" : "succeeded",
        });
      } catch (error) {
        try {
          await finalizeClient.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Refund finalization rollback failed:", rollbackError);
        }

        throw error;
      } finally {
        finalizeClient.release();
      }
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Rollback failed:", rollbackError);
        }
      }

      console.error("Refund error:", error);

      if (error.code === "23505") {
        return res.status(409).json({
          message: "Duplicate refund or idempotency key",
        });
      }

      return res.status(500).json({
        message: "Failed to process refund",
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  },
);

module.exports = router;

module.exports.refundPayment = refundPayment;
