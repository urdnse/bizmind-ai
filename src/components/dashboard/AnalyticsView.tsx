import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AIProvider, Conversation } from '../../types/bizmind';
import {
  ACTIVITY_SERIES,
  MONTHLY_REQUEST_SERIES,
  SENTIMENT_DISTRIBUTION,
} from '../../data/mockData';
import { formatNumber, getProviderUsageDistribution } from '../../utils/bizmind';

interface AnalyticsViewProps {
  providers: AIProvider[];
  conversations: Conversation[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ providers, conversations }) => {
  const [range, setRange] = useState<'7d' | '6m'>('7d');

  const distribution = getProviderUsageDistribution(providers);
  const totalRequests = providers.reduce((sum, p) => sum + p.monthlyRequests, 0);
  const topProvider = distribution[0]?.name || 'Google Gemini';

  const modelCounts: Record<string, number> = {};
  conversations.forEach((c) => {
    modelCounts[c.modelName] = (modelCounts[c.modelName] || 0) + 1;
  });
  const topModel =
    Object.entries(modelCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Gemini 2.5 Pro';

  const chartData =
    range === '7d'
      ? ACTIVITY_SERIES.map((d) => ({
          label: d.day,
          requests: d.requests,
          conversations: d.conversations,
        }))
      : MONTHLY_REQUEST_SERIES;
  const xKey = 'label';

  const tooltipStyle = {
    backgroundColor: '#130D24',
    borderColor: 'rgba(167,139,250,0.3)',
    borderRadius: '12px',
    color: '#F8FAFC',
    fontSize: '12px',
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Usage & Analytics
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#B4B0C2]">
            All displayed figures and trends represent demonstration workspace data.
          </p>
        </div>

        <div className="flex items-center gap-1 self-start rounded-xl border border-violet-400/18 bg-[var(--bg-secondary)] p-1">
          <button
            type="button"
            onClick={() => setRange('7d')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              range === '7d' ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-[#A9A3BC]'
            }`}
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => setRange('6m')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              range === '6m' ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-[#A9A3BC]'
            }`}
          >
            Last 6 Months
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total API Requests', value: formatNumber(totalRequests), note: 'Simulated monthly volume' },
          { label: 'Total Conversations', value: formatNumber(conversations.length + 1819), note: 'Across all providers' },
          { label: 'Most Used Provider', value: topProvider, note: `${distribution[0]?.share || 0}% share of traffic` },
          { label: 'Most Used Model', value: topModel, note: 'Highest recent session count' },
        ].map((card) => (
          <div key={card.label} className="biz-surface rounded-2xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-[#A1A1AA]">{card.label}</div>
            <div className="mt-2 truncate font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
              {card.value}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-[#8E89A0]">{card.note}</div>
          </div>
        ))}
      </div>

      {/* Primary Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="biz-surface rounded-2xl p-6 lg:col-span-7">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            Request Activity
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            Demonstration volume across {range === '7d' ? 'the past 7 days' : 'the past 6 months'}
          </p>
          <div className="mt-6 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="analyticsArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.48} />
                    <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(167,139,250,0.12)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey={xKey} axisLine={false} tickLine={false} tick={{ fill: '#8E89A0', fontSize: 12 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8E89A0', fontSize: 12 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="requests" name="Requests" stroke="#A78BFA" strokeWidth={2.2} fill="url(#analyticsArea)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="biz-surface rounded-2xl p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            Provider Usage Distribution
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            Request share by configured AI provider
          </p>
          <div className="mt-6 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distribution} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid stroke="rgba(167,139,250,0.1)" horizontal={false} />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#8E89A0', fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#B4B0C2', fontSize: 11 }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="requests" name="Monthly Requests" radius={[0, 8, 8, 0]} isAnimationActive={false}>
                  {distribution.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Secondary Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="biz-surface rounded-2xl p-6 lg:col-span-7">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            Daily Conversation Trends
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            Completed demonstration sessions over time
          </p>
          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(167,139,250,0.12)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey={xKey} axisLine={false} tickLine={false} tick={{ fill: '#8E89A0', fontSize: 12 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8E89A0', fontSize: 12 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="conversations"
                  name="Conversations"
                  stroke="#38BDF8"
                  strokeWidth={2.4}
                  dot={{ r: 3.5, fill: '#38BDF8', strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="biz-surface rounded-2xl p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            Customer Sentiment Distribution
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            Demo analysis of feedback conversations
          </p>
          <div className="mt-4 flex flex-col items-center sm:flex-row sm:gap-4">
            <div className="h-56 w-56 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={SENTIMENT_DISTRIBUTION}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={4}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {SENTIMENT_DISTRIBUTION.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="w-full space-y-3 text-sm">
              {SENTIMENT_DISTRIBUTION.map((item) => (
                <li key={item.name} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700 dark:text-[#CFCBE0]">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: item.color }} aria-hidden="true" />
                    {item.name}
                  </span>
                  <span className="font-mono font-semibold text-slate-950 dark:text-white tabular-nums">
                    {item.value}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
