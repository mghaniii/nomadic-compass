import { ImageResponse } from 'next/og';

// Replaces the default Next.js favicon with the official brand mark — Nomadic Compass L2
// (Deep Teal #16282D rounded tile + crisp white open compass micro glyph)
// Next.js renders this at build time and auto-injects <link rel="icon"> into <head>.

export const runtime = 'edge';
export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#16282D',
        borderRadius: 6,
      }}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ffffff"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          id="open-ring"
          d="M11.216 3.034 A9 9 0 1 0 20.966 12.784"
          strokeWidth="2.5"
        />
        <path
          id="direction-needle"
          d="M8 16 L10 9 L20 4 L15 14 Z"
          strokeWidth="0"
          fill="#ffffff"
        />
      </svg>
    </div>,
    { ...size }
  );
}
