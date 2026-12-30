// apps/desktop/renderer/components/TokenLimitAlert.tsx
/** Why an action that sends the token limit is not available. */
export const TokenLimitAlert = ({ action }: Readonly<{ action: string }>) => (
  <div role="alert" style={{ color: '#f87171', fontSize: '11px' }}>
    Enter a token limit greater than 0 to {action}.
  </div>
);
