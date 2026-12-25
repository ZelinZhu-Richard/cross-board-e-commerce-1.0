import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { MAX_FILE_BYTES } from '@zelo/shared';
import type { Request, Response } from 'express';
import { requireOrg, type Actor } from '../auth/session.js';
import { ENV, type Env } from '../core/env.js';
import { AppError } from '../core/errors.js';
import { visitorAddress } from '../core/ids.js';
import { RedisService } from '../core/redis.js';
import { FilesService } from './files.service.js';

/** Every upload in progress sits in this process's memory, so these also cap what uploads can take of it. */
const PER_USER = 3;
const PER_ADDRESS = 6;
const IN_ALL = 12;
/** After a slow start, an upload that averages less than this many bytes a second gives its place to someone else. */
const SLOWEST = 16 * 1024;
/** The multipart wrapping around one file. */
const WRAPPING = 64 * 1024;

/** The places for uploads in progress. A service of its own: Nest makes one guard for every module with an upload route, and they must share these. */
@Injectable()
export class UploadPlaces {
  private readonly active = new Map<string, number>();
  private all = 0;
  /** How long an upload may take to get going, in ms. */
  patience = 30_000;
  private readonly perAddress: number;
  /** Without a named proxy every visitor seems to come from the web server, so an address says nothing about who it is. */
  constructor(@Inject(ENV) env: Pick<Env, 'TRUST_PROXY'>) { this.perAddress = env.TRUST_PROXY ? PER_ADDRESS : IN_ALL; }

  take(userId: string, req: Request, res: Response) {
    const keys = [`user ${userId}`, `address ${visitorAddress(req.ip)}`] as const;
    const count = (key: string) => this.active.get(key) ?? 0;
    if (count(keys[0]) >= PER_USER || count(keys[1]) >= this.perAddress || this.all >= IN_ALL) throw new AppError('RATE_LIMITED', 'Too many uploads at once');
    for (const key of keys) this.active.set(key, count(key) + 1);
    this.all++;
    const [socket, began, before] = [req.socket, Date.now(), req.socket.bytesRead];
    const watch = setInterval(() => {
      // Received in full: what is left is our own work.
      if (req.complete) return clearInterval(watch);
      if (socket.bytesRead - before < SLOWEST * ((Date.now() - began) / 1000)) req.destroy();
    }, this.patience).unref();
    let held = true;
    const release = () => {
      if (!held) return;
      held = false;
      clearInterval(watch);
      this.all--;
      for (const key of keys) { const left = count(key) - 1; if (left) this.active.set(key, left); else this.active.delete(key); }
    };
    // Answered, or the visitor went away in the middle.
    res.once('finish', release).once('close', release);
  }
}

/**
 * Runs before a file's body is read. Every attempt counts towards the limit, also one to a conversation
 * that does not exist, so being refused costs the server nothing and cannot be repeated without end.
 */
@Injectable()
export class UploadGuard implements CanActivate {
  constructor(private readonly redis: RedisService, private readonly files: FilesService, private readonly places: UploadPlaces) {}

  async canActivate(ctx: ExecutionContext) {
    const http = ctx.switchToHttp();
    const req = http.getRequest<Request & { actor: Actor }>();
    const actor = requireOrg(req.actor);
    // Taken before anything is awaited, so requests arriving together cannot all find a free place.
    this.places.take(actor.userId, req, http.getResponse<Response>());
    await this.redis.limit('upload', actor.userId, 60, 600);
    if (Number(req.headers['content-length'] ?? 0) > MAX_FILE_BYTES + WRAPPING) throw new AppError('FILE_TOO_LARGE');
    await this.files.requireRoom(actor.org.id);
    return true;
  }
}
