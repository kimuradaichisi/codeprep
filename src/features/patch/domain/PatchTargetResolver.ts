import { PatchCandidate, ResolvedPatch } from './PatchCandidate';

type MatchState = {
    targetPath?: string;
    confidence: number;
    reasons: string[];
};

export class PatchTargetResolver {
    resolve(candidate: PatchCandidate, workspaceFiles: string[], recentFiles: string[] = []): ResolvedPatch {
        const state = this.matchByPathHint(candidate.pathHint, workspaceFiles);
        this.applyRecentnessBonus(state, recentFiles);
        this.applyFallbacks(state, workspaceFiles, recentFiles);

        return {
            candidate,
            targetPath: state.targetPath,
            // 表示用に信頼度を 100 で上限クリップする
            confidence: Math.min(state.confidence, 100),
            reasons: state.reasons,
        };
    }

    private matchByPathHint(pathHint: string | undefined, workspaceFiles: string[]): MatchState {
        if (!pathHint) return { confidence: 0, reasons: [] };

        const exact = workspaceFiles.find(f => f === pathHint);
        if (exact) {
            return { targetPath: exact, confidence: 80, reasons: ['path exact match'] };
        }

        const suffix = workspaceFiles.find(f => f.endsWith(pathHint));
        if (suffix) {
            return { targetPath: suffix, confidence: 60, reasons: ['path suffix match'] };
        }

        return { confidence: 0, reasons: [] };
    }

    private applyRecentnessBonus(state: MatchState, recentFiles: string[]): void {
        if (!state.targetPath || recentFiles.length === 0) return;

        const idx = recentFiles.findIndex(r => r === state.targetPath);
        if (idx < 0) return;

        const bonus = Math.max(20 - idx * 2, 5);
        state.confidence += bonus;
        state.reasons.push('recentness bonus');
    }

    private applyFallbacks(state: MatchState, workspaceFiles: string[], recentFiles: string[]): void {
        if (state.targetPath) return;

        if (recentFiles.length > 0) {
            state.targetPath = recentFiles[0];
            state.confidence += Math.max(40 - 0 * 3, 5);
            state.reasons.push('recent file fallback');
            return;
        }

        if (workspaceFiles.length === 1) {
            state.targetPath = workspaceFiles[0];
            state.confidence += 10;
            state.reasons.push('single workspace file fallback');
            return;
        }

        state.reasons.push('no target inferred');
    }
}
