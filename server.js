require("dotenv").config();
const express = require("express");
const ConnectDB = require("./config/db");
const cookieParser = require("cookie-parser");
const morgan = require("morgan");
const path = require("path");
const cors = require("cors");

const router = require("./routes/auth.routes");
const CategoryRouter = require("./routes/categories.routes");
const AnnouncementBarRouter = require("./routes/announcementbar.route");
const BannersRouter = require("./routes/banners.route");
const ProductRouter = require("./routes/product.routes");

const app = express();
app.use(express.json());
const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map(url => url.trim())
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "If-None-Match"],
  exposedHeaders: ["ETag", "Cache-Control"],
}));
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));
// Multer generates unique random filenames per upload, so long-lived immutable caching is safe.
app.use(
  "/upload",
  express.static(path.join(__dirname, "upload"), {
    maxAge: "30d",
    immutable: true,
    etag: true,
  }),
);

app.use("/api/v1/auth", router);
app.use("/api/v1/category", CategoryRouter);
app.use("/api/v1/announcementbar", AnnouncementBarRouter);
app.use("/api/v1/banners", BannersRouter);
app.use("/api/v1/product", ProductRouter);

app.get("/health", (req, res) => {
  return res.status(200).json({
    status: "ok running",
    message: "Backend is running",
  });
});
app.use((err, req, res, next) => {
  if (err && (err.name === "MulterError" || err.code === "INVALID_FILE_TYPE")) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({
      success: false,
      message:
        err.code === "LIMIT_FILE_SIZE"
          ? "Image exceeds the 1 MB upload limit"
          : err.message || "Invalid file upload",
    });
  }
  return next(err);
});

app.use((req, res) => {
  return res.status(404).json({
    status: "error",
    message: "Route not found",
  });
});

const PORT = process.env.PORT || 8080;
if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => {
    try {
      ConnectDB();
      console.log(`Server is running on port ${PORT}`);
    } catch (err) {
      console.error(err.message);
      throw new Error("Error in connecting to the server");
    }
  });
}

module.exports = app;
