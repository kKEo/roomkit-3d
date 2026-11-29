import { useRef } from 'react';
import { useStore, runtime } from '../state/store.js';
import { stickValue } from '../physics/walker.js';

const TRAVEL = 34; // px the knob moves from the middle

/**
 * On foot on a touchscreen (a scene with `camera.walk`): a stick under the left thumb walks, pushed all the way
 * it runs, and a button under the right thumb jumps. Touching either takes the camera by hand, as W A S D does.
 * Shown only while the last press was a finger (the `touch` class on <html>, see styles.css).
 */
export function WalkPad() {
  const ui = useStore(s => s.scene.ui);
  const on = useStore(s => !!s.scene.camera.walk && s.scene.camera.freeFly !== false && !s.zoom);
  const knob = useRef(null), pointer = useRef(null);
  if (!on) return null;
  const set = (x, y) => {
    runtime.fly.stick.x = x; runtime.fly.stick.y = y;
    if (knob.current) knob.current.style.transform = `translate(${x * TRAVEL}px, ${-y * TRAVEL}px)`;
  };
  const move = e => {
    if (pointer.current !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect();
    const v = stickValue(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), TRAVEL);
    set(v.x, v.y);
  };
  const down = e => {
    e.preventDefault();
    pointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    useStore.getState().freeFly();
    move(e);
  };
  const up = e => { if (pointer.current === e.pointerId) { pointer.current = null; set(0, 0); } };
  const jump = e => { e.preventDefault(); useStore.getState().freeFly(); runtime.fly.jump = true; };
  return (
    <div className="walkpad">
      <div className="walkstick" role="slider" aria-label={ui.walkStick} aria-valuetext="" tabIndex={-1} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}><i ref={knob} /></div>
      <button type="button" className="walkjump" aria-label={ui.walkJump} onPointerDown={jump}>⤒</button>
    </div>
  );
}
