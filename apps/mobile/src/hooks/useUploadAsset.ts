/** Resumable prepare → upload → record state machine. */
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { track } from '@/lib/analytics';
import {
  createVisualAssetRow,
  newStoragePath,
  prepareImage,
  uploadErrorMessage,
  uploadToStorage,
  type OriginInput,
  type PickedImage,
  type PreparedImage,
  type VisualAsset,
} from '@/lib/upload';

export type UploadStatus = 'idle' | 'preparing' | 'uploading' | 'saving' | 'success' | 'error';

type UploadJob = {
  userId: string;
  picked: PickedImage;
  /** Required before upload starts. */
  origin: OriginInput;
  prepared?: PreparedImage;
  storagePath?: string;
  uploaded?: boolean;
};

export function useUploadAsset() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<UploadStatus>('idle');
  /** Upload fraction from 0 to 1. */
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [asset, setAsset] = useState<VisualAsset | null>(null);
  const jobRef = useRef<UploadJob | null>(null);

  /** Runs the job to completion; resolves with the asset, or null on failure. */
  const run = async (): Promise<VisualAsset | null> => {
    const job = jobRef.current;
    if (!job) {
      return null;
    }
    setError(null);
    try {
      if (!job.prepared) {
        setStatus('preparing');
        setProgress(0);
        job.prepared = await prepareImage(job.picked);
        job.storagePath = newStoragePath(job.userId, 'asset');
      }
      if (!job.uploaded) {
        setStatus('uploading');
        await uploadToStorage(job.prepared.uri, job.storagePath!, setProgress);
        job.uploaded = true;
      }
      setStatus('saving');
      const created = await createVisualAssetRow({
        userId: job.userId,
        storagePath: job.storagePath!,
        width: job.prepared.width,
        height: job.prepared.height,
        origin: job.origin,
      });
      track('visual_asset_uploaded', {
        origin_type: created.origin_type,
        width: created.width,
        height: created.height,
      });
      setAsset(created);
      setStatus('success');
      jobRef.current = null;
      // New asset should appear in every "Your assets" grid.
      await queryClient.invalidateQueries({ queryKey: ['assets'] });
      return created;
    } catch (caught) {
      setError(uploadErrorMessage(caught));
      setStatus('error');
      return null;
    }
  };

  /** Kick off a fresh upload. Resolves with the asset, or null on failure. */
  const start = (userId: string, picked: PickedImage, origin: OriginInput): Promise<VisualAsset | null> => {
    if (status === 'preparing' || status === 'uploading' || status === 'saving') {
      return Promise.resolve(null);
    }
    jobRef.current = { userId, picked, origin };
    setAsset(null);
    return run();
  };

  /** Resume the failed job from the stage it stopped at. */
  const retry = (): Promise<VisualAsset | null> => {
    if (status === 'error' && jobRef.current) {
      return run();
    }
    return Promise.resolve(null);
  };

  const reset = () => {
    jobRef.current = null;
    setStatus('idle');
    setProgress(0);
    setError(null);
    setAsset(null);
  };

  const busy = status === 'preparing' || status === 'uploading' || status === 'saving';

  return { status, busy, progress, error, asset, start, retry, reset };
}
