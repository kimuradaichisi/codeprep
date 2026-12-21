// src/features/patch/domain/OmitHealer.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { Result, ok, fail } from '../../../shared/domain/Result';
import { HealerUtils } from './HealerUtils';

export class OmitHealer {
  public heal(original: string, patched: string): Result<{ code: string, diffRatio: number }> {
    const oL = original.split(/\r?\n/);
    const pL = patched.split(/\r?\n/);
    const result: string[] = [];
    let curO = 0;

    for (let i = 0; i < pL.length; i++) {
      if (HealerUtils.isOmitLine(pL[i])) {
        const step = this.healOmitBlock(oL, pL, i, curO, result);
        if (step instanceof Error) return fail(step);
        curO = step.curO;
        i = step.pIdx;
      } else {
        curO = this.appendNonOmitLine(oL, pL[i], curO, result);
      }
    }
    return ok(this.buildHealOutput(oL, result));
  }

  private healOmitBlock(
    oL: string[],
    pL: string[],
    omitIdx: number,
    curO: number,
    result: string[]
  ): { curO: number; pIdx: number } | Error {
    const anchor = this.findNextOriginalAnchor(pL, omitIdx + 1, oL, curO);
    if (anchor) {
      this.applyAnchorMatch(oL, pL, omitIdx, curO, anchor, result);
      return { curO: anchor.oIdx + 1, pIdx: anchor.pIdx };
    }
    if (!this.hasMoreOmits(pL, omitIdx)) {
      // これ以上省略がない場合は、残りのオリジナル行を全て採用しパッチは末尾に追記とみなす
      result.push(...oL.slice(curO));
      return { curO: oL.length, pIdx: omitIdx };
    }
    return new Error(`Anchor line not found: ${this.getMissingLine(pL, omitIdx)}`);
  }

  private applyAnchorMatch(
    oL: string[],
    pL: string[],
    omitIdx: number,
    curO: number,
    anchor: { oIdx: number; pIdx: number },
    result: string[]
  ): void {
    result.push(...oL.slice(curO, anchor.oIdx));
    this.appendIntermediateLines(pL, omitIdx + 1, anchor.pIdx, result);
    this.appendMatchedAnchorLine(oL[anchor.oIdx], pL[anchor.pIdx], result);
  }

  private appendIntermediateLines(pL: string[], start: number, end: number, result: string[]): void {
    for (let j = start; j < end; j++) {
      if (HealerUtils.isOmitLine(pL[j]) || this.isConsecutiveEmptyLine(pL[j], result)) {
        continue;
      }
      result.push(pL[j]);
    }
  }

  private isConsecutiveEmptyLine(line: string, result: string[]): boolean {
    if (line.trim() !== '' || result.length === 0) return false;
    return result[result.length - 1].trim() === '';
  }

  private appendMatchedAnchorLine(origLine: string, patchLine: string, result: string[]): void {
    if (HealerUtils.normalize(origLine) === HealerUtils.normalize(patchLine)) {
      result.push(origLine); // 完全一致の場合はオリジナルのフォーマットを維持
      return;
    }
    // Fuzzy matchの場合、変更内容はパッチのものを優先し、インデントのみオリジナルを引き継ぐ
    const originalIndent = origLine.match(/^\s*/)?.[0] || '';
    result.push(originalIndent + patchLine.trimStart());
  }

  private appendNonOmitLine(oL: string[], patchLine: string, curO: number, result: string[]): number {
    const m = this.findLineInOriginalExact(oL, patchLine, curO, 5);
    if (m !== -1) {
      result.push(oL[m]); // フォーマット維持のためオリジナルを採用
      return m + 1;
    }
    result.push(patchLine);
    return curO;
  }

  private buildHealOutput(oL: string[], result: string[]): { code: string; diffRatio: number } {
    const code = result.join('\n');
    const diffRatio = oL.length === 0 ? (code.length === 0 ? 0 : 2) : Math.abs(oL.length - result.length) / oL.length;
    return { code, diffRatio };
  }

  private findNextOriginalAnchor(pL: string[], pStart: number, oL: string[], oStart: number) {
    return this.findExactAnchorPass(pL, pStart, oL, oStart)
      ?? this.findFuzzyAnchorPass(pL, pStart, oL, oStart);
  }

  private findExactAnchorPass(pL: string[], pStart: number, oL: string[], oStart: number) {
    // Pass 1: Gap (スキップ行) が発生するものを優先して完全一致検索
    for (let i = pStart; i < pL.length; i++) {
      if (HealerUtils.isOmitLine(pL[i])) continue;
      const normT = HealerUtils.normalize(pL[i]);
      if (!normT) continue;

      const oIdx = this.findOriginalGapFirst(oL, oStart, normT);
      if (oIdx !== -1) return { oIdx, pIdx: i };
    }
    return null;
  }

  private findOriginalGapFirst(oL: string[], oStart: number, normT: string): number {
    // まず Gap > 0 のマッチを探す
    for (let k = oStart + 1; k < oL.length; k++) {
      if (HealerUtils.normalize(oL[k]) === normT) return k;
    }
    // 見つからなければ Gap == 0 の直後マッチを許可
    if (oStart < oL.length && HealerUtils.normalize(oL[oStart]) === normT) {
      return oStart;
    }
    return -1;
  }

  private findFuzzyAnchorPass(pL: string[], pStart: number, oL: string[], oStart: number) {
    // Pass 2: 完全一致がない場合は、変更された行と推測してあいまい検索 (Fuzzy match)
    for (let i = pStart; i < pL.length; i++) {
      if (!this.isFuzzyCandidateLine(pL[i])) continue;
      const bestIdx = this.findBestFuzzyLine(oL, oStart, pL[i]);
      if (bestIdx !== -1) return { oIdx: bestIdx, pIdx: i };
    }
    return null;
  }

  private isFuzzyCandidateLine(line: string): boolean {
    if (HealerUtils.isOmitLine(line)) return false;
    const normT = HealerUtils.normalize(line);
    return Boolean(normT && normT.length >= 4);
  }

  private findBestFuzzyLine(oL: string[], oStart: number, patchLine: string): number {
    let bestSim = 0;
    let bestIdx = -1;
    for (let k = oStart; k < oL.length; k++) {
      const sim = HealerUtils.calculateSimilarity(oL[k], patchLine);
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = k;
      }
    }
    return bestSim >= 0.8 ? bestIdx : -1;
  }

  private findLineInOriginalExact(lines: string[], target: string, start: number, limit?: number): number {
    const normT = HealerUtils.normalize(target);
    if (!normT) return -1;
    const end = limit ? Math.min(start + limit, lines.length) : lines.length;
    for (let i = start; i < end; i++) {
      if (HealerUtils.normalize(lines[i]) === normT) return i;
    }
    return -1;
  }

  private hasMoreOmits(pL: string[], idx: number): boolean {
    return pL.slice(idx + 1).some(l => HealerUtils.isOmitLine(l));
  }

  private getMissingLine(pL: string[], idx: number): string {
    const next = pL.slice(idx + 1).find(l => !HealerUtils.isOmitLine(l));
    return next || 'End of file';
  }
}
