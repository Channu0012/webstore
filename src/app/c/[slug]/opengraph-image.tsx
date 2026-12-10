import { ImageResponse } from 'next/og';
import { getPublicCollectionBySlug } from '@/lib/data/public-catalog';

export const runtime = 'nodejs';
export const alt = 'Shelfmark Public Collection';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await getPublicCollectionBySlug(slug);

  const title = result?.collection.title || 'Shelfmark Collection';
  const description =
    result?.collection.description || 'Curated web links and cached site icons on Shelfmark.';
  const meta = result
    ? `Curated by ${result.collection.ownerDisplayName} · ${result.links.length} links`
    : 'Shelfmark';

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
          fontSize: '26px',
          fontWeight: 700,
          color: '#0E6B63',
        }}
      >
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            backgroundColor: '#0E6B63',
          }}
        />
        <span>Shelfmark</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div
          style={{
            fontSize: '56px',
            fontWeight: 700,
            color: '#111827',
            lineHeight: 1.15,
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: '26px',
            color: '#5B6472',
            lineHeight: 1.4,
            maxWidth: '960px',
          }}
        >
          {description.slice(0, 140)}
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
        <span>{meta}</span>
        <span>shelfmark.app</span>
      </div>
    </div>,
    size,
  );
}
