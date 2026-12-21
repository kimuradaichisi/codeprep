import { REQUEST_TEMPLATES, isRequestKind } from '../../../../src/features/repository-context/domain/handoff/RequestTemplates';
import type { OutputPanelProps } from '../types';

const smallButton = { padding: '3px 8px', fontSize: '11px' };
const rowStyle = { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' as const };

const formatTokens = (tokens: number): string => tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : `${tokens}`;

type RequestProps = Pick<OutputPanelProps, 'requestKind' | 'requestText' | 'setRequestKind' | 'setRequestText'>;

const RequestEditor = ({ requestKind, requestText, setRequestKind, setRequestText }: RequestProps) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
    <div style={rowStyle}>
      <span style={{ fontSize: '11px', color: '#9aa7b8' }}>Request</span>
      <select aria-label="Request template" value={requestKind} onChange={event => isRequestKind(event.target.value) && setRequestKind(event.target.value)} style={{ fontSize: '11px' }}>
        {REQUEST_TEMPLATES.map(template => <option key={template.kind} value={template.kind}>{template.label}</option>)}
      </select>
    </div>
    <textarea
      aria-label="Request text"
      placeholder="Optional request placed before the output (copy, save, parts, ZIP README)."
      value={requestText}
      onChange={event => setRequestText(event.target.value)}
      rows={requestText ? 4 : 2}
      style={{ width: '100%', fontSize: '11px', resize: 'vertical' }}
    />
  </div>
);

type PartsProps = Pick<OutputPanelProps, 'partTokenLimit' | 'setPartTokenLimit' | 'partTokenCounts' | 'copyPart' | 'isGenerating'>;

const PartsList = ({ partTokenLimit, setPartTokenLimit, partTokenCounts, copyPart, isGenerating }: PartsProps) => (
  <div style={rowStyle}>
    <span style={{ fontSize: '11px', color: '#9aa7b8' }}>Split</span>
    <input aria-label="Tokens per part" type="number" min={1000} step={1000} value={partTokenLimit} onChange={event => setPartTokenLimit(Number(event.target.value))} style={{ width: '80px', fontSize: '11px' }} />
    <span style={{ fontSize: '11px', color: '#9aa7b8' }}>tokens/part</span>
    {partTokenCounts.length > 1 && partTokenCounts.map((tokens, index) => (
      <button key={index} type="button" style={smallButton} disabled={isGenerating} onClick={() => void copyPart(index)}>
        Copy part {index + 1}/{partTokenCounts.length} (~{formatTokens(tokens)})
      </button>
    ))}
    {partTokenCounts.length === 1 && <span style={{ fontSize: '11px', color: '#9aa7b8' }}>Fits in one part (~{formatTokens(partTokenCounts[0])})</span>}
  </div>
);

export const HandoffSection = (props: OutputPanelProps) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '8px' }}>
    <RequestEditor {...props} />
    <PartsList {...props} />
    <label style={{ ...rowStyle, fontSize: '11px', cursor: 'pointer' }}>
      <input type="checkbox" checked={props.includeZipReadme} onChange={event => props.setIncludeZipReadme(event.target.checked)} style={{ width: 'auto', margin: 0 }} />
      Include README_FOR_LLM.md (file list, tree, request) in ZIP
    </label>
  </div>
);
