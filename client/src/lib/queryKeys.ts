export const queryKeys = {
  products: {
    all: ['products'] as const,
    list: (filters?: Record<string, unknown>) => ['products', 'list', filters] as const,
    detail: (id: string) => ['products', id] as const,
    lowStock: ['products', 'low-stock'] as const,
  },
  categories: {
    all: ['categories'] as const,
    list: ['categories', 'list'] as const,
  },
  brands: {
    all: ['brands'] as const,
    list: ['brands', 'list'] as const,
  },
  suppliers: {
    all: ['suppliers'] as const,
    list: (filters?: Record<string, unknown>) => ['suppliers', 'list', filters] as const,
    detail: (id: string) => ['suppliers', id] as const,
  },
  customers: {
    all: ['customers'] as const,
    list: (filters?: Record<string, unknown>) => ['customers', 'list', filters] as const,
    detail: (id: string) => ['customers', id] as const,
  },
  sales: {
    all: ['sales'] as const,
    list: (filters?: Record<string, unknown>) => ['sales', 'list', filters] as const,
    detail: (id: string) => ['sales', id] as const,
    dailySummary: ['sales', 'daily-summary'] as const,
  },
  purchases: {
    all: ['purchases'] as const,
    list: (filters?: Record<string, unknown>) => ['purchases', 'list', filters] as const,
    detail: (id: string) => ['purchases', id] as const,
  },
  inventory: {
    movements: (filters?: Record<string, unknown>) => ['inventory', 'movements', filters] as const,
    summary: ['inventory', 'summary'] as const,
    audit: ['inventory', 'audit'] as const,
    damaged: (filters?: Record<string, unknown>) => ['inventory', 'damaged', filters] as const,
  },
  expenses: {
    all: ['expenses'] as const,
    list: (filters?: Record<string, unknown>) => ['expenses', 'list', filters] as const,
  },
  reports: {
    dashboard: ['reports', 'dashboard'] as const,
    sales: (params?: Record<string, unknown>) => ['reports', 'sales', params] as const,
    profit: (params?: Record<string, unknown>) => ['reports', 'profit', params] as const,
  },
  notifications: {
    all: ['notifications'] as const,
  },
  users: {
    all: ['users'] as const,
    list: ['users', 'list'] as const,
  },
  settings: {
    all: ['settings'] as const,
  },
  heldBills: {
    all: ['held-bills'] as const,
    list: ['held-bills', 'list'] as const,
  },
};
