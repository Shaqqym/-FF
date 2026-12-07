import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Testler aynı veritabanını ve örnek restoranı paylaşır; sırayla çalışsın
    fileParallelism: false,
  },
});
