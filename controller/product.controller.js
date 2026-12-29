
const Product = require("../models/products.model");
const mongoose = require("mongoose");
const sharp = require("sharp");
const cache = require("../config/cache");
const { invalidateByPrefix } = require("../config/cache");
const { sendCachedJson } = require("../utils/httpCache");

const ALLOWED_SIZES = ["S", "M", "L", "XL"];
const MAX_IMAGES = 6;
const MAX_IMAGE_SIZE = 1 * 1024 * 1024;
const MAX_LIMIT = 50;
const PRODUCTS_CACHE_PREFIX = "products:list:";
const PRODUCTS_TTL_SECONDS = 120;
const PRODUCTS_CACHE_CONTROL =
  "public, max-age=30, s-maxage=120, stale-while-revalidate=300";

// Prevent special regex characters from being interpreted as regex operators
const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

class ProductController {
  // CREATE PRODUCT
  async Create(req, res) {
    try {
      const {
        name,
        price,
        description,
        Category,
        discountPercentage,
        stock,
      } = req.body;

      const files = req.files || [];

      if (files.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Please upload at least one image",
        });
      }

      if (files.length > MAX_IMAGES) {
        return res.status(400).json({
          success: false,
          message: "Maximum 6 images are allowed",
        });
      }

      // Validate sizes
      let parsedSizes;

      try {
        parsedSizes = Array.isArray(req.body.sizes)
          ? req.body.sizes
          : JSON.parse(req.body.sizes);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid sizes format",
        });
      }

      if (!Array.isArray(parsedSizes) || parsedSizes.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Please select at least one size",
        });
      }

      parsedSizes = [
        ...new Set(
          parsedSizes.map((size) =>
            String(size).trim().toUpperCase()
          )
        ),
      ];

      if (!parsedSizes.every((size) => ALLOWED_SIZES.includes(size))) {
        return res.status(400).json({
          success: false,
          message: "Invalid product sizes",
        });
      }

      // Validate discount
      const discount =
        discountPercentage === undefined ||
        discountPercentage === ""
          ? 0
          : Number(discountPercentage);

      if (
        !Number.isFinite(discount) ||
        discount < 0 ||
        discount > 100
      ) {
        return res.status(400).json({
          success: false,
          message: "Discount must be between 0 and 100",
        });
      }

      // Validate category
      if (!mongoose.isValidObjectId(Category)) {
        return res.status(400).json({
          success: false,
          message: "Invalid category ID",
        });
      }

      // Validate uploaded images
      for (const file of files) {
        if (file.size > MAX_IMAGE_SIZE) {
          return res.status(400).json({
            success: false,
            message: `${file.originalname} exceeds 1 MB`,
          });
        }

        try {
          const metadata = await sharp(file.path, {
            limitInputPixels: 25_000_000,
          }).metadata();

          const allowedFormats = ["jpeg", "png", "webp"];

          if (!allowedFormats.includes(metadata.format)) {
            return res.status(400).json({
              success: false,
              message: `${file.originalname} is not a valid image`,
            });
          }

          if (
            !metadata.width ||
            !metadata.height ||
            metadata.width < 100 ||
            metadata.height < 100
          ) {
            return res.status(400).json({
              success: false,
              message: `${file.originalname} has invalid dimensions`,
            });
          }

          // Decode image to verify that it is not corrupted
          await sharp(file.path, {
            limitInputPixels: 25_000_000,
          })
            .rotate()
            .toBuffer();
        } catch {
          return res.status(400).json({
            success: false,
            message: `${file.originalname} is corrupted or invalid`,
          });
        }
      }

      const images = files.map((file) => file.path);

      const product = await Product.create({
        name,
        price,
        description,
        sizes: parsedSizes,
        Category,
        images,
        stock: stock === undefined || stock === "" ? 1 : stock,
        discountPercentage: discount,
      });

      await product.populate("Category");
      invalidateByPrefix(PRODUCTS_CACHE_PREFIX);

      return res.status(201).json({
        success: true,
        message: "Product created successfully",
        product,
      });
    } catch (error) {
      console.error("Create product error:", error);

      if (error.name === "ValidationError" ||
          error.name === "CastError") {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      return res.status(500).json({
        success: false,
        message: "Something went wrong while creating product",
      });
    }
  }

  // GET ALL PRODUCTS
  async GetAll(req, res) {
    try {
      let {
        page = 1,
        limit = 12,
        search,
        Category,
      } = req.query;

      page = Number(page);
      limit = Number(limit);

      if (
        !Number.isInteger(page) ||
        !Number.isInteger(limit) ||
        page < 1 ||
        limit < 1
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid pagination values",
        });
      }

      // Prevent clients from requesting too many products
      limit = Math.min(limit, MAX_LIMIT);

      const filter = {};

      if (Category) {
        if (!mongoose.isValidObjectId(Category)) {
          return res.status(400).json({
            success: false,
            message: "Invalid category ID",
          });
        }

        filter.Category = Category;
      }

      if (search && search.trim()) {
        const safeSearch = escapeRegex(search.trim().slice(0, 100));

        filter.name = {
          $regex: safeSearch,
          $options: "i",
        };
      }

      const cacheKey = `${PRODUCTS_CACHE_PREFIX}p=${page}:l=${limit}:c=${Category || "all"}:s=${(search || "").trim().toLowerCase().slice(0, 100)}`;
      const cachedResult = cache.get(cacheKey);
      if (cachedResult) {
        return sendCachedJson(
          req,
          res,
          { ...cachedResult, cached: true },
          { cacheControl: PRODUCTS_CACHE_CONTROL },
        );
      }

      const skip = (page - 1) * limit;

      // Execute both queries in parallel
      const [total, products] = await Promise.all([
        Product.countDocuments(filter),

        Product.find(filter)
          .select(
            "name price description sizes images Category discountPercentage stock createdAt",
          )
          .populate("Category", "name")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
      ]);

      const payload = {
        success: true,
        message: "Products fetched successfully",
        products,
        total,
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      };

      cache.set(cacheKey, payload, PRODUCTS_TTL_SECONDS);

      return sendCachedJson(
        req,
        res,
        { ...payload, cached: false },
        { cacheControl: PRODUCTS_CACHE_CONTROL },
      );
    } catch (error) {
      console.error("GetAll products error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to get products",
      });
    }
  }

  // GET PRODUCT BY ID
  async GetById(req, res) {
    try {
      const { id } = req.params;

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid product ID",
        });
      }

      const cacheKey = `product:${id}`;
      const cachedProduct = cache.get(cacheKey);
      if (cachedProduct) {
        return sendCachedJson(
          req,
          res,
          { success: true, product: cachedProduct, cached: true },
          { cacheControl: PRODUCTS_CACHE_CONTROL },
        );
      }

      const product = await Product.findById(id)
        .select(
          "name price description sizes images Category discountPercentage stock createdAt",
        )
        .populate("Category", "name")
        .lean();

      if (!product) {
        return res.status(404).json({
          success: false,
          message: "Product not found",
        });
      }

      cache.set(cacheKey, product, PRODUCTS_TTL_SECONDS);

      return sendCachedJson(
        req,
        res,
        { success: true, product, cached: false },
        { cacheControl: PRODUCTS_CACHE_CONTROL },
      );
    } catch (error) {
      console.error("GetById error:", error);

      return res.status(500).json({
        success: false,
        message: "Internal Server Error",
      });
    }
  }

  // EDIT PRODUCT
  async Edit(req, res) {
    try {
      const { id } = req.params;

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid product ID",
        });
      }

      const {
        name,
        price,
        description,
        sizes,
        Category,
        discountPercentage,
        stock,
      } = req.body;

      const updateData = {};

      if (name !== undefined) updateData.name = name;
      if (price !== undefined) updateData.price = price;
      if (description !== undefined) {
        updateData.description = description;
      }

      if (sizes !== undefined) {
        let parsedSizes;

        try {
          parsedSizes = Array.isArray(sizes)
            ? sizes
            : JSON.parse(sizes);
        } catch {
          return res.status(400).json({
            success: false,
            message: "Invalid sizes format",
          });
        }

        if (!Array.isArray(parsedSizes) || parsedSizes.length === 0) {
          return res.status(400).json({
            success: false,
            message: "Please select at least one size",
          });
        }

        parsedSizes = [
          ...new Set(
            parsedSizes.map((size) =>
              String(size).trim().toUpperCase()
            )
          ),
        ];

        if (!parsedSizes.every((size) => ALLOWED_SIZES.includes(size))) {
          return res.status(400).json({
            success: false,
            message: "Invalid product sizes",
          });
        }

        updateData.sizes = parsedSizes;
      }

      if (Category !== undefined) {
        if (!mongoose.isValidObjectId(Category)) {
          return res.status(400).json({
            success: false,
            message: "Invalid category ID",
          });
        }

        updateData.Category = Category;
      }

      if (stock !== undefined) {
        updateData.stock = stock;
      }

      if (discountPercentage !== undefined) {
        const discount = Number(discountPercentage);

        if (
          !Number.isFinite(discount) ||
          discount < 0 ||
          discount > 100
        ) {
          return res.status(400).json({
            success: false,
            message: "Discount must be between 0 and 100",
          });
        }

        updateData.discountPercentage = discount;
      }

      const updatedProduct = await Product.findByIdAndUpdate(
        id,
        { $set: updateData },
        {
          new: true,
          runValidators: true,
        }
      ).populate("Category");

      if (!updatedProduct) {
        return res.status(404).json({
          success: false,
          message: "Product not found",
        });
      }

      invalidateByPrefix(PRODUCTS_CACHE_PREFIX);
      cache.del(`product:${id}`);

      return res.status(200).json({
        success: true,
        message: "Product updated successfully",
        product: updatedProduct,
      });
    } catch (error) {
      console.error("Edit product error:", error);

      if (error.name === "ValidationError" ||
          error.name === "CastError") {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      return res.status(500).json({
        success: false,
        message: "Failed to update product",
      });
    }
  }

  // DELETE PRODUCT
  async Delete(req, res) {
    try {
      const { id } = req.params;

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid product ID",
        });
      }

      const product = await Product.findByIdAndDelete(id);

      if (!product) {
        return res.status(404).json({
          success: false,
          message: "Product not found",
        });
      }

      invalidateByPrefix(PRODUCTS_CACHE_PREFIX);
      cache.del(`product:${id}`);

      return res.status(200).json({
        success: true,
        message: "Product deleted successfully",
      });
    } catch (error) {
      console.error("Delete product error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to delete product",
      });
    }
  }
}

module.exports = new ProductController();
