import { motion } from 'motion/react';
import type { ReactNode } from 'react';

interface ExpandingActionButtonProps {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  variant?: 'default' | 'danger';
}

export function ExpandingActionButton({ label, icon, onClick, variant = 'default' }: ExpandingActionButtonProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`admin-expanding-action ${variant === 'danger' ? 'is-danger' : ''}`}
      whileTap={{ scale: 0.96 }}
    >
      <span className="admin-expanding-action__icon" aria-hidden="true">{icon}</span>
      <span className="admin-expanding-action__label" aria-hidden="true">{label}</span>
    </motion.button>
  );
}
