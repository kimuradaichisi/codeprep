/*
 * Copyright 2026 CodePrep Contributors
 */
export interface ISkeletonGenerator {
  generateSkeleton(filename: string, code: string): string;
}
