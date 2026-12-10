'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Link2, Loader2, Plus } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { LinkLogoTile } from '@/components/links/link-logo-tile';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { getFirebaseClient } from '@/lib/firebase/client';
import {
  captureUrlForUser,
  fetchOwnerCollectionsOnce,
  previewUrlMetadata,
  type PreviewLinkResult,
} from '@/lib/firebase/link-capture';
import { isValidHttpUrl, normalizeUrl } from '@/lib/url/normalize';
import { CATEGORIES, pickFallbackColor, type CategoryId } from '@/types/shelfmark';

export function AddLinkController() {
  const router = useRouter();
  const { user, isOffline } = useAuth();
  const { pushToast } = useToast();

  const [open, setOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [publishPublic, setPublishPublic] = useState(false);
  const [category, setCategory] = useState<CategoryId>('devtools');
  const [tagsInput, setTagsInput] = useState('');
  const [selectedCollectionId, setSelectedCollectionId] = useState('');
  const [collections, setCollections] = useState<Array<{ id: string; title: string }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewLinkResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const pastedPreviewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const onOpen = () => {
      const { auth } = getFirebaseClient();
      void auth.authStateReady().then(() => {
        const activeUser = user ?? auth.currentUser;
        if (!activeUser) return;
        setErrorMsg(null);
        setOpen(true);
        fetchOwnerCollectionsOnce(activeUser.uid)
          .then(setCollections)
          .catch(() => {});
      });
    };
    window.addEventListener('shelfmark:open-add-url', onOpen);
    return () => window.removeEventListener('shelfmark:open-add-url', onOpen);
  }, [user]);

  // Global paste-anywhere URL capture when focus is not inside a form field
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!user) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return;
      }

      const text = e.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (!text || !/^https?:\/\//i.test(text) || !isValidHttpUrl(text)) {
        return;
      }

      e.preventDefault();
      void (async () => {
        try {
          const result = await captureUrlForUser({
            uid: user.uid,
            rawUrl: text,
            isOffline,
          });
          if (result.duplicate) {
            pushToast({
              title: 'Already in your library',
              description: text,
              actionLabel: 'Open link',
              onAction: () => router.push(`/l/${result.linkId}`),
            });
          } else if (result.offlineQueued) {
            pushToast({
              title: 'Offline — queued for metadata fetch',
              description: 'Saved locally to your library.',
              actionLabel: 'View Library',
              onAction: () => router.push('/library'),
            });
          } else if (result.error) {
            pushToast({
              title: 'Saved link (metadata unavailable)',
              description: result.error,
              variant: 'error',
              actionLabel: 'View Library',
              onAction: () => router.push('/library'),
            });
          } else {
            pushToast({
              title: 'Link saved to your library',
              description: result.link?.title || result.link?.domain,
              variant: 'success',
              actionLabel: 'View Library',
              onAction: () => router.push('/library'),
            });
          }
        } catch (err: unknown) {
          pushToast({
            title: 'Could not save pasted URL',
            description: err instanceof Error ? err.message : 'Invalid URL.',
            variant: 'error',
          });
        }
      })();
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [user, isOffline, pushToast, router]);

  useEffect(() => {
    if (!open || !user) {
      setPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);
      setTitleInput('');
      setDescriptionInput('');
      setPublishPublic(false);
      pastedPreviewUrlRef.current = null;
      return;
    }

    const trimmed = urlInput.trim();
    if (!trimmed) {
      setPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }

    if (!isValidHttpUrl(trimmed)) {
      setPreview(null);
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }

    let normalized;
    try {
      normalized = normalizeUrl(trimmed);
    } catch {
      setPreview(null);
      setPreviewLoading(false);
      return;
    }

    if (isOffline) {
      setPreviewLoading(false);
      setPreviewError(null);
      setPreview({
        url: normalized.normalizedUrl,
        domain: normalized.domain,
        title: normalized.domain,
        description: '',
        iconUrl: null,
        ogImageUrl: null,
        fallbackColor: pickFallbackColor(normalized.domain),
        reusedFromCache: false,
        pageFetchError: 'Offline mode — metadata will fetch when back online.',
      });
      return;
    }

    const controller = new AbortController();
    const isImmediatePaste =
      pastedPreviewUrlRef.current !== null && pastedPreviewUrlRef.current === trimmed;
    pastedPreviewUrlRef.current = null;
    const delayMs = isImmediatePaste ? 0 : 280;

    setPreviewLoading(true);
    setPreviewError(null);

    const timer = window.setTimeout(() => {
      void previewUrlMetadata(trimmed, controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          setPreview(data);
          setPreviewError(null);
          setPreviewLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setPreview(null);
          setPreviewLoading(false);
          setPreviewError(err instanceof Error ? err.message : 'Unable to preview URL.');
        });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, urlInput, user, isOffline]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeUser = user ?? getFirebaseClient().auth.currentUser;
    if (!activeUser) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const result = await captureUrlForUser({
        uid: activeUser.uid,
        rawUrl: urlInput,
        category,
        visibility: publishPublic ? 'public' : 'private',
        tags,
        collectionIds: selectedCollectionId ? [selectedCollectionId] : [],
        isOffline,
        previewTitle: titleInput.trim() || preview?.title,
        previewDescription: descriptionInput.trim() || preview?.description,
        previewIconUrl: preview?.iconUrl,
      });

      setOpen(false);
      setUrlInput('');
      setTitleInput('');
      setDescriptionInput('');
      setPublishPublic(false);
      setTagsInput('');
      setSelectedCollectionId('');
      setPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);

      if (result.duplicate) {
        pushToast({
          title: 'Already in your library',
          description: 'Opening your existing saved bookmark.',
          actionLabel: 'Open link',
          onAction: () => router.push(`/l/${result.linkId}`),
        });
      } else if (result.offlineQueued) {
        pushToast({
          title: 'Offline — queued for metadata fetch',
          description: 'Added locally and will sync when back online.',
          actionLabel: 'Open Library',
          onAction: () => router.push('/library'),
        });
      } else if (result.error) {
        pushToast({
          title: 'Link saved with partial metadata',
          description: result.error,
          variant: 'error',
          actionLabel: 'Open Library',
          onAction: () => router.push('/library'),
        });
      } else {
        pushToast({
          title: 'Added to your library',
          description: result.link?.title || result.link?.domain,
          variant: 'success',
          actionLabel: 'Open Library',
          onAction: () => router.push('/library'),
        });
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Enter a valid http:// or https:// URL.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogTitle>Add a link to your library</DialogTitle>
        <DialogDescription>
          Shelfmark normalizes the URL, checks for duplicates, and safely fetches the page title,
          description, and site icon.
        </DialogDescription>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {errorMsg ? (
            <div
              role="alert"
              className="rounded-md border border-status-danger-fg bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-status-danger-fg"
            >
              {errorMsg}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="add-link-url"
              className="block text-[13px] font-medium text-primary-text"
            >
              URL
            </label>
            <div className="relative mt-1.5">
              <Link2
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-text"
                aria-hidden="true"
              />
              <input
                id="add-link-url"
                type="text"
                inputMode="url"
                required
                value={urlInput}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text/plain')?.trim() ?? '';
                  if (pasted) {
                    pastedPreviewUrlRef.current = pasted;
                  }
                }}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://nextjs.org/docs"
                className="h-11 w-full rounded-md border border-control-border bg-surface pr-3.5 pl-10 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
              />
            </div>

            {previewLoading || preview || previewError ? (
              <div
                data-testid="add-link-preview"
                className="mt-2.5 flex items-start gap-3 rounded-md border border-hairline bg-subtle p-3"
              >
                {preview ? (
                  <LinkLogoTile
                    iconUrl={preview.iconUrl}
                    domain={preview.domain}
                    title={preview.title}
                    fallbackColor={preview.fallbackColor}
                    size="md"
                  />
                ) : previewLoading && isValidHttpUrl(urlInput.trim()) ? (
                  <LinkLogoTile
                    iconUrl={null}
                    domain={normalizeUrl(urlInput.trim()).domain}
                    title={normalizeUrl(urlInput.trim()).domain}
                    fallbackColor={pickFallbackColor(normalizeUrl(urlInput.trim()).domain)}
                    size="md"
                    loading
                  />
                ) : null}

                <div className="min-w-0 flex-1">
                  {previewLoading && !preview ? (
                    <div className="flex items-center gap-2 text-[13px] font-medium text-secondary-text">
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-accent"
                        aria-hidden="true"
                      />
                      <span>Fetching site logo and preview...</span>
                    </div>
                  ) : preview ? (
                    <>
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[14px] font-semibold text-primary-text">
                          {preview.title || preview.domain}
                        </p>
                        {previewLoading ? (
                          <Loader2
                            className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-text"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-[12px] text-muted-text">
                        {preview.domain}
                        {preview.reusedFromCache ? ' · cached logo' : ''}
                      </p>
                      {preview.description ? (
                        <p className="mt-1 line-clamp-2 text-[12px] text-secondary-text">
                          {preview.description}
                        </p>
                      ) : null}
                    </>
                  ) : previewError ? (
                    <p className="text-[12px] text-status-danger-fg">{previewError}</p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-link-category"
                className="block text-[13px] font-medium text-primary-text"
              >
                Category
              </label>
              <select
                id="add-link-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] text-primary-text focus:border-accent focus:outline-none sm:text-[14px]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="add-link-collection"
                className="block text-[13px] font-medium text-primary-text"
              >
                Collection <span className="font-normal text-muted-text">(optional)</span>
              </label>
              <select
                id="add-link-collection"
                value={selectedCollectionId}
                onChange={(e) => setSelectedCollectionId(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3 text-[16px] text-primary-text focus:border-accent focus:outline-none sm:text-[14px]"
              >
                <option value="">None</option>
                {collections.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="add-link-tags"
              className="block text-[13px] font-medium text-primary-text"
            >
              Tags <span className="font-normal text-muted-text">(comma-separated)</span>
            </label>
            <input
              id="add-link-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="react, docs, reference"
              className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3.5 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-link-title"
                className="block text-[13px] font-medium text-primary-text"
              >
                Tool name <span className="font-normal text-muted-text">(optional)</span>
              </label>
              <input
                id="add-link-title"
                type="text"
                maxLength={200}
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder={preview?.title || 'Auto-detected from page'}
                className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3.5 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
              />
            </div>

            <div>
              <label
                htmlFor="add-link-desc"
                className="block text-[13px] font-medium text-primary-text"
              >
                Summary <span className="font-normal text-muted-text">(optional)</span>
              </label>
              <input
                id="add-link-desc"
                type="text"
                maxLength={600}
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                placeholder="Auto-detected short description"
                className="mt-1.5 h-10 w-full rounded-md border border-control-border bg-surface px-3.5 text-[16px] text-primary-text placeholder:text-muted-text focus:border-accent focus:outline-none sm:text-[14px]"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-hairline bg-subtle/60 px-3.5 py-2.5 text-[13px] text-primary-text">
            <input
              type="checkbox"
              checked={publishPublic}
              onChange={(e) => setPublishPublic(e.target.checked)}
              className="h-4 w-4 rounded border-control-border text-accent"
            />
            <span>Publish publicly to Web Store (Discover &amp; Explore)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Save link
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
