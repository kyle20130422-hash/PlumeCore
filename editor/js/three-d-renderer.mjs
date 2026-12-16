import * as THREE from '../vendor/three.module.js';

class PlumeCore3DViewport {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111923);
    this.camera = new THREE.PerspectiveCamera(70, 520 / 340, 0.05, 1500);
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'default',
      depth: true,
      stencil: false
    });
    const compactDevice = (window.innerWidth || 1024) < 760 ||
      (Number(window.navigator?.deviceMemory) > 0 && Number(window.navigator.deviceMemory) <= 4) ||
      (Number(window.navigator?.hardwareConcurrency) > 0 && Number(window.navigator.hardwareConcurrency) <= 4);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compactDevice ? 1.25 : 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.hemisphere = new THREE.HemisphereLight(0xc9e6ff, 0x27313d, 0.85);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight(0xffedcf, 2.2);
    this.sun.position.set(8, 13, 7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -24;
    this.sun.shadow.camera.right = 24;
    this.sun.shadow.camera.top = 24;
    this.sun.shadow.camera.bottom = -24;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 80;
    this.sun.shadow.bias = -0.00015;
    this.scene.add(this.sun);
    this.fill = new THREE.DirectionalLight(0x8abaff, 0.55);
    this.fill.position.set(-8, 5, -7);
    this.scene.add(this.fill);
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(300, 300),
      new THREE.MeshStandardMaterial({ color: 0x17212b, roughness: 0.96, metalness: 0.02 })
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.035;
    this.floor.receiveShadow = true;
    this.floor.userData.plumeGround = true;
    this.scene.add(this.floor);
    this.grid = new THREE.GridHelper(100, 100, 0x6a8398, 0x354958);
    this.grid.position.y = 0.005;
    this.scene.add(this.grid);
    this.axes = new THREE.AxesHelper(2.5);
    this.axes.position.set(0, 0.015, 0);
    this.scene.add(this.axes);
    this.meshes = new Map();
    this.geometryCache = new Map();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.frustum = new THREE.Frustum();
    this.projectionViewMatrix = new THREE.Matrix4();
    this.scratchSphere = new THREE.Sphere();
    this.selectionHelper = null;
    this.selectedId = null;
    this.lastWidth = 0;
    this.lastHeight = 0;
    this.createEnvironment();
    this.resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => this.resize())
      : null;
    if (this.resizeObserver && canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  createEnvironment() {
    const source = document.createElement('canvas');
    source.width = 512;
    source.height = 256;
    const ctx = source.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#8aa2bb');
    gradient.addColorStop(0.42, '#4a5a6e');
    gradient.addColorStop(1, '#17212b');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#d9e8f5';
    ctx.fillRect(38, 18, 42, 150);
    ctx.fillRect(180, 0, 62, 95);
    ctx.fillRect(366, 22, 34, 145);
    ctx.fillStyle = '#667e96';
    ctx.fillRect(95, 35, 34, 120);
    ctx.fillRect(280, 40, 46, 130);
    const envTexture = new THREE.CanvasTexture(source);
    envTexture.mapping = THREE.EquirectangularReflectionMapping;
    envTexture.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromEquirectangular(envTexture);
    pmrem.dispose();
    this.scene.environment = this.envTarget.texture;
    envTexture.dispose();
  }

  createGeometry(type) {
    const key = ['cube', 'sphere', 'plane'].includes(type) ? type : 'cube';
    if (this.geometryCache.has(key)) return this.geometryCache.get(key);
    let geometry;
    if (key === 'sphere') geometry = new THREE.SphereGeometry(0.5, 40, 28);
    else if (key === 'plane') geometry = new THREE.PlaneGeometry(1, 1, 1, 1);
    else geometry = new THREE.BoxGeometry(1, 1, 1);
    this.geometryCache.set(key, geometry);
    return geometry;
  }

  createObjectGeometry(object) {
    if (object.type === 'mesh' && object.meshData?.positions?.length >= 9) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(object.meshData.positions, 3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return { geometry, owned: true, key: String(object.meshData.id || object.meshData.positions.length) };
    }
    return { geometry: this.createGeometry(object.type), owned: false, key: object.type };
  }

  createMaterial(object) {
    const m = object.material || {};
    const model = m.model || 'standard';
    const color = new THREE.Color(object.color || '#4b9ed1');
    const roughness = model === 'mirror' ? 0.045 : model === 'matte' ? 0.92 : model === 'frosted' ? 0.78 : Number(m.roughness ?? 0.55);
    const metalness = model === 'mirror' ? 0.98 : model === 'metal' ? Math.max(0.82, Number(m.metalness ?? 0.8)) : Number(m.metalness ?? 0);
    const common = {
      color,
      roughness: THREE.MathUtils.clamp(roughness, 0.02, 1),
      metalness: THREE.MathUtils.clamp(metalness, 0, 1),
      opacity: Number(m.opacity ?? 1),
      transparent: model === 'glass' || model === 'frosted' || Number(m.opacity ?? 1) < 0.999,
      side: object.type === 'plane' || object.type === 'mesh' ? THREE.DoubleSide : THREE.FrontSide
    };
    if (model === 'glass' || model === 'frosted') {
      return new THREE.MeshPhysicalMaterial({
        ...common,
        transmission: model === 'glass' ? 0.96 : 0.68,
        thickness: model === 'glass' ? 0.85 : 0.35,
        ior: 1.46,
        roughness: model === 'glass' ? 0.08 : 0.78,
        metalness: 0,
        depthWrite: false
      });
    }
    const emissive = model === 'emissive' ? color.clone() : new THREE.Color(0x000000);
    return new THREE.MeshPhysicalMaterial({
      ...common,
      emissive,
      emissiveIntensity: model === 'emissive' ? Math.max(0.1, Number(m.emissive ?? 1)) : 0,
      clearcoat: model === 'mirror' ? 0.95 : model === 'metal' ? 0.45 : 0,
      clearcoatRoughness: model === 'mirror' ? 0.03 : 0.2
    });
  }

  materialKey(object) {
    return JSON.stringify([object.color, object.type, object.material || {}]);
  }

  removeObject(id) {
    const entry = this.meshes.get(id);
    if (!entry) return;
    this.scene.remove(entry.mesh);
    if(entry.light){this.scene.remove(entry.light);entry.light.dispose?.();entry.light=null;}
    if(entry.colliderHelper){this.scene.remove(entry.colliderHelper);entry.colliderHelper.geometry.dispose();entry.colliderHelper.material.dispose();entry.colliderHelper=null;}
    // Primitive geometry is shared; imported OBJ geometry belongs to its mesh.
    if (entry.ownsGeometry) entry.mesh.geometry.dispose();
    entry.mesh.material.dispose();
    this.meshes.delete(id);
  }

  syncObjects(objects, selectedId, cameraMode, targetId) {
    const active = new Set(objects.map(object => String(object.id)));
    for (const id of this.meshes.keys()) if (!active.has(id)) this.removeObject(id);
    for (const object of objects) {
      const id = String(object.id);
      let entry = this.meshes.get(id);
      const geometryKey = object.type === 'mesh'
        ? String(object.meshData?.id || object.meshData?.positions?.length || 'missing')
        : object.type;
      if (!entry || entry.type !== object.type || entry.geometryKey !== geometryKey) {
        if (entry) this.removeObject(id);
        const geometryInfo = this.createObjectGeometry(object);
        const mesh = new THREE.Mesh(geometryInfo.geometry, this.createMaterial(object));
        mesh.name = object.name || id;
        mesh.userData.plumeId = id;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        entry = { mesh, type: object.type, geometryKey, ownsGeometry: geometryInfo.owned, materialKey: this.materialKey(object), light:null, colliderHelper:null };
        this.meshes.set(id, entry);
      } else {
        const key = this.materialKey(object);
        if (key !== entry.materialKey) {
          entry.mesh.material.dispose();
          entry.mesh.material = this.createMaterial(object);
          entry.materialKey = key;
        }
      }
      const mesh = entry.mesh;
      mesh.name = object.name || id;
      mesh.position.set(object.position?.x || 0, object.position?.y || 0, object.position?.z || 0);
      const r = object.rotation || {};
      const planeOffset = object.type === 'plane' ? -Math.PI / 2 : 0;
      mesh.rotation.set(
        planeOffset + THREE.MathUtils.degToRad(Number(r.x) || 0),
        THREE.MathUtils.degToRad(Number(r.y) || 0),
        THREE.MathUtils.degToRad(Number(r.z) || 0)
      );
      mesh.scale.set(
        Math.max(0.01, Number(object.scale?.x) || 1),
        Math.max(0.01, Number(object.scale?.y) || 1),
        Math.max(0.01, Number(object.scale?.z) || 1)
      );
      mesh.updateMatrixWorld(true);
      const componentData=object.componentData||{};
      const hasMeshRenderer=(object.components||[]).includes('Mesh Renderer');
      const meshRenderer=componentData.meshRenderer||{};
      mesh.castShadow=hasMeshRenderer?meshRenderer.castShadow!==false:true;
      mesh.receiveShadow=hasMeshRenderer?meshRenderer.receiveShadow!==false:true;
      mesh.userData.plumeVisible = object.visible !== false && !(cameraMode === 'firstPerson' && id === String(targetId)) && (!hasMeshRenderer||meshRenderer.enabled!==false);
      mesh.visible = mesh.userData.plumeVisible;
      const lightData=componentData.pointLight;
      if((object.components||[]).includes('3D 光源')&&lightData?.enabled!==false){
        if(!entry.light){entry.light=new THREE.PointLight(0xffffff,2.5,14,2);this.scene.add(entry.light);}
        entry.light.color.set(lightData?.color||'#fff1c2');
        entry.light.intensity=THREE.MathUtils.clamp(Number(lightData?.intensity??2.5),0,20);
        entry.light.distance=THREE.MathUtils.clamp(Number(lightData?.distance??14),0,500);
        entry.light.position.copy(mesh.position);
        entry.light.visible=object.visible!==false;
      }else if(entry.light){this.scene.remove(entry.light);entry.light.dispose?.();entry.light=null;}
      const colliderData=componentData.boxCollider;
      if((object.components||[]).includes('3D 碰撞盒')&&colliderData?.enabled!==false){
        if(!entry.colliderHelper){entry.colliderHelper=new THREE.BoxHelper(mesh,colliderData?.isTrigger?0xe2b76b:0x66c6ef);this.scene.add(entry.colliderHelper);}
        entry.colliderHelper.material.color.set(colliderData?.isTrigger?0xe2b76b:0x66c6ef);
        entry.colliderHelper.visible=object.visible!==false;
        entry.colliderHelper.update();
      }else if(entry.colliderHelper){this.scene.remove(entry.colliderHelper);entry.colliderHelper.geometry.dispose();entry.colliderHelper.material.dispose();entry.colliderHelper=null;}
    }
    const showSelection = Boolean(selectedId) && !(cameraMode === 'firstPerson' && String(selectedId) === String(targetId));
    if (this.selectedId !== selectedId || Boolean(this.selectionHelper) !== showSelection) {
      if (this.selectionHelper) {
        this.scene.remove(this.selectionHelper);
        this.selectionHelper.geometry.dispose();
        this.selectionHelper.material.dispose();
        this.selectionHelper = null;
      }
      const selected = this.meshes.get(selectedId);
      if (selected && showSelection) {
        this.selectionHelper = new THREE.BoxHelper(selected.mesh, 0xf5d66e);
        this.scene.add(this.selectionHelper);
      }
      this.selectedId = selectedId;
    }
    if (this.selectionHelper) this.selectionHelper.update();
  }

  updateCamera(data) {
    const p = data.position || { x: 7, y: 7, z: 8 };
    const look = data.look || { x: 0, y: 0, z: 0 };
    this.camera.position.set(p.x, p.y, p.z);
    this.camera.fov = Number(data.fov) || 60;
    this.camera.lookAt(look.x, look.y, look.z);
    this.camera.updateProjectionMatrix();
  }

  updateLighting(data) {
    this.hemisphere.intensity = THREE.MathUtils.clamp(Number(data.ambient ?? 0.85), 0, 4);
    this.sun.intensity = THREE.MathUtils.clamp(Number(data.intensity ?? 2.2), 0, 4);
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 520);
    const height = Math.max(1, this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 340);
    if (width === this.lastWidth && height === this.lastHeight) return;
    this.lastWidth = width;
    this.lastHeight = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.resize();
    this.camera.updateMatrixWorld();
    this.projectionViewMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projectionViewMatrix);
    for (const entry of this.meshes.values()) {
      const mesh = entry.mesh;
      if (!mesh.userData.plumeVisible) { mesh.visible = false; continue; }
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      mesh.updateMatrixWorld();
      this.scratchSphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
      mesh.visible = this.frustum.intersectsSphere(this.scratchSphere);
    }
    this.renderer.render(this.scene, this.camera);
  }

  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(
      [...this.meshes.values()].map(entry => entry.mesh).filter(mesh => mesh.visible),
      false
    );
    return hits[0]?.object?.userData?.plumeId || null;
  }

  dispose() {
    this.resizeObserver?.disconnect();
    for (const id of [...this.meshes.keys()]) this.removeObject(id);
    for (const geometry of this.geometryCache.values()) geometry.dispose();
    this.geometryCache.clear();
    this.renderer.dispose();
    this.envTarget?.dispose();
  }
}

try {
  const canvas = document.getElementById('threeDCanvas');
  if (!canvas) throw new Error('找不到 3D 場景畫布。');
  const viewport = new PlumeCore3DViewport(canvas);
  if (!window.PlumeCore3D) throw new Error('PlumeCore3D 管理模組尚未載入。');
  window.PlumeCore3D.attachRenderer(viewport);
  window.PlumeCore3DRendererReady = true;
  window.dispatchEvent(new CustomEvent('plumecore3d:ready', { detail: { version: '0.4.2', renderer: 'WebGLRenderer' } }));
} catch (error) {
  window.PlumeCore3DRendererReady = false;
  window.PlumeCore3D?.rendererFailed?.(error);
  console.error('PlumeCore3D WebGL renderer startup failed:', error);
}
