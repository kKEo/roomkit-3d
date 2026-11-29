import { useEffect, useState } from 'react';
import { useStore } from '../state/store.js';
import { canFullscreen, isFullscreen, toggleFullscreen, onFullscreenChange } from '../lib/fullscreen.js';
import { pad2, fmt } from '../lib/text.js';
import { useCondition } from '../net/condition.js';
import { useSync } from '../net/sync.js';

function Brand({ text }) {
  const parts = text.split('/');
  return parts.map((p, i) => <span key={i}>{i > 0 && <span className="dim">/</span>}{p}</span>);
}

/** A stop in the top bar; a stop whose lock is still shut is drawn dimmed with a padlock, and says why on a click. */
function StopButton({ poi, n, current, ui, onClick }) {
  const open = useCondition(poi.lock);
  const title = open ? undefined : fmt(ui.lockedTitle, { label: poi.label });
  return (
    <button aria-current={current} className={open ? undefined : 'locked'} title={title} aria-label={title} onClick={onClick}>
      <b>{open ? pad2(n) : '⊘'}</b><span className="t">{poi.label}</span>
    </button>
  );
}

/** Full screen, at the very end of the bar (the corner of the view); the stylesheet shows it on a touchscreen only. */
function FullscreenButton({ ui }) {
  const [full, setFull] = useState(isFullscreen);
  useEffect(() => onFullscreenChange(setFull), []);
  if (!canFullscreen()) return null;
  const label = full ? ui.exitFullscreen : ui.enterFullscreen;
  return (
    <button className="iconbtn fsbtn" aria-pressed={full} title={label} aria-label={label} onClick={() => toggleFullscreen()}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        {full
          ? <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" />
          : <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" />}
      </svg>
    </button>
  );
}

export function Header() {
  const scene = useStore(s => s.scene);
  const pois = useStore(s => s.pois);
  const current = useStore(s => s.current);
  const collapsed = useStore(s => s.panelCollapsed);
  const optionsOpen = useStore(s => s.optionsOpen);
  const markersVisible = useStore(s => s.markersVisible);
  const { goTo, togglePanel, toggleMarkers, toggleOptions, setOptionsTab } = useStore.getState();
  const ui = scene.ui;
  const inEvent = useSync(s => s.active);
  const status = useSync(s => s.status);
  const online = useSync(s => s.peers.length + (s.me ? 1 : 0));

  return (
    <header className="top">
      <button className="brand" aria-label={`${scene.brand} — ${ui.home}`} onClick={() => goTo(-1)}><Brand text={scene.brand} /></button>
      <nav aria-label={ui.navLabel}>
        {pois.map((p, i) => <StopButton key={p.id} poi={p} n={i + 1} current={p.id === current} ui={ui} onClick={() => goTo(p.id)} />)}
      </nav>
      <button className="iconbtn" aria-pressed={collapsed} title={collapsed ? ui.showPanel : ui.hidePanel} aria-label={collapsed ? ui.showPanel : ui.hidePanel} onClick={togglePanel}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="1.5" y="2.5" width="13" height="11" /><path d="M10 2.5v11" /></svg>
      </button>
      <button className="iconbtn" aria-pressed={!markersVisible} title={markersVisible ? ui.hideMarkers : ui.showMarkers} aria-label={markersVisible ? ui.hideMarkers : ui.showMarkers} onClick={toggleMarkers}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M8 1.5 12.5 7 8 12.5 3.5 7Z" /><path d="M3.5 7h9" />{!markersVisible && <path d="M2 14.5 14 1.5" />}</svg>
      </button>
      {inEvent && (
        <button className={`online ${status}`} title={ui.onlineStatus?.[status] || status} aria-label={`${fmt(ui.online, { n: online })} — ${ui.onlineStatus?.[status] || status}`}
          onClick={() => { setOptionsTab('online'); if (!optionsOpen) toggleOptions(); }}>
          <i /> {fmt(ui.online, { n: online })}
        </button>
      )}
      <button className="iconbtn" aria-expanded={optionsOpen} aria-controls="options" title={ui.options} aria-label={ui.options} onClick={toggleOptions}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4h7M13 4h1M2 12h1M7 12h7" /><circle cx="11" cy="4" r="1.8" /><circle cx="5" cy="12" r="1.8" /></svg>
      </button>
      <FullscreenButton ui={ui} />
    </header>
  );
}
