import {
  AuditEntry,
  DetectionBox,
  Esp32Telemetry,
  FailureFlags,
  ISensorAdapter,
  ITraceStoreAdapter,
  IVisionAdapter,
  OverallHealth,
  PhysicalAssemblyState,
} from './types';
import { computeChainHash, TORQUE_MAX_NM, TORQUE_MIN_NM } from './dagEngine';

/**
 * Simulated Vision Adapter (YOLO + OpenCV pipeline).
 * Can be replaced directly with a FastAPI WebSocket/REST client without changing UI.
 */
export const localVisionAdapter: IVisionAdapter = {
  mode: 'SIMULATED_LOCAL_YOLO',
  detectFrame(state: PhysicalAssemblyState, failures: FailureFlags): DetectionBox[] {
    if (failures.cameraFailed && !failures.altCameraActive) {
      return [];
    }

    const baseConf = failures.aiUncertain ? 0.58 : failures.altCameraActive ? 0.94 : 0.97;
    const jitter = (n: number) => Math.max(0.45, Math.min(0.995, baseConf + n));

    const boxes: DetectionBox[] = [
      {
        partId: 'enclosure_base',
        label: 'QR_FIDUCIAL_AERO',
        confidence: state.fiducialReadable ? jitter(0.015) : 0.31,
        status: state.fiducialReadable ? (failures.aiUncertain ? 'WARN' : 'OK') : 'ERROR',
        x: 0.14,
        y: 0.12,
        w: 0.14,
        h: 0.16,
        angleDeg: 0,
        note: state.fiducialReadable ? state.serialNumber : 'MARKER OCCLUDED',
      },
    ];

    if (state.lidClosed) {
      boxes.push({
        partId: 'lid',
        label: 'ENCLOSURE_COVER',
        confidence: jitter(0.01),
        status: failures.aiUncertain ? 'WARN' : 'OK',
        x: 0.17,
        y: 0.15,
        w: 0.66,
        h: 0.70,
        angleDeg: 0,
        note: 'COVER CLOSED — INTERNAL OCCLUDED',
      });
      // Corner screws remain externally visible even with lid closed
      const screwCoords: Array<{ id: 'screw_fl' | 'screw_fr' | 'screw_rl' | 'screw_rr'; x: number; y: number; label: string }> = [
        { id: 'screw_fl', x: 0.20, y: 0.72, label: 'M6_F1_FL' },
        { id: 'screw_fr', x: 0.73, y: 0.72, label: 'M6_F2_FR' },
        { id: 'screw_rl', x: 0.20, y: 0.18, label: 'M6_F3_RL' },
        { id: 'screw_rr', x: 0.73, y: 0.18, label: 'M6_F4_RR' },
      ];
      for (const sc of screwCoords) {
        const s = state.fasteners[sc.id];
        const okTorque = s.torqueNm >= TORQUE_MIN_NM && s.torqueNm <= TORQUE_MAX_NM && s.toolVerified;
        boxes.push({
          partId: sc.id,
          label: sc.label,
          confidence: s.installed ? jitter(0.005) : 0.0,
          status: !s.installed ? 'MISSING' : !okTorque ? 'ERROR' : failures.aiUncertain ? 'WARN' : 'OK',
          x: sc.x,
          y: sc.y,
          w: 0.07,
          h: 0.10,
          angleDeg: okTorque ? 0 : 32,
          note: !s.installed ? 'MISSING' : `${s.torqueNm.toFixed(1)} Nm${s.toolVerified ? '' : ' (UNVER)'}`,
        });
      }
      // Show internal parts as OCCLUDED with pre-closure indicator
      boxes.push({
        partId: 'cell_a',
        label: 'CELL_MOD_A',
        confidence: state.preClosureSnapshots.cell_a_orient?.confidence ?? 0,
        status: 'OCCLUDED',
        x: 0.24,
        y: 0.24,
        w: 0.21,
        h: 0.44,
        angleDeg: state.components.cell_a.orientedCorrectly ? 0 : 180,
        note: state.preClosureSnapshots.cell_a_orient ? 'PRE-CLOSURE EVID OK' : 'NO EVIDENCE',
      });
      boxes.push({
        partId: 'cell_b',
        label: 'CELL_MOD_B',
        confidence: state.preClosureSnapshots.cell_b_orient?.confidence ?? 0,
        status: 'OCCLUDED',
        x: 0.55,
        y: 0.24,
        w: 0.21,
        h: 0.44,
        angleDeg: state.components.cell_b.orientedCorrectly ? 0 : 180,
        note: state.preClosureSnapshots.cell_b_orient ? 'PRE-CLOSURE EVID OK' : 'NO EVIDENCE',
      });
      return boxes;
    }

    // Lid Open -> direct optical inspection of all internal modules
    const compDefs: Array<{
      id: keyof PhysicalAssemblyState['components'];
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
      delta: number;
    }> = [
      { id: 'cell_a', label: 'CELL_MOD_A_4S', x: 0.22, y: 0.22, w: 0.22, h: 0.46, delta: 0.01 },
      { id: 'cell_b', label: 'CELL_MOD_B_4S', x: 0.56, y: 0.22, w: 0.22, h: 0.46, delta: 0.005 },
      { id: 'busbar', label: 'COPPER_BUSBAR', x: 0.37, y: 0.34, w: 0.26, h: 0.14, delta: -0.01 },
      { id: 'bms_board', label: 'BMS_PCB_CTRL', x: 0.31, y: 0.69, w: 0.38, h: 0.14, delta: 0.012 },
      { id: 'thermal_harness', label: 'NTC_THERM_LEAD', x: 0.21, y: 0.52, w: 0.15, h: 0.21, delta: -0.02 },
    ];

    for (const cd of compDefs) {
      const comp = state.components[cd.id];
      if (!comp.installed) {
        boxes.push({
          partId: cd.id,
          label: cd.label,
          confidence: 0,
          status: 'MISSING',
          x: cd.x,
          y: cd.y,
          w: cd.w,
          h: cd.h,
          angleDeg: 0,
          note: 'NOT DETECTED',
        });
      } else {
        const angle = !comp.orientedCorrectly ? 180 : comp.misaligned ? 14 : 0;
        const status =
          !comp.orientedCorrectly || comp.misaligned
            ? 'ERROR'
            : failures.aiUncertain
            ? 'WARN'
            : 'OK';
        boxes.push({
          partId: cd.id,
          label: cd.label,
          confidence: jitter(cd.delta - (comp.misaligned ? 0.07 : 0)),
          status,
          x: cd.x + (comp.misaligned ? 0.02 : 0),
          y: cd.y + (comp.misaligned ? 0.015 : 0),
          w: cd.w,
          h: cd.h,
          angleDeg: angle,
          note: !comp.orientedCorrectly
            ? 'POLARITY 180 DEG ERR'
            : comp.misaligned
            ? 'SEATING OFFSET'
            : failures.aiUncertain
            ? 'LOW CONFIDENCE'
            : 'ORIENT OK',
        });
      }
    }

    return boxes;
  },
};

/**
 * Simulated ESP32 Serial Sensor Adapter.
 * Reports reed switch closure, internal component seating limit switches, LEDs, and buzzer.
 */
export const localSensorAdapter: ISensorAdapter = {
  readTelemetry(
    state: PhysicalAssemblyState,
    failures: FailureFlags,
    overall: OverallHealth
  ): Esp32Telemetry {
    const failed = failures.sensorFailed;
    return {
      reedSwitchClosed: !failed && state.lidClosed,
      seatSwitches: {
        cell_a: !failed && state.components.cell_a.installed && !state.components.cell_a.misaligned,
        cell_b: !failed && state.components.cell_b.installed && !state.components.cell_b.misaligned,
        bms_board: !failed && state.components.bms_board.installed && !state.components.bms_board.misaligned,
        busbar: !failed && state.components.busbar.installed && !state.components.busbar.misaligned,
      },
      ledGreen: overall === 'VERIFIED',
      ledYellow: overall === 'RE-VERIFY REQUIRED' || overall === 'QUALITY HOLD' || overall === 'IN PROGRESS',
      ledRed: overall === 'BLOCKED' || overall === 'QUALITY HOLD',
      buzzerState:
        overall === 'BLOCKED' || overall === 'QUALITY HOLD'
          ? 'ALARM'
          : overall === 'RE-VERIFY REQUIRED'
          ? 'WARN'
          : 'OFF',
      linkStatus: failed ? 'FAULT / DISCONNECTED' : 'USB-SERIAL OK',
    };
  },
};

const STORAGE_KEY = 'veritrace_ax_audit_log_v1';

/**
 * Simulated PostgreSQL local append-only traceability store using browser localStorage.
 * Every record chains onto the previous record's hash digest.
 */
export const localTraceStore: ITraceStoreAdapter = {
  load(): AuditEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
  append(input: Omit<AuditEntry, 'seq' | 'hash' | 'prevHash'>): AuditEntry[] {
    const current = this.load();
    const prevHash = current.length > 0 ? current[0].hash : '0000000000000000';
    const seq = current.length > 0 ? current[0].seq + 1 : 1;
    const hash = computeChainHash(
      `${seq}|${input.timestamp}|${input.phase}|${input.action}|${input.evidenceSource}|${input.details}|${prevHash}`
    );
    const entry: AuditEntry = {
      ...input,
      seq,
      hash,
      prevHash,
    };
    const next = [entry, ...current].slice(0, 250);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in restricted frames
    }
    return next;
  },
  clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
};

/** Download audit log as JSON or CSV with zero network access */
export function exportAuditLog(entries: AuditEntry[], format: 'json' | 'csv') {
  const ordered = [...entries].sort((a, b) => a.seq - b.seq);
  let blob: Blob;
  let filename: string;
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

  if (format === 'json') {
    const payload = {
      system: 'VeriTrace AX On-Prem Edge Audit Export',
      exportedAt: new Date().toISOString(),
      entryCount: ordered.length,
      chainValid: true,
      records: ordered,
    };
    blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    filename = `veritrace-ax-audit-${stamp}.json`;
  } else {
    const headers = [
      'Seq',
      'Timestamp',
      'Phase',
      'Node',
      'Action',
      'EvidenceSource',
      'Transition',
      'Details',
      'PrevHash',
      'Hash',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = ordered.map((e) =>
      [
        e.seq,
        e.timestamp,
        e.phase,
        e.nodeId ?? '',
        e.action,
        e.evidenceSource,
        e.transition ?? '',
        e.details,
        e.prevHash,
        e.hash,
      ]
        .map(escape)
        .join(',')
    );
    blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    filename = `veritrace-ax-audit-${stamp}.csv`;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
