import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_SCHEMA_VERSION,
  SESSION_STORAGE_KEY,
  computeSessionAnalytics,
  createDefaultSessionState,
  loadSessionState,
  resetSessionState,
  saveSessionState,
} from './sessionStore';
import {
  buildKnowledgeChunks,
  formatKnowledgeContextForPrompt,
  retrieveRelevantChunks,
} from './knowledgeEngine';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('sessionStore saves, loads, and resets versioned session state', () => {
  const storage = createMemoryStorage();
  const initial = createDefaultSessionState();
  initial.conversations = [
    {
      id: 'conv-1',
      title: 'Test Thread',
      providerId: 'prov-1',
      providerName: 'OpenAI',
      modelId: 'gpt-4.1-mini',
      modelName: 'gpt-4.1-mini',
      updatedAt: new Date().toISOString(),
      messageCount: 1,
      preview: 'Hello',
      messages: [{ id: 'm1', role: 'user', content: 'Hello', timestamp: '10:00 AM' }],
    },
  ];
  const saved = saveSessionState(initial, storage);
  assert.equal(saved.ok, true);

  const loaded = loadSessionState(storage);
  assert.equal(loaded.version, SESSION_SCHEMA_VERSION);
  assert.equal(loaded.conversations.length, 1);
  assert.equal(loaded.conversations[0].title, 'Test Thread');

  const cleared = resetSessionState(storage);
  assert.equal(cleared.conversations.length, 0);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), null);
});

test('sessionStore safely recovers from corrupted or outdated schema data', () => {
  const storage = createMemoryStorage();
  storage.setItem(SESSION_STORAGE_KEY, '{not-valid-json');
  const recovered = loadSessionState(storage);
  assert.equal(recovered.version, SESSION_SCHEMA_VERSION);
  assert.equal(recovered.conversations.length, 0);

  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ version: 999, conversations: ['bad'] }));
  const mismatch = loadSessionState(storage);
  assert.equal(mismatch.version, SESSION_SCHEMA_VERSION);
  assert.equal(mismatch.conversations.length, 0);
});

test('computeSessionAnalytics aggregates strictly current-session metrics', () => {
  const stats = computeSessionAnalytics([
    {
      id: 'e1',
      providerId: 'p1',
      providerName: 'OpenAI',
      modelId: 'gpt-4.1-mini',
      requestType: 'chat',
      status: 'success',
      latencyMs: 200,
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      timestamp: new Date().toISOString(),
    },
    {
      id: 'e2',
      providerId: 'p1',
      providerName: 'OpenAI',
      modelId: 'gpt-4.1-mini',
      requestType: 'chat',
      status: 'error',
      latencyMs: 400,
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      timestamp: new Date().toISOString(),
    },
  ]);
  assert.equal(stats.totalRequests, 2);
  assert.equal(stats.successful, 1);
  assert.equal(stats.failed, 1);
  assert.equal(stats.successRate, 50);
  assert.equal(stats.avgLatencyMs, 300);
  assert.equal(stats.totalTokens, 150);
});

test('knowledgeEngine chunks and retrieves relevant context locally', () => {
  const chunks = buildKnowledgeChunks([
    {
      id: 'kb-a',
      title: 'Security Key Policy',
      category: 'Policies',
      summary: 'Key rotation rules',
      content: 'Rotate API keys every 90 days and never commit secrets to Git.',
      updatedAt: 'Dec 19, 2026',
      sourceType: 'Structured Note',
    },
    {
      id: 'kb-b',
      title: 'Support Hours',
      category: 'Contact Information',
      summary: 'Support window',
      content: 'Support is available Monday through Friday.',
      updatedAt: 'Dec 19, 2026',
      sourceType: 'Structured Note',
    },
  ]);
  assert.ok(chunks.length >= 2);
  const matches = retrieveRelevantChunks('rotate API keys', chunks, 1);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].entryId, 'kb-a');
  const formatted = formatKnowledgeContextForPrompt(matches);
  assert.equal(formatted.includes('Security Key Policy'), true);
});
