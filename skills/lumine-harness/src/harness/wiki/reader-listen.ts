import type { Server } from 'node:net';

export function validateReaderPort(port: number): void {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('READER_PORT_INVALID');
}

// Only address contention permits automatic port shifting. The same classification
// applies to the daemon's probe and the HTTP server's actual bind.
export async function listenOnLoopback(server: Server, port: number): Promise<number | null> {
  validateReaderPort(port);
  // A restricted Node process can throw on a later tick instead of emitting
  // an error. Older supported runtimes have no network permission switch.
  if (process.permission && process.allowedNodeEnvironmentFlags.has('--allow-net') && !process.permission.has('net')) {
    throw new Error('READER_LISTEN_DENIED');
  }
  return new Promise((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      server.off('listening', onListening);
      if (error.code === 'EADDRINUSE') return resolve(null);
      const denied = error.code === 'EACCES' || error.code === 'EPERM' || error.code === 'ERR_ACCESS_DENIED';
      reject(new Error(denied ? 'READER_LISTEN_DENIED' : 'READER_LISTEN_FAILED', { cause: error }));
    };
    const onListening = () => {
      server.off('error', onError);
      const addr = server.address();
      if (addr && typeof addr !== 'string') return resolve(addr.port);
      server.close();
      reject(new Error('READER_LISTEN_FAILED'));
    };
    server.once('error', onError);
    server.once('listening', onListening);
    try { server.listen(port, '127.0.0.1'); }
    catch (error) {
      server.off('error', onError);
      onError(error as NodeJS.ErrnoException);
    }
  });
}
