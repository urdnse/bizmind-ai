import type {
  AIModel,
  AIProvider,
  AppSettings,
  Conversation,
  KnowledgeEntry,
  ProviderType,
} from '../types/bizmind';

export const PROVIDER_PRESETS: Record<
  ProviderType,
  {
    label: string;
    category: string;
    baseUrl: string;
    sampleModel: string;
    apiFormat: 'openai-compatible' | 'gemini-native' | 'custom-rest';
    keyPlaceholder: string;
    description: string;
  }
> = {
  'google-gemini': {
    label: 'Google Gemini',
    category: 'Multimodal & Reasoning',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    sampleModel: 'gemini-2.5-pro',
    apiFormat: 'gemini-native',
    keyPlaceholder: 'YOUR_API_KEY_HERE',
    description: 'Native Gemini format with long context and multimodal reasoning.',
  },
  openai: {
    label: 'OpenAI',
    category: 'General & Coding',
    baseUrl: 'https://api.openai.com/v1',
    sampleModel: 'gpt-4.1',
    apiFormat: 'openai-compatible',
    keyPlaceholder: 'YOUR_API_KEY_HERE',
    description: 'Standard Chat Completions schema for GPT and reasoning families.',
  },
  groq: {
    label: 'Groq',
    category: 'Ultra-Low Latency',
    baseUrl: 'https://api.groq.com/openai/v1',
    sampleModel: 'llama-3.3-70b-versatile',
    apiFormat: 'openai-compatible',
    keyPlaceholder: 'YOUR_API_KEY_HERE',
    description: 'OpenAI-compatible endpoint tuned for fast inference throughput.',
  },
  openrouter: {
    label: 'OpenRouter',
    category: 'Multi-Provider Gateway',
    baseUrl: 'https://openrouter.ai/api/v1',
    sampleModel: 'anthropic/claude-3.7-sonnet',
    apiFormat: 'openai-compatible',
    keyPlaceholder: 'YOUR_API_KEY_HERE',
    description: 'Unified routing layer across dozens of commercial and open models.',
  },
  'together-ai': {
    label: 'Together AI',
    category: 'Open-Weight Hosting',
    baseUrl: 'https://api.together.xyz/v1',
    sampleModel: 'Qwen/Qwen2.5-Coder-32B-Instruct',
    apiFormat: 'openai-compatible',
    keyPlaceholder: 'YOUR_API_KEY_HERE',
    description: 'Dedicated endpoints for open-source coding and enterprise models.',
  },
  'custom-openai': {
    label: 'Custom OpenAI-Compatible API',
    category: 'Self-Hosted / Private Gateway',
    baseUrl: 'https://ai.yourcompany.internal/v1',
    sampleModel: 'bizmind-enterprise-v2',
    apiFormat: 'openai-compatible',
    keyPlaceholder: 'YOUR_API_KEY_HERE',
    description: 'Connect vLLM, LiteLLM, Azure-compatible proxies, or internal endpoints.',
  },
};

export const INITIAL_PROVIDERS: AIProvider[] = [
  {
    id: 'prov-gemini',
    name: 'Google Gemini',
    type: 'google-gemini',
    category: 'Multimodal & Reasoning',
    apiFormat: 'gemini-native',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'DEMO_KEY_NOT_REAL_GEMINI',
    defaultModelId: 'gemini-2.5-pro',
    configuredModels: ['gemini-2.5-pro', 'gemini-2.5-flash'],
    status: 'connected',
    lastTested: '2 minutes ago',
    lastUsed: '14 mins ago',
    latencyLabel: '420 ms',
    monthlyRequests: 14820,
    notes: 'Primary workspace endpoint for strategy synthesis and large document analysis.',
  },
  {
    id: 'prov-openai',
    name: 'OpenAI',
    type: 'openai',
    category: 'General & Coding',
    apiFormat: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'DEMO_KEY_NOT_REAL_OPENAI',
    defaultModelId: 'gpt-4.1',
    configuredModels: ['gpt-4.1', 'o3-mini', 'gpt-4.1-mini'],
    organizationId: 'org-northstar-demo-01',
    status: 'connected',
    lastTested: '18 minutes ago',
    lastUsed: '1 hour ago',
    latencyLabel: '510 ms',
    monthlyRequests: 11240,
    notes: 'Configured with organization header for executive reporting tasks.',
  },
  {
    id: 'prov-groq',
    name: 'Groq',
    type: 'groq',
    category: 'Ultra-Low Latency',
    apiFormat: 'openai-compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKey: 'DEMO_KEY_NOT_REAL_GROQ',
    defaultModelId: 'llama-3.3-70b-versatile',
    configuredModels: ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768'],
    status: 'connected',
    lastTested: '1 hour ago',
    lastUsed: '3 hours ago',
    latencyLabel: '165 ms',
    monthlyRequests: 8490,
    notes: 'Fast-path provider for customer sentiment triage and live drafting.',
  },
  {
    id: 'prov-openrouter',
    name: 'OpenRouter',
    type: 'openrouter',
    category: 'Multi-Provider Gateway',
    apiFormat: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: 'DEMO_KEY_NOT_REAL_OPENROUTER',
    defaultModelId: 'anthropic/claude-3.7-sonnet',
    configuredModels: ['anthropic/claude-3.7-sonnet', 'deepseek/deepseek-r1'],
    customHeaders: '{"HTTP-Referer": "https://bizmind.demo.app", "X-Title": "BizMind AI"}',
    status: 'connected',
    lastTested: '3 hours ago',
    lastUsed: 'Yesterday',
    latencyLabel: '640 ms',
    monthlyRequests: 5930,
    notes: 'Fallback gateway providing cross-vendor redundancy and reasoning models.',
  },
  {
    id: 'prov-together',
    name: 'Together AI',
    type: 'together-ai',
    category: 'Open-Weight Hosting',
    apiFormat: 'openai-compatible',
    baseUrl: 'https://api.together.xyz/v1',
    apiKey: '',
    defaultModelId: 'Qwen/Qwen2.5-Coder-32B-Instruct',
    configuredModels: ['Qwen/Qwen2.5-Coder-32B-Instruct'],
    status: 'not_configured',
    lastTested: 'Not tested',
    lastUsed: 'Never',
    latencyLabel: '—',
    monthlyRequests: 0,
    notes: 'Staged for private open-weight code automation evaluations.',
  },
  {
    id: 'prov-custom-gw',
    name: 'Northstar Private Gateway',
    type: 'custom-openai',
    category: 'Self-Hosted / Private Gateway',
    apiFormat: 'openai-compatible',
    baseUrl: 'https://llm-gateway.northstar.internal/v1',
    apiKey: 'DEMO_KEY_NOT_REAL_GATEWAY',
    defaultModelId: 'northstar-ops-70b',
    configuredModels: ['northstar-ops-70b', 'northstar-policy-qa'],
    customHeaders: '{"X-Workspace-Tier": "enterprise", "X-Region": "eu-west"}',
    status: 'failed',
    lastTested: 'Yesterday at 16:40',
    lastUsed: '2 days ago',
    latencyLabel: 'Timeout',
    monthlyRequests: 1210,
    isCustom: true,
    notes: 'Internal VPN endpoint — re-run test once tunnel credentials rotate.',
  },
];

export const INITIAL_MODELS: AIModel[] = [
  {
    id: 'mod-gem-pro',
    name: 'Gemini 2.5 Pro',
    modelId: 'gemini-2.5-pro',
    providerId: 'prov-gemini',
    providerName: 'Google Gemini',
    category: 'Reasoning',
    contextWindow: '2M tokens',
    availability: 'Available',
    description: 'Flagship analytical model ideal for multi-doc strategy, financial planning, and executive synthesis.',
    speedTier: 'Deep',
  },
  {
    id: 'mod-gem-flash',
    name: 'Gemini 2.5 Flash',
    modelId: 'gemini-2.5-flash',
    providerId: 'prov-gemini',
    providerName: 'Google Gemini',
    category: 'Fast Response',
    contextWindow: '1M tokens',
    availability: 'Available',
    description: 'Balanced speed and accuracy for daily business briefs, summaries, and triage.',
    speedTier: 'Fast',
  },
  {
    id: 'mod-gpt-41',
    name: 'GPT-4.1',
    modelId: 'gpt-4.1',
    providerId: 'prov-openai',
    providerName: 'OpenAI',
    category: 'General Purpose',
    contextWindow: '1M tokens',
    availability: 'Available',
    description: 'Reliable instruction-following model tailored for marketing plans, policies, and structured drafts.',
    speedTier: 'Fast',
  },
  {
    id: 'mod-o3-mini',
    name: 'o3-mini',
    modelId: 'o3-mini',
    providerId: 'prov-openai',
    providerName: 'OpenAI',
    category: 'Reasoning',
    contextWindow: '200K tokens',
    availability: 'Available',
    description: 'Compact deliberate reasoning engine for spreadsheet formulas, ops modeling, and audits.',
    speedTier: 'Deep',
  },
  {
    id: 'mod-gpt-41-mini',
    name: 'GPT-4.1 Mini',
    modelId: 'gpt-4.1-mini',
    providerId: 'prov-openai',
    providerName: 'OpenAI',
    category: 'Fast Response',
    contextWindow: '128K tokens',
    availability: 'Available',
    description: 'High-efficiency model suited for customer replies and quick copy iterations.',
    speedTier: 'Instant',
  },
  {
    id: 'mod-llama-70b',
    name: 'Llama 3.3 70B Versatile',
    modelId: 'llama-3.3-70b-versatile',
    providerId: 'prov-groq',
    providerName: 'Groq',
    category: 'Fast Response',
    contextWindow: '128K tokens',
    availability: 'Available',
    description: 'Ultra-responsive general assistant served on low-latency inference hardware.',
    speedTier: 'Instant',
  },
  {
    id: 'mod-mixtral',
    name: 'Mixtral 8x7B',
    modelId: 'mixtral-8x7b-32768',
    providerId: 'prov-groq',
    providerName: 'Groq',
    category: 'General Purpose',
    contextWindow: '32K tokens',
    availability: 'Available',
    description: 'Mixture-of-experts model optimized for multilingual support and classification.',
    speedTier: 'Instant',
  },
  {
    id: 'mod-claude-sonnet',
    name: 'Claude 3.7 Sonnet',
    modelId: 'anthropic/claude-3.7-sonnet',
    providerId: 'prov-openrouter',
    providerName: 'OpenRouter',
    category: 'Coding',
    contextWindow: '200K tokens',
    availability: 'Available',
    description: 'Nuanced prose and technical implementation quality routed through OpenRouter.',
    speedTier: 'Fast',
  },
  {
    id: 'mod-deepseek-r1',
    name: 'DeepSeek R1',
    modelId: 'deepseek/deepseek-r1',
    providerId: 'prov-openrouter',
    providerName: 'OpenRouter',
    category: 'Reasoning',
    contextWindow: '128K tokens',
    availability: 'Limited',
    description: 'Transparent step-by-step analysis for root-cause and strategic scenario comparisons.',
    speedTier: 'Deep',
  },
  {
    id: 'mod-qwen-coder',
    name: 'Qwen 2.5 Coder 32B',
    modelId: 'Qwen/Qwen2.5-Coder-32B-Instruct',
    providerId: 'prov-together',
    providerName: 'Together AI',
    category: 'Coding',
    contextWindow: '128K tokens',
    availability: 'Offline',
    description: 'Open-weight code specialist waiting on API key configuration in Together AI.',
    speedTier: 'Fast',
  },
  {
    id: 'mod-custom-ops',
    name: 'Northstar Ops 70B',
    modelId: 'northstar-ops-70b',
    providerId: 'prov-custom-gw',
    providerName: 'Northstar Private Gateway',
    category: 'Custom Models',
    contextWindow: '64K tokens',
    availability: 'Limited',
    description: 'Internal domain-adapted operations model hosted behind a custom OpenAI-compatible gateway.',
    speedTier: 'Deep',
  },
  {
    id: 'mod-custom-policy',
    name: 'Northstar Policy QA',
    modelId: 'northstar-policy-qa',
    providerId: 'prov-custom-gw',
    providerName: 'Northstar Private Gateway',
    category: 'Custom Models',
    contextWindow: '32K tokens',
    availability: 'Limited',
    description: 'Fine-tuned retrieval companion for internal SLA, compliance, and procurement policies.',
    speedTier: 'Fast',
  },
];

export const INITIAL_CONVERSATIONS: Conversation[] = [
  {
    id: 'conv-1',
    title: 'Q1 B2B Expansion Strategy',
    providerId: 'prov-gemini',
    providerName: 'Google Gemini',
    modelId: 'gemini-2.5-pro',
    modelName: 'Gemini 2.5 Pro',
    updatedAt: 'Today, 10:42 AM',
    messageCount: 4,
    preview: 'Outlined a 3-pillar market entry framework targeting mid-market logistics teams.',
    messages: [
      {
        id: 'm-101',
        role: 'user',
        content: 'Help me develop a business strategy to expand our SaaS platform into mid-market logistics teams over the next two quarters.',
        timestamp: '10:39 AM',
      },
      {
        id: 'm-102',
        role: 'assistant',
        modelName: 'Gemini 2.5 Pro',
        providerName: 'Google Gemini',
        timestamp: '10:40 AM',
        content: `Here is a focused two-quarter expansion strategy designed for mid-market logistics operators (50–400 employees).

### 1. Narrow the Entry Wedge
Rather than pitching a full platform replacement, lead with **one high-friction workflow**: automated shipment exception triage and carrier invoice reconciliation.

### 2. Channel & Proof Milestones
- **Days 1–45**: Run 3 design-partner pilots with measurable baseline KPIs (hours saved per dispatcher, invoice dispute rate).
- **Days 46–90**: Publish two concise ROI briefs and launch co-webinars with regional freight ERP consultants.
- **Days 91–180**: Introduce annual multi-seat pricing tiers with an onboarding SLA under 10 business days.

### 3. Suggested Pilot Scorecard
\`\`\`json
{
  "targetSegment": "Mid-market logistics (50-400 staff)",
  "pilotDurationWeeks": 6,
  "primaryMetric": "Exception handling time reduced by >= 35%",
  "conversionGoal": "2 of 3 design partners to annual contract"
}
\`\`\`

Would you like me to draft the outbound executive email sequence for the first 25 target accounts?`,
      },
      {
        id: 'm-103',
        role: 'user',
        content: 'Yes, keep it concise and focus on operational ROI rather than AI buzzwords.',
        timestamp: '10:41 AM',
      },
      {
        id: 'm-104',
        role: 'assistant',
        modelName: 'Gemini 2.5 Pro',
        providerName: 'Google Gemini',
        timestamp: '10:42 AM',
        content: `Here is a concise outreach note focused strictly on dispatch capacity and billing accuracy:

**Subject:** Cutting freight invoice disputes without adding headcount

Hi {{FirstName}},

Most ops leads we speak with lose 8–12 hours a week manually reconciling carrier surcharges and chasing shipment exceptions across email threads.

We work with mid-market logistics teams to automate that reconciliation directly against your existing TMS exports—typically cutting exception response time by over 35% in the first six weeks.

Open to a 15-minute walkthrough next Tuesday to compare against your current workflow?

Best,
{{SenderName}}`,
      },
    ],
  },
  {
    id: 'conv-2',
    title: 'Customer Feedback Synthesis',
    providerId: 'prov-groq',
    providerName: 'Groq',
    modelId: 'llama-3.3-70b-versatile',
    modelName: 'Llama 3.3 70B Versatile',
    updatedAt: 'Today, 09:15 AM',
    messageCount: 2,
    preview: 'Clustered 148 Q4 survey responses into pricing clarity, onboarding speed, and export flexibility.',
    messages: [
      {
        id: 'm-201',
        role: 'user',
        content: 'Analyse my customer feedback trends from Q4 enterprise renewals and flag top churn drivers.',
        timestamp: '09:14 AM',
      },
      {
        id: 'm-202',
        role: 'assistant',
        modelName: 'Llama 3.3 70B Versatile',
        providerName: 'Groq',
        timestamp: '09:15 AM',
        content: `Based on the Q4 renewal feedback patterns, three recurring themes account for the majority of friction:

### Top Friction Themes
1. **Onboarding Time (38% of mentions)** — New workspace admins want pre-built templates and a faster provider setup checklist.
2. **Reporting Exports (27% of mentions)** — Finance teams ask for scheduled CSV and executive summary exports without manual formatting.
3. **Seat Tier Transparency (19% of mentions)** — Mid-size teams hesitate when upgrading from 10 to 25 seats due to abrupt tier jumps.

### Recommended Next Actions
- Introduce an interactive **first-run setup checklist** directly inside Overview.
- Ship one-click summary exports with clear date filters before Q1 board cycles.
- Add a flexible **per-seat buffer band** so fast-growing accounts stay predictable.`,
      },
    ],
  },
  {
    id: 'conv-3',
    title: 'Product Launch Marketing Plan',
    providerId: 'prov-openai',
    providerName: 'OpenAI',
    modelId: 'gpt-4.1',
    modelName: 'GPT-4.1',
    updatedAt: 'Yesterday',
    messageCount: 2,
    preview: 'Four-week launch cadence covering positioning, demo video script, and partner kit.',
    messages: [
      {
        id: 'm-301',
        role: 'user',
        content: 'Create a 4-week marketing plan for our custom AI endpoint routing release.',
        timestamp: '4:08 PM',
      },
      {
        id: 'm-302',
        role: 'assistant',
        modelName: 'GPT-4.1',
        providerName: 'OpenAI',
        timestamp: '4:09 PM',
        content: `Here is a structured four-week go-to-market plan for **Custom Endpoint Routing**:

### Week 1 — Narrative & Proof
- Finalize the positioning page around **vendor independence, predictable costs, and key ownership**.
- Record a 90-second product walkthrough showing a custom endpoint test and immediate switch in the Playground.

### Week 2 — Private Beta & Champions
- Grant early access to power users already managing two or more providers.
- Collect two short attributable quotes for the launch email and release notes.

### Week 3 — Public Launch
- Publish the engineering announcement alongside copy-paste configuration examples for OpenRouter, Groq, and self-hosted OpenAI-compatible gateways.
- Host a live Q&A session covering security headers and fallback routing.

### Week 4 — Adoption & Follow-Through
- Send in-app guidance to single-provider workspaces highlighting redundancy benefits.
- Review activation rate (percent of workspaces completing a custom endpoint test).`,
      },
    ],
  },
  {
    id: 'conv-4',
    title: 'Custom Endpoint Header Spec',
    providerId: 'prov-openrouter',
    providerName: 'OpenRouter',
    modelId: 'anthropic/claude-3.7-sonnet',
    modelName: 'Claude 3.7 Sonnet',
    updatedAt: 'Dec 17',
    messageCount: 2,
    preview: 'Defined standardized retry, timeout, and bearer header conventions for internal proxies.',
    messages: [
      {
        id: 'm-401',
        role: 'user',
        content: 'Help me standardize custom header formatting for OpenAI-compatible API gateways.',
        timestamp: '2:20 PM',
      },
      {
        id: 'm-402',
        role: 'assistant',
        modelName: 'Claude 3.7 Sonnet',
        providerName: 'OpenRouter',
        timestamp: '2:21 PM',
        content: `To keep custom gateways predictable across teams, normalize headers as a flat string map and enforce strict allowlisting:

\`\`\`json
{
  "HTTP-Referer": "https://workspace.example.com",
  "X-Title": "BizMind AI Workspace",
  "X-Tenant-Region": "eu-west-1"
}
\`\`\`

### Validation Checklist
- Reject reserved transport headers (\`Host\`, \`Content-Length\`) at configuration time.
- Mask any header key matching \`authorization\`, \`token\`, \`secret\`, or \`key\` in UI previews.
- Record the last connection test timestamp separately from live request logs.`,
      },
    ],
  },
  {
    id: 'conv-5',
    title: 'Internal Policy Audit Brief',
    providerId: 'prov-custom-gw',
    providerName: 'Northstar Private Gateway',
    modelId: 'northstar-ops-70b',
    modelName: 'Northstar Ops 70B',
    updatedAt: 'Dec 15',
    messageCount: 2,
    preview: 'Summarized data retention rules and key rotation intervals for regional compliance review.',
    messages: [
      {
        id: 'm-501',
        role: 'user',
        content: 'Summarize our internal key rotation policy and flag gaps before the quarterly audit.',
        timestamp: '11:02 AM',
      },
      {
        id: 'm-502',
        role: 'assistant',
        modelName: 'Northstar Ops 70B',
        providerName: 'Northstar Private Gateway',
        timestamp: '11:03 AM',
        content: `Summary of key rotation hygiene for the upcoming quarterly review:

- **90-Day Rotation Cadence**: Production API keys require quarterly rotation with a 7-day dual-key grace window.
- **Scoped Organization IDs**: OpenAI and gateway endpoints should carry workspace-level org identifiers to separate billing and audit trails.
- **Open Item**: The private gateway entry currently shows a failed test check following last week's tunnel update; verify credentials before closing the audit checklist.`,
      },
    ],
  },
];

export const INITIAL_KNOWLEDGE: KnowledgeEntry[] = [
  {
    id: 'kb-1',
    title: 'Northstar Advisory Group — Company Profile',
    category: 'Company Profile',
    summary: 'Mission, leadership focus, target industries, and regional operating model.',
    content:
      'Northstar Advisory Group is a B2B operations and technology consultancy serving mid-market logistics, fintech, and industrial SaaS teams across North America and Western Europe. Founded in 2019, our team specializes in workflow automation, analytics governance, and multi-model AI deployment.',
    updatedAt: 'Dec 18, 2026',
    sourceType: 'Structured Note',
  },
  {
    id: 'kb-2',
    title: 'Advisory & Platform Services Catalog',
    category: 'Services & Products',
    summary: 'Core consulting engagements, implementation packages, and SLA response tiers.',
    content:
      'Core offerings include: (1) AI Readiness Assessment (2 weeks), (2) Custom Provider Gateway Architecture (4 weeks), (3) Operations Workflow Automation (6–8 weeks), and (4) Managed Enablement Retainer with quarterly model benchmarking.',
    updatedAt: 'Dec 16, 2026',
    sourceType: 'Document',
    fileSize: '420 KB',
  },
  {
    id: 'kb-3',
    title: 'Client Onboarding & Security FAQs',
    category: 'FAQs',
    summary: 'Common questions on bring-your-own-key setup, custom endpoints, and data ownership.',
    content:
      'Q: Do we have to use a single AI vendor? No — BizMind AI supports switching across Gemini, OpenAI, Groq, OpenRouter, and custom OpenAI-compatible endpoints.\nQ: Are real API keys exposed in the dashboard? Keys remain masked in all UI views and detail drawers.',
    updatedAt: 'Dec 14, 2026',
    sourceType: 'Structured Note',
  },
  {
    id: 'kb-4',
    title: 'Data Retention & API Key Handling Policy',
    category: 'Policies',
    summary: 'Standard rules for masking credentials, rotating keys every 90 days, and audit logs.',
    content:
      'Workspace administrators must rotate external provider keys every 90 days. Custom headers containing secrets must never be stored in plaintext documentation. Exports default to redacted credential formatting.',
    updatedAt: 'Dec 12, 2026',
    sourceType: 'Uploaded File',
    fileSize: '1.1 MB',
  },
  {
    id: 'kb-5',
    title: 'Commercial & Support Contact Directory',
    category: 'Contact Information',
    summary: 'Primary escalation emails, regional offices, and business support hours.',
    content:
      'General Inquiries: hello@northstar-demo.com\nSolutions Architecture: architects@northstar-demo.com\nSecurity & Compliance: security@northstar-demo.com\nSupport Window: Monday–Friday, 08:00–20:00 UTC.',
    updatedAt: 'Dec 10, 2026',
    sourceType: 'Structured Note',
  },
  {
    id: 'kb-6',
    title: 'Q4 Pricing & Enterprise Renewal Terms',
    category: 'Services & Products',
    summary: 'Seat bands, annual commitment discounts, and pilot-to-production conversion guidance.',
    content:
      'Annual agreements include a 15% discount over monthly billing and include dedicated gateway onboarding sessions. Design-partner pilots span 6 weeks with mutually agreed KPI gates.',
    updatedAt: 'Dec 08, 2026',
    sourceType: 'Uploaded File',
    fileSize: '680 KB',
  },
];

export const ACTIVITY_SERIES = [
  { day: 'Mon', requests: 4120, conversations: 184, tokensK: 920 },
  { day: 'Tue', requests: 5280, conversations: 229, tokensK: 1180 },
  { day: 'Wed', requests: 4860, conversations: 211, tokensK: 1090 },
  { day: 'Thu', requests: 6940, conversations: 308, tokensK: 1620 },
  { day: 'Fri', requests: 6320, conversations: 274, tokensK: 1470 },
  { day: 'Sat', requests: 3490, conversations: 148, tokensK: 780 },
  { day: 'Sun', requests: 4680, conversations: 196, tokensK: 1040 },
];

export const MONTHLY_REQUEST_SERIES = [
  { label: 'Jul', requests: 21400, conversations: 910 },
  { label: 'Aug', requests: 24800, conversations: 1040 },
  { label: 'Sep', requests: 27600, conversations: 1180 },
  { label: 'Oct', requests: 32900, conversations: 1390 },
  { label: 'Nov', requests: 37400, conversations: 1580 },
  { label: 'Dec', requests: 41690, conversations: 1824 },
];

export const SENTIMENT_DISTRIBUTION = [
  { name: 'Positive', value: 64, color: '#8B5CF6' },
  { name: 'Neutral', value: 25, color: '#38BDF8' },
  { name: 'Needs Review', value: 11, color: '#6366F1' },
];

export const SUGGESTED_PROMPTS = [
  'Help me develop a business strategy.',
  'Analyse my customer feedback.',
  'Create a marketing plan.',
  'Explain an AI concept.',
  'Help me improve business operations.',
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  workspaceName: 'Northstar Advisory Group',
  userName: 'Elena Vance',
  userRole: 'VP of Operations',
  userEmail: 'elena.vance@northstar-demo.com',
  defaultProviderId: 'prov-gemini',
  defaultModelId: 'gemini-2.5-pro',
  streamResponses: true,
  includeKnowledgeContext: true,
  showCodeLineNumbers: false,
  temperature: 0.4,
  responseLength: 'Balanced',
  saveChatHistory: true,
  maskKeysInExports: true,
  autoTestOnSave: true,
};
