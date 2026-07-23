const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const SITE = 'https://e14segundavueltapresidente.registraduria.gov.co';
const OUT = path.join(__dirname, 'puestos_votacion_colombia');
const log = (...a) => console.log(`[${new Date().toLocaleTimeString()}]`, ...a);

async function main() {
  const browser = await chromium.launch({
    headless: false,   // ← MODO VISIBLE para evitar bloqueo
    args: [
      '--no-sandbox',
      '--disable-blink-features=AutomationControlled',
    ]
  });

  const ctx = await browser.newContext({
    locale: 'es-CO',
    bypassCSP: true,
    viewport: { width: 1366, height: 768 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });

  const page = await ctx.newPage();

  // ── Quitar flag de automatización ──
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    window.chrome = { runtime: {} };
  });

  // ── Capturar TODOS los JSON ──
  let deptTreeRaw = null;

  page.on('response', async (resp) => {
    const url = resp.url();
    if (!deptTreeRaw && url.includes('departmentsTree')) {
      try {
        const body = await resp.text();
        if (body && body.length > 500 && body.includes('idDepartmentCode')) {
          deptTreeRaw = body;
          log(`✅ CAPTURADO departmentsTree (${(body.length/1024).toFixed(0)} KB) desde:`);
          log(`   ${url}`);
        }
      } catch {}
    }
  });

  // Interceptar para capturar ANTES de que Angular lo procese
  await page.route('**/*departmentsTree*', async (route) => {
    log('⏳ Interceptando departmentsTree...');
    const resp = await route.fetch();
    const body = await resp.text();
    if (body && body.length > 500 && body.includes('idDepartmentCode')) {
      deptTreeRaw = body;
      fs.writeFileSync(path.join(__dirname, 'departmentsTree.json'), body);
      log(`✅ departmentsTree guardado (${(body.length/1024).toFixed(0)} KB)`);
    }
    await route.fulfill({ response: resp });
  });

  // También interceptar otros JSONs de divipol
  await page.route('**/*divipol*', async (route) => {
    const url = route.request().url();
    const resp = await route.fetch();
    const body = await resp.text();
    if (body && body.length > 100 && !body.startsWith('<!')) {
      const fname = url.split('/').pop().split('?')[0];
      fs.writeFileSync(path.join(__dirname, fname), body);
      log(`✓ ${fname} (${(body.length/1024).toFixed(0)} KB)`);
    }
    await route.fulfill({ response: resp });
  });

  log('🟢 Abriendo navegador visible...');
  log('   Esperá a que cargue la página.');
  log('   Cuando veas los departamentos en pantalla, cerrá el navegador.');
  log('');

  try {
    await page.goto(SITE + '/home', { waitUntil: 'networkidle', timeout: 120000 });
    log('✅ Página cargada completamente');
    await page.waitForTimeout(5000);
  } catch (e) {
    log(`⚠ ${e.message}`);
    log('Esperando 30s más por si está cargando lento...');
    await page.waitForTimeout(30000);
  }

  await browser.close();

  // ── Parsear ──
  if (!deptTreeRaw) {
    // Intentar leer de archivo
    const treeFile = path.join(__dirname, 'departmentsTree.json');
    if (fs.existsSync(treeFile)) {
      deptTreeRaw = fs.readFileSync(treeFile, 'utf8');
    }
  }

  if (!deptTreeRaw) {
    log('\n❌ No se capturó departmentsTree.json');
    log('Abrí el sitio manualmente en Chrome, abrí F12 → Network');
    log('filtrá por "departmentsTree", copiá la URL y pasámela.');
    process.exit(1);
  }

  const data = JSON.parse(deptTreeRaw);
  let edges;
  if (data.data?.departmentsTree?.edges) edges = data.data.departmentsTree.edges;
  else if (data.departmentsTree?.edges) edges = data.departmentsTree.edges;
  else { log('❌ Formato inesperado. Keys:', Object.keys(data)); process.exit(1); }

  const deptData = [];
  for (const { node } of edges) {
    const dept = {
      codigo_departamento: String(node.idDepartmentCode ?? ''),
      nombre_departamento: String(node.departmentName ?? ''),
      municipios: []
    };
    for (const m of node.municipalities ?? []) {
      const mun = {
        codigo_municipio: String(m.municipalityCode ?? ''),
        nombre_municipio: String(m.municipalityName ?? ''),
        zonas: []
      };
      for (const z of m.zones ?? []) {
        const zon = {
          codigo_zona: String(z.idZoneCode ?? ''),
          nombre_zona: String(z.zoneName ?? ''),
          puestos: []
        };
        for (const s of z.stands ?? []) {
          zon.puestos.push({
            codigo_puesto: String(s.standCode ?? ''),
            nombre_puesto: String(s.standName ?? ''),
            mesas: Number(s.countTable ?? 0),
            id_stand: String(s.idStand ?? '')
          });
        }
        mun.zonas.push(zon);
      }
      dept.municipios.push(mun);
    }
    deptData.push(dept);
  }

  // Aplanar
  const filas = [];
  for (const d of deptData) for (const m of d.municipios) for (const z of m.zonas) for (const p of z.puestos)
    filas.push({
      codigo_departamento: d.codigo_departamento,
      nombre_departamento: d.nombre_departamento,
      codigo_municipio: m.codigo_municipio,
      nombre_municipio: m.nombre_municipio,
      codigo_zona: z.codigo_zona,
      nombre_zona: z.nombre_zona,
      codigo_puesto: p.codigo_puesto,
      nombre_puesto: p.nombre_puesto,
      mesas: p.mesas,
      id_stand: p.id_stand
    });

  // JSON
  fs.writeFileSync(OUT + '.json', JSON.stringify(deptData, null, 2), 'utf8');

  // Excel
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Puestos');

  const resMap = new Map();
  for (const r of filas) {
    const k = r.codigo_departamento;
    if (!resMap.has(k)) resMap.set(k, { codigo_departamento: k, nombre_departamento: r.nombre_departamento, municipios: new Set(), zonas: new Set(), puestos: 0, mesas: 0 });
    const v = resMap.get(k);
    v.municipios.add(r.codigo_municipio);
    v.zonas.add(r.codigo_zona);
    v.puestos++;
    v.mesas += r.mesas;
  }
  const resumen = [...resMap.values()].map(v => ({ ...v, municipios: v.municipios.size, zonas: v.zonas.size }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Resumen_por_Depto');
  XLSX.writeFile(wb, OUT + '.xlsx');

  log(`\n✅ JSON:  ${OUT}.json`);
  log(`✅ Excel: ${OUT}.xlsx`);
  log(`📊 ${deptData.length} deptos | ${filas.length.toLocaleString()} puestos | ${filas.reduce((s,r)=>s+r.mesas,0).toLocaleString()} mesas`);
}

main().catch(e => { console.error(e); process.exit(1); });
