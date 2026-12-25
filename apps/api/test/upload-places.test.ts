import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo, type Socket } from 'node:net';
import type { Request, Response } from 'express';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UploadPlaces } from '../src/files/upload.guard.js';

let server: Server;
let places: UploadPlaces;
let sockets: Socket[];
beforeEach(async () => {
  places = new UploadPlaces({ TRUST_PROXY: '10.0.0.1' });
  sockets = [];
  server = createServer((req, res) => {
    const [, user = '', ip] = req.url!.split('/');
    Object.assign(req, { ip });
    try { places.take(user, req as Request, res as unknown as Response); } catch { res.writeHead(429).end(); return; }
    req.on('error', () => undefined).resume().on('end', () => { if (!req.url!.endsWith('/think')) res.end('ok'); });
  });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
});
afterEach(() => { for (const s of sockets) s.destroy(); server.close(); });

/** An upload that has announced 1 MB and sent `sent` bytes of it. */
function upload(path: string, sent = 10, size = 1024 * 1024) {
  const s = connect((server.address() as AddressInfo).port, '127.0.0.1');
  sockets.push(s);
  const state = { answer: '', closed: false, socket: s };
  s.on('data', (d) => { state.answer += String(d); }).on('close', () => { state.closed = true; }).on('error', () => undefined);
  s.write(`POST ${path} HTTP/1.1\r\nHost: x\r\nContent-Length: ${size}\r\n\r\n${'x'.repeat(sent)}`);
  return state;
}
const pause = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

it('takes the place back from an upload that crawls', async () => {
  places.patience = 60;
  const slow = [1, 2, 3].map(() => upload('/ann/1.1.1.1'));
  await vi.waitFor(() => expect(slow.every((u) => u.closed)).toBe(true));
  const next = upload('/ann/1.1.1.1', 100, 100);
  await vi.waitFor(() => expect(next.answer).toContain('200 OK'));
});

it('leaves one alone that keeps moving, or that has arrived and is being worked on', async () => {
  places.patience = 60;
  const moving = upload('/ann/1.1.1.1', 1000);
  const feed = setInterval(() => moving.socket.write('x'.repeat(2000)), 10);
  const done = upload('/ben/1.1.1.1/think', 100, 100);
  await pause(400);
  clearInterval(feed);
  expect([moving.closed, done.closed]).toEqual([false, false]);
});

it('lets no single person or address take every place', async () => {
  const one = ['ann', 'ann', 'ann', 'ben', 'ben', 'ben'].map((u) => upload(`/${u}/1.1.1.1`));
  await pause(50);
  const refused = [upload('/ann/2.2.2.2'), upload('/cat/1.1.1.1')];
  const other = upload('/cat/2.2.2.2', 100, 100);
  await vi.waitFor(() => expect([...refused, other].map((u) => u.answer.slice(9, 12))).toEqual(['429', '429', '200']));
  expect(one.every((u) => !u.closed && !u.answer)).toBe(true);
});

it('counts no addresses when all visitors seem to share one', async () => {
  places = new UploadPlaces({ TRUST_PROXY: '' });
  for (const u of ['ann', 'ann', 'ann', 'ben', 'ben', 'ben']) upload(`/${u}/127.0.0.1`);
  await pause(50);
  const next = upload('/cat/127.0.0.1', 100, 100);
  await vi.waitFor(() => expect(next.answer).toContain('200 OK'));
});
