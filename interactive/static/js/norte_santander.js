(function () {
  'use strict';

  const state = {
    municipios: [],
    map: null,
    currentLayer: null,
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  const el = {
    map: $('#map'),
    munSelect: $('#ns-mun-select'),
    search: $('#ns-search'),
    searchResults: $('#ns-search-results'),
    detail: $('#ns-detail'),
    detailName: $('#ns-detail-name'),
    detailMesas: $('#ns-detail-mesas'),
    detailZonas: $('#ns-detail-zonas'),
    detailZonasList: $('#ns-detail-zonas-list'),
    detailClose: $('#ns-detail-close'),
    totalMesas: $('#ns-total-mesas'),
    munCount: $('#ns-mun-count'),
    mesasCount: $('#ns-mesas-count'),
    zonasCount: $('#ns-zonas-count'),
    panelToggle: $('#panel-toggle'),
    panel: $('#panel'),
    legendScale: $('#legend-scale'),
    legendMax: $('#legend-max'),
  };

  // ─── Color scale ──────────────────────────────────────────────────────
  function getColor(val, max) {
    if (max === 0) return '#f5f3ef';
    const intensity = Math.min(val / max, 1);
    if (intensity === 0) return '#f5f3ef';
    const r = Math.round(10 + intensity * (212 - 10));
    const g = Math.round(36 + intensity * (168 - 36));
    const b = Math.round(99 + intensity * (67 - 99));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function styleFeature(feature) {
    const val = feature.properties.mesas || 0;
    const max = getMaxValue();
    return {
      fillColor: getColor(val, max),
      weight: 1.2,
      opacity: 0.8,
      color: 'white',
      fillOpacity: 0.85,
    };
  }

  function getMaxValue() {
    if (!state.currentLayer) return 1;
    let maxVal = 0;
    state.currentLayer.eachFeature((f) => {
      const v = f.properties.mesas || 0;
      if (v > maxVal) maxVal = v;
    });
    return maxVal || 1;
  }

  function highlightStyle(feature) {
    return {
      fillColor: getColor(feature.properties.mesas || 0, getMaxValue()),
      weight: 2.5,
      opacity: 1,
      color: '#0A2463',
      fillOpacity: 0.95,
    };
  }

  // ─── Map ──────────────────────────────────────────────────────────────
  function initMap() {
    state.map = L.map('map', {
      center: [7.9, -72.7],
      zoom: 9,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OSM &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(state.map);
  }

  // ─── Load & render ────────────────────────────────────────────────────
  async function loadData() {
    const [geoResp, dataResp] = await Promise.all([
      fetch('/api/geojson/norte-santander'),
      fetch('/api/norte-santander/completo'),
    ]);
    const geo = await geoResp.json();
    const data = await dataResp.json();

    state.municipios = data.municipios;

    // Stats
    const totalZonas = data.municipios.reduce((s, m) => s + m.zonas.length, 0);
    el.totalMesas.textContent = data.mesas.toLocaleString();
    el.munCount.textContent = data.municipios.length;
    el.mesasCount.textContent = data.mesas.toLocaleString();
    el.zonasCount.textContent = totalZonas;

    // Select
    const sorted = [...data.municipios].sort((a, b) => a.nombre.localeCompare(b.nombre));
    sorted.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m.codigo;
      opt.textContent = `${m.nombre} (${m.mesas.toLocaleString()} mesas, ${m.zonas.length} zonas)`;
      el.munSelect.appendChild(opt);
    });

    // Map
    state.currentLayer = L.geoJson(geo, {
      style: styleFeature,
      onEachFeature: (feature, layer) => {
        const name = feature.properties.MPIO_CNMBR || 'Desconocido';
        const mesas = feature.properties.mesas || 0;

        layer.bindTooltip(`<strong>${name}</strong><br>${mesas.toLocaleString()} mesas`, {
          sticky: true,
        });

        layer.on('click', () => {
          showMunDetailByName(name);
        });
      },
    }).addTo(state.map);

    updateLegend();
  }

  // ─── Detail (puestos por zona) ───────────────────────────────────────
  function normalizeName(s) {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function showMunDetail(name, code) {
    const mun = state.municipios.find((m) => m.codigo === code);
    if (mun) return renderDetail(mun, name);
  }

  function showMunDetailByName(name) {
    const nn = normalizeName(name);
    const mun = state.municipios.find((m) => normalizeName(m.nombre) === nn);
    if (mun) renderDetail(mun, name);
  }

  function renderDetail(mun, displayName) {

    el.detailName.textContent = displayName || mun.nombre;
    el.detailMesas.textContent = mun.mesas.toLocaleString();
    el.detailZonas.textContent = mun.zonas.length;
    el.detail.classList.remove('hidden');

    el.detailZonasList.innerHTML = '';
    const sorted = [...mun.zonas].sort((a, b) => {
      const numa = parseInt(a.codigo, 10);
      const numb = parseInt(b.codigo, 10);
      if (!isNaN(numa) && !isNaN(numb)) return numa - numb;
      return a.codigo.localeCompare(b.codigo);
    });

    sorted.forEach((z) => {
      const grupo = document.createElement('div');
      grupo.style.marginBottom = '8px';

      const header = document.createElement('div');
      header.className = 'detail-list-item';
      header.style.cursor = 'pointer';
      header.style.fontWeight = '600';
      header.style.borderTop = 'none';
      header.innerHTML = `
        <span>${z.nombre} <span style="font-weight:400;font-size:11px;opacity:0.7">(${z.puestos.length} puestos)</span></span>
        <span class="dl-mesas">${z.mesas.toLocaleString()}</span>
      `;

      const body = document.createElement('div');
      body.style.display = 'none';

      z.puestos.forEach((p) => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;padding:3px 0 3px 12px;font-size:12px;border-top:1px solid rgba(255,255,255,0.08)';
        row.innerHTML = `
          <span style="opacity:0.85">${p.nombre}</span>
          <span style="font-weight:600">${p.mesas}</span>
        `;
        body.appendChild(row);
      });

      header.addEventListener('click', () => {
        const isOpen = body.style.display !== 'none';
        body.style.display = isOpen ? 'none' : 'block';
      });

      grupo.appendChild(header);
      grupo.appendChild(body);
      el.detailZonasList.appendChild(grupo);
    });

    // Fit map to this municipio
    if (state.currentLayer) {
      state.currentLayer.eachFeature((f) => {
        if (f.properties.MPIO_CDPMP === code && f.getBounds) {
          state.map.fitBounds(f.getBounds(), { padding: [30, 30], maxZoom: 12 });
        }
      });
    }

    el.munSelect.value = code;
  }

  // ─── Legend ────────────────────────────────────────────────────────────
  function updateLegend() {
    const max = getMaxValue();
    el.legendMax.textContent = max.toLocaleString();
    const stops = 5;
    const colors = [];
    for (let i = 0; i < stops; i++) {
      const val = (max / Math.max(stops - 1, 1)) * i;
      colors.push(getColor(val, max));
    }
    el.legendScale.style.background = `linear-gradient(to right, ${colors.join(', ')})`;
  }

  // ─── Search ────────────────────────────────────────────────────────────
  function performSearch(query) {
    if (!query || query.length < 2) {
      el.searchResults.classList.remove('active');
      return;
    }
    const q = query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const results = state.municipios.filter((m) => {
      const name = m.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return name.includes(q);
    }).slice(0, 20);

    if (!results.length) {
      el.searchResults.innerHTML = '<div class="search-result-item" style="color:#999">Sin resultados</div>';
      el.searchResults.classList.add('active');
      return;
    }

    el.searchResults.innerHTML = results
      .map((m) => `
        <div class="search-result-item" data-code="${m.codigo}">
          <span class="sr-name">${m.nombre}</span>
          <span class="sr-mesas">${m.mesas.toLocaleString()} mesas · ${m.zonas.length} zonas</span>
        </div>
      `)
      .join('');
    el.searchResults.classList.add('active');
  }

  // ─── Events ────────────────────────────────────────────────────────────
  function initEvents() {
    el.munSelect.addEventListener('change', (e) => {
      if (!e.target.value) {
        el.detail.classList.add('hidden');
        state.map.setView([7.9, -72.7], 9);
        return;
      }
      const mun = state.municipios.find((m) => m.codigo === e.target.value);
      if (mun) renderDetail(mun, mun.nombre);
    });

    el.search.addEventListener('input', (e) => performSearch(e.target.value));
    el.search.addEventListener('blur', () => setTimeout(() => el.searchResults.classList.remove('active'), 200));
    el.search.addEventListener('focus', (e) => { if (e.target.value.length >= 2) performSearch(e.target.value); });

    el.searchResults.addEventListener('click', (e) => {
      const item = e.target.closest('.search-result-item');
      if (!item) return;
      el.search.value = '';
      el.searchResults.classList.remove('active');
      const code = item.dataset.code;
      const mun = state.municipios.find((m) => m.codigo === code);
      if (mun) renderDetail(mun, mun.nombre);
    });

    el.detailClose.addEventListener('click', () => {
      el.detail.classList.add('hidden');
      el.munSelect.value = '';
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
    await loadData();
    initEvents();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
