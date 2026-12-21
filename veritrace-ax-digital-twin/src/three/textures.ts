import * as THREE from 'three';
import { FailureFlags, NodeId, NodeRecord, OverallHealth, PhysicalAssemblyState } from '../core/types';
import { DAG_NODES } from '../core/dagEngine';

/** Deterministic pseudo-random helper for consistent procedural QR/brush textures */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeColorTexture(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTexture(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(4, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/** ESD workbench mat texture with clean metric grid, fixture zones, and corner markings */
export function createEsdMatTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base anti-static matte blue-slate rubber
  ctx.fillStyle = '#1b2836';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle micro-grain
  const rng = mulberry32(418);
  for (let i = 0; i < 4500; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    const v = 22 + Math.floor(rng() * 18);
    ctx.fillStyle = `rgba(${v + 8}, ${v + 20}, ${v + 34}, 0.25)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Metric hairline grid
  ctx.strokeStyle = 'rgba(148, 179, 208, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 32; x < canvas.width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 16);
    ctx.lineTo(x, canvas.height - 16);
    ctx.stroke();
  }
  for (let y = 32; y < canvas.height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(canvas.width - 16, y);
    ctx.stroke();
  }

  // Outer trim line
  ctx.strokeStyle = 'rgba(148, 179, 208, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

  // Battery fixture alignment zone outline
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  ctx.strokeRect(336, 136, 352, 240);
  ctx.restore();

  // Corner registration ticks
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.lineWidth = 2.5;
  const cx = 512;
  const cy = 256;
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy);
  ctx.lineTo(cx + 14, cy);
  ctx.moveTo(cx, cy - 14);
  ctx.lineTo(cx, cy + 14);
  ctx.stroke();

  // Crisp stenciled markings
  ctx.fillStyle = 'rgba(186, 210, 232, 0.55)';
  ctx.font = '600 13px ui-monospace, Menlo, monospace';
  ctx.fillText('ESD SAFE · BAY 04 · FIXTURE DATUM A', 34, 42);
  ctx.fillText('ON-PREM RETROFIT STATION · ITAR CONTROLLED', 34, canvas.height - 30);
  ctx.fillText('BATTERY MOCK-UP ZONE', 344, 128);
  ctx.fillText('ESP32 NODE', 86, 128);
  ctx.fillText('EDGE HOST', 762, 128);

  // Bottom millimeter scale ticks
  ctx.fillStyle = 'rgba(186, 210, 232, 0.4)';
  ctx.font = '500 10px ui-monospace, Menlo, monospace';
  for (let i = 0; i <= 10; i++) {
    const x = 352 + i * 32;
    ctx.fillRect(x, 386, 1.5, i % 5 === 0 ? 12 : 6);
    if (i % 2 === 0) {
      ctx.fillText(`${i * 40}`, x - 7, 412);
    }
  }

  return finalizeColorTexture(canvas, maxAniso);
}

/** Brushed aluminum linear roughness map */
export function createBrushedMetalRoughnessMap(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(99);
  ctx.fillStyle = '#555555';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const lum = 55 + Math.floor(rng() * 60);
    ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = finalizeDataTexture(canvas, maxAniso);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Crisp QR / ArUco fiducial plate texture */
export function createFiducialTexture(label: string, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 236, 236);

  // Deterministic QR-style pattern
  const rng = mulberry32(label.split('').reduce((s, c) => s + c.charCodeAt(0) * 31, 7));
  const cells = 9;
  const start = 36;
  const cellSize = 16;
  ctx.fillStyle = '#0f172a';
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const isCorner = (r < 2 && c < 2) || (r < 2 && c > cells - 3) || (r > cells - 3 && c < 2);
      if (isCorner || rng() > 0.44) {
        ctx.fillRect(start + c * cellSize, start + r * cellSize, cellSize - 1, cellSize - 1);
      }
    }
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, 128, 224);

  return finalizeColorTexture(canvas, maxAniso);
}

/** Engraved aluminum aerospace lid placard */
export function createLidPlacardTexture(serial: string, lot: string, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1e2733';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 240);

  // Accent stripe
  ctx.fillStyle = '#d97706';
  ctx.fillRect(16, 16, 480, 28);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px ui-monospace, Menlo, monospace';
  ctx.fillText('INERT AEROSPACE BATTERY MOCK-UP · 28V NOMINAL', 28, 35);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 28px ui-monospace, Menlo, monospace';
  ctx.fillText('VERITRACE AX-04', 28, 86);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 16px ui-monospace, Menlo, monospace';
  ctx.fillText(`S/N: ${serial}`, 28, 126);
  ctx.fillText(`LOT: ${lot}`, 28, 152);
  ctx.fillText('TORQUE SPEC: M6 · 6.0 +/- 0.4 Nm', 28, 186);
  ctx.fillText('US-BASED / ITAR ON-PREM RECORD', 28, 214);

  // Mini QR on right
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(364, 62, 120, 120);
  const rng = mulberry32(4182026);
  ctx.fillStyle = '#0f172a';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (rng() > 0.42 || (r < 2 && c < 2) || (r > 5 && c < 2)) {
        ctx.fillRect(374 + c * 12.5, 72 + r * 12.5, 11, 11);
      }
    }
  }
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 12px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('FID-LID-01', 424, 206);

  return finalizeColorTexture(canvas, maxAniso);
}

/** Cell module top plate showing polarity markers and keying stripe */
export function createCellModuleLabelTexture(moduleName: string, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1d4d73';
  ctx.fillRect(0, 0, 256, 512);

  // Rear keying band (makes 180 deg misorientation visually unmistakable!)
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 78);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('+', 128, 56);

  // Front negative band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 434, 256, 78);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('−', 128, 488);

  // Module identification
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 26px ui-monospace, Menlo, monospace';
  ctx.fillText(moduleName, 128, 224);
  ctx.fillStyle = '#bae6fd';
  ctx.font = '600 18px ui-monospace, Menlo, monospace';
  ctx.fillText('4S LI-ION INERT', 128, 258);
  ctx.fillText('KEY ▲ REAR', 128, 294);

  // Directional triangle arrow toward + end
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(128, 118);
  ctx.lineTo(156, 162);
  ctx.lineTo(100, 162);
  ctx.closePath();
  ctx.fill();

  return finalizeColorTexture(canvas, maxAniso);
}

/** BMS PCB texture with realistic copper traces and silkscreen */
export function createBmsPcbTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f4736';
  ctx.fillRect(0, 0, 512, 192);

  // Fine copper trace lines
  ctx.strokeStyle = '#1f7a5e';
  ctx.lineWidth = 3;
  for (let i = 0; i < 16; i++) {
    const x = 36 + i * 28;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 58 + (i % 3) * 16);
    ctx.lineTo(x + 14, 72 + (i % 3) * 16);
    ctx.lineTo(x + 14, 178);
    ctx.stroke();
  }

  // Gold plated test pads
  ctx.fillStyle = '#d4af37';
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc(40 + i * 38, 16, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(40 + i * 38, 176, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // White silkscreen
  ctx.strokeStyle = 'rgba(241,245,249,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 28, 484, 136);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 18px ui-monospace, Menlo, monospace';
  ctx.fillText('BMS-CTRL REV 4.2 · BALANCE / NTC', 28, 56);
  ctx.font = '600 13px ui-monospace, Menlo, monospace';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('J1-CELL', 30, 152);
  ctx.fillText('J2-THERM', 162, 152);
  ctx.fillText('U1-MCU', 290, 152);
  ctx.fillText('J3-BUS', 420, 152);

  return finalizeColorTexture(canvas, maxAniso);
}

/** Laptop keyboard deck texture */
export function createKeyboardTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b222c';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#10151c';
  ctx.fillRect(28, 22, 456, 152);
  const rows = 5;
  const cols = 14;
  ctx.fillStyle = '#28313e';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const kw = r === 4 && c >= 4 && c <= 9 ? 176 : 26;
      if (r === 4 && c > 4 && c <= 9) continue;
      const x = 38 + c * 31.5;
      const y = 30 + r * 28;
      ctx.fillRect(x, y, kw, 22);
    }
  }
  // Trackpad
  ctx.fillStyle = '#222b36';
  ctx.fillRect(190, 188, 132, 54);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(190, 188, 132, 54);

  return finalizeColorTexture(canvas, maxAniso);
}

/** Live dynamic Edge Laptop screen renderer synced to real VeriTrace AX state */
export interface LaptopScreenHandle {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  update: (
    overall: OverallHealth,
    records: Record<NodeId, NodeRecord>,
    physical: PhysicalAssemblyState,
    failures: FailureFlags
  ) => void;
}

export function createLaptopScreen(maxAniso: number): LaptopScreenHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const texture = finalizeColorTexture(canvas, maxAniso);

  const update = (
    overall: OverallHealth,
    records: Record<NodeId, NodeRecord>,
    physical: PhysicalAssemblyState,
    failures: FailureFlags
  ) => {
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0b1118';
    ctx.fillRect(0, 0, 512, 320);

    // Header
    ctx.fillStyle = '#111923';
    ctx.fillRect(0, 0, 512, 42);
    ctx.fillStyle = '#eef3f8';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('VeriTrace AX', 18, 27);
    ctx.fillStyle = '#6c7f95';
    ctx.font = '500 12px ui-monospace, monospace';
    ctx.fillText(failures.internetFailed ? 'LOCAL / ON-PREM' : 'EDGE NODE 04', 368, 26);

    // Overall banner
    const bannerColor =
      overall === 'VERIFIED'
        ? '#064e3b'
        : overall === 'BLOCKED' || overall === 'QUALITY HOLD'
        ? '#7f1d1d'
        : '#78350f';
    const textColor =
      overall === 'VERIFIED'
        ? '#34d399'
        : overall === 'BLOCKED' || overall === 'QUALITY HOLD'
        ? '#fca5a5'
        : '#fcd34d';

    ctx.fillStyle = bannerColor;
    ctx.fillRect(16, 56, 480, 42);
    ctx.fillStyle = textColor;
    ctx.font = 'bold 17px ui-monospace, monospace';
    ctx.fillText(`STATUS: ${overall}`, 28, 83);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '500 12px ui-monospace, monospace';
    ctx.fillText(physical.serialNumber, 338, 82);

    // Mini DAG grid status tiles
    const validCount = DAG_NODES.filter((n) => records[n.id].status === 'VALID').length;
    ctx.fillStyle = '#9fb0c4';
    ctx.font = '600 12px ui-monospace, monospace';
    ctx.fillText(`VERIFIED: ${validCount}/${DAG_NODES.length}`, 18, 124);
    ctx.fillText(`LID: ${physical.lidClosed ? 'CLOSED' : 'OPEN'}`, 190, 124);
    ctx.fillText(`CAM: ${failures.cameraFailed ? (failures.altCameraActive ? 'ALT' : 'FAIL') : '1080P'}`, 356, 124);

    DAG_NODES.forEach((node, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const x = 18 + col * 120;
      const y = 140 + row * 50;
      const status = records[node.id].status;
      ctx.fillStyle = '#151f2b';
      ctx.fillRect(x, y, 112, 42);
      ctx.strokeStyle =
        status === 'VALID'
          ? '#10b981'
          : status === 'BLOCKED' || status === 'QUALITY HOLD' || status === 'INVALIDATED'
          ? '#ef4444'
          : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, 112, 42);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.fillText(node.shortLabel.slice(0, 12), x + 8, y + 18);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = '500 9px ui-monospace, monospace';
      ctx.fillText(status.slice(0, 11), x + 8, y + 34);
    });

    // Bottom bar
    ctx.fillStyle = '#111923';
    ctx.fillRect(0, 292, 512, 28);
    ctx.fillStyle = '#6c7f95';
    ctx.font = '500 11px ui-monospace, monospace';
    ctx.fillText('PostgreSQL Sim · FastAPI Local Interface · ITAR Compliant', 18, 310);

    texture.needsUpdate = true;
  };

  return { canvas, texture, update };
}
