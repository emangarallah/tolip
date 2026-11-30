import React from 'react';

export const ProductCardSkeleton: React.FC = () => (
  <div
    aria-hidden="true"
    className="flex animate-pulse flex-col overflow-hidden rounded-2xl border border-[#EFE9E2] bg-white dark:border-[#262C28] dark:bg-[#181C19]"
  >
    <div className="aspect-[4/3] w-full bg-[#F3ECE8] dark:bg-[#252B27]" />
    <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="h-3 w-1/3 rounded-full bg-[#EEE5E1] dark:bg-[#303832]" />
        <span className="h-3 w-1/4 rounded-full bg-[#EEE5E1] dark:bg-[#303832]" />
      </div>
      <span className="h-5 w-3/4 rounded-md bg-[#EEE5E1] dark:bg-[#303832]" />
      <span className="h-3 w-full rounded-full bg-[#F2ECE8] dark:bg-[#2B322D]" />
      <span className="h-3 w-2/3 rounded-full bg-[#F2ECE8] dark:bg-[#2B322D]" />
      <div className="mt-auto space-y-3 border-t border-[#F2ECE6] pt-4 dark:border-[#262C28]">
        <div className="grid grid-cols-3 gap-2">
          <span className="h-10 rounded-lg bg-[#F2ECE8] dark:bg-[#252B27]" />
          <span className="h-10 rounded-lg bg-[#F2ECE8] dark:bg-[#252B27]" />
          <span className="h-10 rounded-lg bg-[#F2ECE8] dark:bg-[#252B27]" />
        </div>
        <span className="block h-10 w-full rounded-xl bg-[#E9E1DC] dark:bg-[#303832]" />
      </div>
    </div>
  </div>
);
