import { useEffect, useState } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { toast } from 'sonner';
import { GripVertical, IndianRupee, Loader2 } from 'lucide-react';
import { Modal } from './Modal';
import { useReorderPackages } from '@/hooks/usePackages';
import type { Package } from '@/schemas/packages';
import { SPRINGS } from '@/components/motion/motionPresets';

interface PackageReorderModalProps {
  isOpen: boolean;
  onClose: () => void;
  packages: Package[];
}

const reorder = (list: Package[], start: number, end: number) => {
  const next = [...list];
  const [moved] = next.splice(start, 1);
  next.splice(end, 0, moved);
  return next;
};

export function PackageReorderModal({ isOpen, onClose, packages }: PackageReorderModalProps) {
  const [items, setItems] = useState<Package[]>([]);
  const reorderMutation = useReorderPackages();

  useEffect(() => {
    if (isOpen) setItems([...packages]);
  }, [isOpen, packages]);

  const moveItem = (index: number, delta: number) => {
    const destination = Math.max(0, Math.min(items.length - 1, index + delta));
    if (destination !== index) setItems((current) => reorder(current, index, destination));
  };

  const handleSaveOrder = async () => {
    const updates = items.map((pkg, index) => ({ id: pkg.id!, order_index: index + 1 }));
    try {
      await reorderMutation.mutateAsync(updates);
      toast.success('Package order updated');
      onClose();
    } catch {
      toast.error('Unable to save package order');
    }
  };

  const handleClose = () => {
    if (!reorderMutation.isPending) {
      setItems([]);
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Reorder Packages"
      description="Arrange packages in the order clients see them."
      size="lg"
      footer={
        <div className="admin-modal-actions">
          <button type="button" className="workspace-button" onClick={handleClose} disabled={reorderMutation.isPending}>Cancel</button>
          <button type="button" className="workspace-button workspace-button-primary" onClick={handleSaveOrder} disabled={reorderMutation.isPending || items.length === 0}>
            {reorderMutation.isPending ? <><Loader2 size={16} className="animate-spin inline mr-1.5" />Saving...</> : 'Save Order'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm" style={{ color: 'var(--dream-text-secondary)' }}>
          Drag with the handle, or focus it and use the arrow keys to move an offer.
        </p>
        {reorderMutation.isPending && <p className="text-sm" style={{ color: 'var(--dream-gold)' }}>Saving new order...</p>}
        {items.length > 0 ? (
          <Reorder.Group axis="y" values={items} onReorder={setItems} as="ul" className="space-y-3">
            {items.map((pkg, index) => (
              <PackageReorderItem key={pkg.id} pkg={pkg} index={index} total={items.length} onMove={(delta) => moveItem(index, delta)} />
            ))}
          </Reorder.Group>
        ) : (
          <div className="text-center py-8"><p style={{ color: 'var(--dream-text-secondary)' }}>No packages to reorder</p></div>
        )}
      </div>
    </Modal>
  );
}

function PackageReorderItem({ pkg, index, total, onMove }: { pkg: Package; index: number; total: number; onMove(delta: number): void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      as="li"
      value={pkg}
      dragListener={false}
      dragControls={controls}
      whileDrag={{ scale: 1.015, boxShadow: '0 14px 32px rgba(27, 34, 27, 0.16)' }}
      transition={{ layout: SPRINGS.snappy }}
      className="flex items-center gap-4 p-4 rounded-xl border-2 bg-white/5"
      style={{ borderColor: 'rgba(83, 117, 23, 0.22)', touchAction: 'none' }}
    >
      <button
        type="button"
        className="flex-shrink-0 cursor-grab active:cursor-grabbing"
        aria-label={`Reorder ${pkg.name}, position ${index + 1} of ${total}`}
        onPointerDown={(event) => controls.start(event)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') { event.preventDefault(); onMove(-1); }
          if (event.key === 'ArrowDown') { event.preventDefault(); onMove(1); }
        }}
        style={{ color: 'var(--dream-neon-green)', background: 'transparent', border: 0 }}
      >
        <GripVertical size={24} />
      </button>
      {pkg.image_url && <div className="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0"><img src={pkg.image_url} alt="" className="w-full h-full object-cover" /></div>}
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold truncate" style={{ color: 'var(--dream-text-primary)' }}>{pkg.name}</h4>
        {pkg.price && <div className="flex items-center gap-1 mt-1"><IndianRupee size={14} style={{ color: 'var(--dream-gold)' }} /><span className="text-sm" style={{ color: 'var(--dream-gold)' }}>{pkg.price.toLocaleString('en-IN')}</span></div>}
      </div>
      <div className="flex items-center gap-3">
        {pkg.is_active ? <span className="admin-badge admin-badge-neon text-xs">Active</span> : <span className="admin-badge admin-badge-danger text-xs">Inactive</span>}
        <span className="text-sm" style={{ color: 'var(--dream-text-muted)' }}>#{index + 1}</span>
      </div>
    </Reorder.Item>
  );
}
