import React, { useEffect, useRef, useState } from 'react';
import { toFaDigits } from '../data/mockData';
import { clampQuantity, holdRepeatDelay } from '../lib/holdRepeat';

export interface QuantityStepperProps {
  value: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** Called on every step; may be async (cart/stock sync). */
  onChange: (next: number) => void | Promise<void>;
  increaseLabel?: string;
  decreaseLabel?: string;
  /** e.g. «عدد» after the value in the admin stock counter. */
  valueSuffix?: string;
  className?: string;
}

/**
 * Pill quantity counter with press-and-hold repeat, in the site's
 * blue/champagne-gold identity:
 * - press steps once immediately, then after ~400ms repeats accelerate
 *   while held;
 * - releasing, sliding the finger off, pointer cancel (scroll takeover)
 *   or hitting min/max stops it instantly;
 * - the shown value updates optimistically on every step so totals next
 *   to it move with the finger, even while the server sync is in flight;
 * - a plain tap / keyboard click is exactly one step.
 */
export function QuantityStepper({
  value,
  min = 1,
  max = 99,
  disabled = false,
  onChange,
  increaseLabel = 'افزایش تعداد',
  decreaseLabel = 'کاهش تعداد',
  valueSuffix,
  className = '',
}: QuantityStepperProps) {
  const [optimistic, setOptimistic] = useState<number | null>(null);
  const display = clampQuantity(optimistic ?? value, min, max);

  const currentRef = useRef(display);
  currentRef.current = display;
  const boundsRef = useRef({ min, max, disabled });
  boundsRef.current = { min, max, disabled };
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const timerRef = useRef<number | null>(null);
  const holdingRef = useRef<1 | -1 | 0>(0);
  const pointerHandledAtRef = useRef(0);
  const pendingRef = useRef(0);

  const stop = () => {
    holdingRef.current = 0;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // Parent caught up with the optimistic value: drop the local copy.
  useEffect(() => {
    if (optimistic !== null && value === optimistic && holdingRef.current === 0) {
      setOptimistic(null);
    }
  }, [value, optimistic]);

  useEffect(() => stop, []);
  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);

  const step = (direction: 1 | -1): boolean => {
    const { min: lo, max: hi, disabled: off } = boundsRef.current;
    if (off) return false;
    const next = clampQuantity(currentRef.current + direction, lo, hi);
    if (next === currentRef.current) return false;
    currentRef.current = next;
    setOptimistic(next);
    pendingRef.current += 1;
    try {
      const result = onChangeRef.current(next);
      if (result && typeof result.then === 'function') {
        result
          .catch(() => {
            // Server refused: fall back to the last confirmed value.
            if (holdingRef.current === 0) setOptimistic(null);
          })
          .finally(() => {
            pendingRef.current = Math.max(0, pendingRef.current - 1);
          });
      } else {
        pendingRef.current = Math.max(0, pendingRef.current - 1);
      }
    } catch {
      pendingRef.current = Math.max(0, pendingRef.current - 1);
      if (holdingRef.current === 0) setOptimistic(null);
      return false;
    }
    return true;
  };

  const startHold = (direction: 1 | -1) => {
    stop();
    if (!step(direction)) return;
    holdingRef.current = direction;
    let repeatIndex = 0;
    const tick = () => {
      if (holdingRef.current !== direction) return;
      if (!step(direction)) {
        stop();
        return;
      }
      repeatIndex += 1;
      timerRef.current = window.setTimeout(tick, holdRepeatDelay(repeatIndex));
    };
    timerRef.current = window.setTimeout(tick, holdRepeatDelay(0));
  };

  const buttonProps = (direction: 1 | -1, label: string, atBound: boolean) => ({
    type: 'button' as const,
    'aria-label': label,
    disabled: disabled || atBound,
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      pointerHandledAtRef.current = Date.now();
      // Touch pointers are implicitly captured by the button, which would
      // hide the finger sliding off; release it so leaving really stops.
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        /* not captured */
      }
      startHold(direction);
    },
    onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (holdingRef.current !== direction) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const margin = 6;
      if (
        event.clientX < rect.left - margin ||
        event.clientX > rect.right + margin ||
        event.clientY < rect.top - margin ||
        event.clientY > rect.bottom + margin
      ) {
        stop();
      }
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      // Pointer presses already stepped on pointerdown; only keyboard
      // activation (detail 0) steps here, once per activation.
      if (event.detail === 0) step(direction);
      else if (Date.now() - pointerHandledAtRef.current > 700) step(direction);
    },
  });

  return (
    <div
      role="group"
      aria-label="شمارنده تعداد"
      className={`ay-qty-stepper ${className}`}
      data-holding={holdingRef.current !== 0 ? 'true' : undefined}
    >
      <button {...buttonProps(1, increaseLabel, display >= max)} className="ay-qty-stepper-btn ay-qty-stepper-plus">
        <span aria-hidden="true">+</span>
      </button>
      <span className="ay-qty-stepper-value" aria-live="polite" aria-atomic="true">
        {toFaDigits(display)}
        {valueSuffix ? <span className="ay-qty-stepper-suffix"> {valueSuffix}</span> : null}
      </span>
      <button {...buttonProps(-1, decreaseLabel, display <= min)} className="ay-qty-stepper-btn ay-qty-stepper-minus">
        <span aria-hidden="true">−</span>
      </button>
    </div>
  );
}
