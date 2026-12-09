'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { ObjectDetection } from '@tensorflow-models/coco-ssd';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { MODEL_CACHE, MODEL_URL } from './detection-model-facts';

export type DetectionModelStatus = 'idle' | 'loading' | 'ready' | 'error';
const initialState = { status: 'idle' as DetectionModelStatus, error: null as string | null, saved: true, downloadedBytes: 0 };
let state = initialState;
let model: ObjectDetection | null = null;
let loading: Promise<ObjectDetection> | null = null;
let agreed = false;
// Set when the browser refuses to store a model response during this load.
let storageRefused = false;
let downloadedBytes = 0;
// Counts the loads begun, so a shard of an earlier load reports no progress.
let loadAttempt = 0;
const MODEL_ROUTE = 'safeos-model://coco-ssd-v1';
export { MODEL_CACHE };
let routerRegistered = false;
export const CONSENT_KEY = 'safeos-detection-model-consent';
const listeners = new Set<() => void>();

function update(status: DetectionModelStatus, error: string | null = null) {
  state = { status, error, saved: !storageRefused, downloadedBytes };
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function refuseStorage(error: unknown) {
  if (!storageRefused) console.warn('[DetectionModel] The browser did not store the model; it loads from the network each start.', error);
  storageRefused = true;
}

// TensorFlow uses this fetch for both the manifest and every weight shard.
// Await each write: a ready model must also be available on the next offline start.
// A browser that has no Cache Storage or will not store the files (a private
// window, a full quota) still gets detection from the network, and the page
// says the model is not saved instead of reporting a failed download.
const cachedModelFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const attempt = loadAttempt;
  let cache: Cache | null = null;
  try {
    if (typeof caches === 'undefined') throw new Error('Cache Storage is unavailable.');
    cache = await caches.open(MODEL_CACHE);
    const cached = await cache.match(url);
    if (cached) return cached;
  } catch (error) {
    cache = null;
    refuseStorage(error);
  }
  const response = await fetch(input, init);
  if (!response.ok) throw new Error(`Model download returned HTTP ${response.status}.`);
  // TensorFlow fetches the shards in parallel: one that arrives after a sibling
  // failed leaves the error (and its retry) in place.
  if (attempt === loadAttempt && state.status === 'loading') {
    downloadedBytes += Number(response.headers?.get('content-length')) || 0;
    update('loading');
  }
  if (cache) {
    try { await cache.put(url, response.clone()); } catch (error) { refuseStorage(error); }
  }
  return response;
};

/**
 * Whether the person agreed to download the model: in this visit, or in an
 * earlier one, as local storage keeps it. Storage that refuses to keep the
 * agreement leaves this visit's.
 */
export function modelAgreed(): boolean {
  if (agreed) return true;
  try {
    return localStorage.getItem(CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

/** Called by detectors only after the page has obtained download agreement. */
export function loadDetectionModel(): Promise<ObjectDetection> {
  if (model) return Promise.resolve(model);
  if (loading) return loading;
  storageRefused = false;
  downloadedBytes = 0;
  loadAttempt += 1;
  update('loading');
  loading = (async () => {
    try {
      const tf = await import('@tensorflow/tfjs');
      const coco = await import('@tensorflow-models/coco-ssd');
      await tf.setBackend('webgl');
      await tf.ready();
      if (!routerRegistered) {
        // TensorFlow's router contract uses null for a non-match, although its
        // published type omits null (the library is built without strict nulls).
        const router = (url: string | string[]) => url === MODEL_ROUTE
          ? tf.io.browserHTTPRequest(MODEL_URL, { fetchFunc: cachedModelFetch })
          : null;
        tf.io.registerLoadRouter(router as Parameters<typeof tf.io.registerLoadRouter>[0]);
        routerRegistered = true;
      }
      model = await coco.load({ base: 'lite_mobilenet_v2', modelUrl: MODEL_ROUTE });
      update('ready');
      return model;
    } catch (error) {
      update('error', error instanceof Error ? error.message : String(error));
      throw error;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/**
 * The model's status, without loading it: for a page that loads the model
 * only for one of its parts, as the watch does for Lost and Found.
 */
export function useDetectionModelStatus() {
  return useSyncExternalStore(subscribe, () => state, () => initialState);
}

export function useDetectionModel({ enabled = true, requiresSetup = true } = {}) {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => initialState);
  const setupComplete = useOnboardingStore(s => s.isComplete);

  useEffect(() => {
    if (!enabled || (requiresSetup && !setupComplete)) return;
    try { agreed = agreed || localStorage.getItem(CONSENT_KEY) === '1'; } catch { /* Session agreement still works. */ }
    if (agreed) void loadDetectionModel().catch(() => {});
  }, [enabled, requiresSetup, setupComplete]);

  const download = useCallback(() => {
    if (!enabled || (requiresSetup && !setupComplete)) return;
    agreed = true;
    try { localStorage.setItem(CONSENT_KEY, '1'); } catch { /* Ask again next session if storage is unavailable. */ }
    void loadDetectionModel().catch(() => {});
  }, [enabled, requiresSetup, setupComplete]);

  return { ...snapshot, setupComplete, download };
}
