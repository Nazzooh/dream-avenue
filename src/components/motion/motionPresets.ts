export const SPRINGS = {
  tactile: { type: 'spring' as const, stiffness: 520, damping: 34, mass: 0.55 },
  snappy: { type: 'spring' as const, stiffness: 620, damping: 42, mass: 0.65 },
  gentle: { type: 'spring' as const, stiffness: 240, damping: 28, mass: 0.8 },
};

export function slideDirectionVariants(direction: 1 | -1) {
  return {
    enter: { opacity: 0, x: direction * 18 },
    center: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: direction * -18 },
  };
}
