import { readFileSync } from 'fs';
import { resolve } from 'path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { createServer } from '../server';

const packageVersion = (): string => {
  const raw = readFileSync(resolve(__dirname, '../../../package.json'), 'utf-8');
  return (JSON.parse(raw) as { version: string }).version;
};

describe('MCP server version', () => {
  it('reports the package.json version in the initialize response', async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const { server } = createServer(process.cwd());
    const client = new Client({ name: 'version-test', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);

    expect(client.getServerVersion()?.version).toBe(packageVersion());

    await client.close();
  });
});
