import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Camera, ChevronDown, ChevronUp, Layers, LockOpen, Lock, Volume2, VolumeX, RotateCcw } from 'lucide-react';
import {
  CameraPreset,
  Esp32Telemetry,
  FailureFlags,
  NodeId,
  NodeRecord,
  OverallHealth,
  PartId,
  PhysicalAssemblyState,
} from '../core/types';
import { PART_LABELS } from '../core/dagEngine';
import { buildWorkstationScene, WorkstationRig } from '../three/buildWorkstation';

interface Workstation3DProps {
  physical: PhysicalAssemblyState;
  records: Record<NodeId, NodeRecord>;
  failures: FailureFlags;
  telemetry: Esp32Telemetry;
  overall: OverallHealth;
  selectedPart: PartId | null;
  onSelectPart: (partId: PartId) => void;
  onToggleLid: () => void;
  explodedAmount: number;
  onExplodedChange: (v: number) => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onOpenVisionFeed: () => void;
  compactActionBar?: React.ReactNode;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [4.9, 4.3, 6.2], target: [0.1, 0.72, -0.1] },
  top: { pos: [0.01, 7.2, 0.9], target: [0, 0.4, -0.1] },
  front: { pos: [0.0, 2.25, 6.8], target: [0, 0.65, -0.1] },
  closeup: { pos: [-0.9, 2.45, 2.85], target: [0, 0.45, -0.05] },
};

// Pre-allocated scratch helpers (zero GC inside render loop)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function Workstation3D({
  physical,
  records,
  failures,
  telemetry,
  overall,
  selectedPart,
  onSelectPart,
  onToggleLid,
  explodedAmount,
  onExplodedChange,
  audioEnabled,
  onToggleAudio,
  onOpenVisionFeed,
  compactActionBar,
}: Workstation3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [hoveredPart, setHoveredPart] = useState<PartId | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>('iso');

  // Mutable refs so React state updates never recreate the WebGL context
  const stateRef = useRef({
    physical,
    records,
    failures,
    telemetry,
    overall,
    selectedPart,
    hoveredPart: null as PartId | null,
    explodedAmount,
  });
  stateRef.current = {
    physical,
    records,
    failures,
    telemetry,
    overall,
    selectedPart,
    hoveredPart,
    explodedAmount,
  };

  const onSelectRef = useRef(onSelectPart);
  onSelectRef.current = onSelectPart;

  const triggerPresetRef = useRef<((preset: CameraPreset) => void) | null>(null);
  const wakeRenderRef = useRef<(() => void) | null>(null);

  // Keyboard shortcut 'H' to collapse/expand bottom dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 480);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(0x101822);
    scene.background = bgColor;
    scene.fog = new THREE.Fog(0x101822, 12, 34);

    // Studio metallic reflections on every device via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      80
    );
    camera.position.set(...CAMERA_PRESETS.iso.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.iso.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 2.0;
    controls.maxDistance = 15.0;
    controls.update();

    // Balanced 3-point warm/cool studio lighting rig (1 shadow caster)
    const hemi = new THREE.HemisphereLight(0xbcd7f5, 0x2a313b, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(5.5, 8.5, 5.2);
    keyLight.castShadow = !isSoftwareGl;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 24;
      const d = 6.2;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7cc4fa, 0.78);
    rimLight.position.set(-5.0, 4.5, -5.5);
    scene.add(rimLight);

    const benchFill = new THREE.PointLight(0xe0f2fe, 1.1, 8.5, 1.6);
    benchFill.position.set(0, 3.1, 0);
    scene.add(benchFill);

    // Build procedural workstation rig
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const rig: WorkstationRig = buildWorkstationScene(maxAniso);
    scene.add(rig.root);

    // Pre-warm shaders on GPU devices
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Track active camera preset transition (cancelled on user drag/start)
    let presetActive = false;
    _targetPos.set(...CAMERA_PRESETS.iso.pos);
    _targetLook.set(...CAMERA_PRESETS.iso.target);

    controls.addEventListener('start', () => {
      presetActive = false;
    });

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync?.(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter?.(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync?.(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    // Apply physical state -> smooth damped transforms, LED emissive, laptop screen
    function updateVisualState(dt: number): boolean {
      const s = stateRef.current;
      const exp = s.explodedAmount;
      const p = s.physical;
      const dampLambda = isSoftwareGl ? 30 : 8.5;
      let moving = false;

      const dampTo = (cur: number, tgt: number) => {
        const next = THREE.MathUtils.damp(cur, tgt, dampLambda, dt);
        if (Math.abs(next - tgt) > 0.002) moving = true;
        return Math.abs(next - tgt) < 0.001 ? tgt : next;
      };

      // Lid animation (closed flush vs slid/lifted open + exploded offset)
      const lidTgtY = p.lidClosed ? rig.restPositions.lid.y + exp * 1.45 : rig.restPositions.lid.y + 1.05 + exp * 0.6;
      const lidTgtZ = p.lidClosed ? rig.restPositions.lid.z : -1.55;
      const lidTgtRotX = p.lidClosed ? 0 : -0.58;
      rig.lidGroup.position.y = dampTo(rig.lidGroup.position.y, lidTgtY);
      rig.lidGroup.position.z = dampTo(rig.lidGroup.position.z, lidTgtZ);
      rig.lidGroup.rotation.x = dampTo(rig.lidGroup.rotation.x, lidTgtRotX);

      // Magnetic reed switch plunger reflects closed/fault state
      rig.reedPlunger.position.y = dampTo(
        rig.reedPlunger.position.y,
        s.telemetry.reedSwitchClosed ? 0.84 : 0.88
      );

      // Internal components
      const updateComp = (
        id: keyof PhysicalAssemblyState['components'],
        group: THREE.Group,
        rest: THREE.Vector3,
        expY: number,
        expX = 0,
        expZ = 0
      ) => {
        const c = p.components[id];
        group.visible = c.installed;
        const tY = rest.y + exp * expY + (c.misaligned ? 0.09 : 0);
        const tX = rest.x + exp * expX + (c.misaligned ? 0.11 : 0);
        const tZ = rest.z + exp * expZ + (c.misaligned ? 0.06 : 0);
        group.position.x = dampTo(group.position.x, tX);
        group.position.y = dampTo(group.position.y, tY);
        group.position.z = dampTo(group.position.z, tZ);
        const rotY = c.orientedCorrectly ? 0 : Math.PI;
        const rotZ = c.misaligned ? 0.11 : 0;
        group.rotation.y = dampTo(group.rotation.y, rotY);
        group.rotation.z = dampTo(group.rotation.z, rotZ);
      };

      updateComp('cell_a', rig.parts.cell_a, rig.restPositions.cell_a, 0.42, -0.35, 0);
      updateComp('cell_b', rig.parts.cell_b, rig.restPositions.cell_b, 0.42, 0.35, 0);
      updateComp('busbar', rig.parts.busbar, rig.restPositions.busbar, 0.88, 0, 0);
      updateComp('bms_board', rig.parts.bms_board, rig.restPositions.bms_board, 0.56, 0, 0.38);
      updateComp('thermal_harness', rig.parts.thermal_harness, rig.restPositions.thermal_harness, 0.68, -0.25, 0);

      // Corner fasteners
      const screwIds: Array<'screw_fl' | 'screw_fr' | 'screw_rl' | 'screw_rr'> = [
        'screw_fl',
        'screw_fr',
        'screw_rl',
        'screw_rr',
      ];
      for (const sid of screwIds) {
        const g = rig.parts[sid];
        const f = p.fasteners[sid];
        const rest = rig.restPositions[sid];
        g.visible = f.installed;
        const looseLift = f.torqueNm < 5.6 ? 0.16 : !f.toolVerified ? 0.08 : 0;
        const openLift = p.lidClosed ? 0 : 0.42;
        g.position.y = dampTo(g.position.y, rest.y + looseLift + openLift + exp * 1.9);
      }

      // Highlight torque wrench subtly when a screw fault is active
      const needTorque = Object.values(p.fasteners).some((f) => f.torqueNm < 5.6 || f.torqueNm > 6.4 || !f.toolVerified);
      rig.torqueToolGroup.position.y = dampTo(
        rig.torqueToolGroup.position.y,
        rig.restPositions.torqueTool.y + (needTorque ? 0.12 : 0)
      );

      // ESP32 status LEDs
      rig.esp32Leds.green.emissiveIntensity = s.telemetry.ledGreen ? 2.1 : 0.1;
      rig.esp32Leds.yellow.emissiveIntensity = s.telemetry.ledYellow ? 2.1 : 0.1;
      rig.esp32Leds.red.emissiveIntensity = s.telemetry.ledRed ? 2.4 : 0.1;

      // Overhead camera indicator
      if (s.failures.cameraFailed && !s.failures.altCameraActive) {
        rig.cameraLedMat.color.setHex(0xef4444);
        rig.cameraLedMat.emissive.setHex(0xef4444);
        rig.overheadLightMat.emissiveIntensity = 0.25;
      } else if (s.failures.altCameraActive) {
        rig.cameraLedMat.color.setHex(0xf59e0b);
        rig.cameraLedMat.emissive.setHex(0xf59e0b);
        rig.overheadLightMat.emissiveIntensity = 1.1;
      } else {
        rig.cameraLedMat.color.setHex(0x38bdf8);
        rig.cameraLedMat.emissive.setHex(0x38bdf8);
        rig.overheadLightMat.emissiveIntensity = 1.5;
      }

      // Smooth camera preset transition
      if (presetActive) {
        camera.position.x = dampTo(camera.position.x, _targetPos.x);
        camera.position.y = dampTo(camera.position.y, _targetPos.y);
        camera.position.z = dampTo(camera.position.z, _targetPos.z);
        controls.target.x = dampTo(controls.target.x, _targetLook.x);
        controls.target.y = dampTo(controls.target.y, _targetLook.y);
        controls.target.z = dampTo(controls.target.z, _targetLook.z);
        if (
          camera.position.distanceTo(_targetPos) < 0.015 &&
          controls.target.distanceTo(_targetLook) < 0.015
        ) {
          presetActive = false;
        }
      }

      return moving;
    }

    function applySelectionHighlights() {
      const sel = stateRef.current.selectedPart;
      const hov = stateRef.current.hoveredPart;
      rig.highlightMeshes.forEach((meshes, partId) => {
        const isSel = partId === sel;
        const isHov = partId === hov && !isSel;
        for (const m of meshes) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              if (isSel) {
                mat.emissive.setHex(0x0ea5e9);
                mat.emissiveIntensity = 0.28;
              } else if (isHov) {
                mat.emissive.setHex(0x38bdf8);
                mat.emissiveIntensity = 0.14;
              } else {
                // Keep reed plunger lit
                if (m !== rig.reedPlunger) {
                  mat.emissive.setHex(0x000000);
                  mat.emissiveIntensity = 0;
                }
              }
            }
          }
        }
      });
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        renderDirty = false;

        const moving = updateVisualState(dt);
        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || moving || presetActive) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', requestRender);

    wakeRenderRef.current = () => {
      rig.laptopScreen.update(
        stateRef.current.overall,
        stateRef.current.records,
        stateRef.current.physical,
        stateRef.current.failures
      );
      applySelectionHighlights();
      requestRender();
    };

    triggerPresetRef.current = (preset: CameraPreset) => {
      const cfg = CAMERA_PRESETS[preset];
      _targetPos.set(...cfg.pos);
      _targetLook.set(...cfg.target);
      presetActive = true;
      requestRender();
    };

    // Raycasting on dedicated layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastHoverCheck = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const pickPart = (ev: PointerEvent): PartId | null => {
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(rig.interactables, false);
      for (const h of hits) {
        if (h.object.visible && h.object.parent?.visible !== false && h.object.userData.partId) {
          return h.object.userData.partId as PartId;
        }
      }
      return null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const part = pickPart(ev);
      if (part) {
        onSelectRef.current(part);
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      const part = pickPart(ev);
      renderer.domElement.style.cursor = part ? 'pointer' : 'grab';
      if (part !== stateRef.current.hoveredPart) {
        stateRef.current.hoveredPart = part;
        setHoveredPart(part);
        applySelectionHighlights();
        requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // ResizeObserver so split-pane resizes stay crisp
    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    // Initial render
    rig.laptopScreen.update(
      stateRef.current.overall,
      stateRef.current.records,
      stateRef.current.physical,
      stateRef.current.failures
    );
    applySelectionHighlights();
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      rig.disposables.geometries.forEach((g) => g.dispose());
      rig.disposables.materials.forEach((m) => m.dispose());
      rig.disposables.textures.forEach((t) => t.dispose());
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  // Trigger render + live laptop screen update on any state change
  useEffect(() => {
    wakeRenderRef.current?.();
  }, [physical, records, failures, telemetry, overall, selectedPart, explodedAmount]);

  const handlePreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    triggerPresetRef.current?.(preset);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#101822]">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b1118] text-slate-200 z-30">
          <div className="text-center max-w-sm px-6">
            <p className="text-base font-semibold mb-1">WebGL context paused</p>
            <p className="text-xs text-slate-400">
              Hardware graphics context was reset. Reload the station view to restore the 3D workbench.
            </p>
          </div>
        </div>
      )}

      {/* Minimal top-left hardware readout (no pills, no pulsating dots, no backdrop-filter) */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col gap-0.5 select-none">
        <div className="flex items-center gap-2 text-xs text-slate-200 font-medium bg-[#0b1118]/85 border border-[#223041] px-2.5 py-1 rounded">
          <span>3D Benchtop Twin</span>
          <span className="text-slate-500">·</span>
          <span className="font-mono-tech text-slate-300">{physical.serialNumber}</span>
          {hoveredPart && (
            <>
              <span className="text-slate-500">·</span>
              <span className="text-sky-400">{PART_LABELS[hoveredPart]}</span>
            </>
          )}
        </div>
      </div>

      {/* Selected part quick interaction bar (only shown when a part is selected) */}
      {compactActionBar && (
        <div className="absolute top-3 right-3 z-10 max-w-[min(460px,62%)]">
          {compactActionBar}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (solid/rgba surface — zero backdrop-filter over WebGL) */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
        }`}
        style={{ bottom: 12, maxWidth: 'min(920px, 95%)' }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-slate-300 bg-[#111923]/95 border border-b-0 border-[#263547] rounded-t-md hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 px-3.5 py-2 bg-[#111923]/95 border border-[#263547] rounded-lg rounded-t-none">
          {/* Camera presets */}
          <div className="flex items-center gap-1 bg-[#0b1118] p-0.5 rounded border border-[#223041]">
            {(['iso', 'top', 'front', 'closeup'] as CameraPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handlePreset(preset)}
                className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activePreset === preset
                    ? 'bg-[#1d2e42] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {preset === 'iso' ? 'Iso' : preset === 'top' ? 'Top' : preset === 'front' ? 'Front' : 'Detail'}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-[#223041] hidden sm:block" />

          {/* Exploded view slider */}
          <label className="flex items-center gap-2 text-[11px] text-slate-300 whitespace-nowrap shrink-0">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>Explode</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={explodedAmount}
              onChange={(e) => onExplodedChange(Number(e.target.value))}
              className="vt-slider w-20"
              aria-label="Exploded view amount"
            />
            <span className="font-mono-tech text-[10px] text-slate-400 w-7 text-right">
              {Math.round(explodedAmount * 100)}%
            </span>
          </label>

          <div className="h-5 w-px bg-[#223041] hidden sm:block" />

          {/* Lid open/close button */}
          <button
            type="button"
            onClick={onToggleLid}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {physical.lidClosed ? <LockOpen className="w-3.5 h-3.5 text-amber-400" /> : <Lock className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{physical.lidClosed ? 'Open Lid' : 'Close Lid'}</span>
          </button>

          {/* Overhead vision rig feed shortcut */}
          <button
            type="button"
            onClick={onOpenVisionFeed}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border border-[#2c3f55] bg-[#162230] text-slate-200 hover:border-sky-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" />
            <span>Vision Rig</span>
          </button>

          {/* Reset camera / explode */}
          <button
            type="button"
            onClick={() => {
              onExplodedChange(0);
              handlePreset('iso');
            }}
            title="Reset camera and explode view"
            className="flex items-center gap-1 px-2 py-1 text-[11px] text-slate-400 hover:text-white rounded border border-transparent hover:border-[#2c3f55] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Audio buzzer toggle */}
          <button
            type="button"
            onClick={onToggleAudio}
            title={audioEnabled ? 'Mute ESP32 Buzzer' : 'Enable ESP32 Buzzer'}
            className={`flex items-center gap-1 px-2 py-1 text-[11px] rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              audioEnabled
                ? 'border-[#2c3f55] text-slate-200 hover:text-white'
                : 'border-[#223041] text-slate-500 hover:text-slate-300'
            }`}
          >
            {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
