import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px] p-0 sm:p-4 overflow-y-auto animate-backdrop-fade"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} bg-white rounded-t-[24px] sm:rounded-[16px] border-t sm:border border-[#E2E8F0] sm:my-auto max-h-[90vh] flex flex-col animate-sheet-up`}
      >
        {/* Native mobile bottom-sheet grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="w-9 h-[4px] rounded-full bg-[#CBD5E1]" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 pt-2 sm:pt-4 pb-3 border-b border-[#F1F5F9] shrink-0">
          <div className="min-w-0">
            <h2
              id="modal-title"
              className="text-[17px] sm:text-lg font-bold tracking-tight text-[#1E293B] truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-[12px] text-[#64748B] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-[#F1F5F9] sm:bg-transparent flex items-center justify-center text-[#64748B] hover:text-[#1E293B] hover:bg-[#F1F5F9] active:scale-95 transition-all shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 sm:px-6 pt-4 sm:py-5 overflow-y-auto pb-sheet-safe sm:pb-6">
          {children}
        </div>
      </div>
    </div>
  );
};
