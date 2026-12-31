'use client';
import { useEffect, useId, useRef, useState } from 'react';
// Searchable multi-select slicer.
export default function Slicer({ label, options, selected = [], onChange }) {
  const [open, setOpen] = useState(false),
    [term, setTerm] = useState('');
  const root = useRef(null),
    id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (e) => !root.current?.contains(e.target) && setOpen(false);
    const escape = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  // Keep values from a shared link visible even if the current data lacks them.
  const all = [...new Set([...options, ...selected])];
  const shown = all.filter((o) => String(o).toLowerCase().includes(term.toLowerCase()));
  const summary = !selected.length
    ? 'All'
    : selected.length === 1
      ? selected[0]
      : selected.length + ' selected';
  const pick = (value) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  return (
    <div className={'slicer' + (selected.length ? ' on' : '')} ref={root}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
          setTerm('');
        }}
      >
        <span>{label}</span>
        <b>{summary}</b>
      </button>
      {open && (
        <div className="slicer-pop" id={id} role="group" aria-label={label}>
          <input
            type="search"
            autoFocus
            placeholder={'Search ' + label.toLowerCase()}
            aria-label={'Search ' + label}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          <div className="slicer-actions">
            <button type="button" onClick={() => onChange([...new Set([...selected, ...shown])])}>
              Select shown
            </button>
            <button type="button" onClick={() => onChange([])}>
              Clear
            </button>
          </div>
          <div className="slicer-list">
            {shown.slice(0, 300).map((o) => (
              <label key={o}>
                <input type="checkbox" checked={selected.includes(o)} onChange={() => pick(o)} />
                <span>{o}</span>
              </label>
            ))}
            {!shown.length && <small>No matches</small>}
            {shown.length > 300 && <small>Search to see more than 300 values.</small>}
          </div>
        </div>
      )}
    </div>
  );
}
