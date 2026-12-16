// Posts a message every `period` ms (the page changes its title and icon on each).
onmessage = (e) => { setInterval(() => postMessage(Date.now()), e.data); };
