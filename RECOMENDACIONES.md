{
  "proyecto": "Mapa Electoral de Colombia — Mesas de Votacion",
  "version": "1.0.0",
  "stack": {
    "backend": "Flask 3.x + Python 3.11",
    "frontend": "Vanilla JS + Leaflet 1.9.4",
    "datos": "GeoJSON DANE + Excel puestos de votacion"
  },
  "rutas_api": {
    "GET /": "Mapa Nacional (index.html)",
    "GET /api/departamentos": "Resumen de todos los deptos [{codigo, nombre, mesas, municipios}]",
    "GET /api/geojson/departamentos": "GeoJSON con poligonos de 33 departamentos",
    "GET /api/geojson/municipios": "GeoJSON con poligonos de ~1120 municipios",
    "GET /api/geojson/municipios/<dept_code>": "GeoJSON filtrado por departamento (usado en mapa municipal)",
    "GET /api/departamento/<codigo>/completo": "Datos completos de un depto con drilldown municipio > zona > puesto",
    "GET /api/norte-santander/completo": "Endpoint legacy para Norte de Santander",
    "GET /api/geojson/norte-santander": "GeoJSON de municipios de Norte de Santander"
  },
  "archivos_clave": {
    "interactive/app.py": "Backend Flask — carga datos, sirve API y templates",
    "interactive/templates/index.html": "Template unico con 3 tabs (nacional, departamental, municipal)",
    "interactive/static/js/main.js": "Logica frontend completa — estado global, tabs, drilldown, mapa",
    "interactive/static/css/style.css": "Estilos — tabs, tarjetas, arbol drilldown, responsive",
    "interactive/static/data/dptos.geojson": "Poligonos DANE de departamentos (~2.5 MB)",
    "interactive/static/data/mpios.geojson": "Poligonos DANE de municipios (~14 MB)",
    "interactive/static/data/departamentos.json": "Resumen de deptos con mesas (regenerado desde Excel con codigos DANE)",
    "puestos_votacion_colombia.json": "Datos fuente completos con jerarquia dept > mun > zona > puesto (~3.3 MB)",
    "puestos 2.xlsx": "Excel fuente con columnas DEPARTAMENTO, ID DEPARTAMENTO (DANE), ID MUNICIPIO, MUNICIPIO, ID ZONA, ZONA, ID PUESTO, PUESTO, mesas, direccion",
    "_crear_mapa_base.py": "Script para regenerar datos del mapa desde el JSON fuente"
  },
  "configuracion_por_campana": {
    "descripcion": "Segun la necesidad de la campana, se puede servir una version reducida de la app",
    "solo_un_departamento": {
      "ejemplo": "Campana solo en Antioquia",
      "que_cambiar": [
        "Ocultar tabs 'departamental' y 'municipal' en index.html (o eliminarlos del HTML)",
        "Modificar main.js: iniciar con tab='departamental' y auto-seleccionar el depto (cambiar codigo '54' por el DANE del depto)",
        "Opcional: eliminar carga de mpios.geojson completo (14 MB) si no se usa mapa municipal",
        "Opcional: pre-filtrar dptos_full en app.py para que solo contenga el depto requerido (reduce memoria)"
      ],
      "parametrizable": {
        "DEPARTAMENTO_CODIGO": "05",
        "DEPARTAMENTO_NOMBRE": "Antioquia"
      }
    },
    "solo_un_municipio": {
      "ejemplo": "Campana solo en Cucuta",
      "que_cambiar": [
        "Eliminar tabs 'nacional' y 'departamental' del HTML",
        "Modificar main.js: iniciar con tab='municipal', depto default y municipio default predefinidos",
        "Ocultar dropdown de departamento en mapa municipal (forzar el depto fijo)",
        "Ocultar dropdown de municipio o dejarlo con un solo valor",
        "Pre-filtrar datos en app.py para solo servir el municipio requerido"
      ],
      "parametrizable": {
        "DEPARTAMENTO_CODIGO": "54",
        "MUNICIPIO_CODIGO": "54001",
        "MUNICIPIO_NOMBRE": "Cucuta"
      }
    },
    "solo_mapa_nacional": {
      "ejemplo": "App publica de consulta general",
      "que_cambiar": [
        "Eliminar tabs 'departamental' y 'municipal' del HTML",
        "Eliminar referencias a esos tabs en main.js",
        "No cargar mpios.geojson (ahorra 14 MB)",
        "No cargar puestos_votacion_colombia.json (ahorra 3.3 MB, solo necesita departamentos.json)"
      ]
    }
  },
  "recomendaciones_arquitectura": {
    "parametrizacion": [
      "Crear un archivo config.json o variables de entorno para: DEPARTAMENTO_DEFAULT, MUNICIPIO_DEFAULT, TABS_HABILITADOS (array con los tabs activos)",
      "El frontend lee la config desde un endpoint /api/config",
      "El backend ajusta que datos cargar segun la config",
      "Esto permite armar builds especificas sin tocar codigo por campana"
    ],
    "rendimiento": [
      "mpios.geojson (14 MB) solo cargarlo si el tab municipal esta habilitado y bajo demanda (/api/geojson/municipios/<dept>)",
      "puestos_votacion_colombia.json (3.3 MB) solo si se necesita drilldown completo. Para resumen usar departamentos.json (~30 KB)",
      "Considerar gzip en Flask (nativo con Waitress/Gunicorn en produccion)",
      "Cachear GeoJSON en memoria del servidor (ya se hace en app.py con variables globales)",
      "Si la app es solo consulta, servir los GeoJSON como archivos estaticos pre-comprimidos (.gz)"
    ],
    "produccion": [
      "NO usar flask run en debug. Usar Waitress (Windows) o Gunicorn (Linux): waitress-serve --port=5000 app:app",
      "Agregar headers CORS si se consume desde otro dominio",
      "Servir estaticos con CDN o al menos con cache headers (max-age)",
      "Considerar empaquetar con PyInstaller si se distribuye como app de escritorio"
    ],
    "seguridad": [
      "Los datos son publicos (mesas de votacion), no requieren autenticacion",
      "Si se agregan datos sensibles (direcciones exactas, telefonos), proteger con JWT o API key",
      "Validar parametros de entrada en los endpoints (<codigo> debe ser numerico de 2 digitos)"
    ],
    "mobile": [
      "El CSS ya incluye responsive con panel-toggle para moviles",
      "En pantallas < 768px el panel lateral se oculta y se muestra con boton hamburguesa",
      "Leaflet funciona bien en moviles con touch events",
      "Considerar reducir el peso del GeoJSON con simplificacion de poligonos (mapshaper.org) para 3G"
    ]
  },
  "flujo_de_datos": {
    "origen": "puestos 2.xlsx (Excel con datos scrapeados de la Registraduria)",
    "procesamiento": [
      "1. _crear_mapa_base.py genera departamentos.json desde puestos_votacion_colombia.json",
      "2. El mismo script fusiona mesas en dptos.geojson y mpios.geojson (desde %TEMP%)",
      "3. ACTUALIZACION: ahora departamentos.json se regenera directo desde puestos 2.xlsx con codigos DANE",
      "4. app.py carga todo en memoria al iniciar y construye el mapeo de codigos DANE"
    ],
    "actualizacion_de_datos": [
      "Reemplazar puestos_votacion_colombia.json con nuevos datos del scraper",
      "Actualizar puestos 2.xlsx con los nuevos datos",
      "Ejecutar script de regeneracion de departamentos.json",
      "Ejecutar script de actualizacion de mesas en los GeoJSON",
      "Reiniciar Flask"
    ]
  },
  "personalizacion_frontend": {
    "colores": "Variables CSS en :root de style.css (--navy, --gold, --red, etc.)",
    "tipografia": "Inter desde Google Fonts. Para offline, empaquetar la fuente",
    "logo": "El icono de bandera en tabs se puede reemplazar por imagen de campana o partido",
    "textos": "Todos los textos estan en los templates HTML y en main.js (funcion displayName)"
  }
}
