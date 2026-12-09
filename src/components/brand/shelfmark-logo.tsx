import React from 'react';

interface ShelfmarkLogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
}

export function ShelfmarkLogo({
  size = 28,
  className = '',
  showWordmark = true,
}: ShelfmarkLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="28" height="28" rx="8" fill="var(--accent-primary)" />
        <path
          d="M10 8.5C10 7.94772 10.4477 7.5 11 7.5H21C21.5523 7.5 22 7.94772 22 8.5V23.5L16 19.5L10 23.5V8.5Z"
          fill="var(--on-accent)"
        />
        <rect x="12.5" y="10.5" width="7" height="2" rx="1" fill="var(--accent-primary)" />
      </svg>
      {showWordmark ? (
        <span className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-[18px]">
          Shelfmark
        </span>
      ) : null}
    </span>
  );
}
