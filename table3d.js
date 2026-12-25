import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

function getRenderProfile() {
  const memory = Number(navigator.deviceMemory) || 4;
  const cores = Number(navigator.hardwareConcurrency) || 4;
  const dpr = Number(devicePixelRatio) || 1;
  let gpu = '';
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    const extension = context?.getExtension('WEBGL_debug_renderer_info');
    gpu = extension ? String(context.getParameter(extension.UNMASKED_RENDERER_WEBGL)).toLowerCase() : '';
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {}
  const weakGpu = /mali-4|mali-g5|adreno \(tm\) 5|powervr|swiftshader|llvmpipe/.test(gpu);
  // iOS WebViews can hide deviceMemory and limit the reported CPU count.
  const iphone = /iPhone/i.test(navigator.userAgent) || navigator.platform === 'iPhone';
  const largeRetina = dpr >= 3 && Math.min(screen.width, screen.height) >= 390;
  const high = !weakGpu && ((iphone && (cores >= 6 || largeRetina)) || (memory >= 6 && cores >= 8));
  return {
    high,
    pixelRatio: THREE.MathUtils.clamp(dpr, 1, high ? 3 : 1.25),
    shadows: high,
    environment: high,
  };
}

// Keep the optional model and WebGL runtime outside the critical startup path.
export async function createTable({host, print, pins, radius, ballY, bumperScale}) {
  const modelUrl = new URL('./playfield.glb', document.baseURI).href;
  const model = await new GLTFLoader().loadAsync(modelUrl);
  const renderProfile = getRenderProfile();
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: renderProfile.high,
    powerPreference: renderProfile.high ? 'high-performance' : 'low-power',
  });
  const canvas = renderer.domElement;
  let lost = false,
    checked = false;
  renderer.debug.onShaderError = () => {
    lost = true;
  };
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
  });
  try {
    renderer.setPixelRatio(renderProfile.pixelRatio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.shadowMap.enabled = renderProfile.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 50);
    const cabinetBounds = new THREE.Box3();
    scene.environmentIntensity = 0.72;
    scene.environmentRotation.x = 0.34;
    scene.add(new THREE.HemisphereLight(0xfff4e1, 0x173568, 0.72));
    const key = new THREE.DirectionalLight(0xffe1ac, 3.6);
    key.position.set(-5, 5, -5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, {left: -6, right: 6, top: 5.5, bottom: -5.5, near: 0.5, far: 18});
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = 0.018;
    key.shadow.radius = 1.6;
    scene.add(key);
    const rim = new THREE.PointLight(0x30deff, 57);
    rim.position.set(3.5, 2.75, -1.9);
    scene.add(rim);

    if (renderProfile.environment) {
      const environment = new RoomEnvironment();
      // Long softboxes give the domes a distinct arcade reflection at phone scale.
      for (const [x, y, z, color] of [
        [-4, 3, 2, 0xffa236],
        [4, 1, -1, 0x14eaff],
        [0, 5, -3, 0xfff4d9],
      ]) {
        const light = new THREE.Mesh(
          new THREE.PlaneGeometry(5, 0.66),
          new THREE.MeshBasicMaterial({color, side: THREE.DoubleSide}),
        );
        light.material.color.multiplyScalar(8);
        light.position.set(x, y, z);
        light.lookAt(0, 0, 0);
        environment.add(light);
      }
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(environment, 0.04).texture;
      environment.dispose();
      pmrem.dispose();
    }

    const wash = new THREE.PointLight(0xff6a37, 16, 5);
    wash.position.set(-2.6, 1.9, 3.2);
    scene.add(wash);
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 20),
      new THREE.MeshStandardMaterial({
        metalness: renderProfile.high ? 0.96 : 0.55,
        roughness: 0.12,
        envMapIntensity: 1.15,
      }),
    );
    scene.add(ball);
    ball.castShadow = true;
    const pinMeshes = [];
    let widthScale = 1;
    function preparePinMesh(mesh) {
      // The GLB batches parts by material, so store a pivot for each pin vertex.
      const partBounds = {
        'Satin stainless steel': [0.102, 0.207, 0.046, 0.253],
        'Satin brass': [0.053, 0.207, 0.039, 0.206],
        'Turned brass pin': [0.076, 0, 0.059, 0.201],
        'Bumper rubber': [0, 0.195, 0.073, 0.175],
        'Polished bumper cap': [0, 0.175, 0.168, 0.322],
      }[mesh.material.name];
      if (!partBounds || mesh.name === 'PlungerHead' || mesh.name === 'LauncherSpring') return;

      const {position: positions, normal: normals} = mesh.geometry.attributes;
      const vertices = [];
      const point = new THREE.Vector3();
      const normal = new THREE.Vector3();
      const world = mesh.matrixWorld.elements;
      const [pegRadius, bumperRadius, minY, maxY] = partBounds;
      for (let i = 0; i < positions.count; i++) {
        const originalX = positions.getX(i);
        point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        if (point.y < minY || point.y > maxY) continue;
        const pin = pins.find(([px, pz, pr]) => {
          const partRadius = pr > 0.1 ? bumperRadius : pegRadius;
          return partRadius && Math.hypot(point.x - px, point.z - pz) < partRadius + 0.001;
        });
        if (!pin) continue;
        const pivotX = (pin[0] - world[12]) / world[0];
        if (pin[2] > 0.1) {
          // Scale the seat, ring, cup and dome once, before the resize correction.
          const pivotZ = (pin[1] - world[14]) / world[10];
          positions.setX(i, pivotX + (originalX - pivotX) * bumperScale);
          positions.setZ(i, pivotZ + (positions.getZ(i) - pivotZ) * bumperScale);
          normal.fromBufferAttribute(normals, i);
          normal.y *= bumperScale;
          normal.normalize();
          normals.setXYZ(i, normal.x, normal.y, normal.z);
        }
        vertices.push([i, positions.getX(i), pivotX]);
      }
      if (vertices.length) pinMeshes.push({positions, vertices});
    }

    const darkLens = new THREE.MeshBasicMaterial({color: 0x090b14});
    const brass = new THREE.MeshStandardMaterial({
      color: 0xffb547,
      metalness: renderProfile.high ? 0.89 : 0.54,
      roughness: 0.22,
      emissive: 0x381302,
    });
    const finishes = new Map();
    model.scene.traverse((object) => {
      if (!object.isMesh) return;
      if (object.material.name === 'Red pocket lens') object.material = darkLens;
      if (object.material.name === 'Turned brass pin') {
        object.material.color.setHex(0xbb651d);
        object.material.roughness = 0.25;
        object.material.metalness = 0.72;
      }
      if (object.material.name === 'Amber powder-coated casting') {
        object.material.color.setHex(0xbb5b20);
        object.material.metalness = 0.56;
        object.material.roughness = 0.26;
      }
      if (object.material.name === 'Polished bumper cap') {
        object.material.roughness = 0.13;
        object.material.color.setHex(0x98d7ff);
      }
      if (object.material.name === 'Satin stainless steel') {
        object.material.metalness = 0.76;
        object.material.color.setHex(0x7496b3);
      }
      if (object.material.name === 'Warm ivory enamel') object.material.color.setHex(0x071323);
      const material = object.material;
      if (['Amber powder-coated casting', 'Warm ivory enamel', 'Satin brass'].includes(material.name)) {
        finishes.set(material, material.color.clone());
      }
      object.castShadow = true;
      object.receiveShadow = true;
    });
    const plunger = model.scene.getObjectByName('PlungerHead');
    const plungerRest = plunger?.position.z;
    const spring = model.scene.getObjectByName('LauncherSpring');
    if (spring) {
      // Keep the model's anchor and compression, but open up the tightly packed wire.
      const helix = [];
      for (let i = 0; i <= 100; i++) {
        const a = (i / 100) * Math.PI * 10;
        helix.push(new THREE.Vector3(0.167 * Math.cos(a), 0.135 * Math.sin(a), (-0.43 * i) / 100));
      }
      spring.geometry.dispose();
      spring.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 100, 0.029, 8, false);
      spring.material = brass;
    }

    scene.add(model.scene);
    cabinetBounds.setFromObject(model.scene, true);
    model.scene.traverse((object) => {
      if (object.isMesh) preparePinMesh(object);
    });
    const pegCenters = pins.filter(([, , r]) => r < 0.1);
    const capGeometry = new THREE.SphereGeometry(0.08, renderProfile.high ? 32 : 16, 10);
    const caps = new THREE.InstancedMesh(capGeometry, brass, pegCenters.length);
    const pivot = new THREE.Object3D();
    caps.castShadow = true;
    scene.add(caps);

    const texture = new THREE.CanvasTexture(print);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 8.41),
      new THREE.MeshBasicMaterial({map: texture, toneMapped: false}),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.set(-0.38, 0.054, -0.423);
    scene.add(table);

    let width, height;
    function resize(near) {
      width = host.clientWidth;
      height = host.clientHeight;
      if (!width || !height || cabinetBounds.isEmpty()) return;

      const tilt = THREE.MathUtils.degToRad(near ? 30 : 23);
      const distance = near ? 19 : 22;
      camera.position.set(0, Math.cos(tilt) * distance, Math.sin(tilt) * distance);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      camera.aspect = width / height;
      camera.zoom = 1;
      camera.clearViewOffset();

      // Fit the projected cabinet corners, including the deeper front edge.
      const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const bounds = cabinetBounds.clone().applyMatrix4(projection);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      // The close view can crop the outer casting, but keeps both rails in frame.
      const widthFill = near ? 1.03 : 0.99;
      const maxZoomX = (2 * widthFill) / size.x;
      camera.zoom = Math.min(maxZoomX, (2 * 0.98) / size.y);

      // Widen the projection up to the rail limit, keeping the ball round.
      const targetScaleX = parseFloat(getComputedStyle(host).getPropertyValue('--cabinet-width-scale')) || 1;
      widthScale = Math.min(targetScaleX, maxZoomX / camera.zoom);
      const viewWidth = width / widthScale;
      camera.setViewOffset(
        width,
        height,
        (width - viewWidth) / 2,
        (-center.y * camera.zoom * height) / 2,
        viewWidth,
        height,
      );
      ball.scale.x = 1 / widthScale;
      pegCenters.forEach(([px, pz], i) => {
        pivot.position.set(px, 0.186, pz);
        pivot.scale.set(1 / widthScale, 0.76, 1);
        pivot.updateMatrix();
        caps.setMatrixAt(i, pivot.matrix);
      });
      caps.instanceMatrix.needsUpdate = true;
      for (const {positions, vertices} of pinMeshes) {
        for (const [i, x, pivot] of vertices) positions.setX(i, pivot + (x - pivot) / widthScale);
        positions.needsUpdate = true;
      }
      renderer.setSize(width, height, false);
    }

    const point = new THREE.Vector3();
    function project(x, z, y) {
      point.set(x, y, z).project(camera);
      return [((point.x + 1) * width) / 2, ((1 - point.y) * height) / 2];
    }
    let lastPlayFrame = null;
    let sampleMs = 0;
    let sampleFrames = 0;
    let fastWindows = 0;
    function adjustResolution(now, playing) {
      const maximum = renderProfile.pixelRatio;
      if (maximum <= 1.5) return;
      // Idle draws are throttled. Accumulate only active frames, even across short shots.
      const previous = lastPlayFrame;
      lastPlayFrame = playing && !document.hidden ? now : null;
      if (previous === null || lastPlayFrame === null || now - previous > 500) return;
      sampleMs += now - previous;
      sampleFrames++;
      if (sampleMs < 1500) return;

      const fps = (sampleFrames * 1000) / sampleMs;
      sampleFrames = 0;
      sampleMs = 0;
      const ratio = renderer.getPixelRatio();
      fastWindows = fps >= 56 && ratio < maximum ? fastWindows + 1 : 0;
      if (fps < 45 && ratio > 1.5) {
        renderer.setPixelRatio(Math.max(1.5, ratio - 0.5));
      } else if (fastWindows >= 3) {
        renderer.setPixelRatio(Math.min(maximum, ratio + 0.5));
        fastWindows = 0;
      }
    }
    function setTheme(theme) {
      texture.needsUpdate = true;
      wash.color.set(theme?.light ?? 0xff6a37);
      for (const [material, original] of finishes) {
        if (theme) material.color.set(material.name === 'Warm ivory enamel' ? theme.base : theme.metal);
        else material.color.copy(original);
      }
    }
    function draw(x, z, travel, material, now, playing) {
      if (lost || renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
      adjustResolution(now, playing);
      ball.material.color.setHex(material.color);
      ball.material.emissive.setHex(material.emissive);
      ball.position.set(x, ballY, z + travel);
      if (plunger) plunger.position.z = plungerRest + travel;
      if (spring) spring.scale.z = 1 - travel / 0.43;
      renderer.render(scene, camera);
      if (lost || renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
      if (!checked && width && height) {
        // A failed shader can leave a transparent canvas even when render() returns.
        const gl = renderer.getContext();
        const pixel = new Uint8Array(4);
        gl.readPixels(
          gl.drawingBufferWidth >> 1,
          gl.drawingBufferHeight >> 1,
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixel,
        );
        if (!pixel[3]) throw new Error('Empty WebGL frame');
        checked = true;
      }
    }
    return {
      canvas,
      setTheme,
      project,
      draw,
      resize,
      profile: renderProfile.high ? 'high' : 'lite',
      get widthScale() {
        return widthScale;
      },
      dispose: () => renderer.dispose(),
    };
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}
