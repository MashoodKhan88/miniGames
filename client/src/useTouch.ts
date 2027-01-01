import { useEffect, useState } from 'react';

/**
 * Whether to show thumb controls: on phones and tablets from the start, and on
 * a laptop with a touchscreen as soon as the screen is touched.
 */
export function useTouch(): boolean {
  const [touch, setTouch] = useState(() => matchMedia('(pointer: coarse)').matches);
  useEffect(() => {
    if (touch) return;
    const onPointer = (e: PointerEvent) => { if (e.pointerType === 'touch') setTouch(true); };
    addEventListener('pointerdown', onPointer);
    return () => removeEventListener('pointerdown', onPointer);
  }, [touch]);
  return touch;
}
