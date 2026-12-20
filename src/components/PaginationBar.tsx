import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PaginationMeta } from '../utils/apiCache';

interface PaginationBarProps {
  pagination: PaginationMeta;
  onPageChange: (page: number) => void;
  className?: string;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  pagination,
  onPageChange,
  className = '',
}) => {
  const { page, limit, total, totalPages } = pagination;
  if (total <= limit && totalPages <= 1) return null;

  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  return (
    <div
      className={`flex items-center justify-between gap-3 px-4 py-3 bg-white rounded-[14px] border border-[#E2E8F0] text-xs ${className}`}
    >
      <span className="text-[#64748B] tabular-nums">
        Showing <strong className="text-[#1E293B]">{start}–{end}</strong> of{' '}
        <strong className="text-[#1E293B]">{total}</strong>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-[#1E293B] font-semibold hover:bg-[#F8FAFC] disabled:opacity-40 disabled:pointer-events-none transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </button>
        <span className="px-2 text-[#475569] font-semibold tabular-nums">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-[#1E293B] font-semibold hover:bg-[#F8FAFC] disabled:opacity-40 disabled:pointer-events-none transition-colors"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
