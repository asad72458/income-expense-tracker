import React, { useEffect, useRef, useState } from 'react';
import { Columns3, RotateCcw } from 'lucide-react';

export interface ColumnDef {
  id: string;
  label: string;
  defaultVisible?: boolean;
}

export function useColumnVisibility(tableKey: string, columns: ColumnDef[]) {
  const storageKey = `bh_cols_${tableKey}`;

  const [visibleMap, setVisibleMap] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {};
    for (const c of columns) {
      defaults[c.id] = c.defaultVisible !== false;
    }
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      return { ...defaults, ...parsed };
    } catch {
      return defaults;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(visibleMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [storageKey, visibleMap]);

  const toggle = (id: string) => {
    setVisibleMap((prev) => {
      const currentlyOn = Object.values(prev).filter(Boolean).length;
      if (prev[id] && currentlyOn <= 1) return prev; // Keep at least 1 column visible
      return { ...prev, [id]: !prev[id] };
    });
  };

  const reset = () => {
    const defaults: Record<string, boolean> = {};
    for (const c of columns) {
      defaults[c.id] = c.defaultVisible !== false;
    }
    setVisibleMap(defaults);
  };

  const isVisible = (id: string) => visibleMap[id] !== false;

  return { visibleMap, isVisible, toggle, reset };
}

interface ColumnVisibilityMenuProps {
  columns: ColumnDef[];
  visibleMap: Record<string, boolean>;
  onToggle: (id: string) => void;
  onReset: () => void;
}

export const ColumnVisibilityMenu: React.FC<ColumnVisibilityMenuProps> = ({
  columns,
  visibleMap,
  onToggle,
  onReset,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [open]);

  const hiddenCount = columns.filter((c) => visibleMap[c.id] === false).length;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#1E293B] transition-colors whitespace-nowrap"
      >
        <Columns3 className="w-3.5 h-3.5 text-[#64748B]" />
        <span>Columns</span>
        {hiddenCount > 0 && (
          <span className="text-[11px] font-semibold text-[#2563EB]">({columns.length - hiddenCount}/{columns.length})</span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-[12px] border border-[#E2E8F0] p-2 z-30">
          <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-[#F1F5F9]">
            <span className="text-[11px] font-semibold text-[#64748B]">Show Columns</span>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {columns.map((col) => {
              const checked = visibleMap[col.id] !== false;
              return (
                <label
                  key={col.id}
                  className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[#F8FAFC] text-xs text-[#1E293B] cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(col.id)}
                    className="rounded border-[#CBD5E1] accent-[#2563EB]"
                  />
                  <span className="truncate">{col.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
