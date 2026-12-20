import React, { useEffect, useRef, useState } from 'react';
import {
  BrandMark,
  CloseIcon,
  MenuIcon,
  PlusIcon,
  RefreshIcon,
} from './Icons.jsx';

const NAV_ITEMS = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'investigations', label: 'Investigations' },
  { id: 'library', label: 'Evidence Library' },
];

export default function AppShell({
  activeView,
  onNavigate,
  onNewInvestigation,
  health,
  counts = {},
  onRefresh,
  isRefreshing = false,
  children,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef(null);
  const activeNavId = activeView === 'investigation' ? 'investigations' : activeView;
  const isHealthy = health?.status === 'ok';

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  function handleSelect(viewId) {
    onNavigate(viewId);
    setMenuOpen(false);
  }

  function handleNew() {
    onNewInvestigation();
    setMenuOpen(false);
  }

  return (
    <div className="desk-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {/* Horizontal Editorial Masthead — Zero Permanent Left Sidebar */}
      <header className="masthead">
        <div className="masthead__inner">
          <div className="masthead__left">
            <button
              type="button"
              className="masthead__brand"
              onClick={() => handleSelect('workspace')}
              aria-label="TrustDesk Workspace home"
            >
              <BrandMark size={28} />
              <span className="masthead__wordmark">TrustDesk</span>
            </button>

            <nav className="masthead__nav" aria-label="Primary navigation">
              {NAV_ITEMS.map((item) => {
                const active = activeNavId === item.id;
                const count =
                  item.id === 'investigations'
                    ? counts.cases
                    : item.id === 'library'
                    ? counts.records
                    : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`masthead-link ${active ? 'is-active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleSelect(item.id)}
                  >
                    <span>{item.label}</span>
                    {typeof count === 'number' && (
                      <span className="masthead-link__count mono">{count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="masthead__right">
            <span
              className="engine-indicator"
              title={
                health
                  ? `Database: ${health.db || 'unknown'} · Policies: ${health.policies_loaded ?? 0}`
                  : 'Checking engine status'
              }
            >
              <span
                className={`status-dot ${
                  health ? (isHealthy ? 'is-ok' : 'is-err') : 'is-idle'
                }`}
              />
              <span className="engine-indicator__text">
                {health ? (isHealthy ? 'Engine Ready' : 'Degraded') : 'Connecting'}
              </span>
            </span>

            {onRefresh && (
              <button
                type="button"
                className="icon-btn"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-busy={isRefreshing}
                aria-label="Refresh records and investigations"
                title="Refresh data"
              >
                <RefreshIcon className={isRefreshing ? 'spin' : ''} width={15} height={15} />
              </button>
            )}

            <button
              type="button"
              className={`btn btn--primary btn--sm masthead__new ${
                activeView === 'new' ? 'is-current' : ''
              }`}
              onClick={handleNew}
            >
              <PlusIcon width={14} height={14} />
              <span>New Investigation</span>
            </button>

            <button
              ref={menuBtnRef}
              type="button"
              className="icon-btn masthead__menu-btn"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-sheet"
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <CloseIcon width={16} height={16} /> : <MenuIcon width={16} height={16} />}
            </button>
          </div>
        </div>

        {/* Accessible Mobile Navigation Sheet */}
        {menuOpen && (
          <nav
            id="mobile-nav-sheet"
            className="mobile-sheet"
            aria-label="Mobile navigation"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeNavId === item.id;
              const count =
                item.id === 'investigations'
                  ? counts.cases
                  : item.id === 'library'
                  ? counts.records
                  : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`mobile-sheet__link ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleSelect(item.id)}
                >
                  <span>{item.label}</span>
                  {typeof count === 'number' && (
                    <span className="masthead-link__count mono">{count}</span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              className="btn btn--primary mobile-sheet__cta"
              onClick={handleNew}
            >
              <PlusIcon width={15} height={15} />
              <span>New Investigation</span>
            </button>
          </nav>
        )}
      </header>

      <main id="main-content" className="desk-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
