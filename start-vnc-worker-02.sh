#!/bin/bash
export DISPLAY=:99
for i in $(seq 1 30); do [ -e /tmp/.X11-unix/X99 ] && break; sleep 1; done
x11vnc -display :99 -rfbport 5900 -localhost -forever -shared -o /tmp/x11vnc-worker-02.log &
sleep 1
exec websockify --web /usr/share/novnc 100.126.115.63:6080 localhost:5900
