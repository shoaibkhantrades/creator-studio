#!/usr/bin/env bash
# Start Creator Studio and open it in the browser
cd "$(dirname "$0")"
node --disable-warning=ExperimentalWarning server.js --open
