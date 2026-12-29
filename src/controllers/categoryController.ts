import * as categoryService from '../services/categoryService';
import type { CategoryInput } from '../services/categoryService';
import { asyncHandler, sendSuccess } from '../utils/http';

export const createCategory = asyncHandler(async (req, res) => {
  const data = await categoryService.createCategory(req.body as CategoryInput);
  sendSuccess(res, 'Product category with items created successfully', data, 201);
});

export const updateCategory = asyncHandler(async (req, res) => {
  const data = await categoryService.updateCategory(req.params.categoryId, req.body as CategoryInput);
  sendSuccess(res, 'Category updated successfully', data);
});

export const deleteCategories = asyncHandler(async (req, res) => {
  const deleted = await categoryService.deleteCategories((req.body as { ids: string[] }).ids);
  sendSuccess(res, `Successfully deleted ${deleted} Category(s)`);
});

export const getCategories = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (productId) sendSuccess(res, 'Product fetched successfully', await categoryService.getCategory(productId));
  else sendSuccess(res, 'Products fetched successfully', await categoryService.listCategories());
});
