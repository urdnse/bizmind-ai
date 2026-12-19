import React, { useState } from 'react';
import {
  Edit3,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { KnowledgeCategory, KnowledgeEntry } from '../../types/bizmind';
import { filterKnowledgeEntries } from '../../utils/bizmind';

interface KnowledgeBaseViewProps {
  entries: KnowledgeEntry[];
  onSaveEntry: (entry: KnowledgeEntry) => void;
  onDeleteEntry: (entry: KnowledgeEntry) => void;
}

const CATEGORIES: KnowledgeCategory[] = [
  'Company Profile',
  'Services & Products',
  'FAQs',
  'Policies',
  'Contact Information',
];

export const KnowledgeBaseView: React.FC<KnowledgeBaseViewProps> = ({
  entries,
  onSaveEntry,
  onDeleteEntry,
}) => {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<KnowledgeCategory | 'All'>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeCategory>('Company Profile');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [formError, setFormError] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');

  const filtered = filterKnowledgeEntries(entries, query, categoryFilter);

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setCategory('Company Profile');
    setSummary('');
    setContent('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (entry: KnowledgeEntry) => {
    setEditing(entry);
    setTitle(entry.title);
    setCategory(entry.category);
    setSummary(entry.summary);
    setContent(entry.content);
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setFormError('Title and content details are required.');
      return;
    }

    onSaveEntry({
      id: editing?.id || `kb-${Date.now()}`,
      title: title.trim(),
      category,
      summary: summary.trim() || content.trim().slice(0, 110),
      content: content.trim(),
      updatedAt: 'Just now',
      sourceType: editing?.sourceType || 'Structured Note',
      fileSize: editing?.fileSize,
    });
    setModalOpen(false);
  };

  const handleMockUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFileName.trim()) return;
    onSaveEntry({
      id: `kb-up-${Date.now()}`,
      title: selectedFileName.trim().replace(/\.[^.]+$/, ''),
      category,
      summary: `Uploaded demonstration reference file (${selectedFileName.trim()}).`,
      content: `This placeholder document represents business context imported from "${selectedFileName.trim()}". Use Edit to customize summary instructions for assistant conversations.`,
      updatedAt: 'Just now',
      sourceType: 'Uploaded File',
      fileSize: '340 KB',
    });
    setSelectedFileName('');
    setUploadOpen(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Knowledge Base
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            Organize company profile, services, FAQs, policies, and contacts to ground future conversations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-violet-400/25 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-violet-500/10 dark:text-violet-100 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload Document
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Information
          </button>
        </div>
      </div>

      {/* Category Summary Row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {CATEGORIES.map((cat) => {
          const count = entries.filter((e) => e.category === cat).length;
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(active ? 'All' : cat)}
              className={`rounded-2xl border p-4 text-left transition-colors ${
                active
                  ? 'border-violet-500 bg-violet-600/15 dark:bg-violet-600/20'
                  : 'biz-surface hover:border-violet-400/35'
              }`}
            >
              <div className="text-xs font-medium text-slate-500 dark:text-[#A1A1AA]">{cat}</div>
              <div className="mt-1.5 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {count}
              </div>
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search business knowledge notes..."
            aria-label="Search knowledge base"
            className="w-full rounded-xl border border-violet-400/20 bg-[var(--bg-card)] py-2.5 pl-9 pr-3.5 text-sm text-slate-950 outline-none placeholder:text-slate-400 focus:border-violet-500 dark:text-white"
          />
        </div>

        {categoryFilter !== 'All' && (
          <button
            type="button"
            onClick={() => setCategoryFilter('All')}
            className="self-start text-xs font-medium text-violet-600 hover:underline dark:text-violet-300"
          >
            Showing {categoryFilter} · Reset filter
          </button>
        )}
      </div>

      {/* Entries Grid */}
      {filtered.length === 0 ? (
        <div className="biz-surface rounded-2xl p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            No knowledge entries found
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            Add a new business note or upload a placeholder document to get started.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {filtered.map((entry) => (
            <article key={entry.id} className="biz-surface flex flex-col justify-between rounded-2xl p-6">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#9E98B3]">
                    <FileText className="h-3.5 w-3.5 text-violet-500 dark:text-violet-300" aria-hidden="true" />
                    <span>{entry.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.sourceType}</span>
                    {entry.fileSize && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{entry.fileSize}</span>
                      </>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-500 dark:text-[#8E89A0]">
                    {entry.updatedAt}
                  </span>
                </div>

                <h2 className="mt-3 font-display text-lg font-semibold text-slate-950 dark:text-white">
                  {entry.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-[#CFCBE0]">
                  {entry.summary}
                </p>
                <p className="mt-3 line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-slate-500 dark:text-[#9E98B3]">
                  {entry.content}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-violet-400/12 pt-4">
                <button
                  type="button"
                  onClick={() => openEdit(entry)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/20 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-violet-500/10 dark:text-[#CFCBE0]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteEntry(entry)}
                  aria-label={`Delete ${entry.title}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="kb-modal-title">
          <div className="biz-surface w-full max-w-lg rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <h2 id="kb-modal-title" className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {editing ? 'Edit Knowledge Entry' : 'Add Business Information'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-500 hover:bg-violet-500/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label htmlFor="kb-title" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                  Title
                </label>
                <input
                  id="kb-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setFormError('');
                  }}
                  placeholder="e.g. Refund & SLA Policy"
                  className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="kb-category" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                  Category
                </label>
                <select
                  id="kb-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                  className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="kb-summary" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                  Short Summary
                </label>
                <input
                  id="kb-summary"
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="One-line summary for quick reference"
                  className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="kb-content" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                  Content Details
                </label>
                <textarea
                  id="kb-content"
                  rows={5}
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    setFormError('');
                  }}
                  placeholder="Paste policies, service descriptions, FAQs, or key contacts..."
                  className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-violet-500 dark:text-white"
                />
              </div>

              {formError && <p className="text-xs text-rose-500">{formError}</p>}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-violet-400/20 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Document UI Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="kb-upload-title">
          <div className="biz-surface w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <h2 id="kb-upload-title" className="font-display text-lg font-bold text-slate-950 dark:text-white">
                Upload Document
              </h2>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                aria-label="Close upload dialog"
                className="rounded-lg p-1 text-slate-500 hover:bg-violet-500/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-[#B4B0C2]">
              Demonstration upload — files remain local in browser state only.
            </p>

            <form onSubmit={handleMockUpload} className="mt-5 space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-violet-400/35 bg-violet-500/[0.04] px-4 py-8 text-center transition-colors hover:border-violet-400">
                <Upload className="h-6 w-6 text-violet-500 dark:text-violet-300" aria-hidden="true" />
                <span className="mt-2 text-sm font-medium text-slate-900 dark:text-white">
                  {selectedFileName || 'Choose PDF, DOCX, TXT, or Markdown file'}
                </span>
                <span className="mt-1 text-xs text-slate-500 dark:text-[#8E89A0]">
                  Simulated indexing for business context
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,.md"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setSelectedFileName(f.name);
                  }}
                />
              </label>

              <div>
                <label htmlFor="upload-cat" className="block text-xs font-semibold text-slate-700 dark:text-[#CFCBE0]">
                  Assign Category
                </label>
                <select
                  id="upload-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                  className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-slate-950 outline-none dark:text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="rounded-lg border border-violet-400/20 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedFileName}
                  className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-45"
                >
                  Add Document
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
