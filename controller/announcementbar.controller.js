const announcementBarSchema = require("../models/announcementbar.model");
const cache = require("../config/cache");

class AnnouncementBarController {
  async CreateAnnouncementBar(req, res) {
    try {
      const { text, link } = req.body;
      if (!text) {
        return res.status(400).json({ message: "Text is required" });
      }
      const announcementBar = await announcementBarSchema.create({
        text,
        link: link || "/shop",
      });
      await announcementBar.save();
      cache.del("announcementbar:all");
      if (!announcementBar) {
        return res
          .status(400)
          .json({ message: "Failed to create announcement bar" });
      }
      return res.status(201).json({
        message: "Announcement bar created successfully",
        announcementBar,
      });
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({ message: "Internal server error" });
    }
  }

  async GetAnnouncementBar(req, res) {
    try {
      const cachedData = cache.get("announcementbar:all");

      if (cachedData) {
        return res.status(200).json({
          announcementBar: cachedData,
          cached: true,
        });
      }

      const announcementBar = await announcementBarSchema.find().lean();

      cache.set("announcementbar:all", announcementBar);

      return res.status(200).json({
        announcementBar,
        cached: false,
      });
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({
        message: "Internal server error",
      });
    }
  }

  async UpdateAnnouncementBar(req, res) {
    try {
      const { id } = req.params;
      const { text, link } = req.body;
      if (!require("mongoose").isValidObjectId(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid announcement bar ID",
        });
      }

      const updateData = {};

      if (text !== undefined) updateData.text = text;
      if (link !== undefined) updateData.link = link;
      const updatedAnnouncementBar =
        await announcementBarSchema.findByIdAndUpdate(
          id,
          { $set: updateData },
          {
            new: true,
            runValidators: true,
          },
        );
      if (!updatedAnnouncementBar) {
        return res.status(404).json({
          success: false,
          message: "Announcement bar not found",
        });
      }
      cache.del("announcementbar:all");
      return res
        .status(200)
        .json({ success: true, announcementBar: updatedAnnouncementBar });
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({ message: "Internal server error" });
    }
  }

  async DeleteAnnouncementBar(req, res) {
    try {
      const { id } = req.params;
      if (!require("mongoose").isValidObjectId(id)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid announcement bar ID" });
      }
      const deletedAnnouncementBar =
        await announcementBarSchema.findByIdAndDelete(id);
      if (!deletedAnnouncementBar) {
        return res.status(400).json({
          success: false,
          message: "failed to delete Announcement bar",
        });
      }
      cache.del("announcementbar:all");
      return res.status(200).json({
        success: true,
        message: "Announcement bar deleted successfully",
      });
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({ message: "Internal server error" });
    }
  }
}

module.exports = new AnnouncementBarController();
