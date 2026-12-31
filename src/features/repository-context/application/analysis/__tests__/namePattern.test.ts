/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, expect, it } from 'vitest';
import { nameEnd, wholeName } from '../namePattern';

const found = (pattern: string, text: string) => new RegExp(pattern).test(text);

describe('name patterns (#98)', () => {
  it.each(['order$x', 'order$', '$order', 'a$order$b'])('does not take %s for order', (other) => {
    expect(found(wholeName('order', 'src/a.ts'), `use(${other});`)).toBe(false);
  });

  it.each(['order;', 'x.order', '`${order}`'])('finds order in %s', (text) => {
    expect(found(wholeName('order', 'src/a.ts'), text)).toBe(true);
  });

  it('keeps matching a $ reference outside JavaScript and TypeScript', () => {
    expect(found(wholeName('order', 'run.sh'), 'echo $order')).toBe(true);
  });

  it('ends a declared name before a $', () => {
    expect(found(`const\\s+${nameEnd('order')}`, 'const order$x')).toBe(false);
  });
});
