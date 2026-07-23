import json
import os
import unicodedata
from flask import Flask, jsonify, render_template

app = Flask(__name__)

DATA_DIR = os.path.join(app.static_folder, 'data')
ROOT_DIR = os.path.dirname(app.root_path)


def _norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ASCII', 'ignore').decode('ASCII').upper().strip()
    for ch in ',.:;()-/':
        s = s.replace(ch, ' ')
    return ' '.join(s.split())


# ── Load data at startup ──────────────────────────────────────────────────────
with open(os.path.join(DATA_DIR, 'dptos.geojson'), encoding='utf-8') as f:
    dptos_geojson = json.load(f)

with open(os.path.join(DATA_DIR, 'mpios.geojson'), encoding='utf-8') as f:
    mpios_geojson = json.load(f)

with open(os.path.join(DATA_DIR, 'departamentos.json'), encoding='utf-8') as f:
    departamentos = json.load(f)

with open(os.path.join(DATA_DIR, 'norte_santander.json'), encoding='utf-8') as f:
    ns_data = json.load(f)

with open(os.path.join(DATA_DIR, 'mpios_ns.geojson'), encoding='utf-8') as f:
    mpios_ns_geojson = json.load(f)

# Build name -> DANE code mapping from GeoJSON
_name_to_dane = {}
for feat in dptos_geojson['features']:
    _name_to_dane[_norm(feat['properties']['DPTO_CNMBR'])] = feat['properties']['DPTO_CCDGO']

_ALIASES = {
    'NORTE DE SANTANDER': 'NORTE DE SAN',
    'VALLE DEL CAUCA': 'VALLE',
    'ARCHIPIELAGO DE SAN ANDRES PROVIDENCIA Y SANTA CATALINA': 'SAN ANDRES',
}
for _geo, _alias in _ALIASES.items():
    _gk = _norm(_geo)
    if _gk in _name_to_dane:
        _name_to_dane[_norm(_alias)] = _name_to_dane[_gk]

# Load full data keyed by DANE code
with open(os.path.join(ROOT_DIR, 'puestos_votacion_colombia.json'), encoding='utf-8') as f:
    _raw = json.load(f)

dptos_full = {}
for d in _raw:
    dane = _name_to_dane.get(_norm(d['nombre_departamento']))
    if dane:
        d['codigo_departamento'] = dane
        dptos_full[dane] = d


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/norte-santander')
def page_norte_santander():
    return render_template('norte_santander.html')


@app.route('/api/departamentos')
def api_departamentos():
    return jsonify(departamentos)


@app.route('/api/geojson/departamentos')
def api_geojson_dptos():
    return jsonify(dptos_geojson)


@app.route('/api/geojson/municipios')
def api_geojson_mpios():
    return jsonify(mpios_geojson)


@app.route('/api/departamento/<codigo>')
def api_departamento(codigo):
    for d in departamentos:
        if d['codigo'] == codigo:
            return jsonify(d)
    return jsonify({'error': 'not found'}), 404


@app.route('/api/norte-santander')
def api_norte_santander():
    for d in departamentos:
        if 'NORTE DE SAN' in d['nombre'].upper():
            return jsonify(d)
    return jsonify({'error': 'not found'}), 404


@app.route('/api/norte-santander/completo')
def api_ns_completo():
    return jsonify(ns_data)


@app.route('/api/geojson/norte-santander')
def api_geojson_ns():
    return jsonify(mpios_ns_geojson)


@app.route('/api/departamento/<codigo>/completo')
def api_departamento_completo(codigo):
    dept = dptos_full.get(codigo)
    if not dept:
        return jsonify({'error': 'not found'}), 404
    return jsonify(dept)


# Pre-build municipios by department for fast lookup
_mpios_by_dept = {}
for _feat in mpios_geojson['features']:
    _d = _feat['properties']['DPTO_CCDGO']
    _mpios_by_dept.setdefault(_d, []).append(_feat)


@app.route('/api/geojson/municipios/<dept_code>')
def api_geojson_mpios_dept(dept_code):
    feats = _mpios_by_dept.get(dept_code, [])
    return jsonify({'type': 'FeatureCollection', 'features': feats})


if __name__ == '__main__':
    app.run(debug=True, port=5000)
