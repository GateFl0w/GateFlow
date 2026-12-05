import React from 'react';

/**
 * GateFlow brand mark — a stylised "G" with an upward arrow, in the
 * teal → green brand gradient. Vector re-creation of the supplied logo
 * artwork; stays crisp at every size.
 */
export const BrandLogo: React.FC<{ className?: string; title?: string }> = ({
  className = 'w-6 h-6',
  title,
}) => {
  const gradientId = React.useId();
  const ringId = `${gradientId}-ring`;
  const swooshId = `${gradientId}-swoosh`;

  return (
    <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title ? <title>{title}</title> : null}
      <defs>
        <linearGradient id={ringId} x1="20" y1="88" x2="80" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2C6E8E" />
          <stop offset="0.5" stopColor="#3D969C" />
          <stop offset="1" stopColor="#62C7A9" />
        </linearGradient>
        <linearGradient id={swooshId} x1="24" y1="82" x2="88" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4FA98B" />
          <stop offset="0.55" stopColor="#7CCB97" />
          <stop offset="1" stopColor="#9FE3AC" />
        </linearGradient>
      </defs>
      {/* G ring + crossbar as one continuous stroke (aperture upper-right) */}
      <path
        d="M 64.2 30.4 A 30 30 0 1 0 76.6 60.2 L 47 55.5"
        stroke={`url(#${ringId})`}
        strokeWidth={13}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Upward arrow swoosh */}
      <path
        d="M 26 79 C 32 63 44 52 59 45.5 C 68 41.5 76 34.5 81 25.5 L 83 20"
        stroke={`url(#${swooshId})`}
        strokeWidth={11}
        strokeLinecap="round"
        fill="none"
      />
      <path d="M 94 6 L 76 14 L 87 27 Z" fill={`url(#${swooshId})`} />
    </svg>
  );
};
