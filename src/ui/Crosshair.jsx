import { useEffect, useState } from 'react';
import { useStore, viewRect } from '../state/store.js';

/**
 * The cross in the middle of the view while the mouse is captured (on foot in a walked scene, see
 * src/lib/mouseLook.js): it stands in for the cursor, and turns into a ring over something a click would act on.
 */
export function Crosshair() {
  const on = useStore(s => s.mouseLook);
  const hot = useStore(s => s.aim);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const again = () => redraw(n => n + 1);
    addEventListener('resize', again);
    return () => removeEventListener('resize', again);
  }, [on]);
  if (!on) return null;
  const { left, top, width, height } = viewRect();
  return <div className={`crosshair${hot ? ' hot' : ''}`} aria-hidden="true" style={{ left: left + width / 2, top: top + height / 2 }} />;
}
