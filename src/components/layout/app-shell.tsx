'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Bookmark,
  Check,
  Code2,
  Compass,
  FolderKanban,
  Grid2X2,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Palette,
  PlayCircle,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { ShelfmarkLogo } from '@/components/brand/shelfmark-logo';
import { useAuth } from '@/components/providers/auth-provider';
import { useTheme } from '@/components/providers/theme-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/toast';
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
                onClick={onNavigate}
                aria-current={item.match ? 'page' : undefined}
                className={cn(
                  'flex min-h-[40px] items-center gap-3 rounded-[var(--radius-md)] px-3 py-2 text-[14px] font-medium transition-colors duration-[var(--duration-ui)]',
                  item.match
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text-on-soft)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                )}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div>
        <p className="px-3 pb-2 text-[12px] font-semibold tracking-[0.04em] text-[var(--text-muted)] uppercase">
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
                  onClick={onNavigate}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-h-[38px] items-center gap-3 rounded-[var(--radius-md)] px-3 py-1.5 text-[14px] font-medium transition-colors duration-[var(--duration-ui)]',
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text-on-soft)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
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
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading, isOffline, signOutUser } = useAuth();
  const { preference, resolvedTheme, setPreference } = useTheme();
  const { pushToast } = useToast();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(searchParams.get('q') ?? '');

  const desktopSearchRef = useRef<HTMLInputElement>(null);
  const mobileSearchRef = useRef<HTMLInputElement>(null);
  const activeCategory = searchParams.get('category');

  useEffect(() => {
    setSearchValue(searchParams.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        const isMobile = window.innerWidth < 640;
        if (isMobile) {
          mobileSearchRef.current?.focus();
        } else {
          desktopSearchRef.current?.focus();
        }
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('shelfmark:open-add-url'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Listen for custom open-add-url trigger; Slice 3 mounts the global Add URL dialog,
  // and before Slice 3 is active or when signed out we guide users cleanly.
  useEffect(() => {
    const onOpenAdd = () => {
      if (!user && !authLoading) {
        router.push('/signin?next=/library');
      }
    };
    window.addEventListener('shelfmark:open-add-url', onOpenAdd);
    return () => window.removeEventListener('shelfmark:open-add-url', onOpenAdd);
  }, [user, authLoading, router]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchValue.trim();
    const targetBase = pathname === '/library' ? '/library' : '/explore';
    const params = new URLSearchParams();
    if (trimmed) params.set('q', trimmed);
    if (targetBase === '/explore' && activeCategory) params.set('category', activeCategory);
    const queryStr = params.toString();
    router.push(queryStr ? `${targetBase}?${queryStr}` : targetBase);
  };

  const handleClearSearch = () => {
    setSearchValue('');
    if (pathname === '/explore' || pathname === '/library') {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('q');
      const next = params.toString();
      router.push(next ? `${pathname}?${next}` : pathname);
    }
  };

  const handleAddClick = () => {
    if (!user && !authLoading) {
      router.push('/signin?next=/library');
      return;
    }
    window.dispatchEvent(new CustomEvent('shelfmark:open-add-url'));
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      pushToast({ title: 'Signed out', variant: 'default' });
      if (pathname === '/library' || pathname === '/collections' || pathname === '/settings') {
        router.push('/');
      }
    } catch {
      pushToast({
        title: 'Could not sign out',
        description: 'Please try again.',
        variant: 'error',
      });
    }
  };

  const cycleTheme = () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    setPreference(next);
  };

  const initials = (user?.displayName || user?.email || 'S').slice(0, 1).toUpperCase();

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-md)] focus:bg-[var(--accent-primary)] focus:px-4 focus:py-2 focus:text-[14px] focus:font-medium focus:text-[var(--on-accent)]"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="pressable inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] sm:h-11 sm:w-11 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[40px] shrink-0 items-center rounded-[var(--radius-md)] px-0.5 sm:min-h-[44px] sm:px-1"
              aria-label="Shelfmark Home"
            >
              <ShelfmarkLogo size={26} />
            </Link>
          </div>

          {/* Desktop & Tablet Pill Search */}
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label="Search links and collections"
            className="hidden max-w-[540px] flex-1 sm:block"
          >
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-4 h-4 w-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                ref={desktopSearchRef}
                type="search"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder="Search links, domains..."
                aria-label="Search links, domains, or collections"
                className="h-11 w-full rounded-[var(--radius-pill)] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] pr-11 pl-11 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-control)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
              />
              {searchValue ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute right-3 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <kbd
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]"
                >
                  /
                </kbd>
              )}
            </div>
          </form>

          {/* Right Utility Actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={handleAddClick}
              aria-label="Add URL"
              className="h-10 w-10 rounded-[var(--radius-pill)] p-0 sm:w-auto sm:px-3.5"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Add link</span>
              <kbd
                aria-hidden="true"
                className="ml-0.5 hidden rounded bg-black/15 px-1.5 py-0.5 text-[11px] font-medium md:inline"
              >
                N
              </kbd>
            </Button>

            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
              className="pressable inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] sm:h-11 sm:w-11"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>

            {authLoading ? (
              <div
                aria-label="Loading account"
                className="h-10 w-10 animate-pulse rounded-full bg-[var(--bg-subtle)]"
              />
            ) : user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Account menu"
                    className="pressable inline-flex h-10 w-10 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--border-hairline)] bg-[var(--accent-soft)] text-[14px] font-semibold text-[var(--accent-text-on-soft)]"
                  >
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Account avatar'}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{initials}</span>
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <div className="px-3 py-2">
                    <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                      {user.displayName || 'Shelfmark Member'}
                    </p>
                    {user.email ? (
                      <p className="truncate text-[12px] text-[var(--text-secondary)]">
                        {user.email}
                      </p>
                    ) : null}
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/library">
                      <Bookmark
                        className="h-4 w-4 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      My Library
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/collections">
                      <FolderKanban
                        className="h-4 w-4 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      Collections
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/settings">
                      <Settings
                        className="h-4 w-4 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      Settings
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Theme</DropdownMenuLabel>
                  {(['system', 'light', 'dark'] as const).map((mode) => (
                    <DropdownMenuItem key={mode} onSelect={() => setPreference(mode)}>
                      {mode === 'system' ? (
                        <Monitor
                          className="h-4 w-4 text-[var(--text-secondary)]"
                          aria-hidden="true"
                        />
                      ) : mode === 'light' ? (
                        <Sun className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                      ) : (
                        <Moon className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                      )}
                      <span className="flex-1 capitalize">{mode}</span>
                      {preference === mode ? (
                        <Check
                          className="h-4 w-4 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                      ) : null}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={handleSignOut}
                    className="text-[var(--status-danger-fg)]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link
                href="/signin"
                className="pressable inline-flex h-10 items-center rounded-[var(--radius-pill)] border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium whitespace-nowrap text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] sm:px-4 sm:text-[14px]"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Pill Search Row (< 640px) */}
        <div className="px-4 pb-3 sm:hidden">
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            aria-label="Search links and collections mobile"
          >
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                ref={mobileSearchRef}
                type="search"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder="Search links or collections..."
                aria-label="Search links or collections"
                className="h-11 w-full rounded-[var(--radius-pill)] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] pr-10 pl-10 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
              />
              {searchValue ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute right-2.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </form>
        </div>

        {/* Offline Banner */}
        {isOffline ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-t border-[var(--border-hairline)] bg-[var(--status-warning-bg)] px-4 py-2 text-[13px] font-medium text-[var(--status-warning-fg)]"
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
          className="hidden w-[240px] shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:block"
        >
          <div className="sticky top-16 max-h-[calc(100dvh-64px)] overflow-y-auto">
            <SidebarNav pathname={pathname} activeCategory={activeCategory} />
          </div>
        </aside>

        {/* Main Content */}
        <main id="main-content" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1280px]">{children}</div>
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      <Dialog open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DialogContent variant="drawer-left" className="p-0">
          <div className="flex h-16 items-center border-b border-[var(--border-hairline)] px-4">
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
    </div>
  );
}
