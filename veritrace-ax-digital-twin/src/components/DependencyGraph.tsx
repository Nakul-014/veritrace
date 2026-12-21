import { CheckCircle2, AlertTriangle, XCircle, Clock, ShieldAlert, ArrowRight, Play } from 'lucide-react';
import {
  NodeId,
  NodeRecord,
  PartId,
  ReinspectionSummary,
  ValidityStatus,
} from '../core/types';
import { DAG_MAP, DAG_NODES } from '../core/dagEngine';

interface DependencyGraphProps {
  records: Record<NodeId, NodeRecord>;
  selectedPart: PartId | null;
  reinspectionSummary: ReinspectionSummary | null;
  onSelectNode: (nodeId: NodeId) => void;
  onVerifyNode: (nodeId: NodeId) => void;
  onRunNextPlanStep: () => void;
}

const NODE_W = 114;
const NODE_H = 54;
const COL_GAP = 142;
const ROW_GAP = 76;
const PAD_X = 16;
const PAD_Y = 20;

function getNodePos(col: number, row: number) {
  return {
    x: PAD_X + col * COL_GAP,
    y: PAD_Y + row * ROW_GAP,
  };
}

const STATUS_STYLE: Record<
  ValidityStatus,
  { stroke: string; fill: string; text: string; short: string }
> = {
  VALID: { stroke: '#10b981', fill: '#0e241d', text: '#6ee7b7', short: 'VALID' },
  INVALIDATED: { stroke: '#ef4444', fill: '#2a1316', text: '#fca5a5', short: 'INVALID' },
  'RE-VERIFY REQUIRED': { stroke: '#f59e0b', fill: '#2b1e0c', text: '#fcd34d', short: 'RE-VERIFY' },
  PENDING: { stroke: '#64748b', fill: '#161f2b', text: '#cbd5e1', short: 'PENDING' },
  BLOCKED: { stroke: '#ef4444', fill: '#2a1316', text: '#fca5a5', short: 'BLOCKED' },
  'QUALITY HOLD': { stroke: '#f59e0b', fill: '#331618', text: '#fda4af', short: 'Q-HOLD' },
};

function StatusGlyph({ status }: { status: ValidityStatus }) {
  switch (status) {
    case 'VALID':
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    case 'INVALIDATED':
    case 'BLOCKED':
      return <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />;
    case 'RE-VERIFY REQUIRED':
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    case 'QUALITY HOLD':
      return <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
    default:
      return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
  }
}

export function DependencyGraph({
  records,
  selectedPart,
  reinspectionSummary,
  onSelectNode,
  onVerifyNode,
  onRunNextPlanStep,
}: DependencyGraphProps) {
  const svgW = PAD_X * 2 + 4 * COL_GAP + NODE_W;
  const svgH = PAD_Y * 2 + 3.0 * ROW_GAP + NODE_H;

  const validCount = DAG_NODES.filter((n) => records[n.id].status === 'VALID').length;
  const preservedCount = DAG_NODES.filter((n) => records[n.id].preservedAfterMaintenance).length;
  const needActionNodes = DAG_NODES.filter((n) => records[n.id].status !== 'VALID');

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Compact quantitative header */}
      <div className="px-4 py-2.5 border-b border-[#223041] flex items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 leading-tight">
            Verification Validity Graph (DAG)
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5 font-mono-tech">
            {validCount}/{DAG_NODES.length} Valid
            {preservedCount > 0 && ` · ${preservedCount} Preserved`}
            {needActionNodes.length > 0 && ` · ${needActionNodes.length} Affected`}
          </p>
        </div>

        <div className="flex items-center gap-3 text-[10px] text-slate-400 shrink-0">
          <span className="text-emerald-400">● Valid</span>
          <span className="text-amber-400">▲ Re-verify</span>
          <span className="text-red-400">✖ Invalid</span>
        </div>
      </div>

      {/* Interactive SVG DAG viewport */}
      <div className="px-2 py-2 border-b border-[#223041] bg-[#0d141d] overflow-x-auto shrink-0">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full min-w-[540px] h-auto max-h-[268px] select-none"
          role="img"
          aria-label="Dependency-aware inspection directed acyclic graph"
        >
          <defs>
            <marker id="arrow-valid" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0,1 L7,4 L0,7 Z" fill="#10b981" />
            </marker>
            <marker id="arrow-warn" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0,1 L7,4 L0,7 Z" fill="#f59e0b" />
            </marker>
            <marker id="arrow-error" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0,1 L7,4 L0,7 Z" fill="#ef4444" />
            </marker>
          </defs>

          {/* Dependency edges */}
          {DAG_NODES.map((node) => {
            const to = getNodePos(node.col, node.row);
            const targetStatus = records[node.id].status;
            return node.dependencies.map((depId) => {
              const dep = DAG_MAP[depId];
              const from = getNodePos(dep.col, dep.row);
              const x1 = from.x + NODE_W;
              const y1 = from.y + NODE_H / 2;
              const x2 = to.x - 2;
              const y2 = to.y + NODE_H / 2;
              const mx = (x1 + x2) / 2;

              const isErrorEdge =
                targetStatus === 'INVALIDATED' ||
                targetStatus === 'BLOCKED' ||
                records[depId].status === 'INVALIDATED';
              const isWarnEdge =
                !isErrorEdge &&
                (targetStatus === 'RE-VERIFY REQUIRED' || targetStatus === 'QUALITY HOLD');

              const color = isErrorEdge ? '#ef4444' : isWarnEdge ? '#f59e0b' : '#10b981';
              const opacity = isErrorEdge || isWarnEdge ? 0.85 : 0.45;
              const marker = isErrorEdge ? 'url(#arrow-error)' : isWarnEdge ? 'url(#arrow-warn)' : 'url(#arrow-valid)';

              return (
                <path
                  key={`${depId}->${node.id}`}
                  d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={color}
                  strokeWidth={isErrorEdge || isWarnEdge ? 1.8 : 1.3}
                  strokeOpacity={opacity}
                  markerEnd={marker}
                />
              );
            });
          })}

          {/* Inspection nodes */}
          {DAG_NODES.map((node) => {
            const { x, y } = getNodePos(node.col, node.row);
            const rec = records[node.id];
            const style = STATUS_STYLE[rec.status];
            const isSelected = selectedPart === node.partId;
            return (
              <g
                key={node.id}
                transform={`translate(${x}, ${y})`}
                onClick={() => onSelectNode(node.id)}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  width={NODE_W}
                  height={NODE_H}
                  rx={6}
                  fill={style.fill}
                  stroke={isSelected ? '#38bdf8' : style.stroke}
                  strokeWidth={isSelected ? 2.4 : 1.4}
                />
                <text
                  x={8}
                  y={18}
                  fill="#f1f5f9"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="IBM Plex Sans, system-ui, sans-serif"
                >
                  {node.order}. {node.shortLabel}
                </text>
                <text
                  x={8}
                  y={34}
                  fill={style.text}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                >
                  {style.short}
                  {rec.usingPreClosureFallback ? ' (PRE)' : rec.preservedAfterMaintenance ? ' (KEEP)' : ''}
                </text>
                <text
                  x={8}
                  y={47}
                  fill="#94a3b8"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                >
                  {rec.confidence ? `${(rec.confidence * 100).toFixed(0)}% conf` : 'no evidence'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Minimal Ordered Dependency-Aware Re-inspection Plan */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-200">
              Dependency-Aware Re-inspection Plan
            </h3>
            <p className="text-[11px] text-slate-400">
              {needActionNodes.length === 0
                ? 'All 11 nodes backed by current valid evidence.'
                : `${needActionNodes.length} step(s) require inspection; ${validCount} unaffected check(s) preserved.`}
            </p>
          </div>
          {needActionNodes.length > 0 && (
            <button
              type="button"
              onClick={onRunNextPlanStep}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-sky-500 text-slate-950 rounded hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3 h-3" />
              <span>Run Next</span>
            </button>
          )}
        </div>

        {reinspectionSummary && (
          <div className="px-3 py-2 rounded bg-[#16202c] border border-[#243447] text-[11px] text-slate-300 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium text-amber-300">Last Maintenance Trigger</span>
              <span className="font-mono-tech text-[10px] text-slate-400">
                {reinspectionSummary.triggeredAt?.slice(11, 19)}
              </span>
            </div>
            <p className="text-slate-300">{reinspectionSummary.triggeredBy}</p>
            <p className="font-mono-tech text-[10px] text-emerald-400">
              Preserved: {reinspectionSummary.preservedNodes.length} · Invalidated/Re-verify: {reinspectionSummary.affectedNodes.length}
            </p>
          </div>
        )}

        {needActionNodes.length === 0 ? (
          <div className="px-3 py-4 rounded border border-emerald-500/25 bg-emerald-950/20 text-center">
            <p className="text-xs font-medium text-emerald-300">
              Pack Assurance Complete — Evidence Valid
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Click any component in the 3D workbench or trigger a maintenance event in Failure Sim to watch selective DAG invalidation.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#1f2c3c] border border-[#223041] rounded bg-[#0f1620]">
            {needActionNodes.map((node, idx) => {
              const rec = records[node.id];
              return (
                <div
                  key={node.id}
                  className="flex items-start justify-between gap-2.5 px-3 py-2 hover:bg-[#151f2c] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectNode(node.id)}
                    className="flex items-start gap-2 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <span className="font-mono-tech text-[11px] text-slate-500 mt-0.5 w-4 shrink-0">
                      {idx + 1}.
                    </span>
                    <StatusGlyph status={rec.status} />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-100 truncate">
                        {node.title}
                      </p>
                      <p className="text-[10.5px] text-slate-400 leading-snug mt-0.5">
                        {rec.invalidatedReason || node.instruction}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onVerifyNode(node.id)}
                    className="flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-sky-300 border border-[#2c435b] rounded hover:bg-[#1a2c3e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Verify</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
