import {
  DagNodeDef,
  FailureFlags,
  NodeId,
  NodeRecord,
  OverallHealth,
  PartId,
  PhysicalAssemblyState,
  ReinspectionPlanItem,
  ReinspectionSummary,
  ValidityStatus,
} from './types';

export const TORQUE_MIN_NM = 5.6;
export const TORQUE_MAX_NM = 6.4;
export const TORQUE_NOMINAL_NM = 6.0;

/**
 * Aerospace battery pack inspection DAG (11 nodes across 5 topological tiers).
 * Enables selective invalidation so unaffected branches stay VALID during maintenance.
 */
export const DAG_NODES: DagNodeDef[] = [
  {
    id: 'fiducial_scan',
    order: 1,
    title: 'Fixture & QR Fiducial ID',
    shortLabel: 'QR / Base ID',
    partId: 'enclosure_base',
    dependencies: [],
    requiredEvidence: ['camera'],
    col: 0,
    row: 1.5,
    instruction: 'Verify enclosure base seating and read printed QR/ArUco fiducial marker.',
    internalToEnclosure: false,
  },
  {
    id: 'cell_a_orient',
    order: 2,
    title: 'Cell Module A Orientation',
    shortLabel: 'Cell Mod A',
    partId: 'cell_a',
    dependencies: ['fiducial_scan'],
    requiredEvidence: ['camera', 'seat_sensor'],
    col: 1,
    row: 0.4,
    instruction: 'Confirm Cell Module A is installed with positive keying notch facing rear (+Z-).',
    internalToEnclosure: true,
  },
  {
    id: 'cell_b_orient',
    order: 3,
    title: 'Cell Module B Orientation',
    shortLabel: 'Cell Mod B',
    partId: 'cell_b',
    dependencies: ['fiducial_scan'],
    requiredEvidence: ['camera', 'seat_sensor'],
    col: 1,
    row: 1.5,
    instruction: 'Confirm Cell Module B polarity matches harness key and seats flush.',
    internalToEnclosure: true,
  },
  {
    id: 'bms_install',
    order: 4,
    title: 'BMS Control Board Seating',
    shortLabel: 'BMS Board',
    partId: 'bms_board',
    dependencies: ['fiducial_scan'],
    requiredEvidence: ['camera', 'seat_sensor'],
    col: 1,
    row: 2.6,
    instruction: 'Verify BMS PCB standoffs engage limit switch and connector aligns squarely.',
    internalToEnclosure: true,
  },
  {
    id: 'busbar_bridge',
    order: 5,
    title: 'Copper Busbar Bridge',
    shortLabel: 'Busbar Bridge',
    partId: 'busbar',
    dependencies: ['cell_a_orient', 'cell_b_orient'],
    requiredEvidence: ['camera', 'seat_sensor'],
    col: 2,
    row: 0.9,
    instruction: 'Verify copper busbar spans Cell A & Cell B terminals with Kapton sleeve intact.',
    internalToEnclosure: true,
  },
  {
    id: 'thermal_harness',
    order: 6,
    title: 'Thermal Sensor Harness',
    shortLabel: 'Thermal Lead',
    partId: 'thermal_harness',
    dependencies: ['cell_a_orient', 'bms_install'],
    requiredEvidence: ['camera'],
    col: 2,
    row: 2.3,
    instruction: 'Verify thermistor lug sits flush on Cell A side wall and routes cleanly to BMS.',
    internalToEnclosure: true,
  },
  {
    id: 'screw_fl',
    order: 7,
    title: 'Fastener F1 (FL) Torque',
    shortLabel: 'Screw F1 (FL)',
    partId: 'screw_fl',
    dependencies: ['busbar_bridge', 'bms_install'],
    requiredEvidence: ['torque_tool'],
    col: 3,
    row: 0.15,
    instruction: 'Tighten corner fastener F1 (FL) to 6.0 +/- 0.4 Nm with approved torque tool.',
    internalToEnclosure: false,
  },
  {
    id: 'screw_fr',
    order: 8,
    title: 'Fastener F2 (FR) Torque',
    shortLabel: 'Screw F2 (FR)',
    partId: 'screw_fr',
    dependencies: ['busbar_bridge', 'thermal_harness'],
    requiredEvidence: ['torque_tool'],
    col: 3,
    row: 1.05,
    instruction: 'Tighten corner fastener F2 (FR) to 6.0 +/- 0.4 Nm with approved torque tool.',
    internalToEnclosure: false,
  },
  {
    id: 'screw_rl',
    order: 9,
    title: 'Fastener F3 (RL) Torque',
    shortLabel: 'Screw F3 (RL)',
    partId: 'screw_rl',
    dependencies: ['cell_a_orient', 'busbar_bridge'],
    requiredEvidence: ['torque_tool'],
    col: 3,
    row: 1.95,
    instruction: 'Tighten corner fastener F3 (RL) to 6.0 +/- 0.4 Nm with approved torque tool.',
    internalToEnclosure: false,
  },
  {
    id: 'screw_rr',
    order: 10,
    title: 'Fastener F4 (RR) Torque',
    shortLabel: 'Screw F4 (RR)',
    partId: 'screw_rr',
    dependencies: ['cell_b_orient', 'bms_install'],
    requiredEvidence: ['torque_tool'],
    col: 3,
    row: 2.85,
    instruction: 'Tighten corner fastener F4 (RR) to 6.0 +/- 0.4 Nm with approved torque tool.',
    internalToEnclosure: false,
  },
  {
    id: 'enclosure_close',
    order: 11,
    title: 'Enclosure Lid & Reed Lock',
    shortLabel: 'Lid Closure',
    partId: 'lid',
    dependencies: ['screw_fl', 'screw_fr', 'screw_rl', 'screw_rr'],
    requiredEvidence: ['reed_sensor', 'camera'],
    col: 4,
    row: 1.5,
    instruction: 'Close cover lid, confirm magnetic reed switch engages, and archive closure check.',
    internalToEnclosure: false,
  },
];

export const DAG_MAP: Record<NodeId, DagNodeDef> = DAG_NODES.reduce((acc, n) => {
  acc[n.id] = n;
  return acc;
}, {} as Record<NodeId, DagNodeDef>);

export const PART_TO_NODE: Partial<Record<PartId, NodeId>> = {
  enclosure_base: 'fiducial_scan',
  cell_a: 'cell_a_orient',
  cell_b: 'cell_b_orient',
  bms_board: 'bms_install',
  busbar: 'busbar_bridge',
  thermal_harness: 'thermal_harness',
  screw_fl: 'screw_fl',
  screw_fr: 'screw_fr',
  screw_rl: 'screw_rl',
  screw_rr: 'screw_rr',
  lid: 'enclosure_close',
};

export const PART_LABELS: Record<PartId, string> = {
  enclosure_base: 'Enclosure Base & Fiducial',
  cell_a: 'Cell Module A (4S Pack)',
  cell_b: 'Cell Module B (4S Pack)',
  bms_board: 'BMS Control Board',
  thermal_harness: 'Thermal Sensor Harness',
  busbar: 'Copper Busbar Bridge',
  screw_fl: 'Fastener F1 (Front-Left)',
  screw_fr: 'Fastener F2 (Front-Right)',
  screw_rl: 'Fastener F3 (Rear-Left)',
  screw_rr: 'Fastener F4 (Rear-Right)',
  lid: 'Enclosure Cover Lid',
};

/** Pre-computed forward adjacency list (parent -> direct dependents) */
export function buildDependentsMap(): Record<NodeId, NodeId[]> {
  const map = {} as Record<NodeId, NodeId[]>;
  for (const n of DAG_NODES) {
    map[n.id] = [];
  }
  for (const n of DAG_NODES) {
    for (const dep of n.dependencies) {
      map[dep].push(n.id);
    }
  }
  return map;
}

const DEPENDENTS_MAP = buildDependentsMap();

/** BFS downstream traversal returning all dependent nodes (excluding root unless requested) */
export function getDownstreamNodes(root: NodeId, includeRoot = false): NodeId[] {
  const visited = new Set<NodeId>();
  const queue: NodeId[] = includeRoot ? [root] : [...DEPENDENTS_MAP[root]];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const child of DEPENDENTS_MAP[cur]) {
      if (!visited.has(child)) {
        queue.push(child);
      }
    }
  }
  // Return in strict topological order
  return DAG_NODES.filter((n) => visited.has(n.id)).map((n) => n.id);
}

/** Creates an initial fully-verified baseline assembly so maintenance/invalidation is immediately demonstrable */
export function createVerifiedBaselineRecords(timestamp: string): Record<NodeId, NodeRecord> {
  const records = {} as Record<NodeId, NodeRecord>;
  for (const node of DAG_NODES) {
    const isTorque = node.requiredEvidence.includes('torque_tool');
    const isClose = node.id === 'enclosure_close';
    records[node.id] = {
      id: node.id,
      status: 'VALID',
      confidence: isTorque ? 0.99 : isClose ? 0.98 : 0.96 + ((node.order % 4) * 0.007),
      evidenceSource: isTorque
        ? 'Physical Torque Tool'
        : isClose
        ? 'ESP32 Reed / Limit Sensor'
        : 'Camera (1080p USB)',
      verifiedAt: timestamp,
      invalidatedReason: null,
      preservedAfterMaintenance: false,
      requiresPreClosureEvidence: node.internalToEnclosure,
      usingPreClosureFallback: false,
    };
  }
  return records;
}

export function createInitialPhysicalState(timestamp: string): PhysicalAssemblyState {
  const snaps: PhysicalAssemblyState['preClosureSnapshots'] = {};
  for (const node of DAG_NODES) {
    if (node.internalToEnclosure) {
      snaps[node.id] = {
        nodeId: node.id,
        capturedAt: timestamp,
        confidence: 0.96 + ((node.order % 3) * 0.01),
        summary: `${node.title} seated, oriented, and clear before cover lock.`,
        evidenceRef: `SNAP-${node.order.toString().padStart(2, '0')}-${timestamp.slice(11, 19).replace(/:/g, '')}`,
      };
    }
  }

  return {
    serialNumber: 'VTX-BAT-2026-0418',
    lotCode: 'AERO-US-09B',
    lidClosed: true,
    fiducialReadable: true,
    components: {
      cell_a: { installed: true, orientedCorrectly: true, misaligned: false, replacedCount: 0 },
      cell_b: { installed: true, orientedCorrectly: true, misaligned: false, replacedCount: 0 },
      bms_board: { installed: true, orientedCorrectly: true, misaligned: false, replacedCount: 0 },
      thermal_harness: { installed: true, orientedCorrectly: true, misaligned: false, replacedCount: 0 },
      busbar: { installed: true, orientedCorrectly: true, misaligned: false, replacedCount: 0 },
    },
    fasteners: {
      screw_fl: { installed: true, torqueNm: 6.0, toolVerified: true },
      screw_fr: { installed: true, torqueNm: 6.1, toolVerified: true },
      screw_rl: { installed: true, torqueNm: 5.9, toolVerified: true },
      screw_rr: { installed: true, torqueNm: 6.0, toolVerified: true },
    },
    preClosureSnapshots: snaps,
  };
}

/**
 * Core Verification Validity Engine:
 * Selectively invalidates root + all downstream dependent nodes while
 * preserving every unaffected VALID branch in the graph.
 */
export function applySelectiveInvalidation(
  current: Record<NodeId, NodeRecord>,
  root: NodeId,
  reason: string,
  timestamp: string,
  rootStatus: ValidityStatus = 'INVALIDATED',
  downstreamStatus: ValidityStatus = 'RE-VERIFY REQUIRED'
): { nextRecords: Record<NodeId, NodeRecord>; summary: ReinspectionSummary } {
  const affectedList = getDownstreamNodes(root, true);
  const affectedSet = new Set<NodeId>(affectedList);
  const preservedNodes: NodeId[] = [];
  const nextRecords = {} as Record<NodeId, NodeRecord>;

  for (const node of DAG_NODES) {
    const prev = current[node.id];
    if (affectedSet.has(node.id)) {
      const isRoot = node.id === root;
      nextRecords[node.id] = {
        ...prev,
        status: isRoot ? rootStatus : downstreamStatus,
        verifiedAt: isRoot ? null : prev.verifiedAt,
        confidence: isRoot ? null : prev.confidence,
        invalidatedReason: isRoot
          ? reason
          : `Depends on ${DAG_MAP[root].shortLabel} — ${reason}`,
        preservedAfterMaintenance: false,
        usingPreClosureFallback: false,
      };
    } else {
      const stayedValid = prev.status === 'VALID';
      if (stayedValid) preservedNodes.push(node.id);
      nextRecords[node.id] = {
        ...prev,
        preservedAfterMaintenance: stayedValid,
      };
    }
  }

  const plan: ReinspectionPlanItem[] = affectedList.map((id, idx) => ({
    nodeId: id,
    title: DAG_MAP[id].title,
    status: nextRecords[id].status,
    reason: nextRecords[id].invalidatedReason ?? 'Dependent check requires fresh evidence.',
    order: idx + 1,
  }));

  return {
    nextRecords,
    summary: {
      triggeredBy: reason,
      triggeredAt: timestamp,
      preservedNodes,
      affectedNodes: affectedList,
      plan,
    },
  };
}

/** Check whether all upstream prerequisites of a node are currently VALID */
export function arePrerequisitesValid(
  nodeId: NodeId,
  records: Record<NodeId, NodeRecord>
): { ok: boolean; missing: NodeId[] } {
  const missing = DAG_MAP[nodeId].dependencies.filter(
    (depId) => records[depId].status !== 'VALID'
  );
  return { ok: missing.length === 0, missing };
}

/** Check whether physical hardware + failure flags supply sufficient evidence for a node */
export function evaluateNodeEvidence(
  nodeId: NodeId,
  physical: PhysicalAssemblyState,
  failures: FailureFlags
): {
  canVerify: boolean;
  blockedStatus?: ValidityStatus;
  reason?: string;
  evidenceSource?: NodeRecord['evidenceSource'];
  confidence?: number;
  usedPreClosure?: boolean;
} {
  // Dual failure -> mandatory Quality Hold
  if (failures.cameraFailed && failures.sensorFailed) {
    return {
      canVerify: false,
      blockedStatus: 'QUALITY HOLD',
      reason: 'Both camera and ESP32 sensor failed. Assembly locked in QUALITY HOLD.',
    };
  }

  const def = DAG_MAP[nodeId];

  // Physical check per node type
  if (nodeId === 'fiducial_scan') {
    if (!physical.fiducialReadable) {
      return { canVerify: false, blockedStatus: 'BLOCKED', reason: 'QR/ArUco fiducial unreadable or obstructed.' };
    }
  }

  if (
    nodeId === 'cell_a_orient' ||
    nodeId === 'cell_b_orient' ||
    nodeId === 'bms_install' ||
    nodeId === 'thermal_harness' ||
    nodeId === 'busbar_bridge'
  ) {
    const partKey = def.partId as keyof PhysicalAssemblyState['components'];
    const comp = physical.components[partKey];
    if (!comp.installed) {
      return { canVerify: false, blockedStatus: 'INVALIDATED', reason: `${PART_LABELS[def.partId]} is missing / removed.` };
    }
    if (!comp.orientedCorrectly) {
      return { canVerify: false, blockedStatus: 'BLOCKED', reason: `${PART_LABELS[def.partId]} orientation is reversed (180 deg error).` };
    }
    if (comp.misaligned) {
      return { canVerify: false, blockedStatus: 'BLOCKED', reason: `${PART_LABELS[def.partId]} is misaligned / unseated.` };
    }
  }

  if (nodeId === 'screw_fl' || nodeId === 'screw_fr' || nodeId === 'screw_rl' || nodeId === 'screw_rr') {
    const screw = physical.fasteners[nodeId];
    if (!screw.installed) {
      return { canVerify: false, blockedStatus: 'INVALIDATED', reason: `${PART_LABELS[nodeId]} is removed.` };
    }
    if (screw.torqueNm < TORQUE_MIN_NM || screw.torqueNm > TORQUE_MAX_NM) {
      return {
        canVerify: false,
        blockedStatus: 'BLOCKED',
        reason: `Torque ${screw.torqueNm.toFixed(1)} Nm out of spec (5.6–6.4 Nm). Use approved physical torque tool.`,
      };
    }
    if (!screw.toolVerified) {
      return {
        canVerify: false,
        blockedStatus: 'RE-VERIFY REQUIRED',
        reason: 'Pending approved physical measurement tool torque confirmation.',
      };
    }
    return {
      canVerify: true,
      evidenceSource: 'Physical Torque Tool',
      confidence: 0.99,
    };
  }

  if (nodeId === 'enclosure_close') {
    if (!physical.lidClosed) {
      return { canVerify: false, blockedStatus: 'RE-VERIFY REQUIRED', reason: 'Enclosure lid is open. Close cover to engage reed switch.' };
    }
    if (failures.sensorFailed) {
      return { canVerify: false, blockedStatus: 'BLOCKED', reason: 'ESP32 reed/limit switch offline — sensor-dependent closure verification suspended.' };
    }
  }

  // Hidden component inside closed enclosure -> allow ONLY if valid pre-closure snapshot exists
  if (def.internalToEnclosure && physical.lidClosed) {
    const snap = physical.preClosureSnapshots[nodeId];
    if (snap) {
      return {
        canVerify: true,
        evidenceSource: 'Pre-Closure Snapshot',
        confidence: snap.confidence,
        usedPreClosure: true,
      };
    }
    return {
      canVerify: false,
      blockedStatus: 'BLOCKED',
      reason: 'Component occluded by closed lid with no valid pre-closure evidence. Open lid to inspect.',
    };
  }

  // Sensor dependency check
  if (def.requiredEvidence.includes('seat_sensor') && failures.sensorFailed) {
    return {
      canVerify: false,
      blockedStatus: 'BLOCKED',
      reason: 'ESP32 seating limit switch failed — sensor-dependent check suspended.',
    };
  }

  // AI uncertainty check
  if (failures.aiUncertain && def.requiredEvidence.includes('camera')) {
    return {
      canVerify: false,
      blockedStatus: 'RE-VERIFY REQUIRED',
      reason: 'AI confidence below threshold (0.61 < 0.85). Requesting additional inspection.',
    };
  }

  // Camera failure fallback check
  if (def.requiredEvidence.includes('camera') && failures.cameraFailed) {
    if (failures.altCameraActive) {
      return {
        canVerify: true,
        evidenceSource: 'Alt Camera / Manual Method',
        confidence: 0.94,
      };
    }
    return {
      canVerify: false,
      blockedStatus: 'BLOCKED',
      reason: 'Primary 1080p camera failed. Switch to Approved Alternative Camera / Manual Method.',
    };
  }

  return {
    canVerify: true,
    evidenceSource: def.requiredEvidence.includes('reed_sensor')
      ? 'ESP32 Reed / Limit Sensor'
      : 'Camera (1080p USB)',
    confidence: nodeId === 'enclosure_close' ? 0.98 : 0.97,
  };
}

/** Overall pack assurance status */
export function computeOverallHealth(
  records: Record<NodeId, NodeRecord>,
  failures: FailureFlags
): OverallHealth {
  if (failures.cameraFailed && failures.sensorFailed) {
    return 'QUALITY HOLD';
  }
  const statuses = Object.values(records).map((r) => r.status);
  if (statuses.includes('QUALITY HOLD')) return 'QUALITY HOLD';
  if (statuses.includes('BLOCKED')) return 'BLOCKED';
  if (statuses.includes('INVALIDATED') || statuses.includes('RE-VERIFY REQUIRED')) {
    return 'RE-VERIFY REQUIRED';
  }
  if (statuses.every((s) => s === 'VALID')) return 'VERIFIED';
  return 'IN PROGRESS';
}

/** Deterministic offline tamper-evident digest (FNV-1a 64-bit style hex) */
export function computeChainHash(payload: string): string {
  let h1 = 0xdeadbeef ^ payload.length;
  let h2 = 0x41c6ce57 ^ payload.length;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
