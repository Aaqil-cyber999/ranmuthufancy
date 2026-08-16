import React from 'react';
import clsx from 'clsx';

type Accent = 'green' | 'blue' | 'indigo' | 'purple' | 'amber' | 'red' | 'sky' | 'pink';

const accentBorders: Record<Accent, string> = {
  green: 'border-emerald-200 dark:border-gray-700',
  blue: 'border-blue-200 dark:border-gray-700',
  indigo: 'border-indigo-200 dark:border-gray-700',
  purple: 'border-purple-200 dark:border-gray-700',
  amber: 'border-amber-200 dark:border-gray-700',
  red: 'border-red-200 dark:border-gray-700',
  sky: 'border-sky-200 dark:border-gray-700',
  pink: 'border-pink-200 dark:border-gray-700',
};

const accentGradients: Record<Accent, string> = {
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

interface CardProps {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  padding?: boolean;
  accent?: Accent;
}

export function Card({ title, subtitle, actions, children, className, padding = true, accent }: CardProps) {
  return (
    <div
      className={clsx(
        'rounded-xl border shadow-sm',
        accent
          ? clsx(accentBorders[accent], accentGradients[accent])
          : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800',
        className
      )}
    >
      {(title || actions) && (
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4 dark:border-gray-700">
          <div>
            {title && (
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                {subtitle}
              </p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={padding ? 'p-6' : ''}>{children}</div>
    </div>
  );
}
