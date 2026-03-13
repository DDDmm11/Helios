/**
 * 点云小球标定应用
 * - PLY 点云加载与 3D 渲染 (Three.js)
 * - 360° 旋转 / 平移 / 缩放 (OrbitControls)
 * - 点选获取空间坐标 (Raycasting)
 * - 标定模式：按顺序选 4 个点
 * - 导出 JSON (ball_roi_ring.json 格式)
 */
(function () {
  'use strict';

  // ─── State ────────────────────────────────────────────────────────
  const state = {
    fileName: '',
    filePath: '',
    calibrationMode: false,
    calibrationPoints: [null, null, null, null],
    currentCalibIndex: 0,
    pointCloud: null,
    geometry: null,
    lastClickedCoord: null,
    markers: [],
    markerLabels: [],
  };

  // ─── DOM Elements ─────────────────────────────────────────────────
  const dom = {
    viewport: document.getElementById('viewport'),
    canvas: document.getElementById('canvas3d'),
    overlay: document.getElementById('viewportOverlay'),
    dropHint: document.getElementById('dropHint'),
    btnOpen: document.getElementById('btnOpen'),
    fileInput: document.getElementById('fileInput'),
    btnCalibrate: document.getElementById('btnCalibrate'),
    btnReset: document.getElementById('btnReset'),
    btnExport: document.getElementById('btnExport'),
    fileName: document.getElementById('fileName'),
    calibIndicator: document.getElementById('calibIndicator'),
    calibStatus: document.getElementById('calibStatus'),
    coordDisplay: document.getElementById('coordDisplay'),
    calibPoints: document.getElementById('calibPoints'),
    pointSize: document.getElementById('pointSize'),
    pointSizeVal: document.getElementById('pointSizeVal'),
    colorMode: document.getElementById('colorMode'),
    uniformColorRow: document.getElementById('uniformColorRow'),
    uniformColor: document.getElementById('uniformColor'),
    bgColor: document.getElementById('bgColor'),
    statVertices: document.getElementById('statVertices'),
    statBBox: document.getElementById('statBBox'),
    statusMsg: document.getElementById('statusMsg'),
    statusCoords: document.getElementById('statusCoords'),
  };

  // ─── Three.js Setup ───────────────────────────────────────────────
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10000);
  camera.position.set(0, 0, 5);

  const renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x1a1d23, 1);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.8;
  controls.zoomSpeed = 1.2;
  controls.panSpeed = 0.6;

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
  scene.add(ambientLight);

  const raycaster = new THREE.Raycaster();
  raycaster.params.Points.threshold = 0.05;
  const mouse = new THREE.Vector2();

  let originalColors = null;

  // ─── Resize Handling ──────────────────────────────────────────────
  function resize() {
    const rect = dom.viewport.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  requestAnimationFrame(resize);

  // ─── Animation Loop ───────────────────────────────────────────────
  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
    updateMarkerLabelPositions();
  }
  animate();

  // ─── PLY Loading ──────────────────────────────────────────────────
  const loader = new THREE.PLYLoader();

  function loadPLYFile(file) {
    setStatus('正在加载 ' + file.name + '…');
    state.fileName = file.name;
    state.filePath = file.name;
    dom.fileName.textContent = file.name;

    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const geometry = loader.parse(e.target.result);
        onGeometryLoaded(geometry);
        dom.overlay.classList.add('hidden');
        setStatus('加载完成：' + file.name);
      } catch (err) {
        setStatus('加载失败：' + err.message);
        console.error(err);
      }
    };
    reader.onerror = function () {
      setStatus('文件读取失败');
    };
    reader.readAsArrayBuffer(file);
  }

  function onGeometryLoaded(geometry) {
    clearScene();
    geometry.computeBoundingBox();
    geometry.computeVertexNormals();

    state.geometry = geometry;

    const hasColor = geometry.hasAttribute('color');
    if (hasColor) {
      originalColors = geometry.getAttribute('color').array.slice();
    } else {
      originalColors = null;
    }

    const material = new THREE.PointsMaterial({
      size: parseFloat(dom.pointSize.value),
      sizeAttenuation: true,
      vertexColors: hasColor,
    });

    if (!hasColor) {
      material.color.set(dom.uniformColor.value);
      material.vertexColors = false;
    }

    const points = new THREE.Points(geometry, material);
    scene.add(points);
    state.pointCloud = points;

    fitCameraToObject(geometry.boundingBox);
    updateStats(geometry);
    applyColorMode();
    resetCalibration();

    const threshold = estimatePointThreshold(geometry);
    raycaster.params.Points.threshold = threshold;
  }

  function estimatePointThreshold(geometry) {
    const positions = geometry.getAttribute('position');
    const count = positions.count;
    if (count < 2) return 0.05;
    const bbox = geometry.boundingBox;
    const size = new THREE.Vector3();
    bbox.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    return maxDim / Math.pow(count, 1 / 3) * 0.8;
  }

  function fitCameraToObject(bbox) {
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bbox.getCenter(center);
    bbox.getSize(size);

    const maxDim = Math.max(size.x, size.y, size.z);
    const fov = camera.fov * (Math.PI / 180);
    let distance = maxDim / (2 * Math.tan(fov / 2));
    distance *= 1.5;

    camera.position.copy(center);
    camera.position.z += distance;
    camera.lookAt(center);

    controls.target.copy(center);
    controls.update();

    camera.near = maxDim * 0.001;
    camera.far = maxDim * 100;
    camera.updateProjectionMatrix();
  }

  function clearScene() {
    if (state.pointCloud) {
      scene.remove(state.pointCloud);
      if (state.pointCloud.geometry) state.pointCloud.geometry.dispose();
      if (state.pointCloud.material) state.pointCloud.material.dispose();
      state.pointCloud = null;
    }
    state.geometry = null;
    originalColors = null;
    clearMarkers();
  }

  // ─── Stats ────────────────────────────────────────────────────────
  function updateStats(geometry) {
    const count = geometry.getAttribute('position').count;
    dom.statVertices.textContent = count.toLocaleString();

    const bbox = geometry.boundingBox;
    const size = new THREE.Vector3();
    bbox.getSize(size);
    dom.statBBox.textContent =
      size.x.toFixed(2) + ' × ' + size.y.toFixed(2) + ' × ' + size.z.toFixed(2);
  }

  // ─── Color Mode ───────────────────────────────────────────────────
  function applyColorMode() {
    if (!state.pointCloud || !state.geometry) return;
    const mode = dom.colorMode.value;
    const geometry = state.geometry;
    const material = state.pointCloud.material;

    if (mode === 'original') {
      if (originalColors) {
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(originalColors, 3));
        material.vertexColors = true;
        material.color.set(0xffffff);
      } else {
        material.vertexColors = false;
        material.color.set(dom.uniformColor.value);
      }
    } else if (mode === 'height') {
      applyHeightColors(geometry);
      material.vertexColors = true;
      material.color.set(0xffffff);
    } else if (mode === 'uniform') {
      material.vertexColors = false;
      material.color.set(dom.uniformColor.value);
    }
    material.needsUpdate = true;
  }

  function applyHeightColors(geometry) {
    const positions = geometry.getAttribute('position');
    const count = positions.count;
    const colors = new Float32Array(count * 3);
    const bbox = geometry.boundingBox;
    const minY = bbox.min.y;
    const rangeY = bbox.max.y - bbox.min.y || 1;

    for (let i = 0; i < count; i++) {
      const t = (positions.getY(i) - minY) / rangeY;
      const c = heightToColor(t);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }

  function heightToColor(t) {
    const stops = [
      { t: 0.0, r: 0.0, g: 0.0, b: 0.5 },
      { t: 0.25, r: 0.0, g: 0.5, b: 1.0 },
      { t: 0.5, r: 0.0, g: 1.0, b: 0.0 },
      { t: 0.75, r: 1.0, g: 1.0, b: 0.0 },
      { t: 1.0, r: 1.0, g: 0.0, b: 0.0 },
    ];
    let i = 0;
    for (; i < stops.length - 1; i++) {
      if (t <= stops[i + 1].t) break;
    }
    const s0 = stops[i];
    const s1 = stops[Math.min(i + 1, stops.length - 1)];
    const f = (t - s0.t) / (s1.t - s0.t || 1);
    return {
      r: s0.r + (s1.r - s0.r) * f,
      g: s0.g + (s1.g - s0.g) * f,
      b: s0.b + (s1.b - s0.b) * f,
    };
  }

  // ─── Background ───────────────────────────────────────────────────
  function applyBackground() {
    const mode = dom.bgColor.value;
    if (mode === 'dark') {
      renderer.setClearColor(0x1a1d23, 1);
    } else if (mode === 'light') {
      renderer.setClearColor(0xe8eaed, 1);
    } else if (mode === 'gradient') {
      renderer.setClearColor(0x2c3e50, 1);
    }
  }

  // ─── Point Picking ────────────────────────────────────────────────
  function onCanvasClick(event) {
    if (!state.pointCloud) return;

    if (controls._isDragging) return;

    const rect = dom.viewport.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObject(state.pointCloud);

    if (intersects.length > 0) {
      const point = intersects[0].point;
      state.lastClickedCoord = { x: point.x, y: point.y, z: point.z };
      updateCoordDisplay(point);
      dom.statusCoords.textContent =
        'X: ' + point.x.toFixed(4) + '  Y: ' + point.y.toFixed(4) + '  Z: ' + point.z.toFixed(4);

      if (state.calibrationMode && state.currentCalibIndex < 4) {
        addCalibrationPoint(point);
      }
    }
  }

  let mouseDownPos = { x: 0, y: 0 };
  dom.canvas.addEventListener('mousedown', function (e) {
    mouseDownPos = { x: e.clientX, y: e.clientY };
  });
  dom.canvas.addEventListener('mouseup', function (e) {
    const dx = e.clientX - mouseDownPos.x;
    const dy = e.clientY - mouseDownPos.y;
    if (Math.sqrt(dx * dx + dy * dy) < 5) {
      onCanvasClick(e);
    }
  });

  function updateCoordDisplay(point) {
    dom.coordDisplay.innerHTML =
      '<div class="coord-row"><span class="coord-label">X</span><span class="coord-value x">' +
      point.x.toFixed(6) + '</span></div>' +
      '<div class="coord-row"><span class="coord-label">Y</span><span class="coord-value y">' +
      point.y.toFixed(6) + '</span></div>' +
      '<div class="coord-row"><span class="coord-label">Z</span><span class="coord-value z">' +
      point.z.toFixed(6) + '</span></div>';
  }

  // ─── Calibration Mode ─────────────────────────────────────────────
  function toggleCalibrationMode() {
    state.calibrationMode = !state.calibrationMode;
    dom.btnCalibrate.classList.toggle('active', state.calibrationMode);

    if (state.calibrationMode) {
      dom.calibIndicator.classList.remove('hidden');
      dom.calibIndicator.classList.remove('done');
      updateCalibStatus();
      setStatus('标定模式已开启，请按顺序点击 4 个点');
      dom.canvas.style.cursor = 'crosshair';
    } else {
      dom.calibIndicator.classList.add('hidden');
      setStatus('标定模式已关闭');
      dom.canvas.style.cursor = '';
    }
    updateCalibPointsUI();
  }

  function addCalibrationPoint(point) {
    const idx = state.currentCalibIndex;
    state.calibrationPoints[idx] = { x: point.x, y: point.y, z: point.z };
    state.currentCalibIndex++;

    addMarkerToScene(point, idx);
    updateCalibPointsUI();
    updateCalibStatus();
    dom.btnReset.disabled = false;

    if (state.currentCalibIndex >= 4) {
      dom.calibIndicator.classList.add('done');
      dom.calibStatus.textContent = '4 个点已选完，可导出 JSON';
      dom.btnExport.disabled = false;
      setStatus('4 个标定点已选完，可导出 JSON 或重置重选');
    }
  }

  function updateCalibStatus() {
    if (state.currentCalibIndex < 4) {
      const next = state.currentCalibIndex + 1;
      dom.calibStatus.textContent =
        '标定模式：请点击第 ' + next + ' 个点（' + state.currentCalibIndex + '/4）';
    }
  }

  function updateCalibPointsUI() {
    for (let i = 0; i < 4; i++) {
      const el = document.querySelector('.calib-point[data-index="' + i + '"]');
      const coordEl = document.getElementById('calibPt' + i);
      const pt = state.calibrationPoints[i];

      el.classList.remove('active', 'filled');
      if (pt) {
        el.classList.add('filled');
        coordEl.textContent =
          pt.x.toFixed(3) + ', ' + pt.y.toFixed(3) + ', ' + pt.z.toFixed(3);
      } else if (state.calibrationMode && i === state.currentCalibIndex) {
        el.classList.add('active');
        coordEl.textContent = '等待选择…';
      } else {
        coordEl.textContent = '未选择';
      }
    }
  }

  function resetCalibration() {
    state.calibrationPoints = [null, null, null, null];
    state.currentCalibIndex = 0;
    dom.btnExport.disabled = true;
    dom.btnReset.disabled = true;
    clearMarkers();
    updateCalibPointsUI();
    if (state.calibrationMode) {
      dom.calibIndicator.classList.remove('done');
      updateCalibStatus();
    }
    setStatus('已重置标定点');
  }

  // ─── 3D Markers ───────────────────────────────────────────────────
  const markerColors = [0xe8544e, 0x4caf50, 0x4a90d9, 0xff9800];

  function addMarkerToScene(point, index) {
    const sphereGeo = new THREE.SphereGeometry(getMarkerSize(), 16, 16);
    const sphereMat = new THREE.MeshBasicMaterial({ color: markerColors[index] });
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    sphere.position.copy(point);
    scene.add(sphere);
    state.markers.push(sphere);

    const label = document.createElement('div');
    label.className = 'point-marker-label';
    label.textContent = String(index);
    label.style.background = '#' + markerColors[index].toString(16).padStart(6, '0');
    dom.viewport.appendChild(label);
    state.markerLabels.push(label);
  }

  function getMarkerSize() {
    if (!state.geometry || !state.geometry.boundingBox) return 0.05;
    const size = new THREE.Vector3();
    state.geometry.boundingBox.getSize(size);
    return Math.max(size.x, size.y, size.z) * 0.008;
  }

  function clearMarkers() {
    state.markers.forEach(function (m) {
      scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    });
    state.markers = [];
    state.markerLabels.forEach(function (l) {
      if (l.parentElement) l.parentElement.removeChild(l);
    });
    state.markerLabels = [];
  }

  function updateMarkerLabelPositions() {
    const rect = dom.viewport.getBoundingClientRect();
    for (let i = 0; i < state.markers.length; i++) {
      const marker = state.markers[i];
      const label = state.markerLabels[i];
      if (!marker || !label) continue;

      const pos = marker.position.clone();
      pos.project(camera);

      const x = (pos.x * 0.5 + 0.5) * rect.width;
      const y = (-pos.y * 0.5 + 0.5) * rect.height;

      if (pos.z > 1) {
        label.style.display = 'none';
      } else {
        label.style.display = '';
        label.style.left = x + 'px';
        label.style.top = y + 'px';
      }
    }
  }

  // ─── JSON Export ──────────────────────────────────────────────────
  function exportJSON() {
    const allFilled = state.calibrationPoints.every(function (p) { return p !== null; });
    if (!allFilled) {
      alert('请先选择 4 个标定点');
      return;
    }

    const jsonData = buildJsonData();
    showExportModal(jsonData);
  }

  function buildJsonData() {
    const points = {};
    for (let i = 0; i < 4; i++) {
      const p = state.calibrationPoints[i];
      points[String(i)] = {
        x: parseFloat(p.x.toFixed(6)),
        y: parseFloat(p.y.toFixed(6)),
        z: parseFloat(p.z.toFixed(6)),
      };
    }
    var data = {};
    data[state.filePath] = points;
    return data;
  }

  function showExportModal(jsonData) {
    var existing = document.getElementById('exportModal');
    if (existing) existing.parentElement.removeChild(existing);

    var backdrop = document.createElement('div');
    backdrop.id = 'exportModal';
    backdrop.className = 'modal-backdrop';

    var jsonStr = JSON.stringify(jsonData, null, 4);

    backdrop.innerHTML =
      '<div class="modal">' +
      '  <h2>导出标定结果 (JSON)</h2>' +
      '  <div class="modal-options">' +
      '    <label class="modal-option"><input type="radio" name="exportMode" value="new" checked /> 新建 JSON 文件</label>' +
      '    <label class="modal-option"><input type="radio" name="exportMode" value="append" /> 追加到已有 JSON 文件</label>' +
      '  </div>' +
      '  <div id="appendFileRow" style="display:none; margin-bottom: 16px;">' +
      '    <input type="file" id="appendFileInput" accept=".json" style="font-size:13px;color:var(--text);" />' +
      '    <p style="font-size:12px;color:var(--text-muted);margin-top:4px;">选择已有的 JSON 文件，当前 PLY 的数据将追加/更新到其中</p>' +
      '  </div>' +
      '  <div class="modal-json-preview" id="jsonPreview">' + escapeHtml(jsonStr) + '</div>' +
      '  <div class="modal-actions">' +
      '    <button class="btn" id="modalCancel">取消</button>' +
      '    <button class="btn btn-primary" id="modalDownload">下载 JSON</button>' +
      '  </div>' +
      '</div>';

    document.body.appendChild(backdrop);

    var appendRow = document.getElementById('appendFileRow');
    var appendInput = document.getElementById('appendFileInput');
    var preview = document.getElementById('jsonPreview');

    backdrop.querySelectorAll('input[name="exportMode"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.value === 'append') {
          appendRow.style.display = '';
        } else {
          appendRow.style.display = 'none';
          preview.textContent = JSON.stringify(jsonData, null, 4);
        }
      });
    });

    appendInput.addEventListener('change', function () {
      if (!appendInput.files.length) return;
      var fr = new FileReader();
      fr.onload = function (ev) {
        try {
          var existingData = JSON.parse(ev.target.result);
          Object.keys(jsonData).forEach(function (key) {
            existingData[key] = jsonData[key];
          });
          preview.textContent = JSON.stringify(existingData, null, 4);
        } catch (e) {
          alert('无法解析所选 JSON 文件：' + e.message);
        }
      };
      fr.readAsText(appendInput.files[0]);
    });

    document.getElementById('modalCancel').addEventListener('click', function () {
      backdrop.parentElement.removeChild(backdrop);
    });

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) backdrop.parentElement.removeChild(backdrop);
    });

    document.getElementById('modalDownload').addEventListener('click', function () {
      var content = preview.textContent;
      downloadJSON(content, 'ball_roi_ring.json');
      backdrop.parentElement.removeChild(backdrop);
      setStatus('JSON 已下载');
    });
  }

  function downloadJSON(jsonStr, filename) {
    var blob = new Blob([jsonStr], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ─── Utility ──────────────────────────────────────────────────────
  function setStatus(msg) {
    dom.statusMsg.textContent = msg;
  }

  // ─── Event Bindings ───────────────────────────────────────────────
  dom.btnOpen.addEventListener('click', function () { dom.fileInput.click(); });

  dom.fileInput.addEventListener('change', function () {
    if (dom.fileInput.files.length > 0) {
      loadPLYFile(dom.fileInput.files[0]);
    }
    dom.fileInput.value = '';
  });

  dom.btnCalibrate.addEventListener('click', function () {
    if (!state.pointCloud) {
      alert('请先加载 PLY 点云文件');
      return;
    }
    toggleCalibrationMode();
  });

  dom.btnReset.addEventListener('click', resetCalibration);
  dom.btnExport.addEventListener('click', exportJSON);

  dom.pointSize.addEventListener('input', function () {
    dom.pointSizeVal.textContent = dom.pointSize.value;
    if (state.pointCloud) {
      state.pointCloud.material.size = parseFloat(dom.pointSize.value);
    }
  });

  dom.colorMode.addEventListener('change', function () {
    dom.uniformColorRow.style.display =
      dom.colorMode.value === 'uniform' ? '' : 'none';
    applyColorMode();
  });

  dom.uniformColor.addEventListener('input', function () {
    applyColorMode();
  });

  dom.bgColor.addEventListener('change', applyBackground);

  // Drag & drop PLY file onto viewport
  dom.viewport.addEventListener('dragover', function (e) {
    e.preventDefault();
    e.stopPropagation();
    dom.viewport.classList.add('dragover');
  });

  dom.viewport.addEventListener('dragleave', function (e) {
    e.preventDefault();
    dom.viewport.classList.remove('dragover');
  });

  dom.viewport.addEventListener('drop', function (e) {
    e.preventDefault();
    e.stopPropagation();
    dom.viewport.classList.remove('dragover');
    var files = e.dataTransfer.files;
    for (var i = 0; i < files.length; i++) {
      if (files[i].name.toLowerCase().endsWith('.ply')) {
        loadPLYFile(files[i]);
        return;
      }
    }
    setStatus('请拖入 .ply 格式的文件');
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (state.calibrationMode) toggleCalibrationMode();
      var modal = document.getElementById('exportModal');
      if (modal) modal.parentElement.removeChild(modal);
    }
  });

  setStatus('就绪 — 打开或拖入 PLY 文件开始');
})();
