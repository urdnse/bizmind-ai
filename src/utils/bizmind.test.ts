import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addModelsToLibrary,
  buildSimulatedResponse,
  filterConversations,
  filterKnowledgeEntries,
  filterModels,
  formatConversationTitle,
  isModelRegisteredForProvider,
  makePlaygroundModelKey,
  maskApiKey,
  parseCustomHeaders,
  parsePlaygroundModelKey,
  validateProviderForm,
} from './bizmind';
import { INITIAL_CONVERSATIONS, INITIAL_KNOWLEDGE, INITIAL_MODELS } from '../data/mockData';

test('maskApiKey protects credentials and handles empty or short keys', () => {
  assert.equal(maskApiKey(''), 'Not configured');
  assert.equal(maskApiKey('short'), '••••••••');
  const masked = maskApiKey('sk-proj-1234567890abcdef');
  assert.equal(masked.startsWith('sk-pro'), true);
  assert.equal(masked.endsWith('cdef'), true);
  assert.equal(masked.includes('1234567890'), false);
});

test('parseCustomHeaders validates JSON objects and rejects malformed input', () => {
  assert.deepEqual(parseCustomHeaders(''), { valid: true, headers: {} });
  assert.deepEqual(parseCustomHeaders('{"X-Tenant":"acme"}'), {
    valid: true,
    headers: { 'X-Tenant': 'acme' },
  });
  assert.equal(parseCustomHeaders('["bad"]').valid, false);
  assert.equal(parseCustomHeaders('{invalid').valid, false);
  assert.equal(parseCustomHeaders('{"X-Count": 42}').valid, false);
});

test('validateProviderForm catches missing required fields, bad URLs, spaces in model IDs, and invalid headers', () => {
  const emptyErrors = validateProviderForm({
    name: '',
    type: 'custom-openai',
    apiFormat: 'openai-compatible',
    baseUrl: '',
    apiKey: '',
    modelId: '',
  });
  assert.ok(emptyErrors.name);
  assert.ok(emptyErrors.baseUrl);
  assert.ok(emptyErrors.apiKey);
  assert.ok(emptyErrors.modelId);

  const invalidDetails = validateProviderForm({
    name: 'My Proxy',
    type: 'custom-openai',
    apiFormat: 'openai-compatible',
    baseUrl: 'ftp://example.com',
    apiKey: '123',
    modelId: 'has space',
    customHeaders: '{oops}',
  });
  assert.ok(invalidDetails.baseUrl);
  assert.ok(invalidDetails.apiKey);
  assert.ok(invalidDetails.modelId);
  assert.ok(invalidDetails.customHeaders);

  const valid = validateProviderForm({
    name: 'Enterprise Gateway',
    type: 'custom-openai',
    apiFormat: 'openai-compatible',
    baseUrl: 'https://llm.enterprise.internal/v1',
    apiKey: 'demo-key-998877',
    modelId: 'enterprise-chat-v1',
    customHeaders: '{"X-Region":"us-east"}',
  });
  assert.deepEqual(valid, {});
});

test('filter helpers accurately narrow models, conversations, and knowledge entries', () => {
  const reasoning = filterModels(INITIAL_MODELS, '', 'all', 'Reasoning');
  assert.ok(reasoning.length >= 2);
  assert.ok(reasoning.every((m) => m.category === 'Reasoning'));

  const groqConvs = filterConversations(INITIAL_CONVERSATIONS, 'feedback', 'prov-groq');
  assert.equal(groqConvs.length, 1);
  assert.equal(groqConvs[0].id, 'conv-2');

  const policies = filterKnowledgeEntries(INITIAL_KNOWLEDGE, 'rotate', 'Policies');
  assert.equal(policies.length, 1);
  assert.equal(policies[0].id, 'kb-4');
});

test('buildSimulatedResponse returns structured demonstration guidance referencing chosen model', () => {
  const reply = buildSimulatedResponse(
    'Help me develop a business strategy',
    'Gemini 2.5 Pro',
    'Google Gemini',
    true,
  );
  assert.equal(reply.includes('Gemini 2.5 Pro'), true);
  assert.equal(reply.includes('Google Gemini'), true);
  assert.equal(reply.includes('Context note'), true);
  assert.equal(formatConversationTitle('help me draft a quarterly marketing plan today'), 'Help me draft a quarterly marketing...');
});

test('multi-model addModelsToLibrary handles single, bulk, duplicates, and cross-provider IDs', () => {
  const providerA = {
    id: 'prov-bnasos',
    name: 'Bnasos',
    status: 'connected' as const,
    isCustom: true,
    defaultModelId: 'claude-fable-5.2',
  };
  const providerB = {
    id: 'prov-other',
    name: 'Other Gateway',
    status: 'connected' as const,
    isCustom: true,
    defaultModelId: 'claude-fable-5.2',
  };

  // Add one model
  const step1 = addModelsToLibrary([], providerA, [
    { modelId: 'claude-fable-5.2', name: 'Claude Fable 5.2' },
  ]);
  assert.equal(step1.added, 1);
  assert.equal(step1.skipped, 0);
  assert.equal(isModelRegisteredForProvider(step1.models, providerA.id, 'claude-fable-5.2'), true);

  // Add all (including duplicate) under same provider
  const step2 = addModelsToLibrary(step1.models, providerA, [
    { modelId: 'claude-fable-5.2', name: 'Claude Fable 5.2' },
    { modelId: 'gpt-6.3-astra', name: 'GPT 6.3 Astra' },
    { modelId: 'gemini-4-carbon', name: 'Gemini 4 Carbon' },
  ]);
  assert.equal(step2.added, 2);
  assert.equal(step2.skipped, 1);
  assert.equal(step2.models.length, 3);

  // Same model ID under a DIFFERENT provider must be allowed
  const step3 = addModelsToLibrary(step2.models, providerB, [
    { modelId: 'claude-fable-5.2', name: 'Claude Fable 5.2 (Other)' },
  ]);
  assert.equal(step3.added, 1);
  assert.equal(step3.skipped, 0);
  assert.equal(step3.models.length, 4);
  assert.equal(isModelRegisteredForProvider(step3.models, providerB.id, 'claude-fable-5.2'), true);
});

test('playground model key preserves exact providerId and modelId with colons', () => {
  const key = makePlaygroundModelKey('prov-openrouter', 'meta-llama/llama-3.3-70b:free');
  const parsed = parsePlaygroundModelKey(key);
  assert.deepEqual(parsed, {
    providerId: 'prov-openrouter',
    modelId: 'meta-llama/llama-3.3-70b:free',
  });
  assert.equal(parsePlaygroundModelKey('invalid-key'), null);
});
