import { useState } from 'react';
import {
  CameraOff,
  EyeOff,
  Wrench,
  Cpu,
  ShieldAlert,
  Ban,
  RefreshCw,
  HelpCircle,
  WifiOff,
  CheckCircle2,
} from 'lucide-react';
import { FailureFlags, PhysicalAssemblyState } from '../core/types';

type ReplaceableId = keyof PhysicalAssemblyState['components'];

interface FailureSimulatorProps {
  failures: FailureFlags;
  lidClosed: boolean;
  onToggleCameraFail: () => void;
  onToggleAltCamera: () => void;
  onTriggerHiddenComponent: () => void;
  onTriggerBadTorque: () => void;
  onToggleSensorFail: () => void;
  onTriggerDualFailure: () => void;
  onTriggerSkipStep: () => void;
  onTriggerComponentReplace: (partId: ReplaceableId) => void;
  onToggleAiUncertain: () => void;
  onToggleInternetFail: () => void;
  onClearAllFaults: () => void;
}

const REPLACEABLE_PARTS: Array<{ id: ReplaceableId; label: string; hint: string }> = [
  { id: 'thermal_harness', label: 'Thermal Sensor Harness', hint: 'Preserves 8/11 checks' },
  { id: 'bms_board', label: 'BMS Control Board', hint: 'Preserves 5/11 checks' },
  { id: 'cell_b', label: 'Cell Module B', hint: 'Preserves 4/11 checks' },
  { id: 'cell_a', label: 'Cell Module A', hint: 'Preserves 3/11 checks' },
  { id: 'busbar', label: 'Copper Busbar Bridge', hint: 'Preserves 5/11 checks' },
];

export function FailureSimulator({
  failures,
  lidClosed,
  onToggleCameraFail,
  onToggleAltCamera,
  onTriggerHiddenComponent,
  onTriggerBadTorque,
  onToggleSensorFail,
  onTriggerDualFailure,
  onTriggerSkipStep,
  onTriggerComponentReplace,
  onToggleAiUncertain,
  onToggleInternetFail,
  onClearAllFaults,
}: FailureSimulatorProps) {
  const [selectedReplace, setSelectedReplace] = useState<ReplaceableId>('cell_b');

  const dualActive = failures.cameraFailed && failures.sensorFailed;
  const anyFault =
    failures.cameraFailed ||
    failures.sensorFailed ||
    failures.aiUncertain ||
    failures.lowTorqueFaultScrew !== null ||
    failures.skippedStepAttempted ||
    failures.hiddenComponentTriggered;

  return (
    <div className="flex flex-col h-full overflow-y-auto px-4 py-3 space-y-3">
      <div className="flex items-start justify-between gap-2 border-b border-[#223041] pb-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Failure & Edge-Case Simulator
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Trigger real aerospace assembly faults and verify evidence-aware handling.
          </p>
        </div>
        {anyFault && (
          <button
            type="button"
            onClick={onClearAllFaults}
            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-300 border border-emerald-500/40 bg-emerald-950/30 rounded hover:bg-emerald-900/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Clear Faults</span>
          </button>
        )}
      </div>

      {/* Maintenance / Selective Invalidation Hero Trigger */}
      <div className="p-3 rounded border border-amber-500/35 bg-[#1a1813] space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          <span>Component Replaced / Maintenance Trigger</span>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">
          Opens enclosure, replaces selected module, and traverses the DAG to selectively invalidate only dependent checks while preserving unaffected branches.
        </p>
        <div className="flex items-center gap-2">
          <select
            value={selectedReplace}
            onChange={(e) => setSelectedReplace(e.target.value as ReplaceableId)}
            aria-label="Select component to replace"
            className="flex-1 min-w-0 bg-[#0d141d] border border-[#2c3f55] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
          >
            {REPLACEABLE_PARTS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} ({p.hint})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onTriggerComponentReplace(selectedReplace)}
            className="px-3 py-1.5 text-xs font-medium bg-amber-500 text-slate-950 rounded hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Replace Part
          </button>
        </div>
      </div>

      {/* All 8 remaining edge-case buttons */}
      <div className="space-y-2">
        {/* 1. Camera Fails */}
        <div className="p-2.5 rounded border border-[#223041] bg-[#0f1620] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CameraOff className={`w-4 h-4 shrink-0 ${failures.cameraFailed ? 'text-red-400' : 'text-slate-400'}`} />
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-100">Camera Fails</p>
                <p className="text-[10.5px] text-slate-400">
                  Fallback: Approved Alternative Camera / Manual Method
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleCameraFail}
              className={`px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                failures.cameraFailed
                  ? 'border-red-500/60 bg-red-950/50 text-red-200'
                  : 'border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-400'
              }`}
            >
              {failures.cameraFailed ? 'Restore' : 'Simulate'}
            </button>
          </div>
          {failures.cameraFailed && (
            <button
              type="button"
              onClick={onToggleAltCamera}
              className={`w-full py-1.5 px-2.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                failures.altCameraActive
                  ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-300'
                  : 'border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
              }`}
            >
              {failures.altCameraActive
                ? 'Approved Alt Camera / Manual Active (Click to disable)'
                : 'Switch to Approved Alt Camera / Manual Method'}
            </button>
          )}
        </div>

        {/* 2. Component Hidden (Enclosure Closed) */}
        <SimRow
          icon={<EyeOff className={`w-4 h-4 shrink-0 ${failures.hiddenComponentTriggered && lidClosed ? 'text-sky-400' : 'text-slate-400'}`} />}
          title="Component Hidden (Enclosure Closed)"
          subtitle="Retrieves valid evidence captured before enclosure closure"
          active={failures.hiddenComponentTriggered && lidClosed}
          actionLabel="Inspect Vault"
          onClick={onTriggerHiddenComponent}
        />

        {/* 3. Incorrect Screw Tightening */}
        <SimRow
          icon={<Wrench className={`w-4 h-4 shrink-0 ${failures.lowTorqueFaultScrew ? 'text-red-400' : 'text-slate-400'}`} />}
          title="Incorrect Screw Tightening"
          subtitle="Sets F2 (FR) to 3.8 Nm; requires physical torque tool confirmation"
          active={failures.lowTorqueFaultScrew !== null}
          actionLabel={failures.lowTorqueFaultScrew ? 'Fault Active' : 'Inject Fault'}
          onClick={onTriggerBadTorque}
          danger
        />

        {/* 4. Sensor Fails */}
        <SimRow
          icon={<Cpu className={`w-4 h-4 shrink-0 ${failures.sensorFailed ? 'text-red-400' : 'text-slate-400'}`} />}
          title="Sensor Fails (Reed / Limit Switch)"
          subtitle="Suspends sensor-dependent enclosure & seating checks"
          active={failures.sensorFailed}
          actionLabel={failures.sensorFailed ? 'Restore' : 'Simulate'}
          onClick={onToggleSensorFail}
          danger
        />

        {/* 5. Both Camera & Sensor Fail */}
        <SimRow
          icon={<ShieldAlert className={`w-4 h-4 shrink-0 ${dualActive ? 'text-rose-400' : 'text-slate-400'}`} />}
          title="Both Camera & Sensor Fail"
          subtitle="Immediately locks assembly into QUALITY HOLD"
          active={dualActive}
          actionLabel={dualActive ? 'HOLD Active' : 'Lock Hold'}
          onClick={onTriggerDualFailure}
          danger
        />

        {/* 6. Technician Skips a Step */}
        <SimRow
          icon={<Ban className={`w-4 h-4 shrink-0 ${failures.skippedStepAttempted ? 'text-amber-400' : 'text-slate-400'}`} />}
          title="Technician Skips a Step"
          subtitle="Attempts closure out of sequence — hard-blocked with buzzer"
          active={failures.skippedStepAttempted}
          actionLabel="Attempt Skip"
          onClick={onTriggerSkipStep}
        />

        {/* 7. AI Uncertain */}
        <SimRow
          icon={<HelpCircle className={`w-4 h-4 shrink-0 ${failures.aiUncertain ? 'text-amber-400' : 'text-slate-400'}`} />}
          title="AI Uncertain (Low Confidence)"
          subtitle="Drops detection confidence below 0.85 and pauses verification"
          active={failures.aiUncertain}
          actionLabel={failures.aiUncertain ? 'Resolve' : 'Simulate'}
          onClick={onToggleAiUncertain}
        />

        {/* 8. Internet Fails */}
        <SimRow
          icon={<WifiOff className={`w-4 h-4 shrink-0 ${failures.internetFailed ? 'text-sky-400' : 'text-slate-400'}`} />}
          title="Internet Fails"
          subtitle="Confirms Offline / On-Prem ITAR-compliant operation continues"
          active={failures.internetFailed}
          actionLabel={failures.internetFailed ? 'Restore Net' : 'Drop Network'}
          onClick={onToggleInternetFail}
        />
      </div>
    </div>
  );
}

function SimRow({
  icon,
  title,
  subtitle,
  active,
  actionLabel,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  active: boolean;
  actionLabel: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2.5 p-2.5 rounded border ${
        active
          ? danger
            ? 'border-red-500/50 bg-[#241316]'
            : 'border-sky-500/45 bg-[#12202e]'
          : 'border-[#223041] bg-[#0f1620]'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {icon}
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-100 leading-tight">{title}</p>
          <p className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">{subtitle}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClick}
        className={`px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
          active
            ? danger
              ? 'border-red-400/60 bg-red-900/40 text-red-100'
              : 'border-sky-400/60 bg-sky-900/40 text-sky-100'
            : 'border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-400'
        }`}
      >
        {actionLabel}
      </button>
    </div>
  );
}
