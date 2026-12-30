import { useState } from 'react';

type Notice = Readonly<{ text: string; followsSelection: boolean; keys?: readonly string[] }>;

export type SelectionNotice = Readonly<{
  notice: string | undefined;
  setNotice(text: string): void;
  setSelectionNotice(text: string): void;
}>;

// A selection notice describes one selection: drop it once that selection changes or a search starts.
export const useSelectionNotice = (selectedKeys: readonly string[], isSearching: boolean): SelectionNotice => {
  const [current, setCurrent] = useState<Notice | undefined>(undefined);
  if (current?.followsSelection) {
    if (isSearching || (current.keys && current.keys !== selectedKeys)) setCurrent(undefined);
    else if (!current.keys) setCurrent({ ...current, keys: selectedKeys });
  }
  return {
    notice: current?.text,
    setNotice: text => setCurrent({ text, followsSelection: false }),
    setSelectionNotice: text => setCurrent({ text, followsSelection: true }),
  };
};
