import React, { useEffect, useRef, useState } from 'react';
import {
  BrandMark,
  CloseIcon,
  EvaluateIcon,
  MenuIcon,
  PairsIcon,
  QueueIcon,
  RecordsIcon,
  RefreshIcon,
} from './Icons.jsx';

const PRIMARY_NAV_ITEMS = [
  { id: 'review', label: 'Evaluate', icon: EvaluateIcon, primary: true },
  { id: 'pairs', label: 'Paired Cases', icon: PairsIcon },
  { id: 'records', label: 'Reference Records', icon: RecordsIcon },
];

const HISTORY_NAV_ITEMS = [
  { id: 'cases', label: 'Cases', icon: QueueIcon },
];

const VIEW_META = {
  review: {
    title: 'Evaluate Request',
    subtitle: 'Submit a customer statement for deterministic, evidence-backed review.',
  },
  cases: {
    title: 'Cases',
    subtitle: 'Search, filter, and inspect historical customer evaluations.',
  },
  pairs: {
    title: 'Paired Cases',
    subtitle: 'Compare similar narratives against differing verified evidence.',
  },
  records: {
    title: 'Reference Records',
    subtitle: 'Official policies, transaction ledgers, and approval registers.',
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

  const meta = VIEW_META[activeView] || VIEW_META.review;
  const isHealthy = health?.status === 'ok';
  const navExpanded = isMobileViewport() ? mobileNavOpen : desktopNavOpen;

  function renderNavButton(item) {
    const Icon = item.icon;
    const active = activeView === item.id;
    const badgeCount =
      item.id === 'cases'
        ? counts.cases
        : item.id === 'pairs'
        ? counts.pairs
        : item.id === 'records'
        ? counts.policies
        : null;

    return (
      <button
        key={item.id}
        type="button"
        className={`nav-item ${item.primary ? 'nav-item--primary' : ''} ${
          active ? 'is-active' : ''
        }`}
        aria-current={active ? 'page' : undefined}
        onClick={() => handleSelect(item.id)}
      >
        <Icon className="nav-item__icon" />
        <span className="nav-item__label">{item.label}</span>
        {typeof badgeCount === 'number' && (
          <span className="nav-item__count">{badgeCount}</span>
        )}
      </button>
    );
  }

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {/* Mobile Backdrop */}
      {mobileNavOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={closeNav}
        />
      )}

      {/* Persistent Sidebar (Desktop collapsible) / Modal Drawer (<= 960px) */}
      <aside
        id="primary-sidebar"
        className={`sidebar ${mobileNavOpen ? 'is-open' : ''} ${
          !desktopNavOpen ? 'is-desktop-collapsed' : ''
        }`}
        aria-label="Primary navigation"
      >
        <div className="sidebar__brand">
          <div className="brand-lockup">
            <BrandMark size={32} />
            <div>
              <span className="brand-lockup__name">TrustDesk</span>
              <span className="brand-lockup__tag">Decision Review</span>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn sidebar__close"
            aria-label="Close navigation menu"
            onClick={closeNav}
          >
            <CloseIcon />
          </button>
        </div>

        <nav className="sidebar__nav">
          <span className="sidebar__section-label">Workspace</span>
          {PRIMARY_NAV_ITEMS.map(renderNavButton)}

          <div className="sidebar__divider" aria-hidden="true" />
          <span className="sidebar__section-label sidebar__section-label--history">
            History
          </span>
          {HISTORY_NAV_ITEMS.map(renderNavButton)}
        </nav>

        <div className="sidebar__footer">
          <div className="system-card" aria-live="polite">
            <div className="system-card__head">
              <span className={`status-dot ${health ? (isHealthy ? 'is-ok' : 'is-err') : 'is-idle'}`} />
              <span className="system-card__title">
                {health ? (isHealthy ? 'System Operational' : 'Service Degraded') : 'Connecting…'}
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
              <div>
                <dt>Extractor</dt>
                <dd>{health?.llm_provider || '—'}</dd>
              </div>
            </dl>
          </div>
          <p className="sidebar__footnote">
            Deterministic engine · Claims always unverified until corroborated.
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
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
              <MenuIcon />
            </button>
            <div>
              <h1 className="page-title">{meta.title}</h1>
              <p className="page-subtitle">{meta.subtitle}</p>
            </div>
          </div>

          <div className="shell-topbar__right">
            {headerActions}
            {onRefresh && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="Refresh workspace data"
              >
                <RefreshIcon className={isRefreshing ? 'spin' : ''} width={15} height={15} />
                <span className="btn-label-desktop">Refresh</span>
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
