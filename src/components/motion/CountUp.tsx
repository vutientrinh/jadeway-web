import { animate, useMotionValue } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import Big from "big.js";
import { duration, ease, useReducedMotion } from "../../lib/motion";

function isDecimal(text: string): boolean {
  try {
    new Big(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Counts a decimal string from the value on screen to the new one (balance, totals).
 * The first value is shown as is (no count from 0 on load); only a *change* animates, over
 * `slow` (320 ms). Reduced motion, an unparsable value or `disabled` show the final value at once.
 * Display only: `render` receives the in-flight value as a decimal string. The frames are computed
 * with Big, never float arithmetic on money; do not use them for sums.
 */
export function CountUp({
  value,
  render,
  disabled = false,
}: {
  /** Decimal string, e.g. "12480000.0000". */
  value: string;
  render: (value: string) => ReactNode;
  disabled?: boolean;
}) {
  const reduced = useReducedMotion();
  const instant = reduced || disabled;
  // `frame` is what is on screen. A new `value` keeps the old frame until the animation moves it,
  // so there is no one-frame flash of the final value (state adjusted during render, not in an effect).
  const [state, setState] = useState({ target: value, frame: value });
  if (state.target !== value) {
    setState({
      target: value,
      frame:
        instant || !isDecimal(value) || !isDecimal(state.frame)
          ? value
          : state.frame,
    });
  }
  const progress = useMotionValue(0);

  useEffect(() => {
    const { target, frame } = state;
    if (target !== value || frame === value || instant) return;
    const start = new Big(frame);
    const end = new Big(value);
    const decimals = Math.max(
      value.split(".")[1]?.length ?? 0,
      frame.split(".")[1]?.length ?? 0,
    );
    progress.set(0);
    const controls = animate(progress, 1, {
      duration: duration.slow,
      ease: ease.standard,
      onUpdate: (t) =>
        setState({
          target: value,
          frame: end.minus(start).times(t).plus(start).toFixed(decimals),
        }),
      onComplete: () => setState({ target: value, frame: value }),
    });
    return () => controls.stop();
    // Only a new target starts an animation; the frames it produces must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.target, value, instant]);

  return (
    <>
      {render(instant ? value : state.target === value ? state.frame : value)}
    </>
  );
}
