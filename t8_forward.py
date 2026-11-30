#!/usr/bin/env python3
"""T8 test relay: listen 127.0.0.1:3130, forward raw bytes to the runtime
egress proxy (host from T8_UPSTREAM_HOST, port 3130). Auth bytes pass
through verbatim from the client; nothing is stored or printed."""
import os
import select
import socket
import sys
import threading

UP = os.environ.get("T8_UPSTREAM_HOST", "localhost")
UP_PORT = 3130
LISTEN = ("127.0.0.1", 3130)


def relay(a, b):
    try:
        while True:
            r, _, _ = select.select([a, b], [], [], 60)
            if not r:
                break
            for s in r:
                data = s.recv(65536)
                if not data:
                    return
                (b if s is a else a).sendall(data)
    except OSError:
        pass
    finally:
        for s in (a, b):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            s.close()


def handle(client):
    try:
        up = socket.create_connection((UP, UP_PORT), timeout=15)
    except OSError as e:
        print(f"forward: upstream connect failed: {e}", file=sys.stderr, flush=True)
        client.close()
        return
    relay(client, up)


srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(LISTEN)
srv.listen(32)
print(f"forward: listening {LISTEN[0]}:{LISTEN[1]} -> {UP}:{UP_PORT}", flush=True)
while True:
    c, _ = srv.accept()
    threading.Thread(target=handle, args=(c,), daemon=True).start()
