import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SelectionUseCase } from '../application/SelectionUseCase';
import { Selection } from '../domain/Selection';
import { ISelectionRepository } from '../domain/ISelectionRepository';
import { IFileValidator } from '../domain/IFileValidator';
import { ok } from '../../../shared/domain/Result';

describe('SelectionUseCase', () => {
  let useCase: SelectionUseCase;
  let selection: Selection;
  let repository: ISelectionRepository;
  let validator: IFileValidator;

  beforeEach(() => {
    selection = new Selection();
    repository = {
      savePaths: vi.fn(),
      loadPaths: vi.fn(),
      getPresetList: vi.fn(),
      addToPresetList: vi.fn(),
    };
    validator = {
      exists: vi.fn().mockResolvedValue(true),
      isExcluded: vi.fn().mockReturnValue(false),
    };
    useCase = new SelectionUseCase(selection, repository, validator);
  });

  it('プリセットを保存できること', async () => {
    selection.set('file1.ts', true);
    await useCase.savePreset('test-preset');

    expect(repository.savePaths).toHaveBeenCalledWith('test-preset', ['file1.ts']);
    expect(repository.addToPresetList).toHaveBeenCalledWith('test-preset');
  });

  it('プリセットをロードできること', async () => {
    vi.mocked(repository.loadPaths).mockResolvedValue(['valid.ts', 'invalid.ts', 'excluded.ts']);
    vi.mocked(validator.exists).mockImplementation(async (p) => p !== 'invalid.ts');
    vi.mocked(validator.isExcluded).mockImplementation((p) => p === 'excluded.ts');

    const result = await useCase.loadPreset('test-preset');

    expect(result).toBe(true);
    expect(selection.has('valid.ts')).toBe(true);
    expect(selection.has('invalid.ts')).toBe(false);
    expect(selection.has('excluded.ts')).toBe(false);
    expect(selection.count).toBe(1);
  });

  it('階層構造を持つファイル群を全選択できること', async () => {
    const wsRepo = { getAllFiles: vi.fn().mockResolvedValue(['src/a.ts', 'docs/b.md']) };
    await useCase.selectAll(wsRepo);
    
    // 期待されるパス: 'src/a.ts', 'src', 'docs/b.md', 'docs'
    expect(selection.count).toBe(4);
    expect(selection.has('src/a.ts')).toBe(true);
    expect(selection.has('src')).toBe(true);
    expect(selection.has('docs/b.md')).toBe(true);
    expect(selection.has('docs')).toBe(true);
  });

  it('ディレクトリを含めて選択を反転できること', async () => {
    const wsRepo = { getAllFiles: vi.fn().mockResolvedValue(['src/a.ts', 'src/b.ts']) };
    // 最初は src/a.ts と src のみが選択されている状態
    selection.set('src/a.ts', true);
    selection.set('src', true);
    
    await useCase.invertSelection(wsRepo);
    
    // 全パスは ['src/a.ts', 'src/b.ts', 'src']
    // 反転後は 'src/b.ts' のみが選択されているはず
    expect(selection.has('src/a.ts')).toBe(false);
    expect(selection.has('src')).toBe(false);
    expect(selection.has('src/b.ts')).toBe(true);
    expect(selection.count).toBe(1);
  });

  const listing = (...files: string[]) => ({ getAllFiles: vi.fn().mockResolvedValue(files) });

  it('grep は、ファイル一覧にないファイル（除外対象）を選ばないこと', async () => {
    const searchRepo = { search: vi.fn().mockResolvedValue(['.env', 'k.pem', 'src/a.ts']) };

    expect(await useCase.selectByGrep(searchRepo, 'x', listing('src/a.ts', 'src/b.ts'))).toBe(1);
    expect(selection.getPaths().sort()).toEqual(['src', 'src/a.ts']);
  });

  it('Git の変更ファイルは、除外対象と一覧にないパスを選ばないこと', async () => {
    const gitClient = { getModifiedFiles: vi.fn().mockResolvedValue(ok(['.env', 'deleted.ts', 'new/', 'src/b.ts'])) };

    await useCase.selectModifiedFiles(gitClient as any, '/root', listing('new/a.ts', 'src/b.ts'));

    expect(selection.getPaths().sort()).toEqual(['src', 'src/b.ts']);
  });

  it('Gitで変更されたファイルを選択できること', async () => {
    const gitClient = {
      getModifiedFiles: vi.fn().mockResolvedValue(ok(['mod.ts'])),
      getDiff: vi.fn(),
      findRelatedTests: vi.fn().mockResolvedValue(ok([]))
    };
    await useCase.selectModifiedFiles(gitClient as any, '/root', listing('mod.ts'));
    expect(selection.has('mod.ts')).toBe(true);
    expect(selection.count).toBe(1);
  });

  it('should update directory selection recursively including subdirectories', async () => {
    // 構造: dir/sub/a.ts
    const mockRepo = {
        getFilesUnder: vi.fn().mockResolvedValue(['dir/sub/a.ts'])
    };
    await useCase.updateDirectorySelection(mockRepo as any, 'dir', true);
    
    expect(mockRepo.getFilesUnder).toHaveBeenCalledWith('dir');
    // 'dir/sub/a.ts', 'dir/sub', 'dir' の3つが選択されるはず
    expect(selection.count).toBe(3);
    expect(selection.has('dir/sub/a.ts')).toBe(true);
    expect(selection.has('dir/sub')).toBe(true);
    expect(selection.has('dir')).toBe(true);
  });

  it('Grep結果に基づいてファイルとその親ディレクトリを選択できること', async () => {
    const searchRepo = { search: vi.fn().mockResolvedValue(['src/components/Button.tsx']) };
    const count = await useCase.selectByGrep(searchRepo as any, 'button', listing('src/components/Button.tsx'));

    expect(count).toBe(1);
    expect(selection.has('src/components/Button.tsx')).toBe(true);
    expect(selection.has('src/components')).toBe(true);
    expect(selection.has('src')).toBe(true);
  });

  it('Git変更に関連するテストファイルも含めて選択できること', async () => {
    const gitClient = {
      getModifiedFiles: vi.fn().mockResolvedValue(ok(['src/logic.ts'])),
      getDiff: vi.fn(),
      findRelatedTests: vi.fn().mockResolvedValue(ok(['tests/logic.test.ts']))
    };
    await useCase.selectModifiedFiles(gitClient as any, '/root', listing('src/logic.ts', 'tests/logic.test.ts'), true); // tests = true
    
    expect(selection.has('src/logic.ts')).toBe(true);
    expect(selection.has('tests/logic.test.ts')).toBe(true);
  });

});

