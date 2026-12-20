import React, { useEffect, useRef } from 'react';
import CaseSubmissionForm from './CaseSubmissionForm.jsx';
import { CloseIcon } from './Icons.jsx';

export default function InvestigationLauncher({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  error,
  prefill = null,
  resetTick = 0,
}) {
  const closeBtnRef = useRef(null);
  const prevFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    prevFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => closeBtnRef.current?.focus());

    function onKeyDown(e) {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
        requestAnimationFrame(() => prevFocusRef.current?.focus());
      }
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  return (
    <>
      <div
        className="drawer-backdrop"
        aria-hidden="true"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      />
      <aside
        className="drawer drawer--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="launcher-title"
      >
        <div className="drawer__head">
          <div>
            <p className="kicker kicker--sand">Investigation Launcher</p>
            <h2 id="launcher-title" className="drawer__title-serif">
              Start Investigation
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn icon-btn--on-dark"
            aria-label="Close investigation launcher"
            disabled={isSubmitting}
            onClick={onClose}
          >
            <CloseIcon width={16} height={16} />
          </button>
        </div>

        <div className="drawer__body">
          <div className="launcher-steps" aria-label="Verification process">
            <div className="launcher-step">
              <span className="launcher-step__num mono">01</span>
              <span>Extract unverified claims</span>
            </div>
            <div className="launcher-step">
              <span className="launcher-step__num mono">02</span>
              <span>Verify authoritative records</span>
            </div>
            <div className="launcher-step">
              <span className="launcher-step__num mono">03</span>
              <span>Emit deterministic verdict</span>
            </div>
          </div>

          <CaseSubmissionForm
            onSubmit={onSubmit}
            onCancel={onClose}
            isSubmitting={isSubmitting}
            error={error}
            prefill={prefill}
            resetTick={resetTick}
          />
        </div>
      </aside>
    </>
  );
}
