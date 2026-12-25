import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { MAX_FILE_BYTES } from '@zelo/shared';
import type { Request, Response } from 'express';
import { requireOrg, type Actor } from '../auth/session.js';
import { AppError } from '../core/errors.js';
import { RedisService } from '../core/redis.js';
import { FilesService } from './files.service.js';

/** Every upload in progress sits in this process's memory, so these also cap what uploads can take of it. */
const PER_USER = 3;
const IN_ALL = 12;
/** The multipart wrapping around one file. */
const WRAPPING = 64 * 1024;

/** The places for uploads in progress. A service of its own: Nest makes one guard for every module with an upload route, and they must share these. */
@Injectable()
export class UploadPlaces {
  private readonly active = new Map<string, number>();
  private all = 0;

  take(userId: string, res: Response) {
    const mine = this.active.get(userId) ?? 0;
    if (mine >= PER_USER || this.all >= IN_ALL) throw new AppError('RATE_LIMITED', 'Too many uploads at once');
    this.active.set(userId, mine + 1);
    this.all++;
    let held = true;
    const release = () => {
      if (!held) return;
      held = false;
      this.all--;
      const left = this.active.get(userId)! - 1;
      if (left) this.active.set(userId, left); else this.active.delete(userId);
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
    this.places.take(actor.userId, http.getResponse<Response>());
    await this.redis.limit('upload', actor.userId, 60, 600);
    if (Number(req.headers['content-length'] ?? 0) > MAX_FILE_BYTES + WRAPPING) throw new AppError('FILE_TOO_LARGE');
    await this.files.requireRoom(actor.org.id);
    return true;
  }
}
