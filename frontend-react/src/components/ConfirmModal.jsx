import React, { useEffect, useId, useRef } from 'react';

export function ConfirmModal({ isOpen, title, message, confirmText = 'Confirm', cancelText = 'Cancel', isDanger = false, onConfirm, onCancel }) {
  const dialog = useRef(null);
  const titleId = useId();
  const messageId = useId();
  const cancel = useRef(onCancel);
  cancel.current = onCancel;

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement;
    const buttons = Array.from(dialog.current.querySelectorAll('button'));
    buttons[0].focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        cancel.current();
      }
      if (event.key === 'Tab') {
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" id="confirm-modal-overlay" onClick={onCancel}>
      <div className="modal-content" id="confirm-modal-content" ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={messageId} onClick={(e) => e.stopPropagation()}>
        <h3 id={titleId} style={{ marginBottom: 8, fontSize: 18 }}>{title}</h3>
        <p id={messageId} style={{ marginBottom: 20, fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          {message}
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <button
            id="modal-cancel-btn"
            className="btn btn-secondary btn-sm"
            onClick={onCancel}
          >
            {cancelText}
          </button>
          <button
            id="modal-confirm-btn"
            className={`btn btn-sm ${isDanger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
