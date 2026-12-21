/**
 * Core domain types for VeriTrace AX Digital Twin.
 * Designed so the simulated Vision (YOLO/OpenCV), Sensor (ESP32),
 * and Traceability (PostgreSQL) layers can be swapped to a real FastAPI backend.
 */

export type ValidityStatus =
  | 'VALID'
  | 'INVALIDATED'
  | 'RE-VERIFY REQUIRED'
  | 'PENDING'
  | 'BLOCKED'
  | 'QUALITY HOLD';

export type WorkflowPhase =
  | 'OBSERVE'
  | 'DETECT'
  | 'VERIFY'
  | 'ALERT'
  | 'REVERIFY'
  | 'RECORD';

export type EvidenceSource =
  | 'Camera (1080p USB)'
  | 'Alt Camera / Manual Method'
  | 'Pre-Closure Snapshot'
  | 'ESP32 Reed / Limit Sensor'
  | 'Physical Torque Tool'
  | 'Validity Engine'
  | 'Operator Action';

export type PartId =
  | 'enclosure_base'
  | 'cell_a'
  | 'cell_b'
  | 'bms_board'
  | 'thermal_harness'
  | 'busbar'
  | 'screw_fl'
  | 'screw_fr'
  | 'screw_rl'
  | 'screw_rr'
  | 'lid';

export type NodeId =
  | 'fiducial_scan'
  | 'cell_a_orient'
  | 'cell_b_orient'
  | 'bms_install'
  | 'thermal_harness'
  | 'busbar_bridge'
  | 'screw_fl'
  | 'screw_fr'
  | 'screw_rl'
  | 'screw_rr'
  | 'enclosure_close';

export interface ComponentPhysicalState {
  installed: boolean;
  orientedCorrectly: boolean; // false = rotated 180 deg / reversed polarity
  misaligned: boolean; // true = offset / unseated
  replacedCount: number;
  lastReplacedAt?: string;
}

export interface FastenerPhysicalState {
  installed: boolean;
  torqueNm: number; // target 6.0 +/- 0.4 Nm
  toolVerified: boolean; // true when approved physical torque tool confirmed
}

export interface PreClosureSnapshot {
  nodeId: NodeId;
  capturedAt: string;
  confidence: number;
  summary: string;
  evidenceRef: string;
}

export interface PhysicalAssemblyState {
  serialNumber: string;
  lotCode: string;
  lidClosed: boolean;
  fiducialReadable: boolean;
  components: {
    cell_a: ComponentPhysicalState;
    cell_b: ComponentPhysicalState;
    bms_board: ComponentPhysicalState;
    thermal_harness: ComponentPhysicalState;
    busbar: ComponentPhysicalState;
  };
  fasteners: {
    screw_fl: FastenerPhysicalState;
    screw_fr: FastenerPhysicalState;
    screw_rl: FastenerPhysicalState;
    screw_rr: FastenerPhysicalState;
  };
  preClosureSnapshots: Partial<Record<NodeId, PreClosureSnapshot>>;
}

export interface FailureFlags {
  cameraFailed: boolean;
  altCameraActive: boolean;
  sensorFailed: boolean;
  aiUncertain: boolean;
  internetFailed: boolean; // confirms local on-prem operation
  hiddenComponentTriggered: boolean;
  skippedStepAttempted: boolean;
  lowTorqueFaultScrew: 'screw_fl' | 'screw_fr' | 'screw_rl' | 'screw_rr' | null;
}

export interface NodeRecord {
  id: NodeId;
  status: ValidityStatus;
  confidence: number | null;
  evidenceSource: EvidenceSource | null;
  verifiedAt: string | null;
  invalidatedReason: string | null;
  preservedAfterMaintenance: boolean;
  requiresPreClosureEvidence: boolean;
  usingPreClosureFallback: boolean;
}

export interface DagNodeDef {
  id: NodeId;
  order: number;
  title: string;
  shortLabel: string;
  partId: PartId;
  dependencies: NodeId[];
  requiredEvidence: ('camera' | 'seat_sensor' | 'reed_sensor' | 'torque_tool')[];
  col: number; // SVG column 0..4
  row: number; // SVG row 0..3
  instruction: string;
  internalToEnclosure: boolean;
}

export interface ReinspectionPlanItem {
  nodeId: NodeId;
  title: string;
  status: ValidityStatus;
  reason: string;
  order: number;
}

export interface ReinspectionSummary {
  triggeredBy: string | null;
  triggeredAt: string | null;
  preservedNodes: NodeId[];
  affectedNodes: NodeId[];
  plan: ReinspectionPlanItem[];
}

export interface AuditEntry {
  id: string;
  seq: number;
  timestamp: string;
  phase: WorkflowPhase;
  nodeId?: NodeId;
  partId?: PartId;
  action: string;
  evidenceSource: EvidenceSource;
  transition?: string;
  details: string;
  hash: string;
  prevHash: string;
}

export interface DetectionBox {
  partId: PartId;
  label: string;
  confidence: number;
  status: 'OK' | 'WARN' | 'ERROR' | 'MISSING' | 'OCCLUDED';
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  angleDeg: number;
  note: string;
}

export interface Esp32Telemetry {
  reedSwitchClosed: boolean;
  seatSwitches: {
    cell_a: boolean;
    cell_b: boolean;
    bms_board: boolean;
    busbar: boolean;
  };
  ledGreen: boolean;
  ledYellow: boolean;
  ledRed: boolean;
  buzzerState: 'OFF' | 'CHIRP' | 'WARN' | 'ALARM';
  linkStatus: 'USB-SERIAL OK' | 'FAULT / DISCONNECTED';
}

export type CameraPreset = 'iso' | 'top' | 'front' | 'closeup';
export type MainViewTab = 'workstation' | 'vision' | 'audit';
export type RightPanelTab = 'dag' | 'failures' | 'inspector';

export interface AssemblyAlert {
  level: 'INFO' | 'WARN' | 'ERROR' | 'HOLD';
  title: string;
  message: string;
  correctiveAction: string;
}

/** Clean swappable backend adapter interfaces for FastAPI + OpenCV + ESP32 + PostgreSQL */
export interface IVisionAdapter {
  mode: 'SIMULATED_LOCAL_YOLO' | 'ALT_CAMERA_MANUAL' | 'OFFLINE_FAILED';
  detectFrame(state: PhysicalAssemblyState, failures: FailureFlags): DetectionBox[];
}

export interface ISensorAdapter {
  readTelemetry(
    state: PhysicalAssemblyState,
    failures: FailureFlags,
    overall: OverallHealth
  ): Esp32Telemetry;
}

export interface ITraceStoreAdapter {
  load(): AuditEntry[];
  append(entry: Omit<AuditEntry, 'seq' | 'hash' | 'prevHash'>): AuditEntry[];
  clear(): void;
}

export type OverallHealth =
  | 'VERIFIED'
  | 'IN PROGRESS'
  | 'RE-VERIFY REQUIRED'
  | 'BLOCKED'
  | 'QUALITY HOLD';
