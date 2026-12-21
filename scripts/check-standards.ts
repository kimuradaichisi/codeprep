import * as ts from 'typescript';
import * as fs from 'node:fs';
import { execSync } from 'node:child_process';
import { globSync } from 'glob';

const CONFIG = {
    maxFileLines: 300,
    maxMethodLines: 30,
    maxComplexity: 5,
    maxConstructorArgs: 4
};

// VSCode 拡張 Application 層の既知レガシー違反（Phase 2b で段階解消予定・新規追加禁止）
const LEGACY_DDD_EXEMPTIONS = new Set<string>([
    'src/features/patch/application/PatchUseCase.ts',
    'src/features/selection/application/ClipboardSelectionUseCase.ts',
    'src/features/selection/application/SelectionOptionsUseCase.ts',
    'src/features/selection/application/SelectionUseCase.ts',
    'src/features/ui/application/UIController.ts',
]);

const NODE_BUILTIN_PATTERN = /^(?:node:)?(?:fs|path|child_process|crypto|os|net|http|https|stream|zlib|url)(?:\/|$)/;

function normalizePosix(filePath: string): string {
    return filePath.replace(/\\/g, '/');
}

function detectLayer(posixPath: string): 'domain' | 'application' | 'other' {
    if (posixPath.includes('/domain/')) return 'domain';
    if (posixPath.includes('/application/')) return 'application';
    return 'other';
}

function checkImportBoundary(filePath: string, posixPath: string, specifier: string, line: number): number {
    if (LEGACY_DDD_EXEMPTIONS.has(posixPath)) return 0;
    const layer = detectLayer(posixPath);
    if (layer === 'other') return 0;

    if (specifier === 'vscode') {
        console.error(`❌ [DDD Boundary] ${filePath}:${line} - ${layer} 層から 'vscode' への依存は禁止です`);
        return 1;
    }
    if (layer === 'domain' && NODE_BUILTIN_PATTERN.test(specifier)) {
        console.error(`❌ [DDD Boundary] ${filePath}:${line} - domain 層から Node.js 組み込み '${specifier}' への依存は禁止です`);
        return 1;
    }
    if (layer === 'domain' && /(?:^|\/)(?:infrastructure|application)(?:\/|$)/.test(specifier)) {
        console.error(`❌ [DDD Boundary] ${filePath}:${line} - domain 層から上位層 '${specifier}' への逆依存は禁止です`);
        return 1;
    }
    if (layer === 'application' && /(?:^|\/)infrastructure(?:\/|$)/.test(specifier)) {
        console.error(`❌ [DDD Boundary] ${filePath}:${line} - application 層から infrastructure 層 '${specifier}' への直接依存は禁止です`);
        return 1;
    }
    return 0;
}

function checkMethodNode(sourceFile: ts.SourceFile, filePath: string, node: ts.Node): number {
    let violations = 0;
    const start = sourceFile.getLineAndCharacterOfPosition(node.getStart());
    const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd());
    const methodLines = end.line - start.line;

    if (methodLines > CONFIG.maxMethodLines) {
        const name = ts.isConstructorDeclaration(node) ? 'constructor' : (node as ts.MethodDeclaration | ts.FunctionDeclaration).name?.getText();
        console.error(`❌ [Method Length] ${filePath}:${start.line + 1} - ${name}: ${methodLines} lines`);
        violations++;
    }
    if (ts.isConstructorDeclaration(node) && node.parameters.length > CONFIG.maxConstructorArgs) {
        console.error(`❌ [Constructor Args] ${filePath}: ${node.parameters.length} args (Max: ${CONFIG.maxConstructorArgs})`);
        violations++;
    }
    return violations;
}

function analyzeFile(filePath: string): number {
    const content = fs.readFileSync(filePath, 'utf8');
    const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);
    const posixPath = normalizePosix(filePath);
    let violations = 0;

    const lineCount = content.split(/\r?\n/).length;
    if (lineCount > CONFIG.maxFileLines) {
        console.error(`❌ [File Length] ${filePath}: ${lineCount} lines (Max: ${CONFIG.maxFileLines})`);
        violations++;
    }

    function walk(node: ts.Node) {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
            const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            violations += checkImportBoundary(filePath, posixPath, node.moduleSpecifier.text, line);
        } else if (ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isConstructorDeclaration(node)) {
            violations += checkMethodNode(sourceFile, filePath, node);
        }
        ts.forEachChild(node, walk);
    }

    walk(sourceFile);
    return violations;
}

function getChangedFiles(): string[] {
    try {
        const output = execSync('git status -s', { encoding: 'utf8' });
        return output
            .split(/\r?\n/)
            .map(line => line.replace(/^..\s+/, '').trim())
            .filter(f => (f.startsWith('src/') || f.startsWith('apps/')) && (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.includes('.test.') && fs.existsSync(f));
    } catch {
        return [];
    }
}

function resolveTargetFiles(): string[] {
    const args = process.argv.slice(2);
    if (args.includes('--changed')) {
        return getChangedFiles();
    }
    const specificFiles = args.filter(a => !a.startsWith('--'));
    if (specificFiles.length > 0) {
        return specificFiles.filter(f => fs.existsSync(f));
    }
    return globSync(['src/**/*.ts', 'apps/**/*.ts', 'apps/**/*.tsx'], {
        ignore: ['**/*.test.ts', '**/*.test.tsx', '**/dist/**', '**/node_modules/**']
    }).map(f => f.toString());
}

const targetFiles = resolveTargetFiles();
console.log(`Checking code standards (${targetFiles.length} files)...`);
const totalViolations = targetFiles.reduce((sum, file) => sum + analyzeFile(file), 0);
console.log('Standards check completed.');
if (totalViolations > 0) {
    process.exitCode = 1;
}
