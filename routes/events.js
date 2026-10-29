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
    !req.body.event_date
  ) {
    return res.status(400).json({
      message: " title ,category, city , venue and date are required",
    });
  }

  next();
};

router.post("/", authenticateToken, validateEvent, async (req, res) => {
  try {
    const result = await pool.query(
      `INSERT INTO events
        (title, description, category, event_date, price, city, venue, created_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *`,
      [
        req.body.title,
        req.body.description,
        req.body.category,
        req.body.event_date,
        req.body.price,
        req.body.city,
        req.body.venue,
        req.user.userId,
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
    const { city, category } = req.query;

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

router.put("/:id", authenticateToken, validateEvent, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE events
            SET title= $1,
            description= $2,
            category = $3,
            event_date= $4,
            price =$5,
            city= $6,
            venue= $7
            WHERE id= $8 AND created_by =$9
            RETURNING *`,
      [
        req.body.title,
        req.body.description,
        req.body.category,
        req.body.event_date,
        req.body.price,
        req.body.city,
        req.body.venue,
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

  const { title, description, category, event_date, price, city, venue } =
    req.body;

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
