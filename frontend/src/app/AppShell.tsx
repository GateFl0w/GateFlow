import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  FileCheck2,
  LayoutDashboard,
  Menu,
  MoreHorizontal,
  Radar as RadarIcon,
  Settings2,
  Snowflake,
  Truck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { Language, SiteId, UserRole } from '../data/types';
import { AddLoadModal } from '../features/receiving/AddLoadModal';
import { SettingsDrawer } from '../features/settings/SettingsDrawer';
import { useAppStore } from '../store/useAppStore';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { ToastContainer } from '../components/ui/Toast';

interface NavItem {
  to: string;
  key: string;
  labelKey: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { to: '/', key: 'home', labelKey: 'nav.home', Icon: LayoutDashboard },
  { to: '/radar', key: 'radar', labelKey: 'nav.radar', Icon: RadarIcon },
  { to: '/allocator', key: 'allocator', labelKey: 'nav.allocator', Icon: Boxes },
  { to: '/receiving', key: 'receiving', labelKey: 'nav.receiving', Icon: Truck },
  { to: '/rooms', key: 'rooms', labelKey: 'nav.rooms', Icon: Snowflake },
  { to: '/passports', key: 'passports', labelKey: 'nav.passports', Icon: FileCheck2 },
  { to: '/benchmark', key: 'benchmark', labelKey: 'nav.benchmark', Icon: BarChart3 },
];

const ROLE_VISIBLE_KEYS: Record<UserRole, string[]> = {
  receiving_manager: ['home', 'receiving', 'rooms', 'passports', 'benchmark'],
  storage_manager: ['home', 'radar', 'allocator', 'rooms', 'passports', 'benchmark'],
  gate_operator: ['receiving'],
};

const ROLE_DEFAULT_ROUTE: Record<UserRole, string> = {
  receiving_manager: '/receiving',
  storage_manager: '/radar',
  gate_operator: '/receiving',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  const site = useAppStore((s) => s.site);
  const role = useAppStore((s) => s.role);
  const language = useAppStore((s) => s.language);
  const notifications = useAppStore((s) => s.notifications);
  const setSite = useAppStore((s) => s.setSite);
  const setRole = useAppStore((s) => s.setRole);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setSettingsDrawerOpen = useAppStore((s) => s.setSettingsDrawerOpen);

  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', language);
    void i18n.changeLanguage(language);
  }, [language, i18n]);

  const visibleItems = ALL_NAV_ITEMS.filter((item) =>
    ROLE_VISIBLE_KEYS[role].includes(item.key)
  );

  const pageTitle = (() => {
    if (location.pathname === '/') return t('pages.home');
    if (location.pathname.startsWith('/radar')) return t('pages.radar');
    if (location.pathname.startsWith('/allocator')) return t('pages.allocator');
    if (location.pathname.startsWith('/receiving')) return t('pages.receiving');
    if (location.pathname.startsWith('/rooms')) return t('pages.rooms');
    if (location.pathname.match(/^\/passports\/.+/)) return t('pages.passportDetail');
    if (location.pathname.startsWith('/passports')) return t('pages.passports');
    if (location.pathname.startsWith('/benchmark')) return t('pages.benchmark');
    return t('pages.notFound');
  })();

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    navigate(ROLE_DEFAULT_ROUTE[nextRole]);
  };

  // Mobile bottom tabs: max 5 items (Home, Receiving, Rooms, Passports, More)
  const mobilePrimaryKeys = ['home', 'receiving', 'rooms', 'passports'];
  const mobilePrimaryItems = visibleItems.filter((i) => mobilePrimaryKeys.includes(i.key));
  const mobileOverflowItems = visibleItems.filter((i) => !mobilePrimaryKeys.includes(i.key));

  return (
    <div className="min-h-screen flex bg-paper text-ink">
      {/* Desktop & Tablet Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="no-print hidden md:flex flex-col shrink-0 w-[72px] lg:w-[210px] bg-ink text-paper p-3 justify-between sticky top-0 h-screen"
      >
        <div className="flex flex-col gap-6">
          {/* Logo mark + wordmark */}
          <NavLink
            to="/"
            className="flex items-center gap-2.5 px-2.5 py-2 rounded-btn text-paper no-underline"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="3" y="4" width="3" height="16" rx="1.5" fill="currentColor" />
              <rect x="18" y="4" width="3" height="16" rx="1.5" fill="currentColor" />
              <path
                d="M6 14C9.5 14 9.5 9.5 12 9.5C14.5 9.5 14.5 14 18 14"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <span className="hidden lg:inline text-[22px] font-bold leading-none tracking-tight">
              {t('brand')}
            </span>
          </NavLink>

          <nav className="flex flex-col gap-1.5">
            {visibleItems.map(({ to, labelKey, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                title={t(labelKey)}
                aria-label={t(labelKey)}
                className={({ isActive }) =>
                  `h-[44px] px-3 rounded-btn flex items-center gap-3 text-[14px] transition-colors no-underline ${
                    isActive
                      ? 'bg-paper text-ink font-semibold'
                      : 'text-paper/85 hover:text-paper hover:bg-[rgba(234,224,213,0.12)] font-normal'
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline truncate">{t(labelKey)}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <button
          type="button"
          title={t('nav.settings')}
          aria-label={t('nav.settings')}
          onClick={() => setSettingsDrawerOpen(true)}
          className="h-[44px] px-3 rounded-btn flex items-center gap-3 text-[14px] text-paper/85 hover:text-paper hover:bg-[rgba(234,224,213,0.12)] transition-colors cursor-pointer"
        >
          <Settings2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="hidden lg:inline">{t('nav.settings')}</span>
        </button>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {/* Top bar (64 px) */}
        <header className="no-print h-16 bg-paper border-b border-surface-2 px-4 lg:px-8 flex items-center justify-between gap-3 sticky top-0 z-30">
          <h1 className="text-[20px] md:text-page-title text-ink m-0 truncate">{pageTitle}</h1>

          <div className="flex items-center gap-2 lg:gap-3 shrink-0">
            {/* Permanent synthetic badge */}
            <span className="inline-flex items-center rounded-chip bg-ink text-paper px-3 py-1.5 text-[13px] font-medium leading-none whitespace-nowrap">
              <span className="hidden md:inline">{t('syntheticBadge')}</span>
              <span className="md:hidden">{t('syntheticBadgeShort')}</span>
            </span>

            {/* Desktop selectors */}
            <div className="hidden lg:flex items-center gap-2">
              <Select
                label={t('common.site')}
                hideLabel
                value={site}
                onChange={(e) => setSite(e.target.value as SiteId)}
                options={[
                  { value: 'demo_cannery', label: t('sites.demo_cannery') },
                  { value: 'oran_r1', label: t('sites.oran_r1') },
                  { value: 'batna_r1', label: t('sites.batna_r1') },
                ]}
              />
              <Select
                label={t('common.role')}
                hideLabel
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                options={[
                  { value: 'receiving_manager', label: t('roles.receiving_manager') },
                  { value: 'gate_operator', label: t('roles.gate_operator') },
                  { value: 'storage_manager', label: t('roles.storage_manager') },
                ]}
              />
              <Select
                label={t('common.language')}
                hideLabel
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                options={[
                  { value: 'en', label: 'EN' },
                  { value: 'fr', label: 'FR' },
                  { value: 'ar', label: 'AR' },
                ]}
              />
            </div>

            {/* Notifications popover button */}
            <div className="relative">
              <button
                type="button"
                aria-label={t('common.notifications')}
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((v) => !v)}
                className="relative w-11 h-11 rounded-btn inline-flex items-center justify-center hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <Bell className="w-5 h-5 text-ink" aria-hidden="true" />
                {notifications.length > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 end-2 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-paper"
                  />
                ) : null}
              </button>

              {notifOpen ? (
                <div
                  role="region"
                  aria-label={t('common.notifications')}
                  className="absolute end-0 mt-2 w-[300px] bg-surface border border-surface-2 rounded-card p-3 z-40"
                  style={{ boxShadow: '0 12px 32px rgba(34, 51, 59, 0.25)' }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-card-title text-ink">{t('common.notifications')}</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[13px] font-semibold text-muted hover:text-ink min-h-[32px] px-2"
                    >
                      {t('common.close')}
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-secondary m-0">{t('common.noNotifications')}</p>
                  ) : (
                    <ul className="list-none m-0 p-0 flex flex-col gap-2">
                      {notifications.slice(0, 5).map((n) => (
                        <li
                          key={n.id}
                          className="p-2 rounded-btn bg-paper/60 text-[13px] leading-[18px] text-ink"
                        >
                          <div>{n.message}</div>
                          <div className="text-[12px] text-muted mt-0.5 tabular-nums" dir="ltr">
                            {n.timestamp}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            {/* Tablet / Mobile Menu button for Site, Role, Language */}
            <button
              type="button"
              aria-label={t('common.menu')}
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-11 h-11 rounded-btn inline-flex items-center justify-center hover:bg-surface-2 transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5 text-ink" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Tab Bar (< 768 px) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-ink text-paper border-t border-surface-2/20 flex items-center justify-around px-1 h-16"
      >
        {mobilePrimaryItems.map(({ to, labelKey, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 min-w-[56px] min-h-[44px] px-2 py-1 rounded-btn text-[11px] no-underline ${
                isActive ? 'bg-paper text-ink font-semibold' : 'text-paper/85'
              }`
            }
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
            <span className="truncate max-w-[68px]">{t(labelKey)}</span>
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 min-w-[56px] min-h-[44px] px-2 py-1 rounded-btn text-[11px] text-paper/85"
        >
          <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
          <span>{t('nav.more')}</span>
        </button>
      </nav>

      {/* Mobile/Tablet Site, Role, Language Modal */}
      <Modal
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={t('common.menu')}
      >
        <div className="flex flex-col gap-3">
          <Select
            label={t('common.site')}
            value={site}
            onChange={(e) => setSite(e.target.value as SiteId)}
            options={[
              { value: 'demo_cannery', label: t('sites.demo_cannery') },
              { value: 'oran_r1', label: t('sites.oran_r1') },
              { value: 'batna_r1', label: t('sites.batna_r1') },
            ]}
          />
          <Select
            label={t('common.role')}
            value={role}
            onChange={(e) => {
              handleRoleChange(e.target.value as UserRole);
              setMobileMenuOpen(false);
            }}
            options={[
              { value: 'receiving_manager', label: t('roles.receiving_manager') },
              { value: 'gate_operator', label: t('roles.gate_operator') },
              { value: 'storage_manager', label: t('roles.storage_manager') },
            ]}
          />
          <Select
            label={t('common.language')}
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
            options={[
              { value: 'en', label: 'EN — English' },
              { value: 'fr', label: 'FR — Français' },
              { value: 'ar', label: 'AR — العربية' },
            ]}
          />
        </div>
      </Modal>

      {/* Mobile "More" Sheet Modal */}
      <Modal
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title={t('nav.more')}
      >
        <div className="flex flex-col gap-2">
          {mobileOverflowItems.map(({ to, labelKey, Icon }) => (
            <button
              key={to}
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                navigate(to);
              }}
              className="min-h-[44px] px-3 rounded-btn flex items-center gap-3 text-start text-ink hover:bg-surface-2 font-medium"
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span>{t(labelKey)}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              setSettingsDrawerOpen(true);
            }}
            className="min-h-[44px] px-3 rounded-btn flex items-center gap-3 text-start text-ink hover:bg-surface-2 font-medium border-t border-surface-2 pt-2"
          >
            <Settings2 className="w-5 h-5" aria-hidden="true" />
            <span>{t('nav.settings')}</span>
          </button>
        </div>
      </Modal>

      {/* Global Settings Drawer, Add Load Modal, and Toast Container */}
      <SettingsDrawer />
      <AddLoadModal />
      <ToastContainer />
    </div>
  );
};
