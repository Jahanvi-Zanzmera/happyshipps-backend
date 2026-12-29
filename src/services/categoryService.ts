import { CategoryModel, type Category } from '../models/categoryModel';
import { notFound } from '../utils/appError';
import { renameId } from '../utils/documents';

export type CategoryInput = Pick<Category, 'category' | 'HSNCode'> & { items?: string[] };

const toDocument = ({ category, HSNCode, items = [] }: CategoryInput) => ({
  category: category.toUpperCase(),
  HSNCode,
  items,
});

export const listCategories = async () => (await CategoryModel.find().sort({ createdAt: -1 }).lean()).map(renameId);

export const getCategory = async (categoryId: string) => {
  const category = await CategoryModel.findById(categoryId).lean();
  if (!category) throw notFound('Product not found');
  return renameId(category);
};

export const createCategory = async (input: CategoryInput) =>
  renameId((await CategoryModel.create(toDocument(input))).toObject());

export const updateCategory = async (categoryId: string, input: CategoryInput) => {
  const category = await CategoryModel.findByIdAndUpdate(categoryId, toDocument(input), {
    returnDocument: 'after',
    runValidators: true,
  }).lean();
  if (!category) throw notFound('Category not found');
  return renameId(category);
};

export const deleteCategories = async (ids: string[]): Promise<number> => {
  const { deletedCount } = await CategoryModel.deleteMany({ _id: { $in: ids } });
  if (deletedCount === 0) throw notFound('No Category found to delete');
  return deletedCount;
};
