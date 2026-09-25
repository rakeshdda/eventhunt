const express = require("express");

const pool = require("../db");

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

router.post("/", validateEvent, async (req, res) => {
  try {
    const result = await pool.query(
      `INSERT INTO events
        (title, description, category, event_date, price, city, venue)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *`,
      [
        req.body.title,
        req.body.description,
        req.body.category,
        req.body.event_date,
        req.body.price,
        req.body.city,
        req.body.venue,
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
        `SELECT * FROM events
                WHERE city ILIKE $1 AND category ILIKE $2
                ORDER BY event_date`,
        [city, category],
      );

      return res.json(result.rows);
    }
    if (city) {
      const result = await pool.query(
        `SELECT * FROM events
                WHERE city ILIKE $1
                ORDER BY event_date`,
        [city],
      );

      return res.json(result.rows);
    }
    if (category) {
      const result = await pool.query(
        `SELECT * FROM events
                WHERE category ILIKE  $1
                ORDER BY event_date`,
        [category],
      );

      return res.json(result.rows);
    }

    const result = await pool.query(
      `SELECT * FROM events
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

router.put("/:id", validateEvent, async (req, res) => {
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
            WHERE id= $8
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
      ],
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

router.patch("/:id", async (req, res) => {
  const { id } = req.params;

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
  values.push(id);

  const updateFields = fields
    .map((field, index) => `${field} = $${index + 1}`)
    .join(", ");

  try {
    const result = await pool.query(
      `UPDATE events
            SET ${updateFields}
            WHERE id =$${values.length}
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

router.delete("/:id", async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `DELETE FROM events
             WHERE id= $1
             RETURNING *`,
      [id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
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
