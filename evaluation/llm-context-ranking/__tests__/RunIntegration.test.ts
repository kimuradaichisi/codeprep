/*
 * Copyright 2026 CodePrep Contributors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as fs from 'fs';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runContextRankingPoc } from '../run';

const tempOutputDir = path.join(__dirname, '..', '__tests_tmp__');

describe('Context Ranking PoC Integration Run', () => {
  beforeEach(() => {
    fs.rmSync(tempOutputDir, { recursive: true, force: true });
  });

  afterEach(() => {
    fs.rmSync(tempOutputDir, { recursive: true, force: true });
  });

  it('runs deterministic baseline with fixture inputs and produces complete artifacts', async () => {
    const fixturesDir = path.join(__dirname, '..', 'fixtures');
    const inspectPath = path.join(fixturesDir, 'inspect-sample.json');
    const relatedPath = path.join(fixturesDir, 'related-sample.json');
    const impactPath = path.join(fixturesDir, 'impact-sample.json');
    const goldPath = path.join(fixturesDir, 'gold-sample.json');

    await runContextRankingPoc([
      '--provider', 'deterministic',
      '--task', 'Assess impact of changes to readConfig',
      '--inspect', inspectPath,
      '--related', relatedPath,
      '--impact', impactPath,
      '--gold', goldPath,
      '--output', tempOutputDir,
    ]);

    expect(fs.existsSync(path.join(tempOutputDir, 'snapshot.json'))).toBe(true);
    expect(fs.existsSync(path.join(tempOutputDir, 'baseline.json'))).toBe(true);
    expect(fs.existsSync(path.join(tempOutputDir, 'comparison.json'))).toBe(true);
    expect(fs.existsSync(path.join(tempOutputDir, 'report.md'))).toBe(true);

    const reportContent = fs.readFileSync(path.join(tempOutputDir, 'report.md'), 'utf-8');
    expect(reportContent).toContain('# CodePrep Context Ranking PoC Evaluation Report');
    expect(reportContent).toContain('**Candidate Pool Coverage (Recall Upper Bound):** 100.0%');
    expect(reportContent).toContain('## Quantitative Comparison Matrix');
    expect(reportContent).toContain('deterministic (deterministic-baseline)');
  });
});
