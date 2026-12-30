import { describe, it, expect, beforeEach } from 'vitest';
import { OutputEngine } from '../../features/engine/domain/OutputEngine';
import { SkeletonService } from '../../features/engine/infrastructure/SkeletonService';

describe('Robustness Edge Cases', () => {
    
    describe('OutputEngine Resilience', () => {
        let engine: OutputEngine;
        let skeletonService: SkeletonService;

        beforeEach(() => {
            skeletonService = new SkeletonService();
            engine = new OutputEngine(skeletonService);
        });

        it('空のファイルリストが渡された場合、適切な空文字またはヘッダーのみを返却する', async () => {
            const result = engine.generate([], { format: 'markdown', includeMetadata: true, outputMode: 'everything' } as any, 'Instruction');
            expect(result.content).toContain('Instruction');
            expect(result.content).not.toContain('File:');
        });

        it('巨大なファイルをシミュレートしてもヒープエラーにならず処理されること', async () => {
            const hugeContent = 'a'.repeat(1024 * 1024); // 1MB
            const files = [{ path: 'huge.ts', content: hugeContent }];
            const result = engine.generate(files, { format: 'markdown', includeMetadata: true, outputMode: 'everything' } as any);
            expect(result.content).toContain('huge.ts');
            expect(result.content.length).toBeGreaterThan(1024 * 1024);
        });
    });

    describe('OutputEngine Advanced Edge Cases', () => {
        let engine: OutputEngine;
        let skeletonService: SkeletonService;
        const options = { format: 'markdown', includeMetadata: true, outputMode: 'everything' } as any;

        beforeEach(() => {
            skeletonService = new SkeletonService();
            engine = new OutputEngine(skeletonService);
        });

        it('コンテンツ内に多重バッククォートがある場合、デリミタが自動的に拡張されること', () => {
            // 4連バッククォートを含むコンテンツ
            const files = [{ path: 'edge.md', content: '````\nQuadruple backticks\n````' }];
            const result = engine.generate(files, options);
            
            // デリミタは 5連以上になっているはず
            expect(result.content).toContain('`````');
            expect(result.content).toContain('````\nQuadruple backticks\n````');
        });

        it('JSON出力時、ファイル名や内容に含まれる特殊文字が正しくエスケープされること', () => {
            const files = [{ path: 'quote"&<>.ts', content: 'content with "quotes" and <tags>' }];
            const result = engine.generate(files, { ...options, format: 'json' });
            
            const json = JSON.parse(result.content);
            expect(json.repository[0].path).toBe('quote"&<>.ts');
            expect(json.repository[0].content).toBe('content with "quotes" and <tags>');
        });

        it('XML出力時、特殊文字が実体参照に変換されること', () => {
            const files = [{ path: 'test.ts', content: 'if (a < b && b > c)' }];
            const result = engine.generate(files, { ...options, format: 'xml' });
            
            // 簡易的なチェック（XMLライブラリを使っている場合は自動でされるはず）
            expect(result.content).toContain('if (a &lt; b &amp;&amp; b &gt; c)');
        });
    });
});
