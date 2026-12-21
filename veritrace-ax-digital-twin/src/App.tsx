import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  WifiOff,
  XCircle,
  Play,
  RotateCcw,
  Wrench,
  RotateCw,
  Trash2,
  LockOpen,
  Lock,
} from 'lucide-react';
import {
  AuditEntry,
  FailureFlags,
  MainViewTab,
  NodeId,
  NodeRecord,
  PartId,
  PhysicalAssemblyState,
  ReinspectionSummary,
  RightPanelTab,
  WorkflowPhase,
} from './core/types';
import {
  applySelectiveInvalidation,
  arePrerequisitesValid,
  computeOverallHealth,
  createInitialPhysicalState,
  createVerifiedBaselineRecords,
  DAG_MAP,
  DAG_NODES,
  evaluateNodeEvidence,
  PART_LABELS,
  PART_TO_NODE,
  TORQUE_MAX_NM,
  TORQUE_MIN_NM,
} from './core/dagEngine';
import {
  localSensorAdapter,
  localTraceStore,
  localVisionAdapter,
} from './core/adapters';
import { buzzer } from './core/audioFeedback';
import { Workstation3D } from './components/Workstation3D';
import { DependencyGraph } from './components/DependencyGraph';
import { FailureSimulator } from './components/FailureSimulator';
import { InspectorPanel } from './components/InspectorPanel';
import { VisionFeedCanvas } from './components/VisionFeedCanvas';
import { TraceabilityLog } from './components/TraceabilityLog';

const INITIAL_FAILURES: FailureFlags = {
  cameraFailed: false,
  altCameraActive: false,
  sensorFailed: false,
  aiUncertain: false,
  internetFailed: false,
  hiddenComponentTriggered: false,
  skippedStepAttempted: false,
  lowTorqueFaultScrew: null,
};

const WORKFLOW_STEPS: WorkflowPhase[] = [
  'OBSERVE',
  'DETECT',
  'VERIFY',
  'ALERT',
  'REVERIFY',
  'RECORD',
];

function nowIso() {
  return new Date().toISOString();
}

function makeUid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const initStamp = useRef(nowIso()).current;

  const [mainTab, setMainTab] = useState<MainViewTab>('workstation');
  const [rightTab, setRightTab] = useState<RightPanelTab>('dag');
  const [physical, setPhysical] = useState<PhysicalAssemblyState>(() =>
    createInitialPhysicalState(initStamp)
  );
  const [records, setRecords] = useState<Record<NodeId, NodeRecord>>(() =>
    createVerifiedBaselineRecords(initStamp)
  );
  const [failures, setFailures] = useState<FailureFlags>(INITIAL_FAILURES);
  const [phase, setPhase] = useState<WorkflowPhase>('OBSERVE');
  const [selectedPart, setSelectedPart] = useState<PartId | null>('cell_b');
  const [explodedAmount, setExplodedAmount] = useState(0);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [reinspectionSummary, setReinspectionSummary] =
    useState<ReinspectionSummary | null>(null);
  const [guidanceMessage, setGuidanceMessage] = useState<string>(
    'Baseline pack VTX-BAT-2026-0418 is verified. Click any 3D part or open Failure Sim to test selective DAG invalidation.'
  );

  // Seed initial traceability record once if empty
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>(() => {
    const existing = localTraceStore.load();
    if (existing.length > 0) return existing;
    return localTraceStore.append({
      id: makeUid(),
      timestamp: initStamp,
      phase: 'RECORD',
      action: 'Baseline Verification Loaded',
      evidenceSource: 'Validity Engine',
      transition: 'PENDING → VALID (11/11)',
      details:
        'All 11 assembly checks backed by valid pre-closure optical, ESP32 sensor, and torque tool evidence.',
    });
  });

  const logEvent = useCallback(
    (entry: Omit<AuditEntry, 'id' | 'seq' | 'hash' | 'prevHash' | 'timestamp'>) => {
      const next = localTraceStore.append({
        ...entry,
        id: makeUid(),
        timestamp: nowIso(),
      });
      setAuditEntries(next);
    },
    []
  );

  const overall = useMemo(
    () => computeOverallHealth(records, failures),
    [records, failures]
  );

  const detections = useMemo(
    () => localVisionAdapter.detectFrame(physical, failures),
    [physical, failures]
  );

  const telemetry = useMemo(
    () => localSensorAdapter.readTelemetry(physical, failures, overall),
    [physical, failures, overall]
  );

  const handleToggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      buzzer.enabled = !prev;
      if (!prev) buzzer.click();
      return !prev;
    });
  }, []);

  /** Toggle enclosure lid open/closed with selective invalidation */
  const handleToggleLid = useCallback(() => {
    const ts = nowIso();
    setPhysical((prev) => {
      const nextClosed = !prev.lidClosed;
      const nextSnaps = { ...prev.preClosureSnapshots };
      // Capture fresh pre-closure snapshots for all currently valid internal modules upon closing
      if (nextClosed) {
        for (const node of DAG_NODES) {
          if (node.internalToEnclosure && records[node.id].status === 'VALID') {
            nextSnaps[node.id] = {
              nodeId: node.id,
              capturedAt: ts,
              confidence: records[node.id].confidence ?? 0.96,
              summary: `${node.title} captured prior to lid closure.`,
              evidenceRef: `SNAP-${node.order.toString().padStart(2, '0')}-${ts.slice(11, 19).replace(/:/g, '')}`,
            };
          }
        }
      }

      if (!nextClosed) {
        // Opening enclosure: invalidate ONLY enclosure_close, preserve all 10 internal inspections!
        const { nextRecords, summary } = applySelectiveInvalidation(
          records,
          'enclosure_close',
          'Enclosure lid opened for access/inspection',
          ts,
          'RE-VERIFY REQUIRED',
          'RE-VERIFY REQUIRED'
        );
        setRecords(nextRecords);
        setReinspectionSummary(summary);
        setPhase('REVERIFY');
        setGuidanceMessage(
          'Enclosure lid opened. Closure check marked RE-VERIFY REQUIRED; all 10 internal inspections remain VALID until disturbed.'
        );
        buzzer.warn();
        logEvent({
          phase: 'REVERIFY',
          nodeId: 'enclosure_close',
          partId: 'lid',
          action: 'Enclosure Opened',
          evidenceSource: 'ESP32 Reed / Limit Sensor',
          transition: 'VALID → RE-VERIFY REQUIRED',
          details: 'Magnetic reed switch opened. 10 internal checks preserved.',
        });
      } else {
        setPhase('VERIFY');
        setGuidanceMessage(
          'Enclosure lid closed. Click Verify on Lid Closure to confirm reed switch lock.'
        );
        buzzer.click();
        logEvent({
          phase: 'OBSERVE',
          partId: 'lid',
          action: 'Enclosure Closed',
          evidenceSource: 'Pre-Closure Snapshot',
          details: 'Pre-closure evidence archive refreshed before cover seal.',
        });
      }

      return { ...prev, lidClosed: nextClosed, preClosureSnapshots: nextSnaps };
    });
  }, [records, logEvent]);

  /** Mutate an internal component physically + trigger selective DAG invalidation */
  const handleComponentAction = useCallback(
    (
      partId: keyof PhysicalAssemblyState['components'],
      action: 'toggle_install' | 'flip_orient' | 'toggle_misalign' | 'replace'
    ) => {
      const ts = nowIso();
      const nodeId = PART_TO_NODE[partId]!;
      const label = PART_LABELS[partId];

      setPhysical((prev) => {
        const cur = prev.components[partId];
        const nextComp = { ...cur };
        let reason = '';
        let openLidNeeded = false;

        if (action === 'toggle_install') {
          nextComp.installed = !cur.installed;
          reason = nextComp.installed ? `${label} reinstalled` : `${label} removed`;
          openLidNeeded = true;
        } else if (action === 'flip_orient') {
          nextComp.orientedCorrectly = !cur.orientedCorrectly;
          reason = nextComp.orientedCorrectly
            ? `${label} orientation corrected (0°)`
            : `${label} rotated 180° (polarity error)`;
          openLidNeeded = true;
        } else if (action === 'toggle_misalign') {
          nextComp.misaligned = !cur.misaligned;
          reason = nextComp.misaligned ? `${label} misaligned / unseated` : `${label} seated flush`;
          openLidNeeded = true;
        } else {
          nextComp.installed = true;
          nextComp.orientedCorrectly = true;
          nextComp.misaligned = false;
          nextComp.replacedCount = cur.replacedCount + 1;
          nextComp.lastReplacedAt = ts;
          reason = `${label} replaced during maintenance (Rev #${nextComp.replacedCount})`;
          openLidNeeded = true;
        }

        // Remove stale pre-closure snapshot for replaced/disturbed component so fresh evidence is required
        const nextSnaps = { ...prev.preClosureSnapshots };
        delete nextSnaps[nodeId];

        const { nextRecords, summary } = applySelectiveInvalidation(
          records,
          nodeId,
          reason,
          ts,
          action === 'replace' || action === 'toggle_install' ? 'INVALIDATED' : 'BLOCKED',
          'RE-VERIFY REQUIRED'
        );

        setRecords(nextRecords);
        setReinspectionSummary(summary);
        setPhase(action === 'replace' ? 'REVERIFY' : 'ALERT');
        setGuidanceMessage(
          `${reason}. Affected: ${summary.affectedNodes.length} check(s) invalidated/re-verify. Preserved: ${summary.preservedNodes.length} unaffected check(s) kept VALID.`
        );
        if (action === 'flip_orient' && !nextComp.orientedCorrectly) {
          buzzer.alarm();
        } else if (action === 'toggle_install' && !nextComp.installed) {
          buzzer.alarm();
        } else {
          buzzer.warn();
        }

        logEvent({
          phase: action === 'replace' ? 'REVERIFY' : 'DETECT',
          nodeId,
          partId,
          action: action === 'replace' ? 'Component Replaced' : 'Component Disturbed',
          evidenceSource: 'Validity Engine',
          transition: `VALID → ${action === 'replace' || action === 'toggle_install' ? 'INVALIDATED' : 'BLOCKED'}`,
          details: `${reason}. Preserved ${summary.preservedNodes.length} unaffected checks; ${summary.affectedNodes.length} scheduled for re-inspection.`,
        });

        return {
          ...prev,
          lidClosed: openLidNeeded ? false : prev.lidClosed,
          preClosureSnapshots: nextSnaps,
          components: {
            ...prev.components,
            [partId]: nextComp,
          },
        };
      });
    },
    [records, logEvent]
  );

  /** Update fastener torque + require approved physical tool confirmation */
  const handleSetScrewTorque = useCallback(
    (
      screwId: keyof PhysicalAssemblyState['fasteners'],
      torqueNm: number,
      toolConfirm: boolean
    ) => {
      const ts = nowIso();
      const inSpec = torqueNm >= TORQUE_MIN_NM && torqueNm <= TORQUE_MAX_NM;

      setPhysical((prev) => ({
        ...prev,
        fasteners: {
          ...prev.fasteners,
          [screwId]: {
            ...prev.fasteners[screwId],
            installed: true,
            torqueNm,
            toolVerified: toolConfirm && inSpec,
          },
        },
      }));

      if (toolConfirm && inSpec) {
        setFailures((f) => ({
          ...f,
          lowTorqueFaultScrew: f.lowTorqueFaultScrew === screwId ? null : f.lowTorqueFaultScrew,
        }));
        setRecords((prev) => ({
          ...prev,
          [screwId]: {
            ...prev[screwId],
            status: 'VALID',
            confidence: 0.99,
            evidenceSource: 'Physical Torque Tool',
            verifiedAt: ts,
            invalidatedReason: null,
            preservedAfterMaintenance: false,
            usingPreClosureFallback: false,
          },
        }));
        setPhase('RECORD');
        setGuidanceMessage(
          `${PART_LABELS[screwId]} torque confirmed at ${torqueNm.toFixed(1)} Nm with approved physical tool.`
        );
        buzzer.pass();
        logEvent({
          phase: 'VERIFY',
          nodeId: screwId,
          partId: screwId,
          action: 'Torque Tool Verified',
          evidenceSource: 'Physical Torque Tool',
          transition: 'BLOCKED → VALID',
          details: `Measured ${torqueNm.toFixed(1)} Nm (spec 5.6–6.4 Nm).`,
        });
      } else {
        const { nextRecords, summary } = applySelectiveInvalidation(
          records,
          screwId,
          inSpec
            ? 'Pending physical torque tool confirmation'
            : `Out-of-spec torque (${torqueNm.toFixed(1)} Nm)`,
          ts,
          inSpec ? 'RE-VERIFY REQUIRED' : 'BLOCKED',
          'RE-VERIFY REQUIRED'
        );
        setRecords(nextRecords);
        setReinspectionSummary(summary);
        setPhase('ALERT');
        setGuidanceMessage(
          inSpec
            ? `Click "Confirm 6.0 Nm Tool" to record physical measurement evidence for ${PART_LABELS[screwId]}.`
            : `${PART_LABELS[screwId]} torque ${torqueNm.toFixed(1)} Nm is out of spec (5.6–6.4 Nm). Approved physical measurement tool required.`
        );
        if (!inSpec) buzzer.alarm();
      }
    },
    [records, logEvent]
  );

  const handleToggleScrewInstall = useCallback(
    (screwId: keyof PhysicalAssemblyState['fasteners']) => {
      const ts = nowIso();
      setPhysical((prev) => {
        const cur = prev.fasteners[screwId];
        const installed = !cur.installed;
        const { nextRecords, summary } = applySelectiveInvalidation(
          records,
          screwId,
          installed ? 'Fastener reinstalled — torque tool needed' : 'Fastener removed',
          ts,
          installed ? 'RE-VERIFY REQUIRED' : 'INVALIDATED',
          'RE-VERIFY REQUIRED'
        );
        setRecords(nextRecords);
        setReinspectionSummary(summary);
        setPhase('ALERT');
        setGuidanceMessage(
          installed
            ? `${PART_LABELS[screwId]} installed. Confirm 6.0 Nm torque with physical tool.`
            : `${PART_LABELS[screwId]} removed. Dependent closure check requires re-verification.`
        );
        buzzer.warn();
        logEvent({
          phase: 'DETECT',
          nodeId: screwId,
          partId: screwId,
          action: installed ? 'Fastener Installed' : 'Fastener Removed',
          evidenceSource: 'Camera (1080p USB)',
          transition: installed ? 'INVALIDATED → RE-VERIFY REQUIRED' : 'VALID → INVALIDATED',
          details: `${PART_LABELS[screwId]} physical state changed.`,
        });
        return {
          ...prev,
          fasteners: {
            ...prev.fasteners,
            [screwId]: { ...cur, installed, toolVerified: false },
          },
        };
      });
    },
    [records, logEvent]
  );

  /** Attempt to verify a single DAG node enforcing strict sequence & evidence rules */
  const handleVerifyNode = useCallback(
    (nodeId: NodeId) => {
      const ts = nowIso();
      const def = DAG_MAP[nodeId];

      // Strict prerequisite sequence check (prevents skipping steps!)
      const prereq = arePrerequisitesValid(nodeId, records);
      if (!prereq.ok) {
        const missingNames = prereq.missing.map((m) => DAG_MAP[m].shortLabel).join(', ');
        setPhase('ALERT');
        setGuidanceMessage(
          `Blocked: Cannot verify "${def.title}" before prerequisite(s): ${missingNames}.`
        );
        buzzer.alarm();
        logEvent({
          phase: 'ALERT',
          nodeId,
          partId: def.partId,
          action: 'Sequence Violation Blocked',
          evidenceSource: 'Validity Engine',
          transition: `${records[nodeId].status} → BLOCKED`,
          details: `Attempted out-of-sequence verification while ${missingNames} not VALID.`,
        });
        return;
      }

      // Evidence sufficiency check
      const check = evaluateNodeEvidence(nodeId, physical, failures);
      if (!check.canVerify) {
        setRecords((prev) => ({
          ...prev,
          [nodeId]: {
            ...prev[nodeId],
            status: check.blockedStatus ?? 'BLOCKED',
            invalidatedReason: check.reason ?? 'Insufficient evidence.',
          },
        }));
        setPhase('ALERT');
        setGuidanceMessage(check.reason ?? 'Insufficient current evidence to mark VALID.');
        buzzer.alarm();
        logEvent({
          phase: 'ALERT',
          nodeId,
          partId: def.partId,
          action: 'Verification Refused',
          evidenceSource: 'Validity Engine',
          transition: `${records[nodeId].status} → ${check.blockedStatus}`,
          details: check.reason ?? 'Evidence insufficient.',
        });
        return;
      }

      // Capture fresh pre-closure snapshot for internal components when lid is open
      if (def.internalToEnclosure && !physical.lidClosed) {
        setPhysical((prev) => ({
          ...prev,
          preClosureSnapshots: {
            ...prev.preClosureSnapshots,
            [nodeId]: {
              nodeId,
              capturedAt: ts,
              confidence: check.confidence ?? 0.97,
              summary: `${def.title} verified with live optical + sensor evidence.`,
              evidenceRef: `SNAP-${def.order.toString().padStart(2, '0')}-${ts.slice(11, 19).replace(/:/g, '')}`,
            },
          },
        }));
      }

      const prevStatus = records[nodeId].status;
      setRecords((prev) => ({
        ...prev,
        [nodeId]: {
          ...prev[nodeId],
          status: 'VALID',
          confidence: check.confidence ?? 0.97,
          evidenceSource: check.evidenceSource ?? 'Camera (1080p USB)',
          verifiedAt: ts,
          invalidatedReason: null,
          preservedAfterMaintenance: false,
          usingPreClosureFallback: Boolean(check.usedPreClosure),
        },
      }));
      setFailures((f) => ({ ...f, skippedStepAttempted: false }));
      setPhase('RECORD');
      setGuidanceMessage(
        `${def.title} verified via ${check.evidenceSource}${check.usedPreClosure ? ' (valid pre-closure evidence)' : ''}.`
      );
      buzzer.pass();
      logEvent({
        phase: 'RECORD',
        nodeId,
        partId: def.partId,
        action: 'Step Verified',
        evidenceSource: check.evidenceSource ?? 'Camera (1080p USB)',
        transition: `${prevStatus} → VALID`,
        details: check.usedPreClosure
          ? 'Accepted valid pre-closure snapshot while enclosure closed.'
          : `Verified with ${((check.confidence ?? 0.97) * 100).toFixed(0)}% confidence.`,
      });
    },
    [records, physical, failures, logEvent]
  );

  /** Execute next pending/invalidated node in topological order */
  const handleRunNextPlanStep = useCallback(() => {
    const nextNode = DAG_NODES.find((n) => records[n.id].status !== 'VALID');
    if (nextNode) {
      setSelectedPart(nextNode.partId);
      handleVerifyNode(nextNode.id);
    }
  }, [records, handleVerifyNode]);

  /** Reset entire pack back to clean verified baseline */
  const handleResetPack = useCallback(() => {
    const ts = nowIso();
    setPhysical(createInitialPhysicalState(ts));
    setRecords(createVerifiedBaselineRecords(ts));
    setFailures(INITIAL_FAILURES);
    setReinspectionSummary(null);
    setExplodedAmount(0);
    setPhase('OBSERVE');
    setGuidanceMessage('Assembly reset to verified baseline (11/11 VALID).');
    buzzer.pass();
    logEvent({
      phase: 'RECORD',
      action: 'Station Reset',
      evidenceSource: 'Operator Action',
      transition: 'ALL → VALID',
      details: 'Inert battery mock-up reset to baseline verified state.',
    });
  }, [logEvent]);

  // ========== Failure Simulator Handlers ==========
  const handleToggleCameraFail = useCallback(() => {
    setFailures((prev) => {
      const nextCamFail = !prev.cameraFailed;
      const next: FailureFlags = {
        ...prev,
        cameraFailed: nextCamFail,
        altCameraActive: nextCamFail ? false : false,
      };
      if (nextCamFail) {
        setPhase('ALERT');
        if (prev.sensorFailed) {
          setGuidanceMessage(
            'QUALITY HOLD: Both primary camera and ESP32 sensor failed. All verification locked.'
          );
          buzzer.alarm();
        } else {
          setGuidanceMessage(
            'Primary 1080p camera failed. Switch to Approved Alternative Camera / Manual Inspection Method.'
          );
          buzzer.alarm();
        }
        logEvent({
          phase: 'ALERT',
          action: 'Camera Failure Detected',
          evidenceSource: 'Camera (1080p USB)',
          details: next.sensorFailed
            ? 'Dual failure (Camera + Sensor) triggered QUALITY HOLD.'
            : 'Optical feed lost; awaiting approved alternative camera / manual method.',
        });
      } else {
        setPhase('OBSERVE');
        setGuidanceMessage('Primary 1080p USB camera restored. Live YOLO + OpenCV monitoring resumed.');
        buzzer.pass();
        logEvent({
          phase: 'OBSERVE',
          action: 'Camera Restored',
          evidenceSource: 'Camera (1080p USB)',
          details: 'Primary optical stream re-established.',
        });
      }
      return next;
    });
  }, [logEvent]);

  const handleToggleAltCamera = useCallback(() => {
    setFailures((prev) => {
      const nextAlt = !prev.altCameraActive;
      setGuidanceMessage(
        nextAlt
          ? 'Approved Alternative Camera / Manual Inspection Method active. Verification can proceed with documented evidence.'
          : 'Alternative camera disabled; primary camera still offline.'
      );
      buzzer.click();
      logEvent({
        phase: 'VERIFY',
        action: nextAlt ? 'Alt Camera Enabled' : 'Alt Camera Disabled',
        evidenceSource: 'Alt Camera / Manual Method',
        details: nextAlt
          ? 'Operator switched to approved backup camera / manual inspection workflow.'
          : 'Backup inspection method disengaged.',
      });
      return { ...prev, altCameraActive: nextAlt };
    });
  }, [logEvent]);

  const handleTriggerHiddenComponent = useCallback(() => {
    setPhysical((prev) => ({ ...prev, lidClosed: true }));
    setFailures((prev) => ({ ...prev, hiddenComponentTriggered: true }));
    setMainTab('vision');
    setPhase('VERIFY');
    setGuidanceMessage(
      'Component occluded by closed lid — retrieved valid evidence captured prior to enclosure closure from local vault.'
    );
    buzzer.click();
    logEvent({
      phase: 'VERIFY',
      action: 'Pre-Closure Evidence Retrieved',
      evidenceSource: 'Pre-Closure Snapshot',
      details: 'Internal components occluded by cover; displayed archived snapshots captured before lid lock.',
    });
  }, [logEvent]);

  const handleTriggerBadTorque = useCallback(() => {
    setSelectedPart('screw_fr');
    setRightTab('inspector');
    setFailures((prev) => ({ ...prev, lowTorqueFaultScrew: 'screw_fr' }));
    handleSetScrewTorque('screw_fr', 3.8, false);
  }, [handleSetScrewTorque]);

  const handleToggleSensorFail = useCallback(() => {
    setFailures((prev) => {
      const nextFail = !prev.sensorFailed;
      if (nextFail) {
        setPhase('ALERT');
        setGuidanceMessage(
          prev.cameraFailed
            ? 'QUALITY HOLD: Both camera and ESP32 sensor failed. Verification locked.'
            : 'ESP32 reed/limit switch offline. Sensor-dependent verification steps suspended.'
        );
        buzzer.alarm();
        logEvent({
          phase: 'ALERT',
          action: 'ESP32 Sensor Fault',
          evidenceSource: 'ESP32 Reed / Limit Sensor',
          transition: 'OK → SUSPENDED',
          details: prev.cameraFailed
            ? 'Dual failure escalated assembly to QUALITY HOLD.'
            : 'Reed switch & seat limit switches disconnected; sensor-dependent checks suspended.',
        });
      } else {
        setPhase('OBSERVE');
        setGuidanceMessage('ESP32 reed/limit switches restored and streaming telemetry.');
        buzzer.pass();
        logEvent({
          phase: 'OBSERVE',
          action: 'ESP32 Sensor Restored',
          evidenceSource: 'ESP32 Reed / Limit Sensor',
          details: 'USB-serial link nominal.',
        });
      }
      return { ...prev, sensorFailed: nextFail };
    });
  }, [logEvent]);

  const handleTriggerDualFailure = useCallback(() => {
    setFailures((prev) => ({
      ...prev,
      cameraFailed: true,
      altCameraActive: false,
      sensorFailed: true,
    }));
    setPhase('ALERT');
    setGuidanceMessage(
      'QUALITY HOLD: Both primary camera and ESP32 sensor failed. Assembly locked — never verified without evidence.'
    );
    buzzer.alarm();
    logEvent({
      phase: 'ALERT',
      action: 'QUALITY HOLD LOCKED',
      evidenceSource: 'Validity Engine',
      transition: 'ACTIVE → QUALITY HOLD',
      details: 'Simultaneous camera and ESP32 sensor failure. Pack quarantined pending restoration.',
    });
  }, [logEvent]);

  const handleTriggerSkipStep = useCallback(() => {
    const ts = nowIso();
    // Invalidate an upstream check first so skipping closure is genuinely blocked
    const { nextRecords, summary } = applySelectiveInvalidation(
      records,
      'busbar_bridge',
      'Busbar check incomplete',
      ts,
      'RE-VERIFY REQUIRED',
      'RE-VERIFY REQUIRED'
    );
    setRecords(nextRecords);
    setReinspectionSummary(summary);
    setFailures((prev) => ({ ...prev, skippedStepAttempted: true }));
    setSelectedPart('lid');
    setPhase('ALERT');
    setGuidanceMessage(
      'Step Skip Blocked: Cannot advance to Enclosure Lid Closure while Busbar Bridge & fasteners are unverified.'
    );
    buzzer.alarm();
    logEvent({
      phase: 'ALERT',
      nodeId: 'enclosure_close',
      partId: 'lid',
      action: 'Skipped Step Blocked',
      evidenceSource: 'Validity Engine',
      transition: 'SEQUENCE VIOLATION → BLOCKED',
      details: 'Hard-blocked progression to Lid Closure while upstream Busbar Bridge check is pending.',
    });
  }, [records, logEvent]);

  const handleToggleAiUncertain = useCallback(() => {
    setFailures((prev) => {
      const nextUnc = !prev.aiUncertain;
      setPhase(nextUnc ? 'ALERT' : 'OBSERVE');
      setGuidanceMessage(
        nextUnc
          ? 'AI confidence dropped below 0.85 threshold (0.58). Verification paused — additional inspection requested.'
          : 'AI detection confidence nominal (>0.94). Ready to verify.'
      );
      if (nextUnc) buzzer.warn();
      else buzzer.pass();
      logEvent({
        phase: nextUnc ? 'DETECT' : 'OBSERVE',
        action: nextUnc ? 'Low Confidence Hold' : 'AI Confidence Restored',
        evidenceSource: 'Camera (1080p USB)',
        details: nextUnc
          ? 'YOLO confidence 0.58 < 0.85 threshold; requesting additional operator inspection.'
          : 'Model confidence returned above threshold.',
      });
      return { ...prev, aiUncertain: nextUnc };
    });
  }, [logEvent]);

  const handleToggleInternetFail = useCallback(() => {
    setFailures((prev) => {
      const nextOff = !prev.internetFailed;
      setGuidanceMessage(
        nextOff
          ? 'Internet Disconnected — Offline / On-Prem Mode Active. All vision, DAG, and audit logging continue locally without interruption.'
          : 'Network uplink simulated restored (station remains local/on-prem by policy).'
      );
      buzzer.click();
      logEvent({
        phase: 'RECORD',
        action: nextOff ? 'Internet Dropped (Offline Active)' : 'Network Restored',
        evidenceSource: 'Validity Engine',
        details: nextOff
          ? 'On-prem ITAR-compliant edge node continued uninterrupted local operation.'
          : 'Station network link back online.',
      });
      return { ...prev, internetFailed: nextOff };
    });
  }, [logEvent]);

  const handleClearAllFaults = useCallback(() => {
    setFailures((prev) => ({
      ...INITIAL_FAILURES,
      internetFailed: prev.internetFailed,
    }));
    setPhase('OBSERVE');
    setGuidanceMessage('Simulated hardware faults cleared. Re-verify any invalidated DAG nodes.');
    buzzer.pass();
    logEvent({
      phase: 'OBSERVE',
      action: 'Simulated Faults Cleared',
      evidenceSource: 'Operator Action',
      details: 'Primary camera, ESP32 sensors, and AI confidence thresholds restored.',
    });
  }, [logEvent]);

  const handleClearLog = useCallback(() => {
    localTraceStore.clear();
    const fresh = localTraceStore.append({
      id: makeUid(),
      timestamp: nowIso(),
      phase: 'RECORD',
      action: 'Audit Log Initialized',
      evidenceSource: 'Operator Action',
      details: 'Local PostgreSQL simulation store cleared and chain restarted.',
    });
    setAuditEntries(fresh);
  }, []);

  /** Compact quick-action bar anchored in top-right of 3D viewport when a part is selected */
  const renderSelectedPartOverlay = () => {
    if (!selectedPart) return null;
    const isComp =
      selectedPart === 'cell_a' ||
      selectedPart === 'cell_b' ||
      selectedPart === 'bms_board' ||
      selectedPart === 'thermal_harness' ||
      selectedPart === 'busbar';
    const isScrew =
      selectedPart === 'screw_fl' ||
      selectedPart === 'screw_fr' ||
      selectedPart === 'screw_rl' ||
      selectedPart === 'screw_rr';
    const nodeId = PART_TO_NODE[selectedPart];
    const nodeStatus = nodeId ? records[nodeId].status : null;

    return (
      <div className="flex flex-wrap items-center gap-1.5 bg-[#0b1118]/92 border border-[#263547] rounded px-2.5 py-1.5 text-[11px]">
        <span className="font-medium text-slate-100 whitespace-nowrap">
          {PART_LABELS[selectedPart]}
        </span>
        {nodeStatus && (
          <span
            className={`font-mono-tech text-[10px] ${
              nodeStatus === 'VALID'
                ? 'text-emerald-400'
                : nodeStatus === 'BLOCKED' || nodeStatus === 'INVALIDATED'
                ? 'text-red-400'
                : 'text-amber-400'
            }`}
          >
            [{nodeStatus}]
          </span>
        )}
        <span className="text-slate-600">|</span>
        {selectedPart === 'lid' && (
          <button
            type="button"
            onClick={handleToggleLid}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#162230] border border-[#2c3f55] text-slate-200 hover:border-sky-400 whitespace-nowrap cursor-pointer"
          >
            {physical.lidClosed ? <LockOpen className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
            <span>{physical.lidClosed ? 'Open' : 'Close'}</span>
          </button>
        )}
        {isComp && (
          <>
            <button
              type="button"
              onClick={() => handleComponentAction(selectedPart, 'toggle_install')}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#162230] border border-[#2c3f55] text-slate-200 hover:border-sky-400 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3 h-3 text-red-400" />
              <span>{physical.components[selectedPart].installed ? 'Remove' : 'Install'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleComponentAction(selectedPart, 'flip_orient')}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#162230] border border-[#2c3f55] text-slate-200 hover:border-sky-400 whitespace-nowrap cursor-pointer"
            >
              <RotateCw className="w-3 h-3 text-amber-400" />
              <span>Flip</span>
            </button>
            <button
              type="button"
              onClick={() => handleComponentAction(selectedPart, 'replace')}
              className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:bg-amber-500/30 whitespace-nowrap cursor-pointer"
            >
              Replace
            </button>
          </>
        )}
        {isScrew && (
          <>
            <button
              type="button"
              onClick={() => handleSetScrewTorque(selectedPart, 3.8, false)}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-950/50 border border-red-500/40 text-red-200 hover:bg-red-900/60 whitespace-nowrap cursor-pointer"
            >
              <Wrench className="w-3 h-3" />
              <span>Loosen</span>
            </button>
            <button
              type="button"
              onClick={() => handleSetScrewTorque(selectedPart, 6.0, true)}
              className="px-2 py-0.5 rounded bg-emerald-700 text-white hover:bg-emerald-600 whitespace-nowrap cursor-pointer"
            >
              Torque 6.0 Nm
            </button>
          </>
        )}
      </div>
    );
  };

  const overallBannerStyle =
    overall === 'VERIFIED'
      ? 'border-emerald-500/35 bg-[#0f1d19]'
      : overall === 'QUALITY HOLD' || overall === 'BLOCKED'
      ? 'border-red-500/45 bg-[#221316]'
      : 'border-amber-500/40 bg-[#211a10]';

  const overallTextStyle =
    overall === 'VERIFIED'
      ? 'text-emerald-400'
      : overall === 'QUALITY HOLD' || overall === 'BLOCKED'
      ? 'text-red-400'
      : 'text-amber-400';

  const OverallIcon =
    overall === 'VERIFIED'
      ? CheckCircle2
      : overall === 'QUALITY HOLD'
      ? ShieldAlert
      : overall === 'BLOCKED'
      ? XCircle
      : AlertTriangle;

  const needActionCount = DAG_NODES.filter((n) => records[n.id].status !== 'VALID').length;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#0b1118] text-slate-100">
      {/* Zone 1–3 Top Bar Contract (single row, clean, zero clutter) */}
      <header className="h-12 px-5 flex items-center justify-between gap-8 border-b border-[#223041] bg-[#0e151e] shrink-0">
        {/* Zone 1: Wordmark */}
        <span className="text-[17px] font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          VeriTrace AX
        </span>

        {/* Zone 2: Primary view links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              ['workstation', 'Workstation'],
              ['vision', 'Vision Feed'],
              ['audit', 'Audit Log'],
            ] as Array<[MainViewTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMainTab(id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                mainTab === id
                  ? 'text-white border-sky-400'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single primary action */}
        <button
          type="button"
          onClick={handleResetPack}
          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-950 bg-sky-400 rounded hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Pack</span>
        </button>
      </header>

      {/* Guided Instruction Banner (6-Step Observe → Record Loop + Status + Offline Notice) */}
      <div className={`px-5 py-2 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${overallBannerStyle}`}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <OverallIcon className={`w-4 h-4 shrink-0 ${overallTextStyle}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className={`font-mono-tech font-semibold whitespace-nowrap ${overallTextStyle}`}>
                {overall}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono-tech text-[11px] text-slate-300 whitespace-nowrap">
                Loop: {phase}
              </span>
              <span className="text-slate-500 hidden sm:inline">·</span>
              <span className="text-slate-200 truncate">{guidanceMessage}</span>
            </div>
            {/* Compact 6-step loop trail */}
            <div className="hidden md:flex items-center gap-2 mt-0.5 text-[10px] font-mono-tech text-slate-500">
              {WORKFLOW_STEPS.map((st, idx) => (
                <span key={st} className="flex items-center gap-2">
                  <span className={st === phase ? 'text-sky-300 font-semibold' : ''}>
                    {idx + 1}. {st}
                  </span>
                  {idx < WORKFLOW_STEPS.length - 1 && <span>→</span>}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Uninterrupted offline indicator */}
          <span
            className={`flex items-center gap-1.5 text-[11px] font-mono-tech whitespace-nowrap ${
              failures.internetFailed ? 'text-sky-300 font-semibold' : 'text-slate-400'
            }`}
          >
            {failures.internetFailed && <WifiOff className="w-3.5 h-3.5 text-sky-400" />}
            <span>
              {failures.internetFailed ? 'Offline / On-Prem Mode Active' : 'Local On-Prem Ready'}
            </span>
          </span>

          {needActionCount > 0 && (
            <button
              type="button"
              onClick={handleRunNextPlanStep}
              className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#182839] border border-sky-500/50 text-sky-200 rounded hover:bg-[#1f344b] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3 h-3" />
              <span>Execute Next Check</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {mainTab === 'workstation' && (
          <div className="flex flex-col lg:flex-row h-full w-full overflow-hidden">
            {/* Left / Dominant 3D Retrofit Workstation Stage */}
            <div className="relative flex-1 min-h-[340px] lg:min-h-0 min-w-0 border-b lg:border-b-0 lg:border-r border-[#223041]">
              <Workstation3D
                physical={physical}
                records={records}
                failures={failures}
                telemetry={telemetry}
                overall={overall}
                selectedPart={selectedPart}
                onSelectPart={(pid) => setSelectedPart(pid)}
                onToggleLid={handleToggleLid}
                explodedAmount={explodedAmount}
                onExplodedChange={setExplodedAmount}
                audioEnabled={audioEnabled}
                onToggleAudio={handleToggleAudio}
                onOpenVisionFeed={() => setMainTab('vision')}
                compactActionBar={renderSelectedPartOverlay()}
              />
            </div>

            {/* Right Precision Console: Live DAG | Failure Sim | Inspector */}
            <aside className="w-full lg:w-[490px] xl:w-[530px] h-[44%] lg:h-full flex flex-col bg-[#111923] shrink-0 overflow-hidden">
              {/* Right panel tab switcher */}
              <div className="flex items-center border-b border-[#223041] bg-[#0e151e] px-2 pt-1.5 gap-1 shrink-0">
                {(
                  [
                    ['dag', 'Dependency Graph'],
                    ['failures', 'Failure Sim'],
                    ['inspector', 'Part & ESP32'],
                  ] as Array<[RightPanelTab, string]>
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setRightTab(tab)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-t border border-b-0 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      rightTab === tab
                        ? 'bg-[#111923] border-[#223041] text-slate-100'
                        : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-0 overflow-hidden">
                {rightTab === 'dag' && (
                  <DependencyGraph
                    records={records}
                    selectedPart={selectedPart}
                    reinspectionSummary={reinspectionSummary}
                    onSelectNode={(nodeId) => setSelectedPart(DAG_MAP[nodeId].partId)}
                    onVerifyNode={handleVerifyNode}
                    onRunNextPlanStep={handleRunNextPlanStep}
                  />
                )}
                {rightTab === 'failures' && (
                  <FailureSimulator
                    failures={failures}
                    lidClosed={physical.lidClosed}
                    onToggleCameraFail={handleToggleCameraFail}
                    onToggleAltCamera={handleToggleAltCamera}
                    onTriggerHiddenComponent={handleTriggerHiddenComponent}
                    onTriggerBadTorque={handleTriggerBadTorque}
                    onToggleSensorFail={handleToggleSensorFail}
                    onTriggerDualFailure={handleTriggerDualFailure}
                    onTriggerSkipStep={handleTriggerSkipStep}
                    onTriggerComponentReplace={(partId) => handleComponentAction(partId, 'replace')}
                    onToggleAiUncertain={handleToggleAiUncertain}
                    onToggleInternetFail={handleToggleInternetFail}
                    onClearAllFaults={handleClearAllFaults}
                  />
                )}
                {rightTab === 'inspector' && (
                  <InspectorPanel
                    selectedPart={selectedPart}
                    physical={physical}
                    records={records}
                    telemetry={telemetry}
                    onToggleLid={handleToggleLid}
                    onComponentAction={handleComponentAction}
                    onSetScrewTorque={handleSetScrewTorque}
                    onToggleScrewInstall={handleToggleScrewInstall}
                    onVerifyNode={handleVerifyNode}
                    onTestBuzzer={() => buzzer.warn()}
                  />
                )}
              </div>
            </aside>
          </div>
        )}

        {mainTab === 'vision' && (
          <VisionFeedCanvas
            physical={physical}
            detections={detections}
            failures={failures}
            records={records}
            onActivateAltCamera={handleToggleAltCamera}
            onOpenLid={handleToggleLid}
          />
        )}

        {mainTab === 'audit' && (
          <TraceabilityLog entries={auditEntries} onClearLog={handleClearLog} />
        )}
      </main>
    </div>
  );
}
