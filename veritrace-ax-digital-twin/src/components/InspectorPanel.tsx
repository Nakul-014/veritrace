import { Cpu, Wrench, RotateCw, Trash2, Plus, Move, CheckCircle2, Volume2 } from 'lucide-react';
import {
  Esp32Telemetry,
  NodeId,
  NodeRecord,
  PartId,
  PhysicalAssemblyState,
} from '../core/types';
import { PART_LABELS, PART_TO_NODE, TORQUE_MAX_NM, TORQUE_MIN_NM } from '../core/dagEngine';

interface InspectorPanelProps {
  selectedPart: PartId | null;
  physical: PhysicalAssemblyState;
  records: Record<NodeId, NodeRecord>;
  telemetry: Esp32Telemetry;
  onToggleLid: () => void;
  onComponentAction: (
    partId: keyof PhysicalAssemblyState['components'],
    action: 'toggle_install' | 'flip_orient' | 'toggle_misalign' | 'replace'
  ) => void;
  onSetScrewTorque: (
    screwId: keyof PhysicalAssemblyState['fasteners'],
    torqueNm: number,
    toolConfirm: boolean
  ) => void;
  onToggleScrewInstall: (screwId: keyof PhysicalAssemblyState['fasteners']) => void;
  onVerifyNode: (nodeId: NodeId) => void;
  onTestBuzzer: () => void;
}

export function InspectorPanel({
  selectedPart,
  physical,
  records,
  telemetry,
  onToggleLid,
  onComponentAction,
  onSetScrewTorque,
  onToggleScrewInstall,
  onVerifyNode,
  onTestBuzzer,
}: InspectorPanelProps) {
  const part = selectedPart ?? 'cell_a';
  const nodeId = PART_TO_NODE[part];
  const nodeRec = nodeId ? records[nodeId] : null;

  const isComp =
    part === 'cell_a' ||
    part === 'cell_b' ||
    part === 'bms_board' ||
    part === 'thermal_harness' ||
    part === 'busbar';
  const isScrew =
    part === 'screw_fl' || part === 'screw_fr' || part === 'screw_rl' || part === 'screw_rr';

  return (
    <div className="flex flex-col h-full overflow-y-auto px-4 py-3 space-y-4">
      {/* Selected Hardware Part Controls */}
      <section className="space-y-2.5 border-b border-[#223041] pb-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              {PART_LABELS[part]}
            </h2>
            {nodeRec && (
              <p className="text-[11px] font-mono-tech text-slate-400 mt-0.5">
                State: <span className={nodeRec.status === 'VALID' ? 'text-emerald-400' : nodeRec.status === 'BLOCKED' || nodeRec.status === 'INVALIDATED' ? 'text-red-400' : 'text-amber-400'}>{nodeRec.status}</span>
                {nodeRec.evidenceSource ? ` · ${nodeRec.evidenceSource}` : ''}
              </p>
            )}
          </div>
          {nodeId && (
            <button
              type="button"
              onClick={() => onVerifyNode(nodeId)}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-sky-500 text-slate-950 rounded hover:bg-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Verify</span>
            </button>
          )}
        </div>

        {part === 'lid' && (
          <div className="p-2.5 rounded border border-[#223041] bg-[#0f1620] space-y-2">
            <p className="text-[11px] text-slate-300">
              Cover state: <span className="font-mono-tech text-slate-100">{physical.lidClosed ? 'CLOSED' : 'OPEN'}</span>.
              Opening the lid invalidates only closure verification while preserving unaffected internal checks until disturbed.
            </p>
            <button
              type="button"
              onClick={onToggleLid}
              className="w-full py-1.5 text-xs font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-100 hover:border-sky-400 cursor-pointer"
            >
              {physical.lidClosed ? 'Open Enclosure Cover' : 'Close Enclosure Cover'}
            </button>
          </div>
        )}

        {isComp && (
          <div className="space-y-2">
            {(() => {
              const comp = physical.components[part];
              return (
                <>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-tech">
                    <div className="p-2 rounded bg-[#0f1620] border border-[#223041]">
                      <div className="text-slate-500">Installed</div>
                      <div className={comp.installed ? 'text-emerald-400' : 'text-red-400'}>
                        {comp.installed ? 'YES' : 'MISSING'}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0f1620] border border-[#223041]">
                      <div className="text-slate-500">Orientation</div>
                      <div className={comp.orientedCorrectly ? 'text-emerald-400' : 'text-red-400'}>
                        {comp.orientedCorrectly ? '0° OK' : '180° ERR'}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0f1620] border border-[#223041]">
                      <div className="text-slate-500">Seating</div>
                      <div className={!comp.misaligned ? 'text-emerald-400' : 'text-amber-400'}>
                        {!comp.misaligned ? 'FLUSH' : 'OFFSET'}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onComponentAction(part, 'toggle_install')}
                      className="flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-400 cursor-pointer"
                    >
                      {comp.installed ? <Trash2 className="w-3.5 h-3.5 text-red-400" /> : <Plus className="w-3.5 h-3.5 text-emerald-400" />}
                      <span>{comp.installed ? 'Remove Part' : 'Install Part'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onComponentAction(part, 'flip_orient')}
                      className="flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-400 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5 text-amber-400" />
                      <span>{comp.orientedCorrectly ? 'Flip 180°' : 'Fix Orientation'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onComponentAction(part, 'toggle_misalign')}
                      className="flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-400 cursor-pointer"
                    >
                      <Move className="w-3.5 h-3.5 text-amber-400" />
                      <span>{comp.misaligned ? 'Seat Flush' : 'Misalign'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onComponentAction(part, 'replace')}
                      className="flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium rounded border border-amber-500/40 bg-amber-950/30 text-amber-200 hover:bg-amber-900/40 cursor-pointer"
                    >
                      <span>Replace (Rework)</span>
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {isScrew && (
          <div className="p-3 rounded border border-[#223041] bg-[#0f1620] space-y-2.5">
            {(() => {
              const screw = physical.fasteners[part];
              const inSpec = screw.torqueNm >= TORQUE_MIN_NM && screw.torqueNm <= TORQUE_MAX_NM;
              return (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-slate-200 font-medium">
                      <Wrench className="w-3.5 h-3.5 text-amber-400" />
                      Physical Torque Measurement
                    </span>
                    <span className={`font-mono-tech font-semibold ${inSpec ? 'text-emerald-400' : 'text-red-400'}`}>
                      {screw.torqueNm.toFixed(1)} Nm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2.5}
                    max={8.0}
                    step={0.1}
                    value={screw.torqueNm}
                    onChange={(e) => onSetScrewTorque(part, Number(e.target.value), false)}
                    className="vt-slider w-full"
                    aria-label="Fastener torque in Nm"
                  />
                  <div className="flex justify-between text-[10px] font-mono-tech text-slate-500">
                    <span>2.5 Nm (Loose)</span>
                    <span>Spec: 5.6–6.4 Nm</span>
                    <span>8.0 Nm (Over)</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleScrewInstall(part)}
                      className="flex-1 py-1.5 text-[11px] font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-400 cursor-pointer"
                    >
                      {screw.installed ? 'Remove Screw' : 'Install Screw'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetScrewTorque(part, 6.0, true)}
                      className="flex-1 py-1.5 text-[11px] font-medium rounded bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      Confirm 6.0 Nm Tool
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </section>

      {/* ESP32 Sensor & Feedback Node Telemetry */}
      <section className="space-y-2.5 border-b border-[#223041] pb-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Cpu className="w-3.5 h-3.5 text-sky-400" />
            <span>ESP32 Sensor & Feedback Node</span>
          </div>
          <span className={`font-mono-tech text-[10px] ${telemetry.linkStatus === 'USB-SERIAL OK' ? 'text-emerald-400' : 'text-red-400'}`}>
            {telemetry.linkStatus}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tech">
          <div className="p-2 rounded bg-[#0f1620] border border-[#223041] flex items-center justify-between">
            <span className="text-slate-400">Reed Switch</span>
            <span className={telemetry.reedSwitchClosed ? 'text-emerald-400' : 'text-amber-400'}>
              {telemetry.reedSwitchClosed ? 'CLOSED' : 'OPEN'}
            </span>
          </div>
          <div className="p-2 rounded bg-[#0f1620] border border-[#223041] flex items-center justify-between">
            <span className="text-slate-400">Cell A Seat</span>
            <span className={telemetry.seatSwitches.cell_a ? 'text-emerald-400' : 'text-red-400'}>
              {telemetry.seatSwitches.cell_a ? 'SEATED' : 'OPEN'}
            </span>
          </div>
          <div className="p-2 rounded bg-[#0f1620] border border-[#223041] flex items-center justify-between">
            <span className="text-slate-400">Cell B Seat</span>
            <span className={telemetry.seatSwitches.cell_b ? 'text-emerald-400' : 'text-red-400'}>
              {telemetry.seatSwitches.cell_b ? 'SEATED' : 'OPEN'}
            </span>
          </div>
          <div className="p-2 rounded bg-[#0f1620] border border-[#223041] flex items-center justify-between">
            <span className="text-slate-400">BMS Seat</span>
            <span className={telemetry.seatSwitches.bms_board ? 'text-emerald-400' : 'text-red-400'}>
              {telemetry.seatSwitches.bms_board ? 'SEATED' : 'OPEN'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 p-2.5 rounded bg-[#0f1620] border border-[#223041]">
          <div className="flex items-center gap-3 text-[11px] font-mono-tech">
            <span className={telemetry.ledGreen ? 'text-emerald-400 font-semibold' : 'text-slate-600'}>
              [G] {telemetry.ledGreen ? 'ON' : 'OFF'}
            </span>
            <span className={telemetry.ledYellow ? 'text-amber-400 font-semibold' : 'text-slate-600'}>
              [Y] {telemetry.ledYellow ? 'ON' : 'OFF'}
            </span>
            <span className={telemetry.ledRed ? 'text-red-400 font-semibold' : 'text-slate-600'}>
              [R] {telemetry.ledRed ? 'ON' : 'OFF'}
            </span>
          </div>
          <button
            type="button"
            onClick={onTestBuzzer}
            className="flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium border border-[#2c3f55] bg-[#162230] text-slate-200 rounded hover:border-sky-400 cursor-pointer"
          >
            <Volume2 className="w-3 h-3" />
            <span>Test Buzzer</span>
          </button>
        </div>
      </section>

      {/* Modular Retrofit Architecture Interfaces */}
      <section className="space-y-1.5 text-[11px]">
        <h3 className="text-xs font-semibold text-slate-200">
          Swappable On-Prem Adapter Interfaces
        </h3>
        <div className="divide-y divide-[#1f2c3c] border border-[#223041] rounded bg-[#0f1620] font-mono-tech text-[10.5px]">
          <div className="px-2.5 py-1.5 flex justify-between">
            <span className="text-slate-400">IVisionAdapter</span>
            <span className="text-sky-300">YOLO / OpenCV Sim</span>
          </div>
          <div className="px-2.5 py-1.5 flex justify-between">
            <span className="text-slate-400">ISensorAdapter</span>
            <span className="text-sky-300">ESP32 Serial Sim</span>
          </div>
          <div className="px-2.5 py-1.5 flex justify-between">
            <span className="text-slate-400">ITraceStoreAdapter</span>
            <span className="text-sky-300">PostgreSQL Local Sim</span>
          </div>
          <div className="px-2.5 py-1.5 flex justify-between">
            <span className="text-slate-400">API Boundary</span>
            <span className="text-slate-300">FastAPI-Ready TS</span>
          </div>
        </div>
      </section>
    </div>
  );
}
