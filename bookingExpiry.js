const pool = require("./db");

async function expirePendingBookings() {
  try {
    await pool.query(
      `UPDATE bookings
            SET status ='cancelled',
                expires_at =NULL
            WHERE status = 'pending'
            AND expires_at <= NOW()`,
    );
  } catch (error) {
    console.log("Failed to expire pending bookings:", error);
  }
}

module.exports = expirePendingBookings;
