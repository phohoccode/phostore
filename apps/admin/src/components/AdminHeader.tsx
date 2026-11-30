'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Menu,
  Search,
  Bell,
  ShieldCheck,
  ChevronRight,
  X,
  LogOut,
  Loader2,
  Download,
  Smartphone,
  RefreshCw,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { usePwa } from '@/lib/pwa-context';
import { ThemeToggle } from '@/components/ThemeToggle';

interface AdminHeaderProps {
  title: string;
  subtitle?: string;
  onOpenSidebar: () => void;
  attentionCount?: number;
  isLoading?: boolean;
}

export function AdminHeader({
  title,
  onOpenSidebar,
  attentionCount = 0,
  isLoading = false,
}: AdminHeaderProps) {
  const { user, logout } = useAdminAuth();
  const notifications = useNotifications();
  const router = useRouter();
  const {
    platform,
    isStandalone,
    isInstalled,
    canPromptInstall,
    updateAvailable,
    promptInstall,
    applyUpdate,
  } = usePwa();
  const [searchQuery, setSearchQuery] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const logoutLock = useRef(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click or escape
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowUserMenu(false);
        setShowMobileSearch(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleLogout = async () => {
    if (logoutLock.current) return;
    logoutLock.current = true;
    setIsLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
      notifications.success('logout');
      setShowUserMenu(false);
    } catch (error) {
      setLogoutError('Chưa thể đăng xuất. Vui lòng thử lại.');
      notifications.error(error, 'logout');
    } finally {
      logoutLock.current = false;
      setIsLoggingOut(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/admin/orders?search=${encodeURIComponent(searchQuery.trim())}`);
      setSearchQuery('');
      setShowMobileSearch(false);
    }
  };

  return (
    <header className="h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-6 sticky top-0 z-30 flex items-center justify-between gap-3">
      {/* Left: Mobile menu toggle & Breadcrumbs */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Mở danh mục điều hướng"
          className="control-icon -ml-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden focus:outline-hidden transition-colors justify-center"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav aria-label="Breadcrumb" className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <span className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">PhoStore</span>
            <ChevronRight className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
            <span className="text-slate-900 dark:text-slate-100 font-semibold truncate max-w-[160px] sm:max-w-xs">
              {title}
            </span>
          </div>
        </nav>
      </div>

      {/* Center: Quick Search on Desktop */}
      <div className="flex-1 max-w-sm hidden md:block relative">
        <form onSubmit={handleSearchSubmit} className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Tìm đơn hàng"
            placeholder="Tìm mã đơn, khách hàng..."
            className="form-field w-full pl-9 pr-[calc(var(--control-height)+0.25rem)] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa tìm kiếm"
              className="control-inset absolute inset-y-0 right-0 text-slate-400 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-200 justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {/* Right Actions: Mobile search toggle, Theme Toggle, Notifications, User Profile */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Mobile Search Button */}
        <button
          type="button"
          onClick={() => setShowMobileSearch(!showMobileSearch)}
          aria-label={showMobileSearch ? 'Đóng tìm kiếm' : 'Tìm kiếm đơn'}
          className="control-icon text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 md:hidden focus:outline-hidden transition-colors justify-center"
        >
          {showMobileSearch ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
        </button>

        {/* Theme Toggle (Light / Dark / System) */}
        <ThemeToggle />

        {/* Notifications Dropdown */}
        <div className="relative" ref={notifRef}>
          {/* <button
            type="button"
            onClick={() => setShowNotifications(!showNotifications)}
            aria-label={`Thông báo cần xử lý (${attentionCount})`}
            aria-expanded={showNotifications}
            className="p-2 rounded-none text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 relative focus:outline-hidden transition-colors"
          >
            <Bell className="w-5 h-5" />
            {attentionCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-none bg-amber-500 ring-2 ring-white dark:ring-slate-900" />
            )}
          </button> */}

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none p-3 z-50 animate-in fade-in-50 zoom-in-95">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Thông báo cần chú ý ({attentionCount})
                </span>
              </div>
              <div className="py-2 text-xs text-slate-500 dark:text-slate-400">
                {attentionCount === 0 ? (
                  <p className="text-center py-4 text-slate-400 dark:text-slate-500">
                    Không có đơn hàng nào cần xử lý ngay.
                  </p>
                ) : (
                  <p className="text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-none font-medium border border-amber-200/60 dark:border-amber-800/60 leading-relaxed">
                    Có {attentionCount} đơn hàng hoặc giao dịch cần xử lý trong hệ thống.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Menu */}
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => setShowUserMenu(!showUserMenu)}
            aria-expanded={showUserMenu}
            aria-label="Menu tài khoản quản trị"
            className="control justify-center gap-2 border border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors py-0 max-sm:w-[var(--control-height)] sm:pl-2 sm:pr-2.5"
          >
            <div className="w-7 h-7 rounded-none bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 flex items-center justify-center font-bold text-xs">
              {user?.role === 'OWNER' ? 'OW' : 'AD'}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[120px]">
                {user?.name || user?.email || 'Quản trị viên'}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                {user?.role === 'OWNER' ? 'Chủ cửa hàng' : 'Quản trị viên'}
              </p>
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none p-2 z-50 animate-in fade-in-50 zoom-in-95">
              <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{user?.name || 'Quản trị viên'}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
                <div className="mt-1.5 inline-flex items-center gap-1 h-5 text-xs text-brand-700 dark:text-brand-300 font-medium leading-none bg-brand-50 dark:bg-brand-950/60 px-2 rounded-none w-fit border border-brand-200/60 dark:border-brand-800/60 whitespace-nowrap shrink-0">
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  <span>{user?.role === 'OWNER' ? 'Quyền Chủ cửa hàng' : 'Quyền Quản trị viên'}</span>
                </div>
              </div>

              <div className="pt-2 space-y-0.5">
                {updateAvailable && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      void applyUpdate();
                    }}
                    className="control w-full flex items-center gap-2 px-3 text-xs font-semibold text-brand-700 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4 shrink-0" />
                    <span>Cập nhật phiên bản mới</span>
                  </button>
                )}

                {!isStandalone && !isInstalled && canPromptInstall && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      void promptInstall();
                    }}
                    className="control w-full flex items-center gap-2 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Download className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                    <span>Cài ứng dụng</span>
                  </button>
                )}

                {!isStandalone && !isInstalled && !canPromptInstall && platform === 'ios' && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      router.push('/admin/settings#pwa-install');
                    }}
                    className="control w-full flex items-center gap-2 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Smartphone className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                    <span>Thêm vào Màn hình chính</span>
                  </button>
                )}

                {logoutError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 px-3 py-1.5">
                    {logoutError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="control w-full flex items-center gap-2 px-3 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                >
                  {isLoggingOut ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile search bar overlay */}
      {showMobileSearch && (
        <div className="absolute top-16 left-0 right-0 p-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 md:hidden z-20 animate-in slide-in-from-top-2">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã đơn, khách hàng..."
              className="form-field w-full pl-9 pr-[calc(var(--control-height)+0.25rem)] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="control-inset absolute inset-y-0 right-0 text-slate-400 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-200 justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>
        </div>
      )}
    </header>
  );
}
