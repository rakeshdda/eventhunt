const express = require("express");
const multer = require("multer");
const sharp = require("sharp");

const cloudinary = require("../cloudinary");
const authenticateToken = require("../middleware/auth");

const router = express.Router();

const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: function (req, file, cb) {
    if (!allowedTypes.includes(file.mimetype)) {
      return cb(new Error("Only JPG, PNG and WebP images are allowed"));
    }

    cb(null, true);
  },
});

router.post("/", authenticateToken, function (req, res) {
  upload.single("poster")(req, res, async function (error) {
    if (error) {
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            message: "Poster size must not exceed 5 MB",
          });
        }

        return res.status(400).json({
          message: "File upload failed",
        });
      }

      return res.status(400).json({
        message: error.message,
      });
    }

    try {
      if (!req.file) {
        return res.status(400).json({
          message: "Please select an event poster",
        });
      }

      const metadata = await sharp(req.file.buffer, {
        limitInputPixels: 25000000,
      }).metadata();

      const actualFormats = ["jpeg", "png", "webp"];

      if (!actualFormats.includes(metadata.format)) {
        return res.status(400).json({
          message: "Only valid JPG, PNG and WebP images are allowed",
        });
      }

      if (
        !metadata.width ||
        !metadata.height ||
        metadata.width > 8000 ||
        metadata.height > 8000
      ) {
        return res.status(400).json({
          message: "Invalid image dimensions",
        });
      }

      const result = await new Promise(function (resolve, reject) {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: "eventhunt/posters",
            resource_type: "image",
          },
          function (error, result) {
            if (error) {
              return reject(error);
            }

            resolve(result);
          },
        );

        stream.end(req.file.buffer);
      });
      return res.status(201).json({
        message: "Poster uploaded successfully",
        image_url: result.secure_url,
        public_id: result.public_id,
      });
    } catch (error) {
      console.error("Poster upload failed:", error);

      return res.status(500).json({
        message: "Unable to uplad poster",
      });
    }
  });
});

module.exports = router;
