#!/usr/bin/env python3
"""Minimal TCP tunnel for ssh ProxyCommand.

Usage: tunnel.py <host>:<port>
Opens an HTTP CONNECT tunnel to <host>:<port> through the egress proxy
(HTTPS_PROXY env, tailnet listener on port 3130, same rule as the fleet
tools), then shuttles bytes between stdin/stdout and the tunnel.
Single-threaded select loop: no threads, so interpreter shutdown is clean.
Credentials, if any, are read from the environment, never stored here.
"""
import base64
import os
import selectors
import socket
import sys
import urllib.parse


def main():
    target = sys.argv[1]
    host, port = target.rsplit(":", 1)
    port = int(port)
    proxy_url = os.environ.get("HTTPS_PROXY", "")
    p = urllib.parse.urlparse(proxy_url)
    proxy_host, proxy_port = p.hostname, 3130  # tailnet listener
    auth = ""
    if p.username:
        creds = urllib.parse.unquote(p.username)
        if p.password:
            creds += ":" + urllib.parse.unquote(p.password)
        auth = "Proxy-Authorization: Basic " + base64.b64encode(creds.encode()).decode() + "\r\n"
    s = socket.create_connection((proxy_host, proxy_port), timeout=20)
    req = ("CONNECT %s:%d HTTP/1.1\r\nHost: %s:%d\r\n%s\r\n" % (host, port, host, port, auth))
    s.sendall(req.encode())
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = s.recv(4096)
        if not chunk:
            print("tunnel: proxy closed connection", file=sys.stderr)
            return 1
        buf += chunk
    status = buf.split(b"\r\n", 1)[0].decode(errors="replace")
    if " 200 " not in status:
        print("tunnel: CONNECT failed:", status, file=sys.stderr)
        return 1

    stdin_fd = sys.stdin.fileno()
    stdout_fd = sys.stdout.fileno()
    s.setblocking(False)
    os.set_blocking(stdin_fd, False)
    os.set_blocking(stdout_fd, False)
    sel = selectors.DefaultSelector()
    sel.register(s, selectors.EVENT_READ, "sock")
    sel.register(stdin_fd, selectors.EVENT_READ, "stdin")
    to_sock = b""
    to_out = b""
    stdin_eof = False
    sock_eof = False
    while True:
        if sock_eof and not to_out:
            break
        if stdin_eof and sock_eof:
            break
        events = sel.select(timeout=30)
        if not events:
            if stdin_eof and not to_sock:
                try:
                    s.shutdown(socket.SHUT_WR)
                except OSError:
                    pass
            continue
        for key, _ in events:
            if key.data == "stdin":
                try:
                    data = os.read(stdin_fd, 65536)
                except BlockingIOError:
                    data = None
                if data == b"":
                    stdin_eof = True
                    sel.unregister(stdin_fd)
                    try:
                        s.shutdown(socket.SHUT_WR)
                    except OSError:
                        pass
                elif data:
                    to_sock += data
            elif key.data == "sock":
                try:
                    data = s.recv(65536)
                except BlockingIOError:
                    data = None
                if data == b"":
                    sock_eof = True
                    sel.unregister(s)
                elif data:
                    to_out += data
        while to_sock:
            try:
                n = s.send(to_sock)
                to_sock = to_sock[n:]
            except BlockingIOError:
                break
            except OSError:
                sock_eof = True
                break
        while to_out:
            try:
                n = os.write(stdout_fd, to_out)
                to_out = to_out[n:]
            except BlockingIOError:
                break
            except OSError:
                return 0
        if stdin_eof and not to_sock and not sock_eof:
            # stdin done; keep draining the socket until it closes
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
