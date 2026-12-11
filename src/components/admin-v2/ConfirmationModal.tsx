import { useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import { Modal } from './Modal';

export function ConfirmationModal({ title, message, confirmText, cancelText, onConfirm, onCancel, isDangerous, reasonInput, confirmDisabled }: {
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  onConfirm: () => void;
  onCancel: () => void;
  isDangerous?: boolean;
  reasonInput?: { value: string; onChange: (value: string) => void; label?: string; placeholder?: string };
  confirmDisabled?: boolean;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      isOpen
      onClose={onCancel}
      title={title}
      description={message}
      size="sm"
      alert
      initialFocusRef={confirmRef}
      footer={
        <div className="admin-modal-actions">
          <button type="button" onClick={onCancel} className="workspace-button">{cancelText}</button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={confirmDisabled || (reasonInput !== undefined && !reasonInput.value.trim())}
            className={isDangerous ? 'workspace-button workspace-button-danger' : 'workspace-button workspace-button-primary'}
          >
            {confirmText}
          </button>
        </div>
      }
    >
      <div className={`admin-confirmation-illustration ${isDangerous ? 'is-danger' : ''}`} aria-hidden="true">
        <AlertCircle size={28} />
      </div>
      <p className="admin-confirmation-copy">{message}</p>
      {reasonInput && (
        <label className="admin-confirmation-copy" style={{ display: 'grid', gap: 8, textAlign: 'left', marginTop: 16 }}>
          <span>{reasonInput.label || 'Reason'} (required)</span>
          <textarea
            value={reasonInput.value}
            onChange={(event) => reasonInput.onChange(event.target.value)}
            placeholder={reasonInput.placeholder || 'Enter a reason'}
            maxLength={1000}
            rows={3}
            required
          />
        </label>
      )}
    </Modal>
  );
}
