#!/usr/bin/env python3
"""Minimal static stub server for console stub tests (task #430).

Serves files from the current directory; /api/* returns a minimal
valid JSON state so the console page renders its shell. No tokens,
no network, local only.
"""
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            body = json.dumps({
                "seq": 0, "agents": [], "tasks": [], "inbox": [],
                "usage": {"members": [], "history": []},
                "alerts": [], "reviews": {"pending": [], "decided": []},
            }).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        fs_path = path.lstrip("/") or "console-v44.html"
        try:
            with open(fs_path, "rb") as f:
                body = f.read()
        except FileNotFoundError:
            self.send_response(404)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.send_response(405)
        self.end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1])
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
