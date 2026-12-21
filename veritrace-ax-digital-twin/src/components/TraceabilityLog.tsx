import { useMemo, useState } from 'react';
import { Download, Search, Trash2, ShieldCheck } from 'lucide-react';
import { AuditEntry, WorkflowPhase } from '../core/types';
import { exportAuditLog } from '../core/adapters';

interface TraceabilityLogProps {
  entries: AuditEntry[];
  onClearLog: () => void;
}

const PHASES: Array<'ALL' | WorkflowPhase> = [
  'ALL',
  'OBSERVE',
  'DETECT',
  'VERIFY',
  'ALERT',
  'REVERIFY',
  'RECORD',
];

export function TraceabilityLog({ entries, onClearLog }: TraceabilityLogProps) {
  const [query, setQuery] = useState('');
  const [phaseFilter, setPhaseFilter] = useState<'ALL' | WorkflowPhase>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (phaseFilter !== 'ALL' && e.phase !== phaseFilter) return false;
      if (!q) return true;
      return (
        e.action.toLowerCase().includes(q) ||
        e.details.toLowerCase().includes(q) ||
        e.evidenceSource.toLowerCase().includes(q) ||
        (e.transition && e.transition.toLowerCase().includes(q)) ||
        (e.nodeId && e.nodeId.toLowerCase().includes(q))
      );
    });
  }, [entries, query, phaseFilter]);

  return (
    <div className="flex flex-col h-full bg-[#0d141d] overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-2.5 border-b border-[#223041] bg-[#111923] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100 leading-tight">
              Tamper-Evident Traceability Log (PostgreSQL Sim)
            </h2>
            <p className="text-[11px] font-mono-tech text-slate-400">
              {entries.length} hash-chained record(s) · Stored locally on-prem
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportAuditLog(entries, 'json')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-100 hover:border-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => exportAuditLog(entries, 'csv')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-100 hover:border-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onClearLog}
            title="Clear local audit history"
            className="p-1.5 rounded border border-[#223041] text-slate-400 hover:text-red-300 hover:border-red-500/40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Search & Phase Filters */}
      <div className="px-4 py-2 border-b border-[#223041] bg-[#0f1620] flex flex-wrap items-center gap-3 shrink-0">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search node, evidence, transition, reason..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#0b1118] border border-[#263547] rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
          />
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {PHASES.map((ph) => (
            <button
              key={ph}
              type="button"
              onClick={() => setPhaseFilter(ph)}
              className={`px-2 py-1 text-[10.5px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                phaseFilter === ph
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              {ph}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 bg-[#111923] border-b border-[#223041] text-[10.5px] text-slate-400 font-medium">
            <tr>
              <th className="px-3 py-2 font-mono-tech w-12">#</th>
              <th className="px-3 py-2 font-mono-tech w-24">Time</th>
              <th className="px-3 py-2 w-24">Phase</th>
              <th className="px-3 py-2 w-40">Event</th>
              <th className="px-3 py-2 w-44">Evidence Source</th>
              <th className="px-3 py-2 w-40">Validity Change</th>
              <th className="px-3 py-2">Details</th>
              <th className="px-3 py-2 font-mono-tech w-32">Chain Digest</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1a2533]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  No traceability records match the current filter.
                </td>
              </tr>
            ) : (
              filtered.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#141e2b]">
                  <td className="px-3 py-2 font-mono-tech text-slate-500">{entry.seq}</td>
                  <td className="px-3 py-2 font-mono-tech text-slate-400 whitespace-nowrap">
                    {entry.timestamp.slice(11, 19)}
                  </td>
                  <td className="px-3 py-2 font-mono-tech text-[10.5px] text-sky-300 whitespace-nowrap">
                    {entry.phase}
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-100 whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                    {entry.evidenceSource}
                  </td>
                  <td className="px-3 py-2 font-mono-tech text-[10.5px] text-amber-300 whitespace-nowrap">
                    {entry.transition || '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-300 min-w-[220px]">
                    {entry.details}
                  </td>
                  <td className="px-3 py-2 font-mono-tech text-[10px] text-slate-500 whitespace-nowrap">
                    {entry.hash.slice(0, 10)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
