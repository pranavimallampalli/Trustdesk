import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BrandMark,
  CloseIcon,
  MenuIcon,
  OverviewIcon,
  PlusIcon,
  QueueIcon,
  RecordsIcon,
  RefreshIcon,
} from './Icons.jsx';

const NAV_ITEMS = [
  { id: 'new', label: 'New Investigation', Icon: PlusIcon },
  { id: 'workspace', label: 'Overview', Icon: OverviewIcon },
  { id: 'investigations', label: 'Investigations', Icon: QueueIcon },
  { id: 'library', label: 'Official Policies', Icon: RecordsIcon },
];

export default function AppShell({
  activeView,
  onNavigate,
  onNewInvestigation,
  recentCases = [],
  onOpenCase,
  health,
  counts = {},
  onRefresh,
  isRefreshing = false,
  children,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuBtnRef = useRef(null);
  const activeNavId = activeView === 'investigation' ? 'investigations' : activeView;
  const isDbDown = health && health.status !== 'ok';

  const recentItems = useMemo(() => {
    return (recentCases || [])
      .slice()
      .sort((a, b) => {
        const aTs = a.latest_evaluation?.created_at || a.submitted_at || '';
        const bTs = b.latest_evaluation?.created_at || b.submitted_at || '';
        return bTs.localeCompare(aTs) || a.case_id.localeCompare(b.case_id);
      })
      .slice(0, 6);
  }, [recentCases]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        menuBtnRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  function isMobileViewport() {
    return typeof window !== 'undefined' && window.innerWidth <= 960;
  }

  function handleToggleSidebar() {
    if (isMobileViewport()) {
      setMobileOpen((prev) => !prev);
    } else {
      setSidebarOpen((prev) => !prev);
    }
  }

  function handleCloseSidebar() {
    if (isMobileViewport()) {
      setMobileOpen(false);
      menuBtnRef.current?.focus();
    } else {
      setSidebarOpen(false);
      menuBtnRef.current?.focus();
    }
  }

  function handleSelect(viewId) {
    if (viewId === 'new') {
      onNewInvestigation();
    } else {
      onNavigate(viewId);
    }
    setMobileOpen(false);
  }

  function handleOpenRecent(caseId) {
    if (onOpenCase) onOpenCase(caseId);
    setMobileOpen(false);
  }

  const isDrawerExpanded = isMobileViewport() ? mobileOpen : sidebarOpen;

  return (
    <div className="ai-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="ai-backdrop"
          aria-hidden="true"
          onClick={handleCloseSidebar}
        />
      )}

      {/* Light Cool Pale Blue-Grey Left Sidebar */}
      <aside
        id="ai-sidebar"
        className={`ai-sidebar ${sidebarOpen ? '' : 'is-desktop-collapsed'} ${
          mobileOpen ? 'is-open' : ''
        }`}
        aria-label="TrustDesk navigation"
      >
        <div className="ai-sidebar__head">
          <button
            type="button"
            className="ai-brand"
            onClick={() => handleSelect('new')}
            aria-label="TrustDesk home"
          >
            <span className="ai-brand__badge">
              <BrandMark size={20} />
            </span>
            <span className="ai-brand__name">TrustDesk</span>
          </button>

          <button
            type="button"
            className="ai-icon-btn ai-sidebar__close"
            aria-label="Close navigation sidebar"
            title="Close sidebar"
            onClick={handleCloseSidebar}
          >
            <CloseIcon width={16} height={16} />
          </button>
        </div>

        <nav className="ai-sidebar__nav" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const { Icon } = item;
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
                className={`ai-nav-item ${active ? 'is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelect(item.id)}
              >
                <Icon width={17} height={17} className="ai-nav-item__icon" />
                <span className="ai-nav-item__label">{item.label}</span>
                {typeof count === 'number' && (
                  <span className="ai-nav-item__count mono">{count}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Recent / History Section (Real Backend Cases Only) */}
        <div className="ai-sidebar__history">
          <div className="ai-sidebar__section-label">Recent Investigations</div>
          {recentItems.length === 0 ? (
            <p className="ai-sidebar__empty">No investigations loaded yet.</p>
          ) : (
            <ul className="ai-history-list">
              {recentItems.map((c) => {
                const decision = c.latest_evaluation?.decision;
                return (
                  <li key={c.case_id}>
                    <button
                      type="button"
                      className="ai-history-item"
                      onClick={() => handleOpenRecent(c.case_id)}
                      title={c.customer_message}
                    >
                      <span
                        className={`ai-history-dot ${decision ? `ai-history-dot--${decision}` : 'ai-history-dot--pending'
                          }`}
                        aria-hidden="true"
                      />
                      <span className="ai-history-item__id mono">{c.case_id}</span>
                      <span className="ai-history-item__tag">
                        {decision ? decision.replace('_', ' ') : 'pending'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Bottom Agent Profile Area */}
        <div className="ai-sidebar__foot">
          <div className="ai-profile">
            <span className="ai-profile__avatar" aria-hidden="true">
              SR
            </span>
            <div className="ai-profile__info">
              <span className="ai-profile__name">Support Reviewer</span>
              <span className="ai-profile__role">TrustDesk Workspace</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column: Slim Minimal Top Utility Bar + Cool Luminous Canvas */}
      <div className="ai-main-col">
        <header className="ai-topbar">
          <div className="ai-topbar__left">
            <button
              ref={menuBtnRef}
              type="button"
              className="ai-icon-btn ai-topbar__menu"
              aria-label={isDrawerExpanded ? 'Collapse navigation menu' : 'Open navigation menu'}
              aria-expanded={isDrawerExpanded}
              aria-controls="ai-sidebar"
              title={isDrawerExpanded ? 'Collapse sidebar' : 'Open sidebar'}
              onClick={handleToggleSidebar}
            >
              <MenuIcon width={18} height={18} />
            </button>
          </div>

          <div className="ai-topbar__right">
            {isDbDown && (
              <span className="ai-db-alert mono" role="status">
                Database degraded
              </span>
            )}

            {onRefresh && (
              <button
                type="button"
                className="ai-icon-btn"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-busy={isRefreshing}
                aria-label="Refresh investigations and policies"
                title="Refresh data"
              >
                <RefreshIcon className={isRefreshing ? 'spin' : ''} width={15} height={15} />
              </button>
            )}

            <button
              type="button"
              className="btn-pill btn-pill--primary btn-pill--sm"
              onClick={() => handleSelect('new')}
            >
              <PlusIcon width={14} height={14} />
              <span>New Investigation</span>
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className={`ai-canvas ${activeView === 'new' ? 'ai-canvas--hero' : ''}`}
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
