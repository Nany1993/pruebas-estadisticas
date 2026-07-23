(function () {
  'use strict';

  const state = {
    tab: 'nacional',
    selectedDept: null,
    selectedDeptData: null,
    selectedMun: null,
    selectedMunName: null,
    departamentos: [],
    currentLayer: null,
    map: null,
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  const el = {
    tabBtns: $$('.tab-btn'),
    totalMesas: $('#total-mesas'),
    totalMunicipios: $('#total-municipios'),
    statsCards: $('#stats-cards'),
    scMesas: $('#sc-mesas'),
    scMunicipios: $('#sc-municipios'),
    deptFilterWrap: $('#dept-filter-wrap'),
    deptFilterSelect: $('#dept-filter-select'),
    muniFilterWrap: $('#muni-filter-wrap'),
    muniDeptSelect: $('#muni-dept-select'),
    muniMunSelect: $('#muni-mun-select'),
    drilldown: $('#drilldown'),
    drilldownTitle: $('#drilldown-title'),
    drilldownBack: $('#drilldown-back'),
    drilldownTree: $('#drilldown-tree'),
    map: $('#map'),
    legendScale: $('#legend-scale'),
    legendMin: $('#legend-min'),
    legendMax: $('#legend-max'),
    panelToggle: $('#panel-toggle'),
    panel: $('#panel'),
  };

  var _programmatic = false;

  // ─── Color scale ────────────────────────────────────────────────────────
  function getColor(val, max) {
    if (max === 0) return '#f5f3ef';
    const intensity = Math.min(val / max, 1);
    if (intensity === 0) return '#f5f3ef';
    const r = Math.round(10 + intensity * (212 - 10));
    const g = Math.round(36 + intensity * (168 - 36));
    const b = Math.round(99 + intensity * (67 - 99));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function getMaxForView() {
    if (!state.currentLayer) return 1;
    let maxVal = 0;
    state.currentLayer.eachLayer((layer) => {
      const v = layer.feature.properties.mesas || 0;
      if (v > maxVal) maxVal = v;
    });
    return maxVal || 1;
  }

  function styleFeature(feature) {
    const val = feature.properties.mesas || 0;
    const max = getMaxForView();
    const isDeptLayer = state.tab !== 'municipal';
    const isFiltered = state.selectedDept !== null;
    const isSelected = isDeptLayer && isFiltered && feature.properties.DPTO_CCDGO === state.selectedDept;
    const isDeselected = isDeptLayer && isFiltered && !isSelected;

    return {
      fillColor: isDeselected ? '#e8e4de' : getColor(val, max),
      weight: isSelected ? 2 : 0.8,
      opacity: 1,
      color: isSelected ? '#0A2463' : '#c0bab0',
      fillOpacity: isDeselected ? 0.45 : 0.85,
    };
  }

  function munStyle(feature) {
    const val = feature.properties.mesas || 0;
    const max = getMaxForView();
    const isSelected = state.selectedMun && feature.properties.MPIO_CDPMP === state.selectedMun;

    if (isSelected) {
      return {
        fillColor: '#CE1126',
        weight: 3,
        opacity: 1,
        color: '#0A2463',
        fillOpacity: 0.8,
      };
    }
    return {
      fillColor: getColor(val, max),
      weight: 0.5,
      opacity: 1,
      color: '#ffffff',
      fillOpacity: 0.85,
    };
  }

  // ─── Map ────────────────────────────────────────────────────────────────
  function initMap() {
    state.map = L.map('map', {
      center: [4.6, -74.0],
      zoom: 6,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(state.map);
  }

  // ─── Layer rendering ─────────────────────────────────────────────────
  async function loadGeoJSON(type, deptCode) {
    var url = deptCode ? `/api/geojson/${type}/${deptCode}` : `/api/geojson/${type}`;
    const resp = await fetch(url);
    return await resp.json();
  }

  async function renderLayer(layerType) {
    if (state.currentLayer) {
      state.map.removeLayer(state.currentLayer);
      state.currentLayer = null;
    }

    const geo = await loadGeoJSON(layerType);
    if (!geo) return;

    const isDeptLayer = layerType === 'departamentos';
    const nameProp = isDeptLayer ? 'DPTO_CNMBR' : 'MPIO_CNMBR';

    state.currentLayer = L.geoJson(geo, {
      style: isDeptLayer ? styleFeature : munStyle,
      onEachFeature: (feature, layer) => {
        const name = feature.properties[nameProp] || 'Desconocido';
        const mesas = feature.properties.mesas || 0;
        const display = isDeptLayer ? displayName(name) : name;

        layer.bindTooltip(`<strong>${display}</strong><br>${mesas.toLocaleString()} mesas`, {
          sticky: true,
        });

        layer.on('click', () => {
          if (isDeptLayer && state.tab === 'nacional') {
            selectDepartment(feature.properties.DPTO_CCDGO);
          }
        });
      },
    }).addTo(state.map);

    updateLegend();
  }

  async function renderMunLayer(deptCode) {
    if (state.currentLayer) {
      state.map.removeLayer(state.currentLayer);
      state.currentLayer = null;
    }

    const geo = await loadGeoJSON('municipios', deptCode);
    if (!geo || !geo.features) return;

    state.currentLayer = L.geoJson(geo, {
      style: munStyle,
      onEachFeature: (feature, layer) => {
        const name = feature.properties.MPIO_CNMBR || 'Desconocido';
        const mesas = feature.properties.mesas || 0;
        layer.bindTooltip(`<strong>${name}</strong><br>${mesas.toLocaleString()} mesas`, {
          sticky: true,
        });
      },
    }).addTo(state.map);

    updateLegend();
  }

  // ─── Legend ────────────────────────────────────────────────────────────
  function updateLegend() {
    const max = getMaxForView();
    el.legendMax.textContent = max.toLocaleString();
    const stops = 5;
    const colors = [];
    for (let i = 0; i < stops; i++) {
      const val = (max / Math.max(stops - 1, 1)) * i;
      colors.push(getColor(val, max));
    }
    el.legendScale.style.background = `linear-gradient(to right, ${colors.join(', ')})`;
  }

  // ─── Load summary data ─────────────────────────────────────────────────
  async function loadDepartments() {
    const resp = await fetch('/api/departamentos');
    state.departamentos = await resp.json();

    const total = state.departamentos.reduce((s, d) => s + d.mesas, 0);
    const totalMun = state.departamentos.reduce((s, d) => s + d.municipios.length, 0);
    el.totalMesas.textContent = total.toLocaleString();
    el.totalMunicipios.textContent = totalMun.toLocaleString();

    // Populate departamental dropdown
    el.deptFilterSelect.innerHTML = '';
    el.muniDeptSelect.innerHTML = '';
    const sorted = [...state.departamentos]
      .filter((d) => d.codigo !== '01')
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
    sorted.forEach((d) => {
      var display = displayName(d.nombre);
      var opt1 = document.createElement('option');
      opt1.value = d.codigo;
      opt1.textContent = display;
      el.deptFilterSelect.appendChild(opt1);

      var opt2 = document.createElement('option');
      opt2.value = d.codigo;
      opt2.textContent = display;
      el.muniDeptSelect.appendChild(opt2);
    });
  }

  // ─── Map filter ─────────────────────────────────────────────────────────
  function applyDeptFilter(deptCode, shouldZoom) {
    state.selectedDept = deptCode || null;
    if (!state.currentLayer) return;

    state.currentLayer.eachLayer((layer) => state.currentLayer.resetStyle(layer));

    if (!deptCode) {
      state.map.setView([4.6, -74.0], 6);
      return;
    }

    if (shouldZoom) {
      state.currentLayer.eachLayer((layer) => {
        const f = layer.feature;
        const code = f.properties.DPTO_CCDGO;
        if (code === deptCode && layer.getBounds) {
          state.map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 9 });
        }
      });
    }
  }

  // ─── Department selection (drilldown) ──────────────────────────────────
  async function selectDepartment(deptCode) {
    const dept = state.departamentos.find((d) => d.codigo === deptCode);
    if (!dept) return;

    state.selectedDept = deptCode;

    const resp = await fetch(`/api/departamento/${deptCode}/completo`);
    if (!resp.ok) return;
    const fullData = await resp.json();
    state.selectedDeptData = fullData;

    el.scMesas.textContent = dept.mesas.toLocaleString();
    el.scMunicipios.textContent = dept.municipios.length;
    el.statsCards.classList.add('visible');

    // Municipal tab: labels and drilldown handled by selectMunicipio
    if (state.tab === 'municipal') {
      document.querySelector('#stats-cards .stat-card:last-child .stat-card-label').textContent = 'Zonas';
    } else {
      document.querySelector('#stats-cards .stat-card:last-child .stat-card-label').textContent = 'Municipios';
    }

    el.drilldownTitle.textContent = displayName(dept.nombre);
    el.drilldown.classList.add('visible');
    el.drilldownBack.style.display = state.tab === 'nacional' ? '' : 'none';

    var zoom = state.tab === 'departamental';
    applyDeptFilter(deptCode, zoom);

    if (state.tab !== 'municipal') {
      buildDrilldownTree(fullData);
    }

    // Populate municipio dropdown for municipal tab
    if (state.tab === 'municipal') {
      populateMunDropdown(fullData, null);
    }
  }

  function populateMunDropdown(fullData, selectedCode) {
    el.muniMunSelect.innerHTML = '';
    var muns = fullData.municipios.map((m) => {
      var mesas = m.zonas.reduce((s, z) =>
        s + z.puestos.reduce((s2, p) => s2 + p.mesas, 0), 0);
      return { codigo: deptMunCode(state.selectedDept, m.codigo_municipio), nombre: m.nombre_municipio, mesas: mesas };
    });
    muns.sort((a, b) => b.mesas - a.mesas);
    muns.forEach((m) => {
      var opt = document.createElement('option');
      opt.value = m.codigo;
      opt.textContent = m.nombre + ' (' + m.mesas.toLocaleString() + ' mesas)';
      el.muniMunSelect.appendChild(opt);
    });
    if (selectedCode) {
      _programmatic = true;
      el.muniMunSelect.value = selectedCode;
      _programmatic = false;
    }
  }

  function deptMunCode(deptCode, munCode) {
    return deptCode + munCode;
  }

  async function selectMunicipio(munCode, munName) {
    state.selectedMun = munCode;
    state.selectedMunName = munName;

    if (state.currentLayer) {
      state.currentLayer.eachLayer((layer) => state.currentLayer.resetStyle(layer));
      state.currentLayer.eachLayer((layer) => {
        if (layer.feature.properties.MPIO_CDPMP === munCode && layer.getBounds) {
          state.map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 11 });
        }
      });
    }

    // Build drilldown for single municipio
    if (state.selectedDeptData) {
      var mun = state.selectedDeptData.municipios.find((m) => {
        return deptMunCode(state.selectedDept, m.codigo_municipio) === munCode;
      });
      if (mun) {
        var mesas = mun.zonas.reduce((s, z) =>
          s + z.puestos.reduce((s2, p) => s2 + p.mesas, 0), 0);
        el.scMesas.textContent = mesas.toLocaleString();
        el.scMunicipios.textContent = mun.zonas.length;
        document.querySelector('#stats-cards .stat-card:last-child .stat-card-label').textContent = 'Zonas';
        el.drilldownTitle.textContent = mun.nombre_municipio;
        buildSingleMunTree(mun);
      }
    }
  }

  function buildSingleMunTree(mun) {
    var container = el.drilldownTree;
    container.innerHTML = '';

    var zonas = [...mun.zonas].sort((a, b) => {
      var na = parseInt(a.codigo_zona, 10) || 0;
      var nb = parseInt(b.codigo_zona, 10) || 0;
      return na - nb || a.codigo_zona.localeCompare(b.codigo_zona);
    });

    zonas.forEach((zona) => {
      var zonaMesas = zona.puestos.reduce((s, p) => s + p.mesas, 0);
      var node = document.createElement('div');
      node.className = 'tree-node';

      var header = document.createElement('div');
      header.className = 'tree-header';
      header.innerHTML = [
        '<span class="tree-arrow">&#9654;</span>',
        `<span class="tree-name">${zona.nombre_zona}</span>`,
        `<span class="tree-badge">${zona.puestos.length} puestos</span>`,
        `<span class="tree-count">${zonaMesas}</span>`,
      ].join('');

      var body = document.createElement('div');
      body.className = 'tree-body';

      zona.puestos.forEach((puesto) => {
        var row = document.createElement('div');
        row.className = 'tree-row';
        row.innerHTML = [
          `<span class="tree-row-name">${puesto.nombre_puesto}</span>`,
          `<span class="tree-row-mesas">${puesto.mesas} mesa${puesto.mesas !== 1 ? 's' : ''}</span>`,
        ].join('');
        body.appendChild(row);
      });

      header.addEventListener('click', () => header.classList.toggle('expanded'));
      node.appendChild(header);
      node.appendChild(body);
      container.appendChild(node);
    });
  }

  function deselectDepartment() {
    state.selectedDept = null;
    state.selectedDeptData = null;
    state.selectedMun = null;
    state.selectedMunName = null;
    el.statsCards.classList.remove('visible');
    el.drilldown.classList.remove('visible');
    el.drilldownTree.innerHTML = '';
    el.drilldownBack.style.display = '';
    applyDeptFilter('');
  }

  // ─── Drilldown tree ────────────────────────────────────────────────────
  function buildDrilldownTree(data) {
    const container = el.drilldownTree;
    container.innerHTML = '';

    var municipios = data.municipios.map((m) => {
      const mesas = m.zonas.reduce((s, z) =>
        s + z.puestos.reduce((s2, p) => s2 + p.mesas, 0), 0);
      return Object.assign({}, m, { _mesas: mesas });
    });

    municipios.sort((a, b) => b._mesas - a._mesas);

    if (!municipios.length) {
      container.innerHTML = '<div class="tree-empty">Sin municipios que coincidan</div>';
      return;
    }

    municipios.forEach((mun) => {
      const node = document.createElement('div');
      node.className = 'tree-node';

      const zonas = [...mun.zonas].sort((a, b) => {
        const na = parseInt(a.codigo_zona, 10) || 0;
        const nb = parseInt(b.codigo_zona, 10) || 0;
        return na - nb || a.codigo_zona.localeCompare(b.codigo_zona);
      });

      const header = document.createElement('div');
      header.className = 'tree-header';
      header.innerHTML = [
        '<span class="tree-arrow">&#9654;</span>',
        `<span class="tree-name">${mun.nombre_municipio}</span>`,
        `<span class="tree-count">${mun._mesas.toLocaleString()} mesas</span>`,
      ].join('');

      const body = document.createElement('div');
      body.className = 'tree-body';

      zonas.forEach((zona) => {
        const zonaMesas = zona.puestos.reduce((s, p) => s + p.mesas, 0);
        const subNode = document.createElement('div');
        subNode.className = 'tree-node tree-node--sub';

        const subHeader = document.createElement('div');
        subHeader.className = 'tree-header';
        subHeader.innerHTML = [
          '<span class="tree-arrow">&#9654;</span>',
          `<span class="tree-name">${zona.nombre_zona}</span>`,
          `<span class="tree-badge">${zona.puestos.length} puestos</span>`,
          `<span class="tree-count">${zonaMesas}</span>`,
        ].join('');

        const subBody = document.createElement('div');
        subBody.className = 'tree-body';

        zona.puestos.forEach((puesto) => {
          const row = document.createElement('div');
          row.className = 'tree-row';
          row.innerHTML = [
            `<span class="tree-row-name">${puesto.nombre_puesto}</span>`,
            `<span class="tree-row-mesas">${puesto.mesas} mesa${puesto.mesas !== 1 ? 's' : ''}</span>`,
          ].join('');
          subBody.appendChild(row);
        });

        subHeader.addEventListener('click', (e) => {
          e.stopPropagation();
          subHeader.classList.toggle('expanded');
        });

        subNode.appendChild(subHeader);
        subNode.appendChild(subBody);
        body.appendChild(subNode);
      });

      header.addEventListener('click', () => {
        header.classList.toggle('expanded');
      });

      node.appendChild(header);
      node.appendChild(body);
      container.appendChild(node);
    });
  }

  // ─── Name display ────────────────────────────────────────────────────
  function displayName(raw) {
    if (!raw) return '';
    const u = raw.toUpperCase().trim();
    if (u.includes('NORTE DE SAN')) return 'Norte de Santander';
    if (u === 'VALLE' || u.includes('VALLE DEL CAUCA')) return 'Valle del Cauca';
    if (u.includes('SAN ANDRES') || u.includes('ARCHIPIELAGO')) return 'Archipielago de San Andres, Providencia y Santa Catalina';
    if (u.includes('BOGOTA')) return 'Bogota, D.C.';
    return raw.replace(/\b\w/g, (c) => c.toUpperCase());
  }

  // ─── Tab switching ─────────────────────────────────────────────────────
  function switchTab(tabName) {
    if (state.tab === tabName) return;

    state.tab = tabName;
    el.tabBtns.forEach((b) => b.classList.remove('active'));
    el.tabBtns.forEach((b) => {
      if (b.dataset.tab === tabName) b.classList.add('active');
    });

    deselectDepartment();

    if (tabName === 'departamental') {
      el.deptFilterWrap.classList.add('visible');
      el.muniFilterWrap.classList.remove('visible');
      renderLayer('departamentos');
      setTimeout(function () {
        _programmatic = true;
        el.deptFilterSelect.value = '54';
        _programmatic = false;
        selectDepartment('54');
      }, 500);
    } else if (tabName === 'municipal') {
      el.deptFilterWrap.classList.remove('visible');
      el.muniFilterWrap.classList.add('visible');
      renderLayer('departamentos');
      setTimeout(async function () {
        // Default: Norte de Santander + Cúcuta
        var nsCode = '54';
        _programmatic = true;
        el.muniDeptSelect.value = nsCode;
        _programmatic = false;
        await selectDepartment(nsCode);
        // Now find Cúcuta in municipios and select it
        var cucutaCode = nsCode + '001';  // Cúcuta municipality code
        _programmatic = true;
        el.muniMunSelect.value = cucutaCode;
        _programmatic = false;
        // Render municipios layer
        await renderMunLayer(nsCode);
        selectMunicipio(cucutaCode, 'Cucuta');
      }, 500);
    } else {
      el.deptFilterWrap.classList.remove('visible');
      el.muniFilterWrap.classList.remove('visible');
      if (tabName === 'municipal') {
        renderLayer('municipios');
      } else {
        renderLayer('departamentos');
      }
    }
  }

  // ─── Events ────────────────────────────────────────────────────────────
  function initEvents() {
    el.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    el.deptFilterSelect.addEventListener('change', function () {
      if (_programmatic) return;
      selectDepartment(this.value);
    });

    el.muniDeptSelect.addEventListener('change', async function () {
      if (_programmatic) return;
      var deptCode = this.value;
      await selectDepartment(deptCode);
      await renderMunLayer(deptCode);
      // Select first municipio
      if (el.muniMunSelect.options.length > 0) {
        var firstCode = el.muniMunSelect.options[0].value;
        _programmatic = true;
        el.muniMunSelect.value = firstCode;
        _programmatic = false;
        selectMunicipio(firstCode, el.muniMunSelect.options[0].textContent);
      }
    });

    el.muniMunSelect.addEventListener('change', function () {
      if (_programmatic) return;
      var munCode = this.value;
      var munName = this.options[this.selectedIndex].textContent;
      selectMunicipio(munCode, munName);
    });

    el.drilldownBack.addEventListener('click', function () {
      if (state.tab !== 'nacional') return;
      deselectDepartment();
    });

    el.panelToggle.addEventListener('click', () => {
      el.panel.classList.toggle('open');
      el.panelToggle.classList.toggle('open');
    });

    state.map.on('click', () => {
      if (window.innerWidth <= 768 && el.panel.classList.contains('open')) {
        el.panel.classList.remove('open');
        el.panelToggle.classList.remove('open');
      }
    });
  }

  // ─── Init ──────────────────────────────────────────────────────────────
  async function init() {
    initMap();
    await loadDepartments();
    await renderLayer('departamentos');
    initEvents();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
