
const mongoose = require("mongoose");
require("dotenv").config();

const DB_URI = process.env.DB_URI;

async function ConnectDB() {
  try {
    if (!DB_URI) {
      throw new Error("DB_URI is missing in environment variables");
    }

    await mongoose.connect(DB_URI);

    console.log("MongoDB connected successfully");

  } catch (err) {
    console.error("MongoDB connection failed:", err.message);
    throw err;
  }
}

module.exports = ConnectDB;
