import { useEffect } from 'react';
import { RELATED_MENU_LABELS, type RelatedKind } from '../hooks/relatedFilesActions';

export type RelatedMenuTarget = Readonly<{ projectId: string; relativePath: string; x: number; y: number }>;

const KINDS: readonly RelatedKind[] = ['imports', 'importedBy', 'tests', 'impact'];

const menuStyle = {
  position: 'fixed' as const, zIndex: 1000, minWidth: '220px', padding: '4px 0', background: '#1b2433',
  border: '1px solid #354255', borderRadius: '4px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)', fontSize: '12px',
};
const itemStyle = { display: 'block', width: '100%', textAlign: 'left' as const, padding: '5px 12px', background: 'none', border: 'none', color: '#d6deeb', cursor: 'pointer' };

export const RelatedFilesMenu = ({ target, onPick, onClose }: Readonly<{
  target: RelatedMenuTarget;
  onPick(kind: RelatedKind): void;
  onClose(): void;
}>) => {
  useEffect(() => {
    const close = (event: KeyboardEvent | MouseEvent): void => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      onClose();
    };
    window.addEventListener('keydown', close);
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('mousedown', close);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  return (
    <div role="menu" aria-label={`Related files for ${target.relativePath}`} style={{ ...menuStyle, left: target.x, top: target.y }} onMouseDown={event => event.stopPropagation()}>
      <div style={{ padding: '3px 12px', color: '#9aa7b8', fontSize: '11px', wordBreak: 'break-all' }}>{target.relativePath}</div>
      {KINDS.map(kind => (
        <button key={kind} role="menuitem" type="button" style={itemStyle} onClick={() => { onPick(kind); onClose(); }}>
          {RELATED_MENU_LABELS[kind]}
        </button>
      ))}
    </div>
  );
};
