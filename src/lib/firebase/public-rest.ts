interface FirestoreRestValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

interface FirestoreRestDocument {
  name: string;
  fields?: Record<string, FirestoreRestValue>;
}

function decodeRestValue(val: FirestoreRestValue | undefined): unknown {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('arrayValue' in val) {
    return (val.arrayValue?.values ?? []).map((item) => decodeRestValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields ?? {})) {
      out[k] = decodeRestValue(v);
    }
    return out;
  }
  return null;
}

function decodeRestDocument(doc: FirestoreRestDocument): {
  id: string;
  data: Record<string, unknown>;
} {
  const parts = doc.name.split('/');
  const id = parts[parts.length - 1] ?? '';
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    data[k] = decodeRestValue(v);
  }
  return { id, data };
}

function encodeRestValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  return { stringValue: String(value) };
}

function getRestBaseConfig() {
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '';
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '';
  if (!projectId || !apiKey || projectId.startsWith('demo-') || apiKey.startsWith('demo-')) {
    return null;
  }
  return { projectId, apiKey };
}

export interface RestWhereFilter {
  field: string;
  op: 'EQUAL' | 'ARRAY_CONTAINS';
  value: unknown;
}

export async function restRunPublicQuery(options: {
  collectionId: string;
  where?: RestWhereFilter[];
  orderBy?: { field: string; direction: 'ASCENDING' | 'DESCENDING' };
  limit?: number;
}): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const cfg = getRestBaseConfig();
  if (!cfg) {
    throw new Error('Firebase Web config is missing in environment variables.');
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents:runQuery?key=${encodeURIComponent(cfg.apiKey)}`;

  const filters = (options.where ?? []).map((w) => ({
    fieldFilter: {
      field: { fieldPath: w.field },
      op: w.op,
      value: encodeRestValue(w.value),
    },
  }));

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: options.collectionId }],
    limit: options.limit ?? 50,
  };

  if (filters.length === 1) {
    structuredQuery.where = filters[0];
  } else if (filters.length > 1) {
    structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters,
      },
    };
  }

  if (options.orderBy) {
    structuredQuery.orderBy = [
      {
        field: { fieldPath: options.orderBy.field },
        direction: options.orderBy.direction,
      },
    ];
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(`Firestore REST query failed (${res.status}): ${errText}`);
    if (res.status === 403) {
      err.name = 'PermissionDeniedError';
    } else if (res.status === 400 && errText.includes('FAILED_PRECONDITION')) {
      err.name = 'MissingIndexError';
    }
    throw err;
  }

  const rows = (await res.json()) as Array<{ document?: FirestoreRestDocument }>;
  return rows.filter((r) => Boolean(r.document)).map((r) => decodeRestDocument(r.document!));
}

export async function restGetPublicDoc(
  collectionId: string,
  docId: string,
): Promise<{ id: string; data: Record<string, unknown> } | null> {
  const cfg = getRestBaseConfig();
  if (!cfg) return null;

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/${encodeURIComponent(collectionId)}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetch(endpoint, { cache: 'no-store' });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) return null;
  const doc = (await res.json()) as FirestoreRestDocument;
  return decodeRestDocument(doc);
}
