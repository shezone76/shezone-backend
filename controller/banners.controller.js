const Banner = require("../models/banners.model");
const sharp = require("sharp");
const fs = require("fs/promises");
const cache = require("../config/cache");
const { sendCachedJson } = require("../utils/httpCache");

const BANNERS_CACHE_KEY = "banners:all";
const BANNERS_TTL_SECONDS = 300;
const BANNERS_CACHE_CONTROL =
  "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

const removeImage = async (image) => {
  if (!image) return;

  try {
    await fs.unlink(image);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Image deletion error:", error);
    }
  }
};

const removeImages = async (images = []) => {
  await Promise.all(images.filter(Boolean).map(removeImage));
};

const validateImage = async (file) => {
  if (file.size > 1 * 1024 * 1024) {
    throw new Error(`${file.originalname} exceeds the 1 MB limit`);
  }

  const metadata = await sharp(file.path, {
    limitInputPixels: 25_000_000,
  }).metadata();

  const allowedFormats = ["jpeg", "png", "webp"];

  if (!allowedFormats.includes(metadata.format)) {
    throw new Error(`${file.originalname} must be JPG, PNG, or WEBP`);
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width < 100 ||
    metadata.height < 100
  ) {
    throw new Error(`${file.originalname} must be at least 100x100 pixels`);
  }

  await sharp(file.path, {
    limitInputPixels: 25_000_000,
  })
    .rotate()
    .toBuffer();
};

class BannerController {
  async Create(req, res) {
    const desktopImage = req.files?.desktopImage?.[0];
    const mobileImage = req.files?.mobileImage?.[0];

    const uploadedImages = [desktopImage?.path, mobileImage?.path];

    try {
      if (!desktopImage || !mobileImage) {
        await removeImages(uploadedImages);

        return res.status(400).json({
          success: false,
          message: "Both desktop and mobile images are required",
        });
      }

      await validateImage(desktopImage);
      await validateImage(mobileImage);

      const { link, alt } = req.body;

      const banner = await Banner.create({
        desktopImage: desktopImage.path,
        mobileImage: mobileImage.path,
        link: link || "/shop",
        alt: alt || "Fashion Collection",
      });
      cache.del("banners:all");

      return res.status(201).json({
        success: true,
        message: "Banner created successfully",
        banner,
      });
    } catch (error) {
      await removeImages(uploadedImages);

      console.error("Create banner error:", error);

      return res
        .status(
          error.name === "ValidationError" ||
            error.message.includes("exceeds") ||
            error.message.includes("WEBP") ||
            error.message.includes("pixels")
            ? 400
            : 500,
        )
        .json({
          success: false,
          message: error.message,
        });
    }
  }

  async GetAll(req, res) {
    try {
      const cachedBanners = cache.get(BANNERS_CACHE_KEY);

      if (cachedBanners) {
        return sendCachedJson(
          req,
          res,
          {
            success: true,
            banners: cachedBanners,
            cached: true,
          },
          { cacheControl: BANNERS_CACHE_CONTROL },
        );
      }

      const banners = await Banner.find()
        .select("desktopImage mobileImage link alt createdAt")
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();

      cache.set(BANNERS_CACHE_KEY, banners, BANNERS_TTL_SECONDS);

      return sendCachedJson(
        req,
        res,
        {
          success: true,
          banners,
          cached: false,
        },
        { cacheControl: BANNERS_CACHE_CONTROL },
      );
    } catch (error) {
      console.error("Get banners error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to fetch banners",
      });
    }
  }

  async Get(req, res) {
    try {
      const { id } = req.params;

      const banner = await Banner.findById(id);

      if (!banner) {
        return res.status(404).json({
          success: false,
          message: "Banner not found",
        });
      }

      return res.status(200).json({
        success: true,
        banner,
      });
    } catch (error) {
      console.error("Get banner error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to fetch banner",
      });
    }
  }

  async Edit(req, res) {
    const desktopImage = req.files?.desktopImage?.[0];
    const mobileImage = req.files?.mobileImage?.[0];

    const uploadedImages = [desktopImage?.path, mobileImage?.path];

    try {
      const { id } = req.params;
      const { link, alt } = req.body;

      const banner = await Banner.findById(id);

      if (!banner) {
        await removeImages(uploadedImages);

        return res.status(404).json({
          success: false,
          message: "Banner not found",
        });
      }
      if (desktopImage) {
        await validateImage(desktopImage);
      }

      if (mobileImage) {
        await validateImage(mobileImage);
      }
      const oldImages = [];

      if (desktopImage) {
        oldImages.push(banner.desktopImage);
        banner.desktopImage = desktopImage.path;
      }

      if (mobileImage) {
        oldImages.push(banner.mobileImage);
        banner.mobileImage = mobileImage.path;
      }
      if (link !== undefined) {
        banner.link = link;
      }

      if (alt !== undefined) {
        banner.alt = alt;
      }

      await banner.save();
      cache.del(["banners:all", `banner:${id}`]);

      await removeImages(oldImages);

      return res.status(200).json({
        success: true,
        message: "Banner updated successfully",
        banner,
      });
    } catch (error) {
      await removeImages(uploadedImages);

      console.error("Update banner error:", error);

      return res
        .status(
          error.name === "ValidationError" ||
            error.message.includes("exceeds") ||
            error.message.includes("WEBP") ||
            error.message.includes("pixels")
            ? 400
            : 500,
        )
        .json({
          success: false,
          message: error.message,
        });
    }
  }

  async Delete(req, res) {
    try {
      const { id } = req.params;

      const banner = await Banner.findById(id);

      if (!banner) {
        return res.status(404).json({
          success: false,
          message: "Banner not found",
        });
      }

      await Banner.findByIdAndDelete(id);
      cache.del(["banners:all", `banner:${id}`]);

      await removeImages([banner.desktopImage, banner.mobileImage]);

      return res.status(200).json({
        success: true,
        message: "Banner deleted successfully",
      });
    } catch (error) {
      console.error("Delete banner error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to delete banner",
      });
    }
  }
}

module.exports = new BannerController();
