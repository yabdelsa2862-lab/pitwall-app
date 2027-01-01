// Browsers slow timers down in a tab nobody is looking at, but not in here.
setInterval(() => postMessage(0), 1000);
