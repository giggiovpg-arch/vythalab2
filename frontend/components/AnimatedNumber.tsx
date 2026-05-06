import { useEffect, useRef, useState } from 'react';
import { Text, TextStyle, StyleProp } from 'react-native';

interface Props {
  value: number;
  decimals?: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
  formatter?: (n: number) => string;
}

/**
 * Counts up smoothly from previous value to new value.
 * Lightweight (no Reanimated) for broad compatibility.
 */
export default function AnimatedNumber({
  value,
  decimals = 0,
  duration = 800,
  prefix = '',
  suffix = '',
  style,
  testID,
  formatter,
}: Props) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    fromRef.current = display;
    startRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const tick = (now: number) => {
      if (startRef.current === null) startRef.current = now;
      const elapsed = now - startRef.current;
      const t = Math.min(1, elapsed / duration);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      const next = fromRef.current + (value - fromRef.current) * eased;
      setDisplay(next);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
      else setDisplay(value);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration]);

  const formatted = formatter
    ? formatter(display)
    : decimals > 0
    ? display.toFixed(decimals)
    : Math.round(display).toString();

  return (
    <Text style={style} testID={testID}>
      {prefix}
      {formatted}
      {suffix}
    </Text>
  );
}
