"""Serve the static site locally with the same custom 404 entry as GitHub Pages."""
import argparse
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "web"


class PagesHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}

    def send_error(self, code, message=None, explain=None):
        if code != HTTPStatus.NOT_FOUND:
            return super().send_error(code, message, explain)
        page = (WEB / "404.html").read_bytes()
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(page)


if __name__ == "__main__":
    api = argparse.ArgumentParser(description=__doc__)
    api.add_argument("--port", type=int, default=8080)
    args = api.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), partial(PagesHandler, directory=str(WEB))) as server:
        server.serve_forever()
