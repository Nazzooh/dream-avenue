import { Children, cloneElement, isValidElement, useEffect, useState } from 'react';
import type { PointerEvent, ReactElement } from 'react';
import { useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { SPRINGS } from './motionPresets';

function useFinePointer() {
  const [finePointer, setFinePointer] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setFinePointer(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return finePointer;
}

interface MagneticWrapperProps {
  children: ReactElement;
  maxOffset?: number;
}

export function MagneticWrapper({ children, maxOffset = 6 }: MagneticWrapperProps) {
  const finePointer = useFinePointer();
  const reducedMotion = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, SPRINGS.gentle);
  const springY = useSpring(y, SPRINGS.gentle);
  const child = Children.only(children);
  const childProps = isValidElement(child) ? (child.props as Record<string, any>) : {};

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    childProps.onPointerMove?.(event);
    if (!finePointer || reducedMotion || event.pointerType !== 'mouse') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    x.set(((event.clientX - bounds.left) / bounds.width - 0.5) * maxOffset * 2);
    y.set(((event.clientY - bounds.top) / bounds.height - 0.5) * maxOffset * 2);
  };

  const onPointerLeave = (event: PointerEvent<HTMLElement>) => {
    childProps.onPointerLeave?.(event);
    x.set(0);
    y.set(0);
  };

  return cloneElement(child, {
    onPointerMove,
    onPointerLeave,
    whileTap: childProps.whileTap ?? { scale: 0.97 },
    style: { ...childProps.style, x: springX, y: springY },
  } as any);
}

interface SpotlightSurfaceProps {
  children: ReactElement;
}

export function SpotlightSurface({ children }: SpotlightSurfaceProps) {
  const finePointer = useFinePointer();
  const child = Children.only(children);
  const childProps = isValidElement(child) ? (child.props as Record<string, any>) : {};
  const className = [childProps.className, 'motion-spotlight-surface'].filter(Boolean).join(' ');

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    childProps.onPointerMove?.(event);
    if (!finePointer || event.pointerType !== 'mouse') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--spotlight-x', `${event.clientX - bounds.left}px`);
    event.currentTarget.style.setProperty('--spotlight-y', `${event.clientY - bounds.top}px`);
  };

  return cloneElement(child, {
    className,
    onPointerMove,
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      childProps.onPointerLeave?.(event);
      event.currentTarget.style.setProperty('--spotlight-x', '50%');
      event.currentTarget.style.setProperty('--spotlight-y', '50%');
    },
  } as any);
}
