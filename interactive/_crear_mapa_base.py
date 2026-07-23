"""
Script para preparar/regenerar los datos del mapa interactivo.
Ejecutar cuando se actualice el archivo fuente Puestos cruzados.xlsx
o puestos_votacion_colombia.json

Uso:
    python _crear_mapa_base.py
"""

import json
import os
import shutil
import unicodedata

SRC = r'C:\Users\ACER NITRO\Downloads\puestos de votación'
DST = os.path.join(SRC, 'interactive', 'static', 'data')


def normalize(s):
    s = unicodedata.normalize('NFKD', s).encode('ASCII', 'ignore').decode('ASCII')
    s = s.upper().strip()
    for ch in '.,:;-()/':
        s = s.replace(ch, ' ')
    return ' '.join(s.split())


def build_department_data():
    """Build departamentos.json from puestos_votacion_colombia.json"""
    src_file = os.path.join(SRC, 'puestos_votacion_colombia.json')
    if not os.path.exists(src_file):
        raise FileNotFoundError(f"No se encuentra: {src_file}")

    with open(src_file, encoding='utf-8') as f:
        data = json.load(f)

    dept_list = []
    for dept in data:
        dc = dept['codigo_departamento']
        dept_total = 0
        muns = []
        for mun in dept['municipios']:
            full_code = dc + mun['codigo_municipio']
            mun_total = sum(p['mesas'] for z in mun['zonas'] for p in z['puestos'])
            muns.append({
                'codigo': full_code,
                'nombre': mun['nombre_municipio'],
                'mesas': mun_total,
            })
            dept_total += mun_total

        dept_list.append({
            'codigo': dc,
            'nombre': dept['nombre_departamento'],
            'mesas': dept_total,
            'municipios': muns,
        })

    os.makedirs(DST, exist_ok=True)
    with open(os.path.join(DST, 'departamentos.json'), 'w', encoding='utf-8') as f:
        json.dump(dept_list, f, ensure_ascii=False, indent=2)

    print(f"departamentos.json: {len(dept_list)} deptos, {sum(d['mesas'] for d in dept_list)} mesas totales")
    return dept_list


def merge_geojson(dept_list, geo_type):
    """Merge values into GeoJSON by matching name."""
    # Build name → value map
    val_map = {}
    for d in dept_list:
        val_map[normalize(d['nombre'])] = d['mesas']
        for m in d['municipios']:
            val_map[normalize(m['nombre'])] = m['mesas']

    geo_file = os.path.join(DST, f'{geo_type}.geojson')
    if not os.path.exists(geo_file):
        print(f"Copiando GeoJSON base para {geo_type}...")
        shutil.copy2(os.path.join(os.environ['TEMP'], f'{geo_type}.geojson'), geo_file)

    with open(geo_file, encoding='utf-8') as f:
        geo = json.load(f)

    if geo_type == 'dptos':
        name_prop = 'DPTO_CNMBR'
    else:
        name_prop = 'MPIO_CNMBR'

    matched = 0
    for feat in geo['features']:
        gname = normalize(feat['properties'][name_prop])
        val = val_map.get(gname, 0)
        if val == 0:
            for k, v in val_map.items():
                if k in gname or gname in k:
                    val = v
                    break
        feat['properties']['mesas'] = val
        if val > 0:
            matched += 1

    with open(geo_file, 'w', encoding='utf-8') as f:
        json.dump(geo, f, ensure_ascii=False)

    print(f"{geo_type}.geojson: {matched}/{len(geo['features'])} features matched")
    return matched


def build_ns_data(data):
    """Build norte_santander.json with full zone data."""
    ns = None
    for dept in data:
        if 'NORTE' in dept['nombre_departamento'].upper():
            ns = dept
            break
    if not ns:
        print("Norte de Santander no encontrado!")
        return

    ns_full = {
        'codigo': ns['codigo_departamento'],
        'nombre': 'Norte de Santander',
        'mesas': 0,
        'municipios': []
    }
    for m in ns['municipios']:
        mun_data = {'codigo': ns['codigo_departamento'] + m['codigo_municipio'], 'nombre': m['nombre_municipio'], 'zonas': []}
        mun_total = 0
        for z in m['zonas']:
            z_total = sum(p['mesas'] for p in z['puestos'])
            mun_total += z_total
            puestos_list = [{'nombre': p['nombre_puesto'], 'mesas': p['mesas']} for p in z['puestos']]
            mun_data['zonas'].append({'codigo': z['codigo_zona'], 'nombre': z['nombre_zona'], 'mesas': z_total, 'puestos': puestos_list})
        mun_data['mesas'] = mun_total
        ns_full['municipios'].append(mun_data)
        ns_full['mesas'] += mun_total

    with open(os.path.join(DST, 'norte_santander.json'), 'w', encoding='utf-8') as f:
        json.dump(ns_full, f, ensure_ascii=False, indent=2)
    print(f"norte_santander.json: {ns_full['mesas']} mesas, {len(ns_full['municipios'])} municipios")


def build_ns_geojson():
    """Filter mpios.geojson to only Norte de Santander (DANE code 54)."""
    with open(os.path.join(DST, 'mpios.geojson'), encoding='utf-8') as f:
        geo = json.load(f)

    ns_features = [f for f in geo['features'] if f['properties']['DPTO_CCDGO'] == '54']

    # Fix names: alias mapping
    ALIASES = {'SAN JOSE DE CUCUTA': 'CUCUTA'}

    with open(os.path.join(DST, 'norte_santander.json'), encoding='utf-8') as f:
        ns_data = json.load(f)

    data_map = {}
    for m in ns_data['municipios']:
        data_map[normalize(m['nombre'])] = m['mesas']

    for feat in ns_features:
        gname = normalize(feat['properties']['MPIO_CNMBR'])
        val = data_map.get(gname, 0)
        if val == 0:
            alias = ALIASES.get(gname)
            if alias:
                val = data_map.get(normalize(alias), 0)
        if val == 0:
            for dn, dv in data_map.items():
                if dn in gname or gname in dn:
                    val = dv
                    break
        feat['properties']['mesas'] = val

    ns_geo = {'type': 'FeatureCollection', 'features': ns_features}
    with open(os.path.join(DST, 'mpios_ns.geojson'), 'w', encoding='utf-8') as f:
        json.dump(ns_geo, f, ensure_ascii=False)
    print(f"mpios_ns.geojson: {len(ns_features)} municipios")


if __name__ == '__main__':
    print("Preparando datos del mapa interactivo...")

    src_file = os.path.join(SRC, 'puestos_votacion_colombia.json')
    with open(src_file, encoding='utf-8') as f:
        raw_data = json.load(f)

    dept_list = build_department_data()
    merge_geojson(dept_list, 'dptos')
    merge_geojson(dept_list, 'mpios')
    build_ns_data(raw_data)
    build_ns_geojson()
    print("Listo! Todos los datos estan actualizados.")
