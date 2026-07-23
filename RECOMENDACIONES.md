# Mapa Electoral de Colombia — Guía de Integración

**Versión 1.0** · Flask 3 + Leaflet 1.9.4 · Datos: GeoJSON DANE + Excel Registraduría

---

## Índice

1. [¿Qué hace esta app?](#qué-hace-esta-app)
2. [Endpoints de la API](#endpoints-de-la-api)
3. [Archivos del proyecto](#archivos-del-proyecto)
4. [Cómo adaptar por tipo de campaña](#cómo-adaptar-por-tipo-de-campaña)
5. [Recomendaciones de arquitectura](#recomendaciones-de-arquitectura)
6. [Flujo de datos](#flujo-de-datos)
7. [Puesta en producción](#puesta-en-producción)
8. [Personalización visual](#personalización-visual)

---

## ¿Qué hace esta app?

Mapa interactivo de Colombia con los puestos de votación de la Registraduría Nacional. Tiene **3 modos** accesibles desde tabs en la barra superior:

| Tab | Descripción | Interacción |
|-----|-------------|-------------|
| **Mapa Nacional** | Vista completa del país con los 33 departamentos coloreados por cantidad de mesas | Click en un departamento → lo resalta (sin zoom) y despliega el árbol de detalle |
| **Mapa Departamental** | Un departamento a la vez, con zoom automático | Dropdown para elegir depto. Por defecto: Norte de Santander |
| **Mapa Municipal** | Un municipio específico dentro de su departamento | Doble dropdown (depto + municipio). El municipio se resalta en rojo sobre el mapa. Por defecto: Norte de Santander + Cúcuta |

En los tres modos, al seleccionar se muestran **tarjetas** con mesas totales y municipios/zonas, y un **árbol expandible** que desglosa:

```
Departamento
 └─ Municipio (ordenado por mesas)
     └─ Zona (ordenado por código)
         └─ Puesto → X mesas
```

---

## Endpoints de la API

| Método | Ruta | Devuelve |
|--------|------|----------|
| `GET` | `/` | Template HTML con los 3 tabs |
| `GET` | `/api/departamentos` | Resumen de los 33 deptos: `[{codigo, nombre, mesas, municipios[]}]` |
| `GET` | `/api/departamento/<codigo>/completo` | Datos completos de un depto con jerarquía `municipio → zona → puesto` |
| `GET` | `/api/geojson/departamentos` | GeoJSON con polígonos de los 33 departamentos (~2.5 MB) |
| `GET` | `/api/geojson/municipios` | GeoJSON con polígonos de ~1,120 municipios (~14 MB) |
| `GET` | `/api/geojson/municipios/<dept_code>` | GeoJSON filtrado: solo municipios de un departamento |
| `GET` | `/api/geojson/norte-santander` | Legacy: GeoJSON de municipios de Norte de Santander |
| `GET` | `/api/norte-santander/completo` | Legacy: datos completos de Norte de Santander |

> **Nota:** Los códigos de departamento son los oficiales DANE de 2 dígitos (`05` = Antioquia, `11` = Bogotá, `54` = Norte de Santander, etc.).

---

## Archivos del proyecto

### Backend
| Archivo | Rol |
|---------|-----|
| `interactive/app.py` | Servidor Flask. Carga datos en memoria al iniciar, sirve todos los endpoints. |
| `interactive/run.py` | Entry point de desarrollo. Ejecutar con `python run.py`. |

### Frontend
| Archivo | Rol |
|---------|-----|
| `interactive/templates/index.html` | Template único con los 3 tabs. Carga Leaflet desde CDN. |
| `interactive/static/js/main.js` | Toda la lógica: estado global, renderizado de mapa, tabs, drilldown tree. |
| `interactive/static/css/style.css` | Estilos: tabs, tarjetas, árbol, colores, responsive mobile. |

### Datos
| Archivo | Peso | Contenido |
|---------|------|-----------|
| `interactive/static/data/dptos.geojson` | ~2.5 MB | Polígonos DANE de 33 departamentos |
| `interactive/static/data/mpios.geojson` | ~14 MB | Polígonos DANE de ~1,120 municipios |
| `interactive/static/data/departamentos.json` | ~30 KB | Resumen: códigos DANE, nombres, mesas, lista de municipios |
| `puestos_votacion_colombia.json` | ~3.3 MB | Datos fuente completos con jerarquía dept → mun → zona → puesto |
| `puestos 2.xlsx` | — | Excel fuente del scraper con columnas: DEPARTAMENTO, ID DEPARTAMENTO (DANE), ID MUNICIPIO, MUNICIPIO, ZONA, PUESTO, mesas, dirección |
| `_crear_mapa_base.py` | — | Script para regenerar `departamentos.json` y actualizar mesas en los GeoJSON |

---

## Cómo adaptar por tipo de campaña

No todas las campañas necesitan los 3 mapas. Acá va cómo recortar la app según lo que necesités.

### Opción A: Solo un departamento

_Ejemplo: campaña en Antioquia._

1. En `index.html`, dejá solo el tab **Mapa Departamental** (borrá los otros dos `<button>` del `div.tab-bar`)
2. En `main.js`, función `switchTab`, cambiá el código default de `'54'` por el DANE del depto:

   ```js
   // Buscá esta línea y cambiá '54' por el código que necesités
   el.deptFilterSelect.value = '05';  // Antioquia
   ```

3. Opcional: en `app.py`, filtrá `dptos_full` para solo cargar ese depto (reduce ~3 MB de memoria).
4. Opcional: no cargues `mpios.geojson` (14 MB) si no usás el mapa municipal.

### Opción B: Solo un municipio

_Ejemplo: campaña en Cúcuta._

1. En `index.html`, dejá solo el tab **Mapa Municipal**.
2. En `main.js`, función `switchTab`, cambiá depto y municipio default:

   ```js
   // Buscá el setTimeout del tab 'municipal' y cambiá:
   var nsCode = '54';       // Código DANE del depto
   var cucutaCode = '54001'; // Código completo del municipio (depto + mun)
   ```

3. Opcional: ocultá el dropdown de departamento en el HTML (o deshabilitarlo) si la campaña es fija.
4. Opcional: en `app.py`, filtrá datos para solo servir ese municipio.

### Opción C: Solo mapa nacional

_Ejemplo: app de consulta pública general._

1. Dejá solo el tab **Mapa Nacional** en el HTML.
2. Eliminá los otros dos tabs del `switchTab` en `main.js`.
3. No necesitás cargar `mpios.geojson` ni `puestos_votacion_colombia.json` — solo `departamentos.json` (30 KB).

---

## Recomendaciones de arquitectura

### Parametrización por campaña

Para no tocar código en cada campaña, creá un archivo `config.json`:

```json
{
  "tabs_habilitados": ["nacional", "departamental", "municipal"],
  "departamento_default": "54",
  "municipio_default": "54001",
  "mostrar_zoom_nacional": false
}
```

Agregá un endpoint en `app.py`:

```python
@app.route('/api/config')
def api_config():
    return jsonify(config)
```

Y en `main.js`, al iniciar, fetcheá `/api/config` para configurar los tabs y valores default.

### Orden de carga de datos

- **Siempre:** `departamentos.json` (30 KB) — necesario para stats y dropdowns.
- **Bajo demanda:** `puestos_votacion_colombia.json` (3.3 MB) — solo al hacer drilldown.
- **Bajo demanda:** `mpios.geojson` filtrado por depto — solo en mapa municipal.

El backend ya cachea todo en memoria al iniciar (variables globales en `app.py`).

---

## Puesta en producción

### Servidor

**No usar `flask run --debug` en producción.** Usar un servidor WSGI:

```bash
# Windows
pip install waitress
waitress-serve --port=5000 app:app

# Linux
pip install gunicorn
gunicorn -b 0.0.0.0:5000 app:app
```

### Rendimiento

- Los GeoJSON ya se cachean en memoria. Si el servidor tiene poca RAM, filtrá `mpios.geojson` por departamento en vez de cargar los 14 MB completos.
- Habilitá compresión gzip en el servidor WSGI.
- Agregá headers de cache para archivos estáticos (`max-age=86400` para CSS/JS, `max-age=3600` para GeoJSON).
- Para redes móviles (3G), simplificá los polígonos con [mapshaper.org](https://mapshaper.org) antes de servir.

### CORS

Si la app se consume desde otro dominio, agregá en `app.py`:

```python
from flask_cors import CORS
CORS(app)
```

### App de escritorio

Para distribuir como `.exe`:

```bash
pip install pyinstaller
pyinstaller --onefile --add-data "templates;templates" --add-data "static;static" run.py
```

### Seguridad

- Los datos de mesas de votación son públicos. No se requiere autenticación.
- Si agregás datos sensibles (direcciones, teléfonos), usá JWT o API keys.
- Validá que los parámetros `<codigo>` en las rutas sean numéricos de 2 dígitos.

### Mobile

La app ya es responsive:
- En pantallas **< 768px**, el panel lateral se oculta. Aparece un botón hamburguesa `☰` para mostrarlo.
- Leaflet soporta touch events nativamente.
- Las tarjetas y el árbol se adaptan al ancho de la pantalla.

---

## Flujo de datos

### Origen

Los datos vienen del scraper que extrae información de la página de la Registraduría Nacional. Se almacenan en `puestos 2.xlsx`.

### Procesamiento

1. El scraper (`scraper-puestos.js` o `explorar_puestos.ipynb`) genera `puestos_votacion_colombia.json`.
2. `_crear_mapa_base.py` genera `departamentos.json` y fusiona las mesas en los GeoJSON.
3. `app.py` carga todo en memoria al iniciar y construye el mapeo de nombres a códigos DANE.

### Actualizar datos

Cuando lleguen nuevos datos del scraper:

1. Reemplazá `puestos_votacion_colombia.json` con el nuevo archivo.
2. Actualizá `puestos 2.xlsx` con los nuevos datos (o generá uno nuevo desde el JSON).
3. Regenerá `departamentos.json`:

   ```bash
   python _crear_mapa_base.py
   ```

   O desde el Excel:

   ```bash
   python -c "
   import openpyxl, json
   # aggregate by dept and mun and write departamentos.json
   "
   ```

4. Actualizá las mesas en los GeoJSON con el script que ya existe o el comando equivalente.
5. Reiniciá Flask.

---

## Personalización visual

### Colores

Editá las variables CSS en `:root` dentro de `style.css`:

```css
--navy: #0A2463;       /* Color principal (títulos, tarjetas, borde seleccionado) */
--navy-light: #1A3A7A; /* Gradiente de tarjetas */
--gold: #D4A843;       /* Acentos y números en tarjetas */
--red: #CE1126;        /* Municipio seleccionado en mapa municipal */
--bg: #F5F3EF;         /* Fondo general */
```

### Tipografía

La app usa **Inter** desde Google Fonts. Para uso offline, descargá la fuente y servila desde `static/fonts/`.

### Logo / Icono

Los tabs usan emojis (`🇨🇴`, `🗺️`, `📍`). Reemplazalos en `index.html` por imágenes o íconos de tu campaña.

### Textos

Los nombres de departamentos se formatean en la función `displayName()` en `main.js`. Ahí podés ajustar mayúsculas, tildes o nombres alternativos.

---

## Resumen rápido

| Necesidad | Qué tocar |
|-----------|-----------|
| Cambiar depto/municipio default | `main.js` → función `switchTab` |
| Quitar tabs | `index.html` → borrar `<button>` del `div.tab-bar` |
| Cambiar colores | `style.css` → variables `:root` |
| Nuevos datos | Reemplazar JSON/Excel y correr script de regeneración |
| Producción | Usar Waitress/Gunicorn en vez de `flask run` |
| Mismo código, varias campañas | Crear `config.json` + endpoint `/api/config` |
