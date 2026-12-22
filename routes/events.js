const express = require("express");
const pool = require("../db");

const authenticateToken = require("../middleware/auth");

const router = express.Router();

const validateEvent = (req, res, next) => {
  if (
    !req.body.title ||
    !req.body.category ||
    !req.body.city ||
    !req.body.venue ||
    !req.body.event_date ||
    !req.body.event_time
  ) {
    return res.status(400).json({
      message: " Title ,category, city , venue ,date and time are required",
    });
  }

  if (req.body.has_seat === true) {
    if (
      !Number.isSafeInteger(req.body.total_seats) ||
      req.body.total_seats <= 0
    ) {
      return res.status(400).json({
        message: "total seat must be positive number for a seated event",
      });
    }
  }

  next();
};

router.post("/", authenticateToken, validateEvent, async (req, res) => {
  try {
    const result = await pool.query(
      `INSERT INTO events
        (title, description, category, event_date, event_time, price, city, venue,
        created_by, image_url, has_seat, total_seats)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *`,
      [
        req.body.title,
        req.body.description,
        req.body.category,
        req.body.event_date,
        req.body.event_time,
        req.body.price,
        req.body.city,
        req.body.venue,
        req.user.userId,
        req.body.image_url,
        req.body.has_seat,
        req.body.total_seats,
      ],
    );
    res.status(201).json({
      message: "Event created successfully",
      event: result.rows[0],
    });
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Failed to create event",
    });
  }
});

router.get("/", async (req, res) => {
  try {
    const { city, category, search } = req.query;

    if (city && category && search) {
      const result = await pool.query(
        `SELECT events.*,
        users.name AS creator_name
        FROM events
        JOIN users ON events.created_by = users.id
        WHERE city ILIKE $1
        AND category ILIKE $2
        AND title ILIKE $3
        AND event_date > CURRENT_DATE
        ORDER BY event_date`,
        [city, category, `%${search}%`],
      );
      return res.json(result.rows);
    }

    if (city && search) {
      const result = await pool.query(
        `SELECT events.*,
    users.name AS creator_name
    FROM events
    JOIN users ON events.created_by = users.id
    WHERE city ILIKE $1
    AND (
    title ILIKE $2
    OR category ILIKE $2
      )
    AND event_date > CURRENT_DATE
    ORDER BY event_date`,
        [city, `%${search}%`],
      );

      return res.json(result.rows);
    }

    if (city && category) {
      const result = await pool.query(
        `SELECT  events.*,
        users.name AS creator_name
        FROM events
        JOIN users ON events.created_by = users.id
        WHERE city ILIKE $1 AND category ILIKE $2
        AND event_date > CURRENT_DATE
        ORDER BY event_date`,
        [city, category],
      );

      return res.json(result.rows);
    }

    if (category && search) {
      const result = await pool.query(
        `SELECT events.*,
        users.name AS creator_name
        FROM events
        JOIN users ON events.created_by = users.id
        WHERE category ILIKE $1
        AND title ILIKE $2
        AND event_date > CURRENT_DATE
        ORDER BY event_date`,
        [category, `%${search}%`],
      );
      return res.json(result.rows);
    }
    if (search) {
      const words = search.trim().split(/\s+/);

      const conditions = [];
      const values = [];

      words.forEach(function (word, index) {
        const param = `$${index + 1}`;

        conditions.push(`
      (
        title ILIKE ${param}
        OR city ILIKE ${param}
        OR category ILIKE ${param}
      )
    `);

        values.push(`%${word}%`);
      });

      const result = await pool.query(
        `
      SELECT events.*,
      users.name AS creator_name
      FROM events
      JOIN users ON events.created_by = users.id
      WHERE ${conditions.join(" OR ")}
      AND event_date > CURRENT_DATE
      ORDER BY event_date
    `,
        values,
      );

      return res.json(result.rows);
    }

    if (city) {
      const result = await pool.query(
        `SELECT events.*,
        users.name AS creator_name
        FROM events
        JOIN users ON events.created_by =users.id
        WHERE city ILIKE $1
        AND event_date > CURRENT_DATE
        ORDER BY event_date`,
        [city],
      );

      return res.json(result.rows);
    }
    if (category) {
      const result = await pool.query(
        `SELECT events.*,
        users.name AS creator_name
        FROM events
        JOIN users ON events.created_by = users.id
        WHERE category ILIKE $1
        AND event_date > CURRENT_DATE
        ORDER BY event_date`,
        [category],
      );

      return res.json(result.rows);
    }

    const result = await pool.query(
      `SELECT events.*,
      users.name AS creator_name
      FROM events
      JOIN users ON events.created_by = users.id
      WHERE event_date > CURRENT_DATE
      ORDER BY event_date`,
    );

    return res.json(result.rows);
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Failed to fetch events",
    });
  }
});

router.get("/mine", authenticateToken, async function (req, res) {
  const userId = req.user.userId;

  try {
    const result = await pool.query(
      `SELECT * 
      FROM events 
      WHERE created_by =$1
      ORDER BY (event_date < CURRENT_DATE),
               CASE WHEN event_date >=  CURRENT_DATE THEN event_date END ASC,
               event_date DESC`,
      [userId],
    );
    return res.json(result.rows);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "failed to fetch events",
    });
  }
});

router.get("/:id", async function (req, res) {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT events.*,
        users.name AS creator_name,
        COALESCE(booking_counts.occupied_seats, 0) AS occupied_seats,
      CASE
        WHEN events.total_seats IS NULL THEN NULL
        ELSE events.total_seats - COALESCE(booking_counts.occupied_seats, 0)
      END AS available_seats
 
      FROM events

      JOIN users ON events.created_by = users.id

      LEFT JOIN (
        SELECT event_id,
        COUNT(*) AS occupied_seats
        FROM bookings
        WHERE event_id = $1
        AND (
          status = 'confirmed'
          OR (status = 'pending' AND expires_at > NOW())
        )
      GROUP BY event_id
      ) AS booking_counts ON events.id = booking_counts.event_id

      WHERE events.id = $1`,
      [id],
    );
    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Failed to fetch event",
    });
  }
});

router.put("/:id", authenticateToken, validateEvent, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE events
            SET title= $1,
            description= $2,
            category = $3,
            event_date= $4,
            event_time=$5,
            price =$6,
            city= $7,
            venue= $8,
            image_url =$9,
            has_seat =$10,
            total_seats =$11
            WHERE id= $12 AND created_by =$13
            RETURNING *`,
      [
        req.body.title,
        req.body.description,
        req.body.category,
        req.body.event_date,
        req.body.event_time,
        req.body.price,
        req.body.city,
        req.body.venue,
        req.body.image_url,
        req.body.has_seat,
        req.body.total_seats,
        id,
        req.user.userId,
      ],
    );

    if (result.rows.length === 0) {
      return res.status(403).json({
        message: "Event not found",
      });
    }

    res.json({
      message: "Event updated successfully",
      event: result.rows[0],
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      message: "Failed to update event",
    });
  }
});

router.patch("/:id", authenticateToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.userId;

  const {
    title,
    description,
    category,
    event_date,
    event_time,
    price,
    city,
    venue,
    image_url,
    has_seat,
    total_seats,
  } = req.body;

  const fields = [];
  const values = [];

  if (Object.keys(req.body).length === 0) {
    return res.status(400).json({
      message: "At least one field is required to update",
    });
  }

  if (title !== undefined) {
    fields.push("title");
    values.push(title);
  }

  if (description !== undefined) {
    fields.push("description");
    values.push(description);
  }

  if (category !== undefined) {
    fields.push("category");
    values.push(category);
  }

  if (event_date !== undefined) {
    fields.push("event_date");
    values.push(event_date);
  }
  if (event_time !== undefined) {
    fields.push("event_time");
    values.push(event_time);
  }
  if (price !== undefined) {
    fields.push("price");
    values.push(price);
  }
  if (city !== undefined) {
    fields.push("city");
    values.push(city);
  }
  if (venue !== undefined) {
    fields.push("venue");
    values.push(venue);
  }

  if (image_url !== undefined) {
    fields.push("image_url");
    values.push(image_url);
  }
  if (has_seat !== undefined) {
    fields.push("has_seat");
    values.push(has_seat);
  }

  if (total_seats !== undefined) {
    fields.push("total_seats");
    values.push(total_seats);
  }

  if (fields.length === 0) {
    return res.status(400).json({
      message: "No valid fields provided for update",
    });
  }

  const updateFields = fields
    .map((field, index) => `${field} = $${index + 1}`)
    .join(", ");

  values.push(id, userId);

  try {
    const result = await pool.query(
      `UPDATE events
            SET ${updateFields}
            WHERE id =$${values.length - 1}
            AND created_by =$${values.length}
            RETURNING *`,
      values,
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Event not found",
      });
    }

    res.json({
      message: "Event updated successfully",
      event: result.rows[0],
    });
  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: "Failed to update event",
    });
  }
});

router.delete("/:id", authenticateToken, async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `DELETE FROM events
             WHERE id= $1 AND created_by =$2
             RETURNING *`,
      [id, req.user.userId],
    );

    if (result.rows.length === 0) {
      return res.status(403).json({
        message: "Event not found",
      });
    }

    res.json({
      message: "Event deleted successfully",
      event: result.rows[0],
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      message: "Failed to delete event",
    });
  }
});

module.exports = router;
