import { ImageResponse } from 'next/og';
import { CURATED_COLLECTIONS, CURATED_LINKS } from '@/lib/catalog';

export const runtime = 'nodejs';
export const alt = 'Shelfmark — Curated Link Library & Collections';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  const toolCount = CURATED_LINKS.length.toLocaleString();
  const shelfCount = CURATED_COLLECTIONS.length;

  return new ImageResponse(
    <div
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#F7F8FA',
        padding: '64px',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          fontSize: '28px',
          fontWeight: 700,
          color: '#0E6B63',
        }}
      >
        <div
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '10px',
            backgroundColor: '#0E6B63',
          }}
        />
        <span>Shelfmark</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div
          style={{
            display: 'flex',
            fontSize: '58px',
            fontWeight: 700,
            color: '#111827',
            lineHeight: 1.15,
            maxWidth: '980px',
          }}
        >
          Curated Web Store &amp; Personal Link Library
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: '28px',
            color: '#475569',
            lineHeight: 1.4,
            maxWidth: '920px',
          }}
        >
          {`Browse ${toolCount}+ verified AI, developer, and design tools across ${shelfCount} starter shelves or paste any URL with automatic logo extraction.`}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '2px solid #E2E6EC',
          paddingTop: '24px',
          fontSize: '22px',
          fontWeight: 600,
          color: '#0B544E',
        }}
      >
        <span>{`${toolCount}+ curated web apps · Automatic site logos`}</span>
        <span>shelfmark.app</span>
      </div>
    </div>,
    size,
  );
}
