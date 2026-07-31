import { DEFAULT_PAGE, DEFAULT_LIMIT, MAX_LIMIT } from '../config/constants';

export interface PaginationQuery {
  page?: string;
  limit?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: string;
}

export interface PaginationResult {
  skip: number;
  take: number;
  orderBy: Record<string, string>;
  page: number;
  limit: number;
}

export const getPagination = (query: PaginationQuery, defaultSortBy: string = 'createdAt'): PaginationResult => {
  const page = Math.max(1, parseInt(query.page || String(DEFAULT_PAGE), 10));
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(query.limit || String(DEFAULT_LIMIT), 10)));
  const skip = (page - 1) * limit;
  const sortBy = query.sortBy || defaultSortBy;
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

  return {
    skip,
    take: limit,
    orderBy: { [sortBy]: sortOrder },
    page,
    limit,
  };
};

export const getPaginationMeta = (total: number, page: number, limit: number) => ({
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit),
  hasNext: page * limit < total,
  hasPrev: page > 1,
});

export const buildSearchWhere = (search: string, fields: string[]) => {
  if (!search) return {};
  return {
    OR: fields.map((field) => ({
      [field]: { contains: search, mode: 'insensitive' as const },
    })),
  };
};
