const multer = require("multer");

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const MAX_FILE_SIZE_BYTES = 1 * 1024 * 1024; // 1 MB per image
const MAX_FILES_PER_REQUEST = 6;

/**
 * Note on local disk storage (`upload/`):
 * On ephemeral PaaS hosts (e.g., Railway without a persistent volume), files written
 * to local disk are lost across redeploys/restarts. For production durability and
 * edge-resized responsive images, mount a persistent volume or migrate uploads to
 * object storage + CDN (e.g., Cloudinary / S3 + CloudFront / R2).
 */
const upload = multer({
  dest: "upload/",
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_REQUEST,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      const error = new Error(
        `Invalid file type "${file.mimetype}". Only JPG, PNG, and WEBP images are allowed.`,
      );
      error.code = "INVALID_FILE_TYPE";
      return cb(error, false);
    }
    return cb(null, true);
  },
});

module.exports = upload;
module.exports.MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_BYTES;
module.exports.MAX_FILES_PER_REQUEST = MAX_FILES_PER_REQUEST;
