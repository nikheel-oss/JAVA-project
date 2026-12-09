import React, { useState, useRef, useEffect } from 'react';
import {
  Bell,
  CalendarClock,
  ChevronDown,
  Home,
  LogOut,
  Moon,
  Search,
  Shield,
  Sun,
  Ticket,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type AppPage = 'home' | 'search' | 'schedules' | 'pnr' | 'bookings' | 'admin';

interface NavbarProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
  onOpenAuth: (initialTab?: 'login' | 'register' | 'admin-claim') => void;
}

export const BrandLogoMark: React.FC<{ size?: number; inverted?: boolean }> = ({
  size = 30,
  inverted = false,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 36 36"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect
      width="36"
      height="36"
      rx="9"
      fill={inverted ? '#FFFFFF' : '#FF551A'}
    />
    <path
      d="M11 26V10H19.5C22.5 10 24.5 11.8 24.5 14.5C24.5 16.9 22.9 18.4 20.5 18.8L25.5 26H21.2L16.8 19.2H14.5V26H11ZM14.5 16.2H19.1C20.5 16.2 21.3 15.5 21.3 14.4C21.3 13.3 20.5 12.6 19.1 12.6H14.5V16.2Z"
      fill={inverted ? '#FF551A' : '#FFFFFF'}
    />
    <path
      d="M17.8 20.5L23.5 26M16.2 22.8H21.2M18 24.8H22.8"
      stroke={inverted ? '#FF551A' : '#FFFFFF'}
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </svg>
);

export const Navbar: React.FC<NavbarProps> = ({ currentPage, onNavigate, onOpenAuth }) => {
  const { user, notifications, darkMode, toggleDarkMode, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const navItems: { id: AppPage; label: string }[] = [
    { id: 'home', label: 'Book Tickets' },
    { id: 'schedules', label: 'Find My Train' },
    { id: 'pnr', label: 'PNR Status' },
    { id: 'bookings', label: 'My Bookings' },
    { id: 'admin', label: 'Admin' },
  ];

  const handleNavClick = (page: AppPage) => {
    setMenuOpen(false);
    onNavigate(page);
  };

  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-neutral-200/80 bg-[#F6F6F7]/95 backdrop-blur-md dark:border-neutral-800/80 dark:bg-[#0D0E10]/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Mark */}
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF551A] rounded-lg"
          >
            <BrandLogoMark size={30} />
            <span className="font-display text-lg font-bold tracking-tight text-neutral-950 dark:text-white whitespace-nowrap shrink-0">
              RailVista
            </span>
          </button>

          {/* Zone 2: Single-line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const active =
                currentPage === item.id || (item.id === 'home' && currentPage === 'search');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF551A] rounded ${
                    active
                      ? 'text-[#FF551A]'
                      : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[19px] h-0.5 bg-[#FF551A]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0" ref={dropdownRef}>
            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#16171A] dark:text-white dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
                >
                  <User className="h-4 w-4 text-[#FF551A]" />
                  <span className="max-w-[125px] truncate">{user.fullName}</span>
                  <ChevronDown className="h-4 w-4 text-neutral-400" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-neutral-200 bg-white p-2 shadow-xl dark:border-neutral-800 dark:bg-[#16171A]">
                    <div className="border-b border-neutral-100 px-3 py-2.5 dark:border-neutral-800">
                      <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                        {user.fullName}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {user.email}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-[#FF551A]">
                        {user.role === 'admin' ? 'Administrator Account' : 'Passenger Account'}
                      </p>
                    </div>

                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => handleNavClick('bookings')}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      >
                        <span className="flex items-center gap-2">
                          <Bell className="h-4 w-4 text-neutral-400" />
                          Bookings & Alerts
                        </span>
                        {unreadCount > 0 && (
                          <span className="font-mono text-xs font-semibold text-[#FF551A]">
                            {unreadCount} new
                          </span>
                        )}
                      </button>

                      {user.role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('admin')}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                        >
                          <Shield className="h-4 w-4 text-neutral-400" />
                          Admin Console
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={toggleDarkMode}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      >
                        <span className="flex items-center gap-2">
                          {darkMode ? (
                            <Sun className="h-4 w-4 text-[#FF551A]" />
                          ) : (
                            <Moon className="h-4 w-4 text-neutral-400" />
                          )}
                          {darkMode ? 'Light Appearance' : 'Dark Appearance'}
                        </span>
                      </button>
                    </div>

                    <div className="border-t border-neutral-100 pt-1 dark:border-neutral-800">
                      <button
                        type="button"
                        onClick={async () => {
                          setMenuOpen(false);
                          await logout();
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="rounded-full bg-[#FF551A] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D] whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Dock inspired by Dribbble RailMate Mobile Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="no-print fixed bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-neutral-200/80 bg-neutral-900/90 p-1.5 shadow-xl backdrop-blur-md md:hidden dark:border-neutral-700/80 dark:bg-[#1B1C20]/95"
      >
        {(
          [
            ['home', Home, 'Home'],
            ['search', Search, 'Search'],
            ['schedules', CalendarClock, 'Trains'],
            ['pnr', Ticket, 'PNR'],
            ['bookings', User, 'Trips'],
          ] as const
        ).map(([id, Icon, label]) => {
          const active = currentPage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavClick(id === 'search' ? 'home' : id)}
              aria-label={label}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                active
                  ? 'bg-[#FF551A] text-white'
                  : 'text-neutral-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </nav>
    </>
  );
};
