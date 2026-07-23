"""Run the interactive electoral map application."""
from app import app

if __name__ == '__main__':
    print("=" * 60)
    print("  Mapa Electoral de Colombia — Interactive")
    print("  Abrir en: http://localhost:5000")
    print("=" * 60)
    app.run(debug=True, port=5000)
