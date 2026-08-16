import React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import clsx from 'clsx';

type Accent = 'green' | 'blue' | 'indigo' | 'purple' | 'amber' | 'red' | 'sky' | 'pink';

const accentStyles: Record<Accent, string> = {
  green:
    'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
  blue:
    'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
  indigo:
    'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400',
  purple:
    'bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400',
  amber:
    'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400',
  red: 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400',
  sky: 'bg-sky-50 text-sky-600 dark:bg-sky-900/30 dark:text-sky-400',
  pink: 'bg-pink-50 text-pink-600 dark:bg-pink-900/30 dark:text-pink-400',
};

const ringStyles: Record<Accent, string> = {
  green: 'ring-emerald-100 dark:ring-emerald-900/40',
  blue: 'ring-blue-100 dark:ring-blue-900/40',
  indigo: 'ring-indigo-100 dark:ring-indigo-900/40',
  purple: 'ring-purple-100 dark:ring-purple-900/40',
  amber: 'ring-amber-100 dark:ring-amber-900/40',
  red: 'ring-red-100 dark:ring-red-900/40',
  sky: 'ring-sky-100 dark:ring-sky-900/40',
  pink: 'ring-pink-100 dark:ring-pink-900/40',
};

const borderStyles: Record<Accent, string> = {
  green: 'border-emerald-200 dark:border-gray-700',
  blue: 'border-blue-200 dark:border-gray-700',
  indigo: 'border-indigo-200 dark:border-gray-700',
  purple: 'border-purple-200 dark:border-gray-700',
  amber: 'border-amber-200 dark:border-gray-700',
  red: 'border-red-200 dark:border-gray-700',
  sky: 'border-sky-200 dark:border-gray-700',
  pink: 'border-pink-200 dark:border-gray-700',
};

const gradientStyles: Record<Accent, string> = {
  green:
    'bg-gradient-to-br from-emerald-50 via-white to-emerald-100/70 dark:from-emerald-950/40 dark:via-gray-800 dark:to-emerald-900/30',
  blue:
    'bg-gradient-to-br from-blue-50 via-white to-blue-100/70 dark:from-blue-950/40 dark:via-gray-800 dark:to-blue-900/30',
  indigo:
    'bg-gradient-to-br from-indigo-50 via-white to-indigo-100/70 dark:from-indigo-950/40 dark:via-gray-800 dark:to-indigo-900/30',
  purple:
    'bg-gradient-to-br from-purple-50 via-white to-purple-100/70 dark:from-purple-950/40 dark:via-gray-800 dark:to-purple-900/30',
  amber:
    'bg-gradient-to-br from-amber-50 via-white to-amber-100/70 dark:from-amber-950/40 dark:via-gray-800 dark:to-amber-900/30',
  red:
    'bg-gradient-to-br from-red-50 via-white to-red-100/70 dark:from-red-950/40 dark:via-gray-800 dark:to-red-900/30',
  sky:
    'bg-gradient-to-br from-sky-50 via-white to-sky-100/70 dark:from-sky-950/40 dark:via-gray-800 dark:to-sky-900/30',
  pink:
    'bg-gradient-to-br from-pink-50 via-white to-pink-100/70 dark:from-pink-950/40 dark:via-gray-800 dark:to-pink-900/30',
};

interface StatsCardProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  subtitle?: string;
  change?: number;
  trend?: 'up' | 'down';
  accent?: Accent;
  className?: string;
}

export function StatsCard({
  icon,
  label,
  value,
  subtitle,
  change,
  trend,
  accent = 'green',
  className,
}: StatsCardProps) {
  return (
    <div
      className={clsx(
        'rounded-xl border p-6 shadow-sm transition-shadow hover:shadow-md',
        borderStyles[accent],
        gradientStyles[accent],
        className
      )}
    >
      <div className="flex items-center justify-between">
        <div
          className={clsx(
            'flex h-12 w-12 items-center justify-center rounded-lg ring-4',
            accentStyles[accent],
            ringStyles[accent]
          )}
        >
          {icon}
        </div>
        {change !== undefined && trend && (
          <div
            className={clsx(
              'flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium',
              trend === 'up'
                ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'
            )}
          >
            {trend === 'up' ? (
              <TrendingUp className="h-3 w-3" />
            ) : (
              <TrendingDown className="h-3 w-3" />
            )}
            {Math.abs(change).toFixed(1)}%
          </div>
        )}
      </div>
      <div className="mt-4">
        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>
        <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">
          {value}
        </p>
        {subtitle && (
          <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
