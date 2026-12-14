let worker; let seq = 0; const pending = new Map();

function start() {
  worker = new Worker(new URL('./gis.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id); pending.delete(data.id);
    if (data.error) p?.reject(new Error(data.error)); else p?.resolve(data.result);
  };
  worker.onerror = () => {
    for (const p of pending.values()) p.reject(new Error('The analysis worker stopped, possibly because it ran out of memory. Lower the cell limit in Settings and try again.'));
    pending.clear(); worker.terminate(); worker = null;
  };
}
/** Call a function in the GIS worker so the map and forms stay responsive. */
export function gis(fn, args) {
  if (!worker) start();
  return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); worker.postMessage({ id, fn, args }); });
}
