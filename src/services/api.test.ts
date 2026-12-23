import test from 'node:test';
import assert from 'node:assert/strict';
import { streamChatMessage } from './api';

test('first done finishes an open stream and ignores replayed events', { timeout: 2000 }, async t => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      const event = 'event: delta\ndata: {"text":"Hello"}\n\nevent: done\ndata: {"content":"Hello"}\n\n';
      controller.enqueue(new TextEncoder().encode(event + event));
    },
    cancel() { cancelled = true; },
  });
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }));
  let draft = '';
  const reply = await streamChatMessage('/api/chat/stream', { message: 'Hi' }, {
    onDelta: text => { draft += text; },
  });
  assert.equal(draft, 'Hello');
  assert.equal(reply.content, 'Hello');
  assert.equal(cancelled, true);
});
