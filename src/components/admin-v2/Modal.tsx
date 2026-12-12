import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SPRINGS } from '@/components/motion/motionPresets';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Dialogs are centered on desktop and become bottom sheets on mobile. */
  variant?: 'dialog' | 'drawer';
  footer?: React.ReactNode;
  description?: string;
  alert?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement>;
}

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  size = 'md',
  variant = 'dialog',
  footer,
  description,
  alert = false,
  initialFocusRef,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const reducedMotion = useReducedMotion();

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => (initialFocusRef?.current || dialogRef.current)?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!focusable.length) { event.preventDefault(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      returnFocusRef.current?.focus();
    };
  }, [isOpen, initialFocusRef]);

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return createPortal(
    <AnimatePresence>
    {isOpen && <motion.div
      className="admin-modal-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.18 }}
      onMouseDown={onClose}
    >
      {/* Modal */}
      <motion.div
        className={`admin-modal admin-modal-${variant} ${sizeClasses[size]}`}
        ref={dialogRef}
        role={alert ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="admin-modal-title"
        aria-describedby={description ? 'admin-modal-description' : undefined}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        initial={reducedMotion ? false : { opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 8 }}
        transition={reducedMotion ? { duration: 0 } : SPRINGS.gentle}
      >
        {/* Header */}
        <div className="admin-modal-header">
          <div className="admin-modal-heading">
            <h3 id="admin-modal-title" className="admin-modal-title">{title}</h3>
            {description && <p id="admin-modal-description" className="admin-modal-description">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="admin-modal-close" aria-label={`Close ${title}`}>
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="admin-modal-body">
          {children}
        </div>
        {footer && <div className="admin-modal-footer">{footer}</div>}
      </motion.div>
    </motion.div>}
    </AnimatePresence>, document.body
  );
}
