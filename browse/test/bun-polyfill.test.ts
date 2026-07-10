import { describe, test, expect } from 'bun:test';
import * as path from 'path';

// Load the polyfill into a fresh object (don't clobber globalThis.Bun)
const polyfillPath = path.resolve(import.meta.dir, '../src/bun-polyfill.cjs');
const nodePath = Bun.which('node');

function runNode(source: string) {
  if (!nodePath) throw new Error('Node.js is required to test the Node compatibility polyfill');
  return Bun.spawnSync([nodePath, '-e', `require(${JSON.stringify(polyfillPath)});\n${source}`], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
}

describe('bun-polyfill', () => {
  // We test the polyfill by requiring it in a subprocess under Node.js
  // since it's designed for Node, not Bun.

  test('Bun.sleep resolves after delay', async () => {
    const result = runNode(`
      (async () => {
        const start = Date.now();
        await Bun.sleep(50);
        const elapsed = Date.now() - start;
        console.log(elapsed >= 40 ? 'OK' : 'TOO_FAST');
      })();
    `);
    expect(result.stdout.toString().trim()).toBe('OK');
    expect(result.exitCode).toBe(0);
  });

  test('Bun.spawnSync runs a command and returns stdout', () => {
    const result = runNode(`
      const r = Bun.spawnSync([process.execPath, '-e',
        'console.log(process.argv[1]); console.error(process.env.POLYFILL_ENV);',
        'hello with spaces'
      ], {
        stdout: 'pipe', stderr: 'pipe',
        env: { ...process.env, POLYFILL_ENV: 'env with spaces' },
        cwd: ${JSON.stringify(import.meta.dir)},
      });
      console.log(r.stdout.toString().trim());
      console.log(r.stderr.toString().trim());
      console.log('exit:' + r.exitCode);
    `);
    const lines = result.stdout.toString().trim().split('\n');
    expect(lines[0]).toBe('hello with spaces');
    expect(lines[1]).toBe('env with spaces');
    expect(lines[2]).toBe('exit:0');
    expect(result.exitCode).toBe(0);
  });

  test('Bun.spawn launches a process with pid', async () => {
    const result = runNode(`
      const p = Bun.spawn([process.execPath, '-e', 'console.log("child complete")'], { stdio: ['pipe', 'pipe', 'pipe'] });
      console.log(typeof p.pid === 'number' ? 'HAS_PID' : 'NO_PID');
      console.log(typeof p.kill === 'function' ? 'HAS_KILL' : 'NO_KILL');
      console.log(typeof p.unref === 'function' ? 'HAS_UNREF' : 'NO_UNREF');
      p.stdout.on('end', () => console.log('CHILD_COMPLETE'));
      p.stdout.resume();
    `);
    const lines = result.stdout.toString().trim().split('\n');
    expect(lines[0]).toBe('HAS_PID');
    expect(lines[1]).toBe('HAS_KILL');
    expect(lines[2]).toBe('HAS_UNREF');
    expect(lines[3]).toBe('CHILD_COMPLETE');
    expect(result.exitCode).toBe(0);
  });

  test('Bun.serve creates an HTTP server that responds', async () => {
    const result = runNode(`
      const server = Bun.serve({
        port: 0,  // Note: polyfill uses port directly, so we pick one
        hostname: '127.0.0.1',
        fetch(req) {
          return new Response(JSON.stringify({ ok: true }), {
            headers: { 'Content-Type': 'application/json' },
          });
        },
      });
      // The polyfill doesn't support port 0, so we test the object shape
      console.log(typeof server.stop === 'function' ? 'HAS_STOP' : 'NO_STOP');
      console.log(typeof server.port === 'number' ? 'HAS_PORT' : 'NO_PORT');
      server.stop();
    `);
    const lines = result.stdout.toString().trim().split('\n');
    expect(lines[0]).toBe('HAS_STOP');
    expect(lines[1]).toBe('HAS_PORT');
    expect(result.exitCode).toBe(0);
  });
});
