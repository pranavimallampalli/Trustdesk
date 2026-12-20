import React, { useEffect, useRef, useState } from 'react';
import {
  BrandMark,
  CloseIcon,
  MenuIcon,
  OverviewIcon,
  QueueIcon,
  RecordsIcon,
  RefreshIcon,
} from './Icons.jsx';

const NAV_ITEMS = [
  { id: 'workspace', label: 'Workspace', icon: OverviewIcon },
  { id: 'investigations', label: 'Investigations', icon: QueueIcon },
  { id: 'library', label: 'Evidence Library', icon: RecordsIcon },
];

const VIEW_META = {
  workspace: {
    title: 'Workspace',
    subtitle: 'Active case register, unresolved requests, and investigation desk.',
  },
  investigations: {
    title: 'Investigations',
    subtitle: 'Search, filter, and review evaluated and pending cases.',
  },
  investigation: {
    title: 'Investigation Dossier',
    subtitle: 'Evidence reconciliation, policy verification, and counterfactual exploration.',
  },
  library: {
    title: 'Evidence Library',
    subtitle: 'Authoritative policies, transaction ledger, and manager approval register.',
  },
};

export default function AppShell({
  activeView,
  onNavigate,
  health,
  counts = {},
  onRefresh,
  isRefreshing = false,
  headerActions = null,
  headerTitle = null,
  headerSubtitle = null,
  children,
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopNavOpen, setDesktopNavOpen] = useState(true);
  const menuBtnRef = useRef(null);
  const closeBtnRef = useRef(null);

  const isMobileViewport = () =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 960px)').matches;

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        menuBtnRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileNavOpen]);

  function toggleNav() {
    if (isMobileViewport()) {
      setMobileNavOpen((open) => {
        const next = !open;
        if (!next) {
          requestAnimationFrame(() => menuBtnRef.current?.focus());
        }
        return next;
      });
    } else {
      setDesktopNavOpen((open) => !open);
    }
  }

  function closeNav() {
    if (isMobileViewport()) {
      setMobileNavOpen(false);
      requestAnimationFrame(() => menuBtnRef.current?.focus());
    } else {
      setDesktopNavOpen(false);
      requestAnimationFrame(() => menuBtnRef.current?.focus());
    }
  }

  function handleSelect(viewId) {
    onNavigate(viewId);
    setMobileNavOpen(false);
  }

  const baseMeta = VIEW_META[activeView] || VIEW_META.workspace;
  const title = headerTitle || baseMeta.title;
  const subtitle = headerSubtitle || baseMeta.subtitle;
  const isHealthy = health?.status === 'ok';
  const navExpanded = isMobileViewport() ? mobileNavOpen : desktopNavOpen;
  const activeNavId = activeView === 'investigation' ? 'investigations' : activeView;

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {mobileNavOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={closeNav}
        />
      )}

      <aside
        id="primary-sidebar"
        className={`sidebar ${mobileNavOpen ? 'is-open' : ''} ${
          !desktopNavOpen ? 'is-desktop-collapsed' : ''
        }`}
        aria-label="Primary navigation"
      >
        <div className="sidebar__brand">
          <div className="brand-lockup">
            <BrandMark size={30} />
            <div>
              <span className="brand-lockup__name">TrustDesk</span>
              <span className="brand-lockup__tag">Investigation Desk</span>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn icon-btn--subtle sidebar__close"
            aria-label="Close navigation menu"
            onClick={closeNav}
          >
            <CloseIcon width={16} height={16} />
          </button>
        </div>

        <nav className="sidebar__nav">
          <span className="sidebar__section-label">Navigation</span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNavId === item.id;
            const badgeCount =
              item.id === 'investigations'
                ? counts.cases
                : item.id === 'library'
                ? counts.records
                : null;

            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${active ? 'is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelect(item.id)}
              >
                <Icon className="nav-item__icon" width={17} height={17} />
                <span className="nav-item__label">{item.label}</span>
                {typeof badgeCount === 'number' && (
                  <span className="nav-item__count">{badgeCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar__footer">
          <div className="system-card" aria-live="polite">
            <div className="system-card__head">
              <span
                className={`status-dot ${
                  health ? (isHealthy ? 'is-ok' : 'is-err') : 'is-idle'
                }`}
              />
              <span className="system-card__title">
                {health ? (isHealthy ? 'Engine Ready' : 'Service Degraded') : 'Connecting…'}
              </span>
            </div>
            <dl className="system-card__meta">
              <div>
                <dt>Storage</dt>
                <dd>{health?.db || '—'}</dd>
              </div>
              <div>
                <dt>Policies</dt>
                <dd>{health?.policies_loaded ?? '—'}</dd>
              </div>
            </dl>
          </div>
          <p className="sidebar__footnote">
            Deterministic policy engine. Customer claims remain unverified until corroborated.
          </p>
        </div>
      </aside>

      <div className="shell__body" inert={mobileNavOpen ? '' : undefined}>
        <header className="shell-topbar">
          <div className="shell-topbar__left">
            <button
              ref={menuBtnRef}
              type="button"
              className={`icon-btn shell-topbar__menu ${mobileNavOpen ? 'is-open' : ''}`}
              aria-label={navExpanded ? 'Collapse navigation menu' : 'Open navigation menu'}
              aria-expanded={navExpanded}
              aria-controls="primary-sidebar"
              onClick={toggleNav}
            >
              <MenuIcon width={17} height={17} />
            </button>
            <div className="shell-topbar__headings">
              <h1 className="page-title">{title}</h1>
              <p className="page-subtitle">{subtitle}</p>
            </div>
          </div>

          <div className="shell-topbar__right">
            {headerActions}
            {onRefresh && (
              <button
                type="button"
                className="btn btn--secondary btn--icon-text"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-busy={isRefreshing}
                aria-label="Refresh records and investigations"
                title="Refresh data"
              >
                <RefreshIcon className={isRefreshing ? 'spin' : ''} width={15} height={15} />
                <span className="btn-label-desktop">
                  {isRefreshing ? 'Refreshing…' : 'Refresh'}
                </span>
              </button>
            )}
          </div>
        </header>

        <main id="main-content" className="shell-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
