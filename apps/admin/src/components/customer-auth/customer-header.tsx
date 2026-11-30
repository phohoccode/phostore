'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  House,
  Store,
  ShoppingCart,
  ClipboardList,
  LayoutDashboard,
  Wallet,
  Settings,
  LogOut,
  ChevronDown,
  User,
  Menu,
  X,
  ArrowRight,
  Bell,
} from 'lucide-react';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { useCart } from '@/lib/cart-context';
import { useCustomerAnnouncements } from '@/lib/customer-announcements-context';
import { AnnouncementBar } from '@/components/announcements/announcement-bar';
import { NotificationCenterPopover } from '@/components/announcements/notification-center-popover';
import { cn } from '@/lib/utils';
import { useScrollLock } from '@/lib/scroll-lock';

export function CustomerHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { session, isLoading, logout } = useCustomerAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { totalQuantity, isLoaded } = useCart();
  const { unreadCenterCount } = useCustomerAnnouncements();

  const headerRef = useRef<HTMLElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Close menus on route change
  useEffect(() => {
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  useScrollLock(mobileMenuOpen, { viewportOnly: true });

  useEffect(() => {
    const header = headerRef.current;
    if (!mobileMenuOpen || !header) return;

    const updateHeight = () => {
      header.style.setProperty('--mobile-menu-top', `${header.getBoundingClientRect().bottom}px`);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);

    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => {
      if (desktop.matches) setMobileMenuOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    closeOnDesktop();

    return () => {
      observer.disconnect();
      desktop.removeEventListener('change', closeOnDesktop);
    };
  }, [mobileMenuOpen]);

  // Handle click outside and Escape key for dropdowns & mobile drawer
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        userMenuOpen &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          mobileTriggerRef.current?.focus({ preventScroll: true });
        }
        if (userMenuOpen) {
          setUserMenuOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen, mobileMenuOpen]);

  const handleLogout = async () => {
    try {
      await logout();
      setUserMenuOpen(false);
      router.push('/login');
      router.refresh();
    } catch {
      router.push('/login');
    }
  };

  // 4 Primary Navigation Tabs for the header bar
  const primaryNavItems = [
    {
      href: '/',
      label: 'Trang chủ',
      icon: House,
      isActive: pathname === '/',
      badge: null,
    },
    {
      href: '/products',
      label: 'Sản phẩm',
      icon: Store,
      isActive: pathname.startsWith('/products'),
      badge: null,
    },
    {
      href: '/cart',
      label: 'Giỏ hàng',
      icon: ShoppingCart,
      isActive: pathname.startsWith('/cart'),
      badge: isLoaded && totalQuantity > 0 ? (totalQuantity > 99 ? '99+' : totalQuantity) : null,
    },
    {
      href: '/account/orders',
      label: 'Đơn hàng',
      icon: ClipboardList,
      isActive: pathname.startsWith('/account/orders'),
      badge: null,
    },
  ];

  // Whether user is currently on an account secondary page (excluding orders which is a primary tab)
  const isAccountActive =
    pathname.startsWith('/account') && !pathname.startsWith('/account/orders');

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur-md"
    >
      <AnnouncementBar />
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Brand Logo & Name */}
        <Link href="/" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap transition hover:opacity-90">
          <Image
            src="/icons/icon-192x192.png"
            alt="PhoStore Logo"
            width={36}
            height={36}
            priority
            className="h-9 w-9 rounded-none object-contain"
          />
          <div>
            <span className="font-extrabold tracking-tight text-slate-900 text-base">PhoStore</span>
          </div>
        </Link>

        {/* Desktop Navigation (4 Primary Tabs + Account Area) */}
        <nav className="hidden items-center gap-1.5 lg:flex" aria-label="Điều hướng chính">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'control relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-medium transition border',
                  item.isActive
                    ? 'bg-brand-50 text-brand-800 font-semibold border-brand-200/80'
                    : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50',
                )}
                aria-current={item.isActive ? 'page' : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
                {item.badge !== null && (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-none bg-brand-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}

          {/* Notification Center Popover */}
          <div className="ml-1">
            <NotificationCenterPopover />
          </div>

          {/* Account Trigger & Dropdown Menu */}
          {!isLoading && session?.authenticated ? (
            <div className="relative ml-1">
              <button
                ref={triggerRef}
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                className={cn(
                  'control inline-flex items-center gap-2 px-2.5 text-xs font-medium transition border',
                  userMenuOpen || isAccountActive
                    ? 'bg-brand-50 text-brand-800 border-brand-200/80 font-semibold'
                    : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50',
                )}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                aria-label="Menu tài khoản"
              >
                <div className="flex h-5 w-5 items-center justify-center rounded-none bg-brand-100 text-brand-700 font-bold text-[10px] shrink-0">
                  {session.email ? (
                    session.email.charAt(0).toUpperCase()
                  ) : (
                    <User className="h-3 w-3" />
                  )}
                </div>
                <span className="max-w-[130px] sm:max-w-[150px] truncate">
                  {session.email || `ID: ${session.customerId?.slice(0, 8)}`}
                </span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-slate-400 transition-transform duration-200 shrink-0',
                    userMenuOpen && 'rotate-180',
                  )}
                  strokeWidth={1.75}
                />
              </button>

              {/* Account Popover / Dropdown */}
              {userMenuOpen && (
                <div
                  ref={dropdownRef}
                  role="menu"
                  aria-label="Tài khoản cá nhân"
                  className="absolute right-0 top-full mt-2 w-64 origin-top-right rounded-none border border-slate-200/90 bg-white p-1.5 z-50 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
                >
                  {/* Account Header Info */}
                  <div className="px-3 py-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-none bg-brand-50 border border-brand-200/70 text-brand-700 font-bold text-sm shrink-0">
                        {session.email ? (
                          session.email.charAt(0).toUpperCase()
                        ) : (
                          <User className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-xs font-semibold text-slate-900 truncate"
                          title={session.email || undefined}
                        >
                          {session.email || 'Khách hàng'}
                        </p>
                        <span className="inline-block text-[10px] text-slate-400 font-medium truncate">
                          {session.customerId
                            ? `ID: ${session.customerId.slice(0, 8)}`
                            : 'Tài khoản PhoStore'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Secondary Account Navigation Links */}
                  <div className="py-1 space-y-0.5">
                    {/* Tổng quan tài khoản */}
                    <Link
                      href="/account"
                      onClick={() => setUserMenuOpen(false)}
                      role="menuitem"
                      className={cn(
                        'control flex items-center gap-2.5 px-3 text-xs font-medium transition-colors',
                        pathname === '/account'
                          ? 'bg-brand-50 text-brand-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900',
                      )}
                    >
                      <LayoutDashboard
                        className="h-4 w-4 text-slate-500 shrink-0"
                        strokeWidth={1.75}
                      />
                      <div className="flex-1 truncate">
                        <span>Tổng quan tài khoản</span>
                      </div>
                    </Link>

                    {/* Ví PhoStore */}
                    <Link
                      href="/account/wallet"
                      onClick={() => setUserMenuOpen(false)}
                      role="menuitem"
                      className={cn(
                        'control flex items-center gap-2.5 px-3 text-xs font-medium transition-colors',
                        pathname.startsWith('/account/wallet')
                          ? 'bg-brand-50 text-brand-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900',
                      )}
                    >
                      <Wallet className="h-4 w-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                      <div className="flex-1 truncate">
                        <span>Ví & Số dư</span>
                      </div>
                    </Link>

                    {/* Cài đặt tài khoản */}
                    <Link
                      href="/account/settings"
                      onClick={() => setUserMenuOpen(false)}
                      role="menuitem"
                      className={cn(
                        'control flex items-center gap-2.5 px-3 text-xs font-medium transition-colors',
                        pathname.startsWith('/account/settings')
                          ? 'bg-brand-50 text-brand-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900',
                      )}
                    >
                      <Settings className="h-4 w-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                      <div className="flex-1 truncate">
                        <span>Cài đặt tài khoản</span>
                      </div>
                    </Link>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-slate-100 my-1" />

                  {/* Logout Button */}
                  <button
                    type="button"
                    onClick={handleLogout}
                    role="menuitem"
                    className="control flex w-full items-center gap-2.5 px-3 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <LogOut className="h-4 w-4 text-red-500 shrink-0" strokeWidth={1.75} />
                    <span>Đăng xuất</span>
                  </button>
                </div>
              )}
            </div>
          ) : !isLoading ? (
            /* Unauthenticated State */
            <div className="flex shrink-0 items-center gap-2 ml-1">
              <Link
                href="/login"
                className={cn(
                  'control shrink-0 whitespace-nowrap px-3 text-xs font-medium transition border justify-center',
                  pathname === '/login'
                    ? 'bg-slate-100 text-slate-900 border-slate-200'
                    : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )}
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="control inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-brand-500 px-3.5 text-xs font-semibold text-white transition hover:bg-brand-600"
              >
                <span>Tạo tài khoản</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ) : (
            /* Loading Skeleton */
            <div className="control w-28 bg-slate-100 animate-pulse ml-1" />
          )}
        </nav>

        {/* Mobile Actions: Notifications + Cart Icon Button + Menu Hamburger */}
        <div className="flex items-center gap-1 lg:hidden">
          <Link
            href="/announcements"
            className="control-icon relative flex items-center justify-center text-slate-600 hover:text-slate-900 transition active:bg-slate-100"
            aria-label={`Thông báo ${unreadCenterCount > 0 ? `(${unreadCenterCount} chưa xem)` : ''}`}
          >
            <Bell className="h-5 w-5" strokeWidth={1.75} />
            {unreadCenterCount > 0 && (
              <span className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-none bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums">
                {unreadCenterCount > 9 ? '9+' : unreadCenterCount}
              </span>
            )}
          </Link>

          <Link
            href="/cart"
            className="control-icon relative flex items-center justify-center text-slate-600 hover:text-slate-900 transition active:bg-slate-100"
            aria-label={`Giỏ hàng ${totalQuantity > 0 ? `(${totalQuantity} sản phẩm)` : ''}`}
          >
            <ShoppingCart className="h-5 w-5" strokeWidth={1.75} />
            {isLoaded && totalQuantity > 0 && (
              <span className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-none bg-brand-600 px-1 text-[10px] font-bold text-white tabular-nums">
                {totalQuantity > 99 ? '99+' : totalQuantity}
              </span>
            )}
          </Link>

          <button
            ref={mobileTriggerRef}
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="control-icon relative flex items-center justify-center text-slate-600 hover:text-slate-900 active:bg-slate-100 transition-colors"
            aria-label={mobileMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-drawer"
          >
            <Menu
              className={cn(
                'h-5 w-5 transition-all duration-200 absolute',
                mobileMenuOpen ? 'rotate-90 opacity-0 scale-75' : 'rotate-0 opacity-100 scale-100',
              )}
              strokeWidth={1.75}
            />
            <X
              className={cn(
                'h-5 w-5 transition-all duration-200 absolute',
                mobileMenuOpen ? 'rotate-0 opacity-100 scale-100' : '-rotate-90 opacity-0 scale-75',
              )}
              strokeWidth={1.75}
            />
          </button>
        </div>
      </div>

      {/* Mobile Backdrop Overlay with smooth fade */}
      <div
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
        className={cn(
          'absolute top-full inset-x-0 h-[max(0px,calc(100dvh-var(--mobile-menu-top,4rem)))] bg-slate-900/25 backdrop-blur-xs z-30 lg:hidden transition-opacity duration-300 ease-out motion-reduce:transition-none',
          mobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
      />

      {/* Mobile Navigation Drawer with smooth CSS Grid height + slide + fade transition */}
      <div
        id="mobile-navigation-drawer"
        role="region"
        aria-label="Menu điều hướng di động"
        aria-hidden={!mobileMenuOpen}
        className={cn(
          'absolute top-full inset-x-0 z-40 border-b bg-white lg:hidden grid transition-[grid-template-rows,opacity,transform,border-color,visibility] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none',
          mobileMenuOpen
            ? 'visible grid-rows-[1fr] opacity-100 translate-y-0 border-slate-200 pointer-events-auto'
            : 'invisible grid-rows-[0fr] opacity-0 -translate-y-2 border-transparent pointer-events-none',
        )}
      >
        <div className="overflow-hidden">
          <div className="max-h-[max(0px,calc(100dvh-var(--mobile-menu-top,4rem)))] space-y-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {/* Primary Navigation Tabs */}
            {primaryNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'control flex items-center justify-between px-3 text-sm font-medium transition',
                    item.isActive
                      ? 'bg-brand-50 text-brand-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-brand-600 shrink-0" strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== null && (
                    <span className="inline-flex items-center justify-center h-5 min-w-5 rounded-none bg-brand-600 px-1.5 text-[10px] font-bold leading-none text-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}

            {/* Mobile Notification Center Link */}
            <Link
              href="/announcements"
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                'control flex items-center justify-between px-3 text-sm font-medium transition',
                pathname === '/announcements'
                  ? 'bg-brand-50 text-brand-800 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50',
              )}
            >
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-brand-600 shrink-0" strokeWidth={1.75} />
                <span>Thông báo</span>
              </div>
              {unreadCenterCount > 0 && (
                <span className="inline-flex items-center justify-center h-5 min-w-5 rounded-none bg-rose-500 px-1.5 text-[10px] font-bold leading-none text-white tabular-nums">
                  {unreadCenterCount > 9 ? '9+' : unreadCenterCount}
                </span>
              )}
            </Link>

            {/* Authenticated User Secondary Links & Actions */}
            {session?.authenticated ? (
              <>
                <div className="my-2 border-t border-slate-100 pt-2" />

                {/* Mobile User Profile Header */}
                <div className="flex items-center gap-2.5 rounded-none bg-slate-50 px-3 py-2 mb-1">
                  <div className="flex h-7 w-7 items-center justify-center rounded-none bg-brand-100 text-brand-700 font-bold text-xs shrink-0">
                    {session.email ? (
                      session.email.charAt(0).toUpperCase()
                    ) : (
                      <User className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {session.email || 'Khách hàng'}
                    </p>
                    <span className="text-[10px] text-slate-400 font-medium">
                      {session.customerId
                        ? `ID: ${session.customerId.slice(0, 8)}`
                        : 'Tài khoản PhoStore'}
                    </span>
                  </div>
                </div>

                <Link
                  href="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'control flex items-center gap-2.5 px-3 text-sm font-medium transition',
                    pathname === '/account'
                      ? 'bg-brand-50 text-brand-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <LayoutDashboard className="h-4 w-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                  <span>Tổng quan tài khoản</span>
                </Link>

                <Link
                  href="/account/wallet"
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'control flex items-center gap-2.5 px-3 text-sm font-medium transition',
                    pathname.startsWith('/account/wallet')
                      ? 'bg-brand-50 text-brand-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <Wallet className="h-4 w-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                  <span>Ví & Số dư</span>
                </Link>

                <Link
                  href="/account/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'control flex items-center gap-2.5 px-3 text-sm font-medium transition',
                    pathname.startsWith('/account/settings')
                      ? 'bg-brand-50 text-brand-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <Settings className="h-4 w-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                  <span>Cài đặt tài khoản</span>
                </Link>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="control flex items-center gap-2.5 px-3 text-left text-sm font-medium text-red-600 hover:bg-red-50 transition"
                >
                  <LogOut className="h-4 w-4 text-red-500 shrink-0" strokeWidth={1.75} />
                  <span>Đăng xuất</span>
                </button>
              </>
            ) : (
              /* Unauthenticated Mobile Actions */
              <div className="pt-2 border-t border-slate-100 flex flex-col space-y-2">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="control-large inline-flex items-center justify-center px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 text-center border border-slate-200"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="control-large inline-flex items-center justify-center bg-brand-500 px-3 text-center text-sm font-semibold text-white hover:bg-brand-600"
                >
                  Tạo tài khoản mới
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
