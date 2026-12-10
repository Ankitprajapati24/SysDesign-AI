import { useEffect, useRef, useState } from 'react';

export const ALL_ARTIFACTS = ['srs', 'architecture', 'erd', 'sql', 'class', 'usecase', 'sequence', 'flowchart', 'activity', 'dfd'];
export const DEFAULT_OPTIONS = { artifacts: ALL_ARTIFACTS, dfd_levels: [0, 1], srs_standard: 'ieee29148' };

const GROUPS = [
  {
    title: 'Documents',
    items: [
      { id: 'srs', label: 'SRS document', hint: 'Requirements specification' },
      { id: 'sql', label: 'SQL schema', hint: 'CREATE TABLE script' },
    ],
  },
  {
    title: 'Structure diagrams',
    items: [
      { id: 'architecture', label: 'Architecture (HLD)' },
      { id: 'erd', label: 'ER diagram' },
      { id: 'class', label: 'Class diagram' },
      { id: 'usecase', label: 'Use case diagram' },
    ],
  },
  {
    title: 'Behaviour diagrams',
    items: [
      { id: 'sequence', label: 'Sequence diagram' },
      { id: 'activity', label: 'Activity diagram' },
      { id: 'flowchart', label: 'Flowchart' },
      { id: 'dfd', label: 'Data flow diagram (DFD)' },
    ],
  },
];

const LEVELS = [
  { id: 0, label: 'Level 0', hint: 'Context diagram: the whole system as one process' },
  { id: 1, label: 'Level 1', hint: 'Main processes, data stores and flows' },
  { id: 2, label: 'Level 2', hint: 'Breaks process 1.0 into sub-processes' },
];

const STANDARDS = [
  { id: 'ieee29148', label: 'IEEE 29148', hint: 'Current international SRS standard (ISO/IEC/IEEE 29148:2018)' },
  { id: 'ieee830', label: 'IEEE 830', hint: 'Classic SRS layout, common in college projects' },
  { id: 'agile', label: 'Agile', hint: 'User stories with acceptance criteria' },
];

// The pipeline under the input box: requirements first, then behaviour, data and architecture.
const PIPELINE = [
  ['srs', 'SRS'], ['usecase', 'Use case'], ['class', 'Class'], ['sequence', 'Sequence'], ['activity', 'Activity'],
  ['flowchart', 'Flowchart'], ['dfd', 'DFD'], ['erd', 'ERD'], ['sql', 'SQL'], ['architecture', 'HLD'],
];

const NAMES = Object.fromEntries(GROUPS.flatMap((g) => g.items.map((i) => [i.id, i.label])));

export function summarize(options) {
  const all = options.artifacts.length === ALL_ARTIFACTS.length;
  const what = all ? 'Everything' : options.artifacts.map((a) => NAMES[a]).join(', ');
  const dfd = options.artifacts.includes('dfd') ? ` · DFD level ${options.dfd_levels.join(', ')}` : '';
  const std = options.artifacts.includes('srs') ? ` · ${STANDARDS.find((s) => s.id === options.srs_standard)?.label}` : '';
  return `${what}${dfd}${std}`;
}

// "What to generate" for a new project: documents and diagrams, DFD levels and SRS standard.
export default function GenerateOptions({ value, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const toggle = (id) => {
    const has = value.artifacts.includes(id);
    if (has && value.artifacts.length === 1) return; // at least one
    const artifacts = has ? value.artifacts.filter((a) => a !== id) : ALL_ARTIFACTS.filter((a) => a === id || value.artifacts.includes(a));
    onChange({ ...value, artifacts });
  };
  const toggleLevel = (level) => {
    const has = value.dfd_levels.includes(level);
    if (has && value.dfd_levels.length === 1) return;
    const dfd_levels = has ? value.dfd_levels.filter((l) => l !== level) : [...value.dfd_levels, level].sort();
    onChange({ ...value, dfd_levels });
  };
  const everything = value.artifacts.length === ALL_ARTIFACTS.length;

  return (
    <div className="gen-options" ref={boxRef}>
      {/* The outputs as a pipeline: click a step to turn it on or off */}
      <div className="gen-pipeline" role="group" aria-label={`Generating: ${summarize(value)}`}>
        <span className="gen-pipeline-label">Generating</span>
        <div className="gen-pipeline-steps">
          {PIPELINE.map(([id, label], i) => {
            const on = value.artifacts.includes(id);
            const text = id === 'dfd' && on ? `DFD ${value.dfd_levels.join('·')}` : label;
            return (
              <span key={id} className="gen-step-wrap">
                {i > 0 && <span className={`gen-wire ${on ? 'on' : ''}`} aria-hidden="true" />}
                <button type="button" className={`gen-step ${on ? 'on' : ''}`} aria-pressed={on} disabled={disabled}
                  onClick={() => toggle(id)} title={`${on ? 'Skip' : 'Generate'} ${NAMES[id]}`}>{text}</button>
              </span>
            );
          })}
        </div>
        <button type="button" className="gen-options-change" onClick={() => setOpen((o) => !o)} disabled={disabled}
          aria-expanded={open} title="DFD levels, SRS standard and more">
          {value.artifacts.includes('srs') ? `${STANDARDS.find((x) => x.id === value.srs_standard)?.label} · ` : ''}{open ? 'Done' : 'Options'}
        </button>
      </div>

      {open && (
        <div className="gen-options-panel" role="dialog" aria-label="What to generate">
          <div className="gen-options-head">
            <strong>What should ArcFlow generate?</strong>
            <button type="button" className="settings-link-btn"
              onClick={() => onChange({ ...value, artifacts: everything ? ['srs'] : ALL_ARTIFACTS })}>
              {everything ? 'Only SRS' : 'Select all'}
            </button>
          </div>

          {GROUPS.map((g) => (
            <fieldset key={g.title} className="gen-group">
              <legend>{g.title}</legend>
              <div className="gen-chips">
                {g.items.map((item) => (
                  <label key={item.id} className={`gen-chip ${value.artifacts.includes(item.id) ? 'on' : ''}`} title={item.hint}>
                    <input type="checkbox" checked={value.artifacts.includes(item.id)} onChange={() => toggle(item.id)} />
                    {item.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}

          {value.artifacts.includes('dfd') && (
            <fieldset className="gen-group">
              <legend>DFD levels</legend>
              <div className="gen-chips">
                {LEVELS.map((l) => (
                  <label key={l.id} className={`gen-chip ${value.dfd_levels.includes(l.id) ? 'on' : ''}`} title={l.hint}>
                    <input type="checkbox" checked={value.dfd_levels.includes(l.id)} onChange={() => toggleLevel(l.id)} />
                    {l.label}
                  </label>
                ))}
              </div>
              <p className="gen-hint">Level 0 = context diagram · Level 1 = main processes · Level 2 = details of process 1.0</p>
            </fieldset>
          )}

          {value.artifacts.includes('srs') && (
            <fieldset className="gen-group">
              <legend>SRS standard</legend>
              <div className="gen-standards" role="radiogroup">
                {STANDARDS.map((s) => (
                  <label key={s.id} className={`gen-standard ${value.srs_standard === s.id ? 'on' : ''}`}>
                    <input type="radio" name="srs-standard" checked={value.srs_standard === s.id}
                      onChange={() => onChange({ ...value, srs_standard: s.id })} />
                    <span><strong>{s.label}</strong><small>{s.hint}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <p className="gen-hint">Fewer diagrams = a faster answer. Chat edits keep this selection for the project.</p>
        </div>
      )}
    </div>
  );
}
