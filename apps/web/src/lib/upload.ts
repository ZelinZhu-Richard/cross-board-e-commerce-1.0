import type { FileView, UploadedFile } from '@zelo/shared';
import { api } from './api';

export async function uploadTo(path: string, file: File): Promise<FileView> {
  const body = new FormData();
  body.append('file', file);
  return { isAi: false, ...(await api.post<UploadedFile>(path, body)) };
}
