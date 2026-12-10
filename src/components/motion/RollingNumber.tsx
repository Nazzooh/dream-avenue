import { useEffect, useState } from 'react';
import { animate, useMotionValue, useReducedMotion } from 'motion/react';

interface RollingNumberProps {
  value: number;
  format?: (value: number) => string;
  duration?: number;
  className?: string;
}

const defaultFormat = (value: number) => Math.round(value).toLocaleString('en-IN');

export function RollingNumber({ value, format = defaultFormat, duration = 0.7, className }: RollingNumberProps) {
  const target = Number.isFinite(value) ? value : 0;
  const reducedMotion = useReducedMotion();
  const motionValue = useMotionValue(target);
  const [displayValue, setDisplayValue] = useState(target);

  useEffect(() => motionValue.on('change', (next) => setDisplayValue(next)), [motionValue]);

  useEffect(() => {
    if (reducedMotion) {
      motionValue.set(target);
      return;
    }

    const controls = animate(motionValue, target, { duration, ease: 'easeOut' });
    return () => controls.stop();
  }, [duration, motionValue, reducedMotion, target]);

  return <span className={className} aria-label={format(target)}>{format(displayValue)}</span>;
}
