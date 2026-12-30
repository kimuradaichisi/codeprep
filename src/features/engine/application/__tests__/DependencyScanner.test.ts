/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import { DependencyScanner } from '../DependencyScanner';

describe('DependencyScanner', () => {
  const scanner = new DependencyScanner();
  const files = ['src/Service.ts', 'utils/helper.ts', 'a.ts', 'b.ts'];

  it('相対パスのインポートを実在のファイルに解決すること', async () => {
    const content = 'import { Service } from "./Service";\nimport { Helper } from "../utils/helper";';

    expect(await scanner.findDependencies('src/main.ts', content, files)).toEqual(['src/Service.ts', 'utils/helper.ts']);
  });

  it('外部ライブラリのインポートは無視すること', async () => {
    const content = 'import axios from "axios";\nimport { useState } from "react";';

    expect(await scanner.findDependencies('app.tsx', content, files)).toEqual([]);
  });

  it('単一引用符と二重引用符の両方に対応すること', async () => {
    const content = "import { x } from './a';\nimport { y } from \"./b\";";

    expect(await scanner.findDependencies('index.ts', content, files)).toEqual(['a.ts', 'b.ts']);
  });

  it('重複したインポートを排除すること', async () => {
    const content = 'import "./a";\nimport "./a";';

    expect(await scanner.findDependencies('main.ts', content, files)).toEqual(['a.ts']);
  });
});
