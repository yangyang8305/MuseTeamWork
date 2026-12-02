import os, sys, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
HTML = open("/tmp/vrf/console-v36-p1p2fix.html.b64", "rb").read()
hp = os.environ.get("HTTPS_PROXY", "")
PROXY = hp.rsplit(":", 1)[0] + ":3130" if hp else None
OP = urllib.request.build_opener(urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))
LIVE = "http://100.126.115.63:8380"
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path == "/console.html":
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(HTML))); self.end_headers(); self.wfile.write(HTML)
        elif self.path.startswith("/api/"):
            try:
                with OP.open(LIVE + self.path, timeout=30) as r:
                    body = r.read()
                    self.send_response(r.status)
                    self.send_header("Content-Type", r.headers.get("Content-Type", "application/json"))
                    self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
            except Exception as e:
                body = str(e).encode()
                self.send_response(502); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        else:
            self.send_response(404); self.end_headers()
    def do_POST(self):
        self.send_response(405); self.end_headers()
port = int(sys.argv[1])
ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
