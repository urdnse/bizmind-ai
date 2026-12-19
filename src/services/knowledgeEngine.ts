import type { KnowledgeChunk, KnowledgeEntry } from '../types/bizmind';

/**
 * Client-side temporary Knowledge Base processing.
 * Documents are parsed, chunked, and searched locally in the browser.
 * No uploaded files are ever stored on the server.
 */

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_ENTRY_CHARS = 150_000;
export const DEFAULT_CHUNK_SIZE = 900;
export const DEFAULT_CHUNK_OVERLAP = 150;
export const SUPPORTED_EXTENSIONS = ['.txt', '.md', '.csv', '.json'];

export function isSupportedKnowledgeFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function extractTextFromFile(file: File): Promise<string> {
  if (!isSupportedKnowledgeFile(file.name)) {
    throw new Error(
      `Unsupported file format. Supported formats: ${SUPPORTED_EXTENSIONS.join(', ')}.`,
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File exceeds the ${formatByteSize(MAX_UPLOAD_BYTES)} temporary session upload limit.`,
    );
  }
  const text = await file.text();
  if (!text.trim()) {
    throw new Error('The selected file contains no readable text content.');
  }
  return text.length > MAX_ENTRY_CHARS ? text.slice(0, MAX_ENTRY_CHARS) : text;
}

export function chunkKnowledgeEntry(
  entry: KnowledgeEntry,
  chunkSize = DEFAULT_CHUNK_SIZE,
  overlap = DEFAULT_CHUNK_OVERLAP,
): KnowledgeChunk[] {
  const clean = (entry.content || '').trim();
  if (!clean) return [];

  if (clean.length <= chunkSize) {
    return [
      {
        id: `${entry.id}-chunk-0`,
        entryId: entry.id,
        title: entry.title,
        category: entry.category,
        text: clean,
      },
    ];
  }

  const chunks: KnowledgeChunk[] = [];
  const step = Math.max(100, chunkSize - overlap);
  let start = 0;
  let idx = 0;
  while (start < clean.length && idx < 40) {
    const end = Math.min(clean.length, start + chunkSize);
    const slice = clean.slice(start, end).trim();
    if (slice) {
      chunks.push({
        id: `${entry.id}-chunk-${idx}`,
        entryId: entry.id,
        title: entry.title,
        category: entry.category,
        text: slice,
      });
      idx += 1;
    }
    if (end >= clean.length) break;
    start += step;
  }
  return chunks;
}

export function buildKnowledgeChunks(entries: KnowledgeEntry[]): KnowledgeChunk[] {
  const out: KnowledgeChunk[] = [];
  for (const entry of entries) {
    out.push(...chunkKnowledgeEntry(entry));
  }
  return out;
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]{2,}/g) || []);
}

export function retrieveRelevantChunks(
  query: string,
  chunks: KnowledgeChunk[],
  topK = 4,
): KnowledgeChunk[] {
  const qTerms = new Set(tokenize(query));
  if (qTerms.size === 0 || chunks.length === 0) return [];

  const scored: Array<{ score: number; chunk: KnowledgeChunk }> = [];
  for (const chunk of chunks) {
    const titleTokens = tokenize(chunk.title);
    const textTokens = tokenize(chunk.text);
    let score = 0;
    for (const term of qTerms) {
      for (const t of textTokens) {
        if (t === term) score += 1;
      }
      for (const t of titleTokens) {
        if (t === term) score += 2.5;
      }
    }
    if (score > 0) {
      scored.push({ score, chunk });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK).map((s) => s.chunk);
}

export function formatKnowledgeContextForPrompt(chunks: KnowledgeChunk[], maxChars = 6000): string {
  if (chunks.length === 0) return '';
  const sections: string[] = [];
  let total = 0;
  for (const chunk of chunks) {
    const block = `[${chunk.title} — ${chunk.category}]\n${chunk.text}`;
    if (total + block.length > maxChars && sections.length > 0) break;
    sections.push(block);
    total += block.length;
  }
  return sections.join('\n\n---\n\n');
}
