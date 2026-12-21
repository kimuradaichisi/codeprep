import { useState } from 'react';
import type { SelectionToolsProps } from '../hooks/useSelectionTools';
import { InlineNotice } from './InlineNotice';

const rowStyle = { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' as const };
const labelStyle = { fontSize: '11px', color: '#9aa7b8', minWidth: '64px' };
const smallButton = { padding: '3px 8px', fontSize: '11px' };

const PasteSection = ({ pasteText, setPasteText, selectFromText }: Pick<SelectionToolsProps, 'pasteText' | 'setPasteText' | 'selectFromText'>) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
    <textarea
      aria-label="Paste log, stack trace, or LLM reply"
      placeholder="Paste a log, stack trace, or LLM reply. File paths in it will be selected."
      value={pasteText}
      onChange={event => setPasteText(event.target.value)}
      rows={3}
      style={{ width: '100%', fontSize: '11px', resize: 'vertical' }}
    />
    <div style={rowStyle}>
      <button type="button" style={smallButton} disabled={!pasteText.trim()} onClick={() => selectFromText('replace')}>Select paths</button>
      <button type="button" style={smallButton} disabled={!pasteText.trim()} onClick={() => selectFromText('add')}>Add paths</button>
    </div>
  </div>
);

const GitSection = ({ baseRef, setBaseRef, isBusy, selectGitChanges }: Pick<SelectionToolsProps, 'baseRef' | 'setBaseRef' | 'isBusy' | 'selectGitChanges'>) => (
  <div style={rowStyle}>
    <span style={labelStyle}>Git</span>
    <button type="button" style={smallButton} disabled={isBusy} onClick={() => void selectGitChanges('working')}>Uncommitted</button>
    <button type="button" style={smallButton} disabled={isBusy} onClick={() => void selectGitChanges('base')}>Branch vs base</button>
    <input aria-label="Base branch" placeholder="base (auto: main/master)" value={baseRef} onChange={event => setBaseRef(event.target.value)} style={{ width: '150px', fontSize: '11px' }} />
  </div>
);

const TestsSection = ({ testSuggestionCount, addSuggestedTests }: Pick<SelectionToolsProps, 'testSuggestionCount' | 'addSuggestedTests'>) => (
  <div style={rowStyle}>
    <span style={labelStyle}>Tests</span>
    <button type="button" style={smallButton} disabled={testSuggestionCount === 0} onClick={addSuggestedTests}>Add tests for selected ({testSuggestionCount})</button>
  </div>
);

const SetsSection = ({ setNames, saveSet, loadSet, deleteSet }: Pick<SelectionToolsProps, 'setNames' | 'saveSet' | 'loadSet' | 'deleteSet'>) => {
  const [chosen, setChosen] = useState('');
  const [name, setName] = useState('');
  const current = setNames.includes(chosen) ? chosen : '';
  return (
    <div style={rowStyle}>
      <span style={labelStyle}>Sets</span>
      <select aria-label="Selection set" value={current} onChange={event => setChosen(event.target.value)} style={{ fontSize: '11px' }}>
        <option value="">{setNames.length ? 'Choose a set…' : 'No saved sets'}</option>
        {setNames.map(setName => <option key={setName} value={setName}>{setName}</option>)}
      </select>
      <button type="button" style={smallButton} disabled={!current} onClick={() => loadSet(current, 'replace')}>Load</button>
      <button type="button" style={smallButton} disabled={!current} onClick={() => loadSet(current, 'add')}>Add</button>
      <button type="button" style={smallButton} disabled={!current} onClick={() => deleteSet(current)}>Delete</button>
      <input aria-label="New set name" placeholder="set name" value={name} onChange={event => setName(event.target.value)} style={{ width: '110px', fontSize: '11px' }} />
      <button type="button" style={smallButton} disabled={!name.trim()} onClick={() => { saveSet(name); setName(''); }}>Save selection</button>
    </div>
  );
};

export const SelectionToolsPanel = (props: SelectionToolsProps) => (
  <details className="selection-tools" style={{ marginBottom: '8px' }}>
    <summary style={{ cursor: 'pointer', fontSize: '12px', userSelect: 'none' }}>Select files by… (paths / git / tests / sets)</summary>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }}>
      <PasteSection {...props} />
      <GitSection {...props} />
      <TestsSection {...props} />
      <SetsSection {...props} />
      <InlineNotice message={props.notice} />
    </div>
  </details>
);
