import { motion, AnimatePresence } from 'motion/react';
import { SPRINGS } from '@/components/motion/motionPresets';
import { slideDirectionVariants } from '@/components/motion/motionPresets';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';

interface GalleryLightboxProps {
  isOpen: boolean;
  images: any[];
  currentIndex: number;
  direction: 1 | -1;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
}

export function GalleryLightbox({
  isOpen,
  images,
  currentIndex,
  direction,
  onClose,
  onNext,
  onPrev,
}: GalleryLightboxProps) {
  const currentImage = images[currentIndex];

  return (
    <AnimatePresence>
      {isOpen && currentImage && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(17, 24, 18, 0.95)',
            backdropFilter: 'blur(16px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
          onClick={onClose}
        >
          <motion.button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            whileTap={{ scale: 0.9 }}
            transition={SPRINGS.tactile}
            style={{
              position: 'absolute',
              top: '24px',
              right: '24px',
              background: 'rgba(255, 255, 255, 0.1)',
              border: 'none',
              color: '#FFFFFF',
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={24} />
          </motion.button>

          <motion.button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            aria-label="Previous photo"
            whileTap={{ scale: 0.9 }}
            transition={SPRINGS.tactile}
            style={{
              position: 'absolute',
              left: '24px',
              background: 'rgba(255, 255, 255, 0.1)',
              border: 'none',
              color: '#FFFFFF',
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ChevronLeft size={28} />
          </motion.button>

          <motion.div
            layoutId={`gallery-image-${currentImage.id || currentIndex}`}
            style={{ maxWidth: '900px', maxHeight: '80vh', position: 'relative' }}
            onClick={(e) => e.stopPropagation()}
          >
            <AnimatePresence custom={direction} mode="popLayout" initial={false}>
              <motion.img
                key={currentImage.id || currentIndex}
                src={currentImage.image_url}
                alt={currentImage.title || 'Dream Avenue Event Hall'}
                custom={direction}
                variants={{
                  enter: (dir: 1 | -1) => slideDirectionVariants(dir).enter,
                  center: (dir: 1 | -1) => slideDirectionVariants(dir).center,
                  exit: (dir: 1 | -1) => slideDirectionVariants(dir).exit,
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ type: 'spring', stiffness: 260, damping: 30 }}
                style={{
                  display: 'block',
                  maxWidth: 'min(900px, 82vw)',
                  maxHeight: '75vh',
                  borderRadius: '16px',
                  objectFit: 'contain',
                  boxShadow: '0 20px 48px rgba(0, 0, 0, 0.4)',
                }}
              />
            </AnimatePresence>
            {currentImage.title && (
              <div
                style={{
                  textAlign: 'center',
                  color: '#FAF8F5',
                  marginTop: '14px',
                  fontFamily: "'Playfair Display', Georgia, serif",
                  fontSize: '1.25rem',
                }}
              >
                {currentImage.title}
              </div>
            )}
          </motion.div>

          <motion.button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            aria-label="Next photo"
            whileTap={{ scale: 0.9 }}
            transition={SPRINGS.tactile}
            style={{
              position: 'absolute',
              right: '24px',
              background: 'rgba(255, 255, 255, 0.1)',
              border: 'none',
              color: '#FFFFFF',
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ChevronRight size={28} />
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
