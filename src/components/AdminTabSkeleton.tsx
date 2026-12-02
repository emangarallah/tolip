import React from 'react';

export type AdminSkeletonVariant =
  | 'overview' | 'reports' | 'products' | 'categories' | 'orders'
  | 'reviews' | 'offers' | 'settings' | 'security' | 'rows';

interface AdminTabSkeletonProps {
  variant?: AdminSkeletonVariant;
}

const panel = 'rounded-2xl border border-[#EFE9E2] bg-white dark:border-[#2D3830] dark:bg-[#1A1F1C]';
const line = 'rounded-lg bg-[#EEEAE5] dark:bg-[#303832]';

const PlaceholderRows: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="space-y-3" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className={panel + ' flex min-w-0 items-center gap-3 p-3 sm:p-4'}>
        <div className={'h-12 w-12 shrink-0 rounded-xl ' + line} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className={line + ' h-3 w-2/5'} />
          <div className={line + ' h-2.5 w-3/4'} />
          <div className={line + ' h-2.5 w-1/3'} />
        </div>
        <div className="hidden gap-2 sm:flex">
          <div className={line + ' h-9 w-9 rounded-lg'} />
          <div className={line + ' h-9 w-9 rounded-lg'} />
        </div>
      </div>
    ))}
  </div>
);

export const AdminTabSkeleton: React.FC<AdminTabSkeletonProps> = ({ variant = 'rows' }) => (
  <div role="status" aria-live="polite" aria-label="جارٍ تحميل بيانات لوحة التحكم" dir="rtl" className="admin-tab-skeleton min-w-0 space-y-5 animate-pulse">
    <span className="sr-only">جارٍ تحميل البيانات...</span>

    {variant === 'overview' && (
      <>
        <div className="flex items-center justify-between gap-3">
          <div className={line + ' h-6 w-36'} />
          <div className={line + ' h-9 w-20 rounded-xl'} />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className={panel + ' space-y-3 p-4'}><div className={line + ' h-3 w-2/3'} /><div className={line + ' h-8 w-1/2'} /></div>)}
        </div>
        <div className={panel + ' space-y-4 p-4'}>
          <div className={line + ' h-4 w-2/5'} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className={line + ' h-16 rounded-xl'} />)}</div>
          <div className={line + ' h-32 w-full rounded-xl'} />
        </div>
        <PlaceholderRows count={3} />
      </>
    )}

    {variant === 'reports' && (
      <>
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2"><div className={line + ' h-6 w-48'} /><div className={line + ' h-3 w-64 max-w-full'} /></div>
          <div className={line + ' h-9 w-28 rounded-xl'} />
        </div>
        <div className={panel + ' grid grid-cols-1 gap-3 p-3 sm:grid-cols-3'}>{Array.from({ length: 3 }, (_, index) => <div key={index} className={line + ' h-10 rounded-xl'} />)}</div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">{Array.from({ length: 5 }, (_, index) => <div key={index} className={panel + ' space-y-3 p-4'}><div className={line + ' h-3 w-3/4'} /><div className={line + ' h-7 w-1/2'} /></div>)}</div>
        <div className={panel + ' space-y-4 p-4'}><div className={line + ' h-4 w-1/3'} /><div className={line + ' h-44 w-full rounded-xl'} /></div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2"><div className={panel + ' h-48'} /><div className={panel + ' h-48'} /></div>
      </>
    )}

    {variant === 'categories' && (
      <>
        <div className="flex items-center justify-between gap-3"><div className={line + ' h-6 w-40'} /><div className={line + ' h-10 w-28 rounded-xl'} /></div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className={panel + ' flex items-center gap-3 p-4'}><div className={line + ' h-16 w-16 shrink-0 rounded-xl'} /><div className="min-w-0 flex-1 space-y-2"><div className={line + ' h-3 w-2/3'} /><div className={line + ' h-3 w-full'} /><div className={line + ' h-5 w-20 rounded-full'} /></div></div>)}
        </div>
      </>
    )}

    {variant === 'settings' && (
      <>
        <div className={line + ' h-6 w-44'} />
        {Array.from({ length: 4 }, (_, index) => <div key={index} className={panel + ' space-y-4 p-4 sm:p-5'}><div className={line + ' h-4 w-1/3'} /><div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><div className={line + ' h-10 rounded-xl'} /><div className={line + ' h-10 rounded-xl'} />{index === 0 && <div className={line + ' h-10 rounded-xl sm:col-span-2'} />}</div></div>)}
      </>
    )}

    {variant === 'security' && (
      <div className={panel + ' max-w-md space-y-5 p-5'}>
        <div className={line + ' h-6 w-52'} />
        {Array.from({ length: 3 }, (_, index) => <div key={index} className="space-y-2"><div className={line + ' h-3 w-1/2'} /><div className={line + ' h-11 w-full rounded-xl'} /></div>)}
        <div className={line + ' h-11 w-full rounded-xl'} />
      </div>
    )}

    {variant === 'reviews' && (
      <>
        <div className="flex items-center justify-between gap-3"><div className={line + ' h-6 w-40'} /><div className={line + ' h-9 w-20 rounded-xl'} /></div>
        <div className={panel + ' space-y-4 p-4 sm:p-5'}>
          <div className={line + ' h-4 w-1/2'} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{Array.from({ length: 2 }, (_, index) => <div key={index} className={line + ' h-11 rounded-xl'} />)}</div>
          <div className={line + ' h-11 w-full rounded-xl'} /><div className={line + ' h-24 w-full rounded-xl'} /><div className={line + ' h-10 w-32 rounded-xl'} />
        </div>
        <PlaceholderRows count={3} />
      </>
    )}

    {(variant === 'products' || variant === 'orders' || variant === 'offers') && (
      <>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div className={line + ' h-6 w-40'} /><div className={line + ' h-10 w-32 rounded-xl'} /></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><div className={line + ' h-10 rounded-xl'} />{variant !== 'offers' && <div className={line + ' h-10 rounded-xl'} />}</div>
        <PlaceholderRows count={5} />
      </>
    )}

    {variant === 'rows' && <PlaceholderRows count={5} />}
  </div>
);
