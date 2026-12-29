const Category = require("../models/category.model");
const cache = require("../config/cache");

class CategoryController {
  async CreateCategory(req, res) {
    try {
      const { name } = req.body;
      if (!name) {
        return res.status(400).json({ message: "Category name is required" });
      }
      const category = new Category({ name });
      await category.save();
      cache.del("categories:all");
      return res
        .status(201)
        .json({ message: "Category created successfully", category });
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({ message: "Internal server error" });
    }
  }

  async GetAllCategories(req, res) {
    try {
      const cachedCategories = cache.get("categories:all");
      if (cachedCategories) {
        return res.status(200).json({
          message: "Categories retrieved successfully",
          categories: cachedCategories,
          cached: true,
        });
      }
      const categories = await Category.find().lean();
      if (categories.length === 0) {
        return res.status(404).json({
          message: "No categories found",
        });
      }
      cache.set("categories:all", categories);
      return res.status(200).json({
        message: "Categories retrieved successfully",
        categories,
        cached: false,
      });
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({
        message: "Internal server error",
      });
    }
  }

  async GetCategoryById(req, res) {
    try {
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ message: "Category id is required" });
      }
      const category = await Category.findById(id);
      if (!category) {
        return res.status(404).json({ message: "Category not found" });
      }
      return res
        .status(200)
        .json({ message: "Category retrieved successfully", category });
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({ message: "Internal server error" });
    }
  }
}

module.exports = new CategoryController();
