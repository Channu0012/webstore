'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Bookmark,
  Code2,
  Compass,
  FolderKanban,
  Grid2X2,
  Layers,
  LogOut,
  Menu,
  Palette,
  PlayCircle,
  Plus,
  Settings,
  Sparkles,
  WifiOff,
  Zap,
} from 'lucide-react';
import { ShelfmarkLogo } from '@/components/brand/shelfmark-logo';
import { AddLinkController } from '@/components/links/add-link-dialog';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/toast';
import { getFirebaseClient } from '@/lib/firebase/client';
import { CATEGORIES, type CategoryId } from '@/types/shelfmark';
import { cn } from '@/lib/utils';

const CATEGORY_ICONS: Record<CategoryId, React.ComponentType<{ className?: string }>> = {
  devtools: Code2,
  design: Palette,
  ai: Sparkles,
  docs: BookOpen,
  productivity: Zap,
  media: PlayCircle,
  other: Compass,
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function SearchParamsSync({ onSync }: { onSync: (category: string | null) => void }) {
  const searchParams = useSearchParams();
  const category = searchParams.get('category');

  useEffect(() => {
    onSync(category);
  }, [category, onSync]);

  return null;
}

interface SidebarNavProps {
  pathname: string;
  activeCategory: string | null;
  onNavigate?: () => void;
}

function SidebarNav({ pathname, activeCategory, onNavigate }: SidebarNavProps) {
  const primaryItems = [
    { href: '/', label: 'Discover', icon: Compass, match: pathname === '/' },
    {
      href: '/explore',
      label: 'Explore All',
      icon: Grid2X2,
      match: pathname === '/explore' && !activeCategory,
    },
    {
      href: '/shelves',
      label: 'Starter Shelves',
      icon: Layers,
      match: pathname.startsWith('/shelves') || pathname.startsWith('/c/'),
    },
    {
      href: '/library',
      label: 'My Library',
      icon: Bookmark,
      match: pathname.startsWith('/library'),
    },
    {
      href: '/collections',
      label: 'Collections',
      icon: FolderKanban,
      match: pathname.startsWith('/collections'),
    },
  ];

  return (
    <nav aria-label="Primary navigation" className="flex flex-col gap-6 px-3 py-4">
      <ul className="flex flex-col gap-1">
        {primaryItems.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                prefetch={false}
                onClick={onNavigate}
                aria-current={item.match ? 'page' : undefined}
                className={cn(
                  'flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-[14px] font-medium transition-colors duration-180',
                  item.match
                    ? 'bg-accent-soft text-accent-soft-text'
                    : 'text-secondary-text hover:bg-subtle hover:text-primary-text',
                )}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div>
        <p className="px-3 pb-2 text-[12px] font-semibold tracking-[0.04em] text-muted-text uppercase">
          Categories
        </p>
        <ul className="flex flex-col gap-1">
          {CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const isActive = pathname === '/explore' && activeCategory === cat.id;
            return (
              <li key={cat.id}>
                <Link
                  href={`/explore?category=${cat.id}`}
                  prefetch={false}
                  onClick={onNavigate}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-h-9.5 items-center gap-3 rounded-md px-3 py-1.5 text-[14px] font-medium transition-colors duration-180',
                    isActive
                      ? 'bg-accent-soft text-accent-soft-text'
                      : 'text-secondary-text hover:bg-subtle hover:text-primary-text',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{cat.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { user, userProfile, loading: authLoading, isOffline, signOutUser } = useAuth();
  const { pushToast } = useToast();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const signingOutRef = useRef(false);

  const isAuthRoute = pathname === '/login' || pathname === '/signin';

  const handleParamsSync = useCallback((category: string | null) => {
    setActiveCategory(category);
  }, []);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  useEffect(() => {
    if (user || isAuthRoute) {
      signingOutRef.current = false;
    }
  }, [user, isAuthRoute]);

  // Redirect unauthenticated visitors to dedicated `/login` page (never show login inline on `/`)
  useEffect(() => {
    if (authLoading || user || isAuthRoute || signingOutRef.current) return;
    const qs = typeof window !== 'undefined' ? window.location.search : '';
    const current = `${pathname}${qs}`;
    const target = pathname === '/' ? '/login' : `/login?next=${encodeURIComponent(current)}`;
    router.replace(target);
  }, [authLoading, user, isAuthRoute, pathname, router]);

  useEffect(() => {
    if (!user) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) {
        return;
      }
      if (e.key === '/') {
        const searchInput = document.querySelector<HTMLInputElement>(
          '#main-content input[type="search"]',
        );
        if (searchInput) {
          e.preventDefault();
          searchInput.focus();
        } else if (pathname === '/') {
          e.preventDefault();
          router.push('/explore');
        }
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('shelfmark:open-add-url'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, pathname, router]);

  // Listen for custom open-add-url trigger; when signed out we redirect safely.
  useEffect(() => {
    const onOpenAdd = () => {
      const { auth } = getFirebaseClient();
      void auth.authStateReady().then(() => {
        if (!auth.currentUser) {
          router.push('/login?next=/library');
        }
      });
    };
    window.addEventListener('shelfmark:open-add-url', onOpenAdd);
    return () => window.removeEventListener('shelfmark:open-add-url', onOpenAdd);
  }, [router]);

  const handleAddClick = () => {
    const { auth } = getFirebaseClient();
    void auth.authStateReady().then(() => {
      if (!auth.currentUser) {
        router.push('/login?next=/library');
        return;
      }
      window.dispatchEvent(new CustomEvent('shelfmark:open-add-url'));
    });
  };

  const handleSignOut = async () => {
    try {
      signingOutRef.current = true;
      await signOutUser();
      pushToast({ title: 'Signed out', variant: 'default' });
      router.replace('/login');
    } catch {
      signingOutRef.current = false;
      pushToast({
        title: 'Could not sign out',
        description: 'Please try again.',
        variant: 'error',
      });
    }
  };

  if (isAuthRoute) {
    return (
      <>
        {isOffline ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-b border-hairline bg-status-warning-bg px-4 py-2 text-[13px] font-medium text-status-warning-fg"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You are offline. Reconnect to sign in to Shelfmark.</span>
          </div>
        ) : null}
        {children}
      </>
    );
  }

  if (authLoading || !user) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading Shelfmark"
        className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas px-4 text-primary-text"
      >
        <ShelfmarkLogo size={32} />
        <div className="h-1.5 w-36 overflow-hidden rounded-full bg-subtle">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-accent" />
        </div>
      </div>
    );
  }

  const displayName = userProfile?.displayName || user?.displayName || 'Shelfmark Member';
  const initials = (displayName || user?.email || user?.phoneNumber || 'S')
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-canvas text-primary-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-[14px] focus:font-medium focus:text-on-accent"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-hairline bg-surface">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="pressable inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-secondary-text hover:bg-subtle hover:text-primary-text sm:h-11 sm:w-11 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <Link
              href="/"
              className="inline-flex min-h-10 shrink-0 items-center rounded-md px-0.5 sm:min-h-11 sm:px-1"
              aria-label="Shelfmark Home"
            >
              <ShelfmarkLogo size={26} />
            </Link>
          </div>

          {/* Right Utility Actions */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <Button
              variant="primary"
              size="sm"
              onClick={handleAddClick}
              aria-label="Add link"
              title="Add link (N)"
              className="h-10 w-10 rounded-full p-0 shadow-2xs sm:w-auto sm:gap-1.5 sm:px-4 sm:text-[13.5px] sm:font-medium"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Add link</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="pressable inline-flex h-10 w-10 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full border border-hairline bg-subtle/75 text-[13px] font-medium text-primary-text hover:border-control-border hover:bg-subtle sm:w-auto sm:pr-3.5 sm:pl-1.5"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-[13px] font-semibold text-accent-soft-text">
                    {user.photoURL && !avatarFailed ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Account avatar'}
                        width={28}
                        height={28}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{initials}</span>
                    )}
                  </span>
                  <span className="hidden max-w-28 truncate sm:inline">{displayName}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <div className="px-3 py-2">
                  <p className="truncate text-[14px] font-semibold text-primary-text">
                    {displayName}
                  </p>
                  {user.email || user.phoneNumber ? (
                    <p className="truncate text-[12px] text-secondary-text">
                      {user.email || user.phoneNumber}
                    </p>
                  ) : null}
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings">
                    <Settings className="h-4 w-4 text-secondary-text" aria-hidden="true" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleSignOut} className="text-status-danger-fg">
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Offline Banner */}
        {isOffline ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-t border-hairline bg-status-warning-bg px-4 py-2 text-[13px] font-medium text-status-warning-fg"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              You are offline. Cached library items remain readable; new metadata fetches wait for
              connection.
            </span>
          </div>
        ) : null}
      </header>

      <div className="mx-auto flex max-w-[1600px]">
        {/* Desktop Persistent Left Rail */}
        <aside
          aria-label="Catalog navigation"
          className="hidden w-60 shrink-0 border-r border-hairline bg-surface lg:block"
        >
          <div className="sticky top-16 max-h-[calc(100dvh-64px)] overflow-y-auto">
            <SidebarNav pathname={pathname} activeCategory={activeCategory} />
          </div>
        </aside>

        {/* Main Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 overflow-x-clip px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      <Suspense fallback={null}>
        <SearchParamsSync onSync={handleParamsSync} />
      </Suspense>

      {/* Mobile Navigation Drawer */}
      <Dialog open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DialogContent variant="drawer-left" className="p-0">
          <div className="flex h-16 items-center border-b border-hairline px-4">
            <DialogTitle className="sr-only">Navigation Menu</DialogTitle>
            <ShelfmarkLogo />
          </div>
          <div className="overflow-y-auto">
            <SidebarNav
              pathname={pathname}
              activeCategory={activeCategory}
              onNavigate={() => setMobileNavOpen(false)}
            />
          </div>
        </DialogContent>
      </Dialog>

      <AddLinkController />
    </div>
  );
}
