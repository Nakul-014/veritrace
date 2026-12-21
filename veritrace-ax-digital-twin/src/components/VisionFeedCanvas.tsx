import { useEffect, useRef } from 'react';
import { CameraOff, ShieldCheck, AlertTriangle } from 'lucide-react';
import { DetectionBox, FailureFlags, NodeId, NodeRecord, PhysicalAssemblyState } from '../core/types';
import { DAG_NODES } from '../core/dagEngine';

interface VisionFeedCanvasProps {
  physical: PhysicalAssemblyState;
  detections: DetectionBox[];
  failures: FailureFlags;
  records: Record<NodeId, NodeRecord>;
  compact?: boolean;
  onActivateAltCamera?: () => void;
  onOpenLid?: () => void;
}

/**
 * Live simulated 1080p Overhead USB Camera + OpenCV/YOLO annotation canvas.
 * Runs 100% locally with deterministic geometry synced 1:1 to physical assembly state.
 */
export function VisionFeedCanvas({
  physical,
  detections,
  failures,
  records,
  compact = false,
  onActivateAltCamera,
  onOpenLid,
}: VisionFeedCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Clear dark optical frame
    ctx.fillStyle = '#0d141c';
    ctx.fillRect(0, 0, w, h);

    // Camera offline view (when failed & alt camera not yet enabled)
    if (failures.cameraFailed && !failures.altCameraActive) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.strokeRect(24, 24, w - 48, h - 48);
      ctx.setLineDash([]);
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PRIMARY 1080P USB CAMERA — NO SIGNAL', w / 2, h / 2 - 12);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px ui-monospace, Menlo, monospace';
      ctx.fillText('Switch to Approved Alternative Camera / Manual Inspection Method', w / 2, h / 2 + 20);
      return;
    }

    // ESD Mat top-down background
    ctx.fillStyle = failures.altCameraActive ? '#1b262c' : '#182432';
    ctx.fillRect(16, 16, w - 32, h - 32);

    // Calibration metric grid
    ctx.strokeStyle = 'rgba(148, 179, 208, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x, h - 16);
      ctx.stroke();
    }
    for (let y = 40; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(w - 16, y);
      ctx.stroke();
    }

    // Draw physical battery enclosure top-down silhouette
    const bx = w * 0.18;
    const by = h * 0.16;
    const bw = w * 0.64;
    const bh = h * 0.68;
    ctx.fillStyle = '#25313e';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx, by, bw, bh);

    // Fiducial plate left
    ctx.fillStyle = physical.fiducialReadable ? '#f1f5f9' : '#334155';
    ctx.fillRect(w * 0.08, h * 0.14, w * 0.08, h * 0.12);
    ctx.fillStyle = '#0f172a';
    if (physical.fiducialReadable) {
      ctx.fillRect(w * 0.09, h * 0.155, w * 0.025, h * 0.035);
      ctx.fillRect(w * 0.125, h * 0.155, w * 0.025, h * 0.035);
      ctx.fillRect(w * 0.09, h * 0.21, w * 0.06, h * 0.02);
    }

    if (physical.lidClosed) {
      // Closed brushed aluminum cover
      ctx.fillStyle = '#8b99a8';
      ctx.fillRect(bx + 6, by + 6, bw - 12, bh - 12);
      ctx.fillStyle = '#1e2733';
      ctx.fillRect(bx + bw * 0.22, by + bh * 0.30, bw * 0.56, bh * 0.40);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(bx + bw * 0.22, by + bh * 0.30, bw * 0.56, 12);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 16px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('VERITRACE AX-04 COVER CLOSED', w / 2, h / 2 - 4);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px ui-monospace, Menlo, monospace';
      ctx.fillText(`S/N: ${physical.serialNumber}`, w / 2, h / 2 + 18);

      // 4 Corner screws
      const screwPos: Array<[number, number, 'screw_fl' | 'screw_fr' | 'screw_rl' | 'screw_rr']> = [
        [bx + 32, by + bh - 32, 'screw_fl'],
        [bx + bw - 32, by + bh - 32, 'screw_fr'],
        [bx + 32, by + 32, 'screw_rl'],
        [bx + bw - 32, by + 32, 'screw_rr'],
      ];
      for (const [sx, sy, id] of screwPos) {
        const sc = physical.fasteners[id];
        if (!sc.installed) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, 14, 0, Math.PI * 2);
        ctx.fillStyle = sc.torqueNm < 5.6 || sc.torqueNm > 6.4 ? '#ef4444' : '#cbd5e1';
        ctx.fill();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else {
      // Open cavity
      ctx.fillStyle = '#141b24';
      ctx.fillRect(bx + 12, by + 12, bw - 24, bh - 24);

      // Draw internal modules matching real state
      const drawMod = (
        comp: PhysicalAssemblyState['components']['cell_a'],
        x: number,
        y: number,
        mw: number,
        mh: number,
        label: string
      ) => {
        if (!comp.installed) return;
        ctx.save();
        ctx.translate(x + mw / 2 + (comp.misaligned ? 14 : 0), y + mh / 2 + (comp.misaligned ? 10 : 0));
        if (!comp.orientedCorrectly) ctx.rotate(Math.PI);
        if (comp.misaligned) ctx.rotate(0.18);
        ctx.fillStyle = '#1d4d73';
        ctx.fillRect(-mw / 2, -mh / 2, mw, mh);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-mw / 2, -mh / 2, mw, 22);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('+', 0, -mh / 2 + 16);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-mw / 2, mh / 2 - 22, mw, 22);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText('−', 0, mh / 2 - 6);
        ctx.fillStyle = '#e0f2fe';
        ctx.font = 'bold 13px ui-monospace, monospace';
        ctx.fillText(label, 0, 5);
        ctx.restore();
      };

      drawMod(physical.components.cell_a, w * 0.24, h * 0.24, w * 0.19, h * 0.42, 'CELL A');
      drawMod(physical.components.cell_b, w * 0.57, h * 0.24, w * 0.19, h * 0.42, 'CELL B');

      if (physical.components.busbar.installed) {
        ctx.save();
        const bb = physical.components.busbar;
        ctx.translate(w * 0.50 + (bb.misaligned ? 12 : 0), h * 0.41 + (bb.misaligned ? 8 : 0));
        if (bb.misaligned) ctx.rotate(0.2);
        ctx.fillStyle = '#c9743a';
        ctx.fillRect(-w * 0.11, -18, w * 0.22, 36);
        ctx.fillStyle = '#d98218';
        ctx.fillRect(-34, -22, 68, 44);
        ctx.restore();
      }

      if (physical.components.bms_board.installed) {
        const bms = physical.components.bms_board;
        ctx.fillStyle = '#0f4736';
        ctx.fillRect(
          w * 0.32 + (bms.misaligned ? 12 : 0),
          h * 0.70 + (bms.misaligned ? 8 : 0),
          w * 0.36,
          h * 0.11
        );
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('BMS-CTRL REV 4.2', w * 0.5, h * 0.76);
      }

      if (physical.components.thermal_harness.installed) {
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(w * 0.34, h * 0.70);
        ctx.lineTo(w * 0.22, h * 0.56);
        ctx.lineTo(w * 0.25, h * 0.48);
        ctx.stroke();
      }
    }

    // Draw YOLO + OpenCV Bounding Boxes & Orientation Vectors
    ctx.textAlign = 'left';
    for (const box of detections) {
      const x = box.x * w;
      const y = box.y * h;
      const bw2 = box.w * w;
      const bh2 = box.h * h;

      const color =
        box.status === 'OK'
          ? '#10b981'
          : box.status === 'OCCLUDED'
          ? '#38bdf8'
          : box.status === 'WARN'
          ? '#f59e0b'
          : '#ef4444';

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      if (box.status === 'MISSING' || box.status === 'OCCLUDED') {
        ctx.setLineDash([6, 4]);
      }
      ctx.strokeRect(x, y, bw2, bh2);
      ctx.setLineDash([]);

      // Orientation vector arrow at box center
      if (box.status !== 'MISSING' && box.status !== 'OCCLUDED') {
        const cx = x + bw2 / 2;
        const cy = y + bh2 / 2;
        const rad = ((box.angleDeg - 90) * Math.PI) / 180;
        const len = 22;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(rad) * len, cy + Math.sin(rad) * len);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }

      // Label tag
      const tagText = `${box.label} ${box.status === 'MISSING' ? '0%' : `${(box.confidence * 100).toFixed(0)}%`}`;
      ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
      const tw = ctx.measureText(tagText).width + 10;
      ctx.fillStyle = color;
      ctx.fillRect(x, Math.max(4, y - 18), tw, 17);
      ctx.fillStyle = '#0b1118';
      ctx.fillText(tagText, x + 5, Math.max(16, y - 5));

      ctx.font = '600 10px ui-monospace, Menlo, monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(box.note, x + 4, y + bh2 - 6);
      ctx.restore();
    }

    // Optical crosshair HUD overlay
    ctx.strokeStyle = 'rgba(56,189,248,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 14, h / 2);
    ctx.lineTo(w / 2 + 14, h / 2);
    ctx.moveTo(w / 2, h / 2 - 14);
    ctx.lineTo(w / 2, h / 2 + 14);
    ctx.stroke();
  }, [physical, detections, failures]);

  const snapList = DAG_NODES.filter((n) => n.internalToEnclosure).map((n) => ({
    node: n,
    snap: physical.preClosureSnapshots[n.id],
    rec: records[n.id],
  }));

  return (
    <div className="flex flex-col h-full bg-[#0d141d] overflow-y-auto">
      {/* Camera meta strip */}
      <div className="px-4 py-2.5 border-b border-[#223041] flex flex-wrap items-center justify-between gap-2 bg-[#111923]">
        <div className="text-xs text-slate-300 flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-slate-100">
            {failures.cameraFailed && failures.altCameraActive
              ? 'Approved Alternative Camera / Manual Inspection'
              : 'Overhead 1080p USB Vision Rig (YOLO + OpenCV Sim)'}
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-mono-tech text-[11px] text-slate-400">
            1920x1080 · On-Prem Edge Inference · Offline
          </span>
        </div>

        <div className="flex items-center gap-2">
          {failures.cameraFailed && !failures.altCameraActive && onActivateAltCamera && (
            <button
              type="button"
              onClick={onActivateAltCamera}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-amber-500 text-slate-950 rounded hover:bg-amber-400 cursor-pointer"
            >
              <CameraOff className="w-3.5 h-3.5" />
              <span>Enable Alt Camera / Manual</span>
            </button>
          )}
          {physical.lidClosed && onOpenLid && (
            <button
              type="button"
              onClick={onOpenLid}
              className="px-2.5 py-1 text-xs font-medium border border-[#2c3f55] bg-[#162230] text-slate-200 rounded hover:border-sky-400 cursor-pointer"
            >
              Open Lid to Inspect Internals
            </button>
          )}
        </div>
      </div>

      {/* Main annotated feed */}
      <div className={`p-4 flex flex-col gap-4 ${compact ? '' : 'max-w-5xl mx-auto w-full'}`}>
        <div className="relative rounded border border-[#263547] overflow-hidden bg-[#0b1118]">
          <canvas
            ref={canvasRef}
            width={920}
            height={520}
            className="w-full h-auto block"
          />
          {failures.aiUncertain && (
            <div className="absolute bottom-3 left-3 flex items-center gap-2 px-3 py-1.5 rounded bg-amber-950/90 border border-amber-500/60 text-amber-200 text-xs">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>AI Confidence below threshold (0.58 &lt; 0.85) — Additional inspection requested.</span>
            </div>
          )}
        </div>

        {/* Pre-Closure Evidence Vault (crucial when enclosure is closed / hidden component triggered) */}
        <div className="border border-[#223041] rounded bg-[#111923] p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-400" />
              <h3 className="text-xs font-semibold text-slate-100">
                Pre-Closure Evidence Archive (Hidden / Occluded Component Fallback)
              </h3>
            </div>
            <span className="text-[11px] font-mono-tech text-slate-400">
              {physical.lidClosed ? 'LID CLOSED · ARCHIVE ACTIVE' : 'LID OPEN · LIVE OPTICAL'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {snapList.map(({ node, snap, rec }) => (
              <div
                key={node.id}
                className={`p-2.5 rounded border text-[11px] ${
                  snap && rec.status === 'VALID'
                    ? 'border-emerald-500/35 bg-[#0e201b]'
                    : 'border-amber-500/35 bg-[#231b0e]'
                }`}
              >
                <p className="font-semibold text-slate-100 truncate">{node.shortLabel}</p>
                {snap ? (
                  <>
                    <p className="font-mono-tech text-[10px] text-sky-300 mt-1">{snap.evidenceRef}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Conf {(snap.confidence * 100).toFixed(0)}% · {snap.capturedAt.slice(11, 19)}
                    </p>
                  </>
                ) : (
                  <p className="text-[10px] text-amber-300 mt-1">
                    No pre-closure snapshot — open lid to re-capture.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
