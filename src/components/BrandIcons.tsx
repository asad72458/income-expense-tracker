import React from 'react';
import type { MoneyChannelId } from '../types/domain';

export const DeghIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="16" cy="8.5" r="2" fill="#2563EB" />
    <path
      d="M7 20C7 14.477 11.029 10 16 10C20.971 10 25 14.477 25 20H7Z"
      fill="#2563EB"
    />
    <path
      d="M10.5 18C11.1 14.8 13.3 12.6 16 12.2"
      stroke="#FFFFFF"
      strokeWidth="1.5"
      strokeLinecap="round"
      opacity="0.7"
    />
    <rect x="5" y="20" width="22" height="2.8" rx="1.4" fill="#1D4ED8" />
    <path d="M9.5 24H22.5" stroke="#93C5FD" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const CashLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-full h-full' }) => (
  <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
    <rect width="40" height="40" rx="10" fill="#F0FDF4" />
    <rect x="8" y="12.5" width="24" height="15" rx="3" stroke="#16A34A" strokeWidth="2" />
    <circle cx="20" cy="20" r="3.4" fill="#16A34A" />
    <circle cx="12.5" cy="20" r="1.2" fill="#86EFAC" />
    <circle cx="27.5" cy="20" r="1.2" fill="#86EFAC" />
  </svg>
);

const BankLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-full h-full' }) => (
  <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
    <rect width="40" height="40" rx="10" fill="#EFF6FF" />
    <path
      d="M20 9.5L30.5 15H9.5L20 9.5Z"
      stroke="#2563EB"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M12.5 18.5V26" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M17.5 18.5V26" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M22.5 18.5V26" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M27.5 18.5V26" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M9.5 29H30.5" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const AccountChannelBadge: React.FC<{
  channel: MoneyChannelId;
  size?: 'xs' | 'sm' | 'md';
}> = ({ channel, size = 'md' }) => {
  const box =
    size === 'xs'
      ? 'w-5 h-5 rounded-md'
      : size === 'sm'
        ? 'w-8 h-8 rounded-[10px]'
        : 'w-10 h-10 rounded-xl';

  if (channel === 'easypaisa' || channel === 'jazzcash') {
    const src =
      channel === 'easypaisa' ? '/assets/logos/easypaisa.png' : '/assets/logos/jazzcash.png';
    const alt = channel === 'easypaisa' ? 'EasyPaisa' : 'JazzCash';
    const padding = size === 'xs' ? 'p-[1px]' : 'p-[2px]';
    return (
      <span
        className={`${box} ${padding} bg-white border border-[#E2E8F0] inline-flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <img src={src} alt={alt} className="w-full h-full object-contain rounded-[4px]" />
      </span>
    );
  }

  return (
    <span
      className={`${box} border border-[#E2E8F0] inline-flex items-center justify-center shrink-0 overflow-hidden`}
      aria-hidden="true"
    >
      {channel === 'cash' && <CashLogoSvg />}
      {channel === 'bank' && <BankLogoSvg />}
    </span>
  );
};
