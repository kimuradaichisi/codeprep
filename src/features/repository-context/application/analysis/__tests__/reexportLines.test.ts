import { describe, expect, it } from 'vitest';
import { findReexportLine } from '../reexportLines';

const find = (content: string, startLine = 1) =>
  findReexportLine([{ startLine, content }], 'order', (specifier) => specifier === './a');

describe('findReexportLine', () => {
  it('finds a re-export on the second of consecutive matching lines, with its line number', () => {
    expect(find("// order barrel\nexport { order } from './a';\n", 4)).toEqual({
      exportedName: 'order',
      specifier: './a',
      lineNumber: 5,
    });
  });

  it('keeps the result for a re-export on the first line', () => {
    expect(find("export { order as total } from './a';\n// order")).toMatchObject({
      exportedName: 'total',
      lineNumber: 1,
    });
  });

  it('still finds a statement written over several matching lines', () => {
    expect(find("export { order, // order\n  orderId } from './a';")).toMatchObject({ lineNumber: 1 });
  });

  it('skips a line whose specifier is not accepted and takes a later one', () => {
    expect(find("export { order } from './b';\nexport { order } from './a';")).toMatchObject({ specifier: './a' });
  });

  it.each(['', '// order', "import { order } from './a';"])('finds nothing in %j', (content) => {
    expect(find(content)).toBeUndefined();
  });
});
