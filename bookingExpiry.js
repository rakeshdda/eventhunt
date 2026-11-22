const pool = require("./db");

async function expirePendingBookings() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `UPDATE bookings
      SET status ='expired'
      WHERE status = 'pending'
      AND expires_at <= NOW()`,
    );

    await client.query(
      `UPDATE booking_orders bo
      SET status ='expired'
      WHERE bo.status = 'pending'
      AND EXISTS (
      SELECT 1 
      FROM bookings b
      WHERE b.order_id =bo.id
      )
      
      AND NOT EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.order_id = bo.id
      AND b.status <> 'expired'
      )`,
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    console.log("Failed to expire pending bookings:", error);
  } finally {
    client.release();
  }
}

module.exports = expirePendingBookings;
