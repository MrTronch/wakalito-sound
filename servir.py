from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", 8765), handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Wakalito MIDI: {url}\nCierra esta ventana para detener la app.", flush=True)
        webbrowser.open(url)
        server.serve_forever()

