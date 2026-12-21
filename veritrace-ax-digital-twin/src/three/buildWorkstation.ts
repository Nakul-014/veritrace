import * as THREE from 'three';
import { PartId } from '../core/types';
import {
  createBmsPcbTexture,
  createBrushedMetalRoughnessMap,
  createCellModuleLabelTexture,
  createEsdMatTexture,
  createFiducialTexture,
  createKeyboardTexture,
  createLaptopScreen,
  createLidPlacardTexture,
  LaptopScreenHandle,
} from './textures';

export interface WorkstationRig {
  root: THREE.Group;
  interactables: THREE.Object3D[];
  parts: Record<PartId, THREE.Group>;
  lidGroup: THREE.Group;
  magnetGroup: THREE.Group;
  reedPlunger: THREE.Mesh;
  esp32Leds: {
    green: THREE.MeshStandardMaterial;
    yellow: THREE.MeshStandardMaterial;
    red: THREE.MeshStandardMaterial;
  };
  overheadLightMat: THREE.MeshStandardMaterial;
  cameraLedMat: THREE.MeshStandardMaterial;
  laptopScreen: LaptopScreenHandle;
  torqueToolGroup: THREE.Group;
  highlightMeshes: Map<PartId, THREE.Mesh[]>;
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
  restPositions: {
    cell_a: THREE.Vector3;
    cell_b: THREE.Vector3;
    bms_board: THREE.Vector3;
    busbar: THREE.Vector3;
    thermal_harness: THREE.Vector3;
    lid: THREE.Vector3;
    screw_fl: THREE.Vector3;
    screw_fr: THREE.Vector3;
    screw_rl: THREE.Vector3;
    screw_rr: THREE.Vector3;
    torqueTool: THREE.Vector3;
  };
}

/** Recursively tags every mesh in a part group for layer-1 raycasting */
function tagInteractive(
  group: THREE.Group,
  partId: PartId,
  interactables: THREE.Object3D[],
  highlightMeshes: Map<PartId, THREE.Mesh[]>
) {
  const list: THREE.Mesh[] = [];
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.userData.partId = partId;
      m.layers.enable(1);
      interactables.push(m);
      list.push(m);
    }
  });
  highlightMeshes.set(partId, list);
}

/** Creates a rounded rectangle THREE.Shape for beveled extruded enclosures */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

export function buildWorkstationScene(maxAniso: number): WorkstationRig {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const highlightMeshes = new Map<PartId, THREE.Mesh[]>();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // Procedural Textures
  const esdTex = trackTex(createEsdMatTexture(maxAniso));
  const brushedRough = trackTex(createBrushedMetalRoughnessMap(maxAniso));
  const fidBaseTex = trackTex(createFiducialTexture('FID-BASE-04', maxAniso));
  const lidPlacardTex = trackTex(createLidPlacardTexture('VTX-BAT-2026-0418', 'AERO-US-09B', maxAniso));
  const cellATex = trackTex(createCellModuleLabelTexture('CELL MOD A', maxAniso));
  const cellBTex = trackTex(createCellModuleLabelTexture('CELL MOD B', maxAniso));
  const bmsTex = trackTex(createBmsPcbTexture(maxAniso));
  const kbTex = trackTex(createKeyboardTexture(maxAniso));
  const laptopScreen = createLaptopScreen(maxAniso);
  trackTex(laptopScreen.texture);

  // Shared PBR Materials (varied roughness/metalness >= 0.25 between adjacent parts)
  const benchFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4654, metalness: 0.85, roughness: 0.36, roughnessMap: brushedRough })
  );
  const benchTopMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x26313d, metalness: 0.1, roughness: 0.72 })
  );
  const esdMat = trackMat(
    new THREE.MeshStandardMaterial({ map: esdTex, metalness: 0.0, roughness: 0.88 })
  );
  const anodizedDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x232d39, metalness: 0.78, roughness: 0.32, roughnessMap: brushedRough })
  );
  const anodizedSilverMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xadb8c6, metalness: 0.9, roughness: 0.24, roughnessMap: brushedRough })
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc9743a, metalness: 0.94, roughness: 0.22 })
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd1a94b, metalness: 0.92, roughness: 0.25 })
  );
  const kaptonMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd98218, metalness: 0.05, roughness: 0.42 })
  );
  const redInsulMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.05, roughness: 0.55 })
  );
  const blackRubberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x15181d, metalness: 0.0, roughness: 0.9 })
  );
  const stainlessMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd2dae2, metalness: 0.96, roughness: 0.18 })
  );
  const pcbMat = trackMat(
    new THREE.MeshStandardMaterial({ map: bmsTex, metalness: 0.15, roughness: 0.52 })
  );
  const overheadLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xdbeafe,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    })
  );
  const cameraLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    })
  );

  // =========================================================
  // 1. WORKBENCH & CLEANROOM BAY (top of ESD mat at y = 0)
  // =========================================================
  const benchGroup = new THREE.Group();
  const benchSurfaceGeo = trackGeo(new THREE.BoxGeometry(10.6, 0.22, 5.4));
  const benchSurface = new THREE.Mesh(benchSurfaceGeo, benchTopMat);
  benchSurface.position.set(0, -0.135, 0);
  benchSurface.receiveShadow = true;
  benchSurface.castShadow = true;
  benchGroup.add(benchSurface);

  // ESD Mat resting flush below y = 0 (top at y = 0)
  const matGeo = trackGeo(new THREE.BoxGeometry(9.6, 0.025, 4.7));
  const esdMesh = new THREE.Mesh(matGeo, esdMat);
  esdMesh.position.set(0, -0.0125, 0.06);
  esdMesh.receiveShadow = true;
  benchGroup.add(esdMesh);

  // Aluminum extrusion perimeter trim & legs
  const railGeo = trackGeo(new THREE.BoxGeometry(10.66, 0.09, 0.09));
  const frontRail = new THREE.Mesh(railGeo, anodizedSilverMat);
  frontRail.position.set(0, -0.26, 2.68);
  const backRail = frontRail.clone();
  backRail.position.z = -2.68;
  benchGroup.add(frontRail, backRail);

  const legGeo = trackGeo(new THREE.BoxGeometry(0.18, 2.6, 0.18));
  const legPositions: [number, number][] = [
    [-4.95, 2.35],
    [4.95, 2.35],
    [-4.95, -2.35],
    [4.95, -2.35],
  ];
  for (const [lx, lz] of legPositions) {
    const leg = new THREE.Mesh(legGeo, benchFrameMat);
    leg.position.set(lx, -1.52, lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    benchGroup.add(leg);
  }

  // Soft floor below workbench so shadows feel grounded
  const floorGeo = trackGeo(new THREE.PlaneGeometry(42, 42));
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x101721, roughness: 0.92, metalness: 0.05 })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.82;
  floor.receiveShadow = true;
  benchGroup.add(floor);

  // Subtle cleanroom rear backdrop panel
  const backWallGeo = trackGeo(new THREE.PlaneGeometry(24, 10));
  const backWallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x141d28, roughness: 0.95, metalness: 0.02 })
  );
  const backWall = new THREE.Mesh(backWallGeo, backWallMat);
  backWall.position.set(0, 2.2, -5.2);
  benchGroup.add(backWall);

  root.add(benchGroup);

  // =========================================================
  // 2. INERT AEROSPACE BATTERY MOCK-UP (Centered at origin)
  // =========================================================
  const enclosureBaseGroup = new THREE.Group();

  // Floor plate (bottom-center flush on ESD mat y = 0)
  const basePlateGeo = trackGeo(new THREE.ExtrudeGeometry(roundedRectShape(3.04, 2.1, 0.14), {
    steps: 1,
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  }));
  basePlateGeo.rotateX(-Math.PI / 2);
  const basePlate = new THREE.Mesh(basePlateGeo, anodizedDarkMat);
  basePlate.position.y = 0.02;
  basePlate.castShadow = true;
  basePlate.receiveShadow = true;
  enclosureBaseGroup.add(basePlate);

  // 4 outer machined enclosure walls forming cavity
  const wallLongGeo = trackGeo(new THREE.BoxGeometry(2.96, 0.72, 0.14));
  const wallShortGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.72, 1.78));
  const wFront = new THREE.Mesh(wallLongGeo, anodizedDarkMat);
  wFront.position.set(0, 0.48, 0.96);
  wFront.castShadow = true;
  wFront.receiveShadow = true;
  const wBack = wFront.clone();
  wBack.position.z = -0.96;
  const wLeft = new THREE.Mesh(wallShortGeo, anodizedDarkMat);
  wLeft.position.set(-1.41, 0.48, 0);
  wLeft.castShadow = true;
  wLeft.receiveShadow = true;
  const wRight = wLeft.clone();
  wRight.position.x = 1.41;
  enclosureBaseGroup.add(wFront, wBack, wLeft, wRight);

  // Side cooling fins (accent silhouette detail)
  const finGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.56, 0.08));
  for (let i = -3; i <= 3; i++) {
    const finL = new THREE.Mesh(finGeo, anodizedSilverMat);
    finL.position.set(-1.51, 0.48, i * 0.22);
    const finR = finL.clone();
    finR.position.x = 1.51;
    enclosureBaseGroup.add(finL, finR);
  }

  // Brass ground lug on front wall
  const lugGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 16));
  lugGeo.rotateX(Math.PI / 2);
  const groundLug = new THREE.Mesh(lugGeo, brassMat);
  groundLug.position.set(1.05, 0.28, 1.07);
  enclosureBaseGroup.add(groundLug);

  // Side lift handles
  const handleCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.48, 0.55, -0.35),
    new THREE.Vector3(-1.72, 0.55, -0.25),
    new THREE.Vector3(-1.72, 0.55, 0.25),
    new THREE.Vector3(-1.48, 0.55, 0.35),
  ]);
  const handleGeoL = trackGeo(new THREE.TubeGeometry(handleCurveL, 20, 0.032, 10, false));
  const handleL = new THREE.Mesh(handleGeoL, stainlessMat);
  handleL.castShadow = true;
  const handleR = handleL.clone();
  handleR.rotation.y = Math.PI;
  enclosureBaseGroup.add(handleL, handleR);

  // Threaded corner screw bosses (for M6 fasteners)
  const bossGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 16));
  const cornerXY: [number, number][] = [
    [-1.34, 0.88],
    [1.34, 0.88],
    [-1.34, -0.88],
    [1.34, -0.88],
  ];
  for (const [cx, cz] of cornerXY) {
    const boss = new THREE.Mesh(bossGeo, anodizedSilverMat);
    boss.position.set(cx, 0.48, cz);
    enclosureBaseGroup.add(boss);
  }

  // Printed QR/ArUco Fiducial marker plate beside base front-left
  const fidPlateGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.03, 0.62));
  const fidMat = trackMat(new THREE.MeshStandardMaterial({ map: fidBaseTex, roughness: 0.68, metalness: 0.0 }));
  const fidPlate = new THREE.Mesh(fidPlateGeo, [
    anodizedSilverMat,
    anodizedSilverMat,
    fidMat,
    anodizedSilverMat,
    anodizedSilverMat,
    anodizedSilverMat,
  ]);
  fidPlate.position.set(-1.92, 0.015, 0.76);
  fidPlate.receiveShadow = true;
  enclosureBaseGroup.add(fidPlate);

  // Internal cell cradle divider bar
  const dividerGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.36, 1.32));
  const divider = new THREE.Mesh(dividerGeo, anodizedSilverMat);
  divider.position.set(0, 0.3, -0.2);
  enclosureBaseGroup.add(divider);

  tagInteractive(enclosureBaseGroup, 'enclosure_base', interactables, highlightMeshes);
  root.add(enclosureBaseGroup);

  // Helper to build composite 4S Cell Module (A or B)
  function buildCellModule(labelTex: THREE.CanvasTexture, partId: 'cell_a' | 'cell_b'): THREE.Group {
    const g = new THREE.Group();
    const housingGeo = trackGeo(new THREE.BoxGeometry(1.02, 0.46, 1.18));
    const housingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b4568, metalness: 0.25, roughness: 0.58 }));
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.45, metalness: 0.05 }));
    const body = new THREE.Mesh(housingGeo, [
      housingMat,
      housingMat,
      labelMat,
      housingMat,
      housingMat,
      housingMat,
    ]);
    body.position.y = 0.23;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // 4 visible cylindrical cell caps peeking out top with polarity collars
    const capGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 20));
    const collarGeo = trackGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.025, 20));
    const cellCoords: [number, number, boolean][] = [
      [-0.28, -0.34, true],
      [0.28, -0.34, true],
      [-0.28, 0.34, false],
      [0.28, 0.34, false],
    ];
    for (const [cx, cz, isPos] of cellCoords) {
      const collar = new THREE.Mesh(collarGeo, isPos ? redInsulMat : blackRubberMat);
      collar.position.set(cx, 0.47, cz);
      const cap = new THREE.Mesh(capGeo, stainlessMat);
      cap.position.set(cx, 0.495, cz);
      cap.castShadow = true;
      g.add(collar, cap);
    }

    // Physical keying notch block on the + (rear) end
    const keyGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.12, 0.07));
    const keyMesh = new THREE.Mesh(keyGeo, kaptonMat);
    keyMesh.position.set(0, 0.42, -0.61);
    g.add(keyMesh);

    tagInteractive(g, partId, interactables, highlightMeshes);
    return g;
  }

  const cellAGroup = buildCellModule(cellATex, 'cell_a');
  const cellARest = new THREE.Vector3(-0.62, 0.12, -0.22);
  cellAGroup.position.copy(cellARest);
  root.add(cellAGroup);

  const cellBGroup = buildCellModule(cellBTex, 'cell_b');
  const cellBRest = new THREE.Vector3(0.62, 0.12, -0.22);
  cellBGroup.position.copy(cellBRest);
  root.add(cellBGroup);

  // =========================================================
  // 3. COPPER BUSBAR BRIDGE (Connects Cell A & Cell B)
  // =========================================================
  const busbarGroup = new THREE.Group();
  const barShape = roundedRectShape(0.88, 0.22, 0.04);
  const barGeo = trackGeo(new THREE.ExtrudeGeometry(barShape, {
    steps: 1,
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  }));
  barGeo.rotateX(-Math.PI / 2);
  const barMesh = new THREE.Mesh(barGeo, copperMat);
  barMesh.castShadow = true;
  busbarGroup.add(barMesh);

  // Amber Kapton central insulating sleeve
  const sleeveGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.08, 0.26));
  const sleeve = new THREE.Mesh(sleeveGeo, kaptonMat);
  sleeve.position.set(0, 0.032, 0);
  busbarGroup.add(sleeve);

  // Terminal clamping nuts
  const nutGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.055, 6));
  const nutL = new THREE.Mesh(nutGeo, stainlessMat);
  nutL.position.set(-0.34, 0.075, 0);
  const nutR = nutL.clone();
  nutR.position.x = 0.34;
  busbarGroup.add(nutL, nutR);

  const busbarRest = new THREE.Vector3(0, 0.625, -0.22);
  busbarGroup.position.copy(busbarRest);
  tagInteractive(busbarGroup, 'busbar', interactables, highlightMeshes);
  root.add(busbarGroup);

  // =========================================================
  // 4. BMS CONTROL BOARD (Front internal bay)
  // =========================================================
  const bmsGroup = new THREE.Group();
  const pcbGeo = trackGeo(new THREE.BoxGeometry(1.78, 0.045, 0.44));
  const pcbMesh = new THREE.Mesh(pcbGeo, [
    anodizedDarkMat,
    anodizedDarkMat,
    pcbMat,
    anodizedDarkMat,
    anodizedDarkMat,
    anodizedDarkMat,
  ]);
  pcbMesh.position.y = 0.06;
  pcbMesh.castShadow = true;
  bmsGroup.add(pcbMesh);

  // Brass standoffs
  const standoffGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 8));
  for (const [sx, sz] of [[-0.82, -0.16], [0.82, -0.16], [-0.82, 0.16], [0.82, 0.16]]) {
    const so = new THREE.Mesh(standoffGeo, brassMat);
    so.position.set(sx, 0.025, sz);
    bmsGroup.add(so);
  }

  // MCU IC package + capacitors + connector header
  const mcuGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.035, 0.24));
  const mcu = new THREE.Mesh(mcuGeo, blackRubberMat);
  mcu.position.set(0.18, 0.095, 0);
  bmsGroup.add(mcu);

  const capGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 16));
  const cap1 = new THREE.Mesh(capGeo, anodizedSilverMat);
  cap1.position.set(0.62, 0.12, -0.06);
  const cap2 = cap1.clone();
  cap2.position.set(0.62, 0.12, 0.09);
  bmsGroup.add(cap1, cap2);

  const hdrGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.09, 0.1));
  const hdr = new THREE.Mesh(hdrGeo, redInsulMat);
  hdr.position.set(-0.52, 0.11, -0.1);
  bmsGroup.add(hdr);

  const bmsRest = new THREE.Vector3(0, 0.13, 0.62);
  bmsGroup.position.copy(bmsRest);
  tagInteractive(bmsGroup, 'bms_board', interactables, highlightMeshes);
  root.add(bmsGroup);

  // =========================================================
  // 5. THERMAL SENSOR HARNESS (TubeGeometry wire pair + lug)
  // =========================================================
  const thermalGroup = new THREE.Group();
  const wireCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.52, 0.24, 0.50),
    new THREE.Vector3(-0.96, 0.28, 0.34),
    new THREE.Vector3(-1.18, 0.36, 0.04),
    new THREE.Vector3(-1.12, 0.42, -0.18),
  ]);
  const wireCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.46, 0.24, 0.50),
    new THREE.Vector3(-0.90, 0.26, 0.32),
    new THREE.Vector3(-1.14, 0.34, 0.02),
    new THREE.Vector3(-1.10, 0.41, -0.18),
  ]);
  const wireYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.0 }));
  const wire1 = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(wireCurve1, 24, 0.018, 8, false)), wireYellowMat);
  const wire2 = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(wireCurve2, 24, 0.018, 8, false)), blackRubberMat);
  const termLug = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.055, 0.016, 8, 18)), brassMat);
  termLug.rotation.x = Math.PI / 2;
  termLug.position.set(-1.11, 0.42, -0.18);
  thermalGroup.add(wire1, wire2, termLug);

  const thermalRest = new THREE.Vector3(0, 0, 0);
  tagInteractive(thermalGroup, 'thermal_harness', interactables, highlightMeshes);
  root.add(thermalGroup);

  // =========================================================
  // 6. REMOVABLE ENCLOSURE LID (Stiffener ribs, placard, gasket)
  // =========================================================
  const lidGroup = new THREE.Group();
  const lidGeo = trackGeo(new THREE.ExtrudeGeometry(roundedRectShape(3.04, 2.1, 0.14), {
    steps: 1,
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  }));
  lidGeo.rotateX(-Math.PI / 2);
  const lidPlate = new THREE.Mesh(lidGeo, anodizedSilverMat);
  lidPlate.castShadow = true;
  lidPlate.receiveShadow = true;
  lidGroup.add(lidPlate);

  // Stiffener ribs
  const ribGeo = trackGeo(new THREE.BoxGeometry(2.3, 0.032, 0.09));
  for (const rz of [-0.66, 0.66]) {
    const rib = new THREE.Mesh(ribGeo, anodizedDarkMat);
    rib.position.set(0, 0.115, rz);
    lidGroup.add(rib);
  }

  // Engraved aerospace placard + QR
  const placardGeo = trackGeo(new THREE.PlaneGeometry(1.78, 0.89));
  const placardMat = trackMat(new THREE.MeshStandardMaterial({ map: lidPlacardTex, roughness: 0.4, metalness: 0.35 }));
  const placard = new THREE.Mesh(placardGeo, placardMat);
  placard.rotation.x = -Math.PI / 2;
  placard.position.set(0, 0.11, 0);
  placard.material.polygonOffset = true;
  placard.material.polygonOffsetFactor = -1;
  lidGroup.add(placard);

  // Underside black rubber gasket
  const gasketGeo = trackGeo(new THREE.BoxGeometry(2.86, 0.028, 1.92));
  const gasket = new THREE.Mesh(gasketGeo, blackRubberMat);
  gasket.position.set(0, -0.022, 0);
  lidGroup.add(gasket);

  // Reed switch magnet mounted on right side lip of lid
  const magnetGroup = new THREE.Group();
  const magMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.06, 0.18)), redInsulMat);
  magMesh.position.set(1.56, 0.02, 0.35);
  magnetGroup.add(magMesh);
  lidGroup.add(magnetGroup);

  const lidRest = new THREE.Vector3(0, 0.86, 0);
  lidGroup.position.copy(lidRest);
  tagInteractive(lidGroup, 'lid', interactables, highlightMeshes);
  root.add(lidGroup);

  // =========================================================
  // 7. 4 CORNER M6 HEX SOCKET CAP FASTENERS
  // =========================================================
  function buildFastener(id: 'screw_fl' | 'screw_fr' | 'screw_rl' | 'screw_rr', x: number, z: number) {
    const g = new THREE.Group();
    const washer = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.022, 18)), brassMat);
    washer.position.y = 0.011;
    const head = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.09, 18)), stainlessMat);
    head.position.y = 0.065;
    head.castShadow = true;
    const socket = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 6)), anodizedDarkMat);
    socket.position.y = 0.105;
    g.add(washer, head, socket);

    const rest = new THREE.Vector3(x, 0.96, z);
    g.position.copy(rest);
    tagInteractive(g, id, interactables, highlightMeshes);
    root.add(g);
    return { g, rest };
  }

  const sFL = buildFastener('screw_fl', -1.34, 0.88);
  const sFR = buildFastener('screw_fr', 1.34, 0.88);
  const sRL = buildFastener('screw_rl', -1.34, -0.88);
  const sRR = buildFastener('screw_rr', 1.34, -0.88);

  // =========================================================
  // 8. OVERHEAD 1080P USB VISION RIG (Mast, Boom, Camera, LEDs)
  // =========================================================
  const rigGroup = new THREE.Group();
  const rigBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.08, 0.85)), anodizedDarkMat);
  rigBase.position.set(0, 0.04, -1.85);
  rigBase.castShadow = true;
  rigBase.receiveShadow = true;
  rigGroup.add(rigBase);

  // Vertical T-slot aluminum mast
  const mast = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 3.65, 0.16)), anodizedSilverMat);
  mast.position.set(0, 1.85, -1.92);
  mast.castShadow = true;
  rigGroup.add(mast);

  // Horizontal boom arm cantilevered over battery center
  const boom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.14, 2.08)), anodizedSilverMat);
  boom.position.set(0, 3.55, -0.94);
  boom.castShadow = true;
  rigGroup.add(boom);

  // Gusset support bracket
  const gusset = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.10, 0.56, 0.10)), anodizedDarkMat);
  gusset.position.set(0, 3.32, -1.68);
  gusset.rotation.x = Math.PI / 4;
  rigGroup.add(gusset);

  // 1080p USB Camera Body + Lens Barrel
  const camBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.22, 0.34)), anodizedDarkMat);
  camBody.position.set(0, 3.38, 0);
  camBody.castShadow = true;
  rigGroup.add(camBody);

  const lensBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.125, 0.18, 24)), anodizedSilverMat);
  lensBarrel.position.set(0, 3.20, 0);
  rigGroup.add(lensBarrel);

  const lensGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0x112a44, roughness: 0.08, metalness: 0.15, clearcoat: 1.0 })
  );
  const lensGlass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 24)), lensGlassMat);
  lensGlass.position.set(0, 3.105, 0);
  rigGroup.add(lensGlass);

  // Camera status indicator strip
  const camLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.03, 0.02)), cameraLedMat);
  camLed.position.set(0, 3.40, 0.175);
  rigGroup.add(camLed);

  // Dual Overhead LED Bar Fixtures
  for (const lx of [-0.62, 0.62]) {
    const barHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.92)), anodizedDarkMat);
    barHousing.position.set(lx, 3.46, 0);
    barHousing.rotation.z = lx < 0 ? -0.18 : 0.18;
    const diffuser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.02, 0.84)), overheadLightMat);
    diffuser.position.set(lx + (lx < 0 ? 0.01 : -0.01), 3.41, 0);
    diffuser.rotation.z = lx < 0 ? -0.18 : 0.18;
    rigGroup.add(barHousing, diffuser);
  }
  const crossArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 0.06, 0.08)), anodizedSilverMat);
  crossArm.position.set(0, 3.50, 0);
  rigGroup.add(crossArm);

  // Routed USB cable from camera to mast down to Edge Laptop
  const usbCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 3.42, -0.12),
    new THREE.Vector3(0.18, 3.60, -1.85),
    new THREE.Vector3(0.45, 1.4, -1.85),
    new THREE.Vector3(1.65, 0.15, -1.2),
    new THREE.Vector3(2.3, 0.12, -0.25),
  ]);
  const usbCable = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(usbCurve, 36, 0.024, 8, false)), blackRubberMat);
  rigGroup.add(usbCable);

  root.add(rigGroup);

  // =========================================================
  // 9. ESP32 SENSOR & FEEDBACK NODE (Left Side of Battery)
  // =========================================================
  const espGroup = new THREE.Group();
  const espBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.24, 0.92)), anodizedDarkMat);
  espBase.position.set(-2.95, 0.12, -0.28);
  espBase.castShadow = true;
  espBase.receiveShadow = true;
  espGroup.add(espBase);

  // ESP32 DevKit PCB & RF shield can
  const espPcb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.03, 0.44)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })));
  espPcb.position.set(-3.04, 0.255, -0.34);
  const rfShield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.05, 0.26)), stainlessMat);
  rfShield.position.set(-3.2, 0.295, -0.34);
  espGroup.add(espPcb, rfShield);

  // Clear acrylic protective cover (non-transmissive physical glass safe for software WebGL)
  const acrylicMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.05,
      depthWrite: false,
    })
  );
  const acrylicCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.84, 0.12, 0.58)), acrylicMat);
  acrylicCover.position.set(-3.02, 0.30, -0.34);
  acrylicCover.renderOrder = 4;
  espGroup.add(acrylicCover);

  // 3 Physical Status LEDs (Green = Verified, Yellow = Re-verify/Hold, Red = Error/Blocked)
  const greenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.15, roughness: 0.2 }));
  const yellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.15, roughness: 0.2 }));
  const redMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.15, roughness: 0.2 }));

  const ledGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.09, 16));
  const ledG = new THREE.Mesh(ledGeo, greenMat);
  ledG.position.set(-3.25, 0.285, 0.04);
  const ledY = new THREE.Mesh(ledGeo, yellowMat);
  ledY.position.set(-3.03, 0.285, 0.04);
  const ledR = new THREE.Mesh(ledGeo, redMat);
  ledR.position.set(-2.81, 0.285, 0.04);
  espGroup.add(ledG, ledY, ledR);

  // Active Piezo Buzzer cylinder
  const buzzerMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.11, 20)), blackRubberMat);
  buzzerMesh.position.set(-2.55, 0.295, -0.05);
  const buzzerRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.08, 0.015, 8, 20)), stainlessMat);
  buzzerRim.rotation.x = Math.PI / 2;
  buzzerRim.position.set(-2.55, 0.35, -0.05);
  espGroup.add(buzzerMesh, buzzerRim);

  // Reed switch mounted flush against enclosure right side flange
  const reedBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.10, 0.26)), anodizedSilverMat);
  reedBody.position.set(1.66, 0.80, 0.35);
  const reedPlunger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.06, 0.12)), trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7 })));
  reedPlunger.position.set(1.66, 0.86, 0.35);
  espGroup.add(reedBody, reedPlunger);

  // Jumper wire harness linking ESP32 node to reed switch behind enclosure
  const reedWireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.36, 0.12, -0.45),
    new THREE.Vector3(-1.85, 0.03, -1.25),
    new THREE.Vector3(1.55, 0.03, -1.25),
    new THREE.Vector3(1.85, 0.35, -0.45),
    new THREE.Vector3(1.72, 0.78, 0.24),
  ]);
  const reedWire = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(reedWireCurve, 32, 0.022, 8, false)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.5 })));
  espGroup.add(reedWire);

  root.add(espGroup);

  // =========================================================
  // 10. APPROVED PHYSICAL TORQUE WRENCH (Front-left cradle)
  // =========================================================
  const torqueToolGroup = new THREE.Group();
  const handleGrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.08, 0.86, 18)), anodizedDarkMat);
  handleGrip.rotation.z = Math.PI / 2;
  const torqueCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.18, 18)), kaptonMat);
  torqueCollar.rotation.z = Math.PI / 2;
  torqueCollar.position.x = 0.42;
  const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.92, 16)), stainlessMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 0.92;
  const headRatchet = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 20)), stainlessMat);
  headRatchet.position.x = 1.38;
  torqueToolGroup.add(handleGrip, torqueCollar, shaft, headRatchet);

  const torqueToolRest = new THREE.Vector3(-2.85, 0.09, 1.35);
  torqueToolGroup.position.copy(torqueToolRest);
  torqueToolGroup.rotation.y = 0.14;
  torqueToolGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  root.add(torqueToolGroup);

  // =========================================================
  // 11. LOCAL EDGE LAPTOP (Right Side of Bench)
  // =========================================================
  const laptopGroup = new THREE.Group();
  const lapBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.92, 0.06, 1.32)), anodizedSilverMat);
  lapBase.position.y = 0.03;
  lapBase.castShadow = true;
  lapBase.receiveShadow = true;
  laptopGroup.add(lapBase);

  const kbMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.76, 1.12)), trackMat(new THREE.MeshStandardMaterial({ map: kbTex, roughness: 0.65 })));
  kbMesh.rotation.x = -Math.PI / 2;
  kbMesh.position.set(0, 0.062, 0.02);
  laptopGroup.add(kbMesh);

  // Hinge + angled lid screen
  const screenPivot = new THREE.Group();
  screenPivot.position.set(0, 0.06, -0.62);
  screenPivot.rotation.x = -0.32;

  const lidBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.92, 1.24, 0.05)), anodizedDarkMat);
  lidBack.position.set(0, 0.62, 0);
  lidBack.castShadow = true;
  screenPivot.add(lidBack);

  const screenMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.78, 1.10)),
    trackMat(new THREE.MeshBasicMaterial({ map: laptopScreen.texture }))
  );
  screenMesh.position.set(0, 0.62, 0.028);
  screenPivot.add(screenMesh);

  laptopGroup.add(screenPivot);
  laptopGroup.position.set(3.22, 0, 0.12);
  laptopGroup.rotation.y = -0.46;
  root.add(laptopGroup);

  return {
    root,
    interactables,
    parts: {
      enclosure_base: enclosureBaseGroup,
      cell_a: cellAGroup,
      cell_b: cellBGroup,
      bms_board: bmsGroup,
      thermal_harness: thermalGroup,
      busbar: busbarGroup,
      screw_fl: sFL.g,
      screw_fr: sFR.g,
      screw_rl: sRL.g,
      screw_rr: sRR.g,
      lid: lidGroup,
    },
    lidGroup,
    magnetGroup,
    reedPlunger,
    esp32Leds: {
      green: greenMat,
      yellow: yellowMat,
      red: redMat,
    },
    overheadLightMat,
    cameraLedMat,
    laptopScreen,
    torqueToolGroup,
    highlightMeshes,
    disposables: { geometries, materials, textures },
    restPositions: {
      cell_a: cellARest,
      cell_b: cellBRest,
      bms_board: bmsRest,
      busbar: busbarRest,
      thermal_harness: thermalRest,
      lid: lidRest,
      screw_fl: sFL.rest,
      screw_fr: sFR.rest,
      screw_rl: sRL.rest,
      screw_rr: sRR.rest,
      torqueTool: torqueToolRest,
    },
  };
}
