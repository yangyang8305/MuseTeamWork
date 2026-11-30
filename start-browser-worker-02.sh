#!/bin/bash
export DISPLAY=:99
Xvfb :99 -screen 0 1280x900x24 -nolisten tcp &
sleep 1
exec /home/radxa/fleet-browsers/cft/chrome-linux-arm64/chrome --remote-debugging-port=9223 --remote-debugging-address=127.0.0.1 --user-data-dir=/home/radxa/fleet-browsers/worker-02/profile --no-sandbox --disable-dev-shm-usage --disable-extensions --hide-crash-restore-bubble --mute-audio --no-first-run --window-size=1280,860 https://muse.ai
