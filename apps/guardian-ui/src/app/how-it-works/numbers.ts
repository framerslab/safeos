/**
 * Every number How it works prints
 *
 * Each value is read from the module the app itself runs on, or from the
 * facts file (lib/facts.json) for what the app's code does not hold: the
 * model file's own counts, the Measure run's figures and the optional
 * server's numbers. Nothing here is typed twice: change a constant in the
 * app and the page says the new value at the next build.
 *
 * @module app/how-it-works/numbers
 */

import { MODEL_CACHE, MODEL_MANIFEST_BYTES, MODEL_SIZE_MB, MODEL_WEIGHTS_BYTES } from '@/lib/detection-model-facts';
import { COCO_ANIMAL_CLASSES } from '@/lib/animal-kinds';
import { GATE_COLUMNS, GATE_ROWS } from '@/lib/subject-motion-gate';
import { DEFAULT_DETECTOR_CONFIG } from '@/lib/person-detection';
import { CAMERA_IDEAL_HEIGHT, CAMERA_IDEAL_WIDTH } from '@/lib/camera-constraints';
import { DOWNSAMPLE, PIXEL_THRESHOLD, REGION_GRID } from '@/lib/motion-detection';
import { DEFAULT_MIN_CHANGE_PERCENT, LUMINANCE_WEIGHTS, PICTURE_GRID_SIZE, pixelLevelForThreshold } from '@/lib/pixel-detection';
import { ANALYSER_SIZE, PITCH_RANGE_ANALYSER_SIZE } from '@/lib/audio-levels';
import { DEFAULT_ALERT_ESCALATION_LEVELS, DEFAULT_PRESETS } from '@/stores/settings-store';
import { STILLNESS_ALERT_MAX_MINUTES, STILLNESS_ALERT_MIN_MINUTES } from '@/lib/stillness-bounds';
import {
  CLOSE_UP_LONG_EDGE,
  CLOSE_UP_QUALITY,
  DARK_MEAN,
  DEFAULT_DELETE_AFTER_DAYS,
  DELETE_AFTER_CHOICES,
  FRAME_LONG_EDGE,
  FRAME_QUALITY,
} from '@/lib/alert-pictures/rules';
import { MAX_PET_PHOTOS, MIN_PET_PHOTOS, PET_PHOTO_LONG_EDGE, PET_PHOTO_MAX_MB, PET_PHOTO_QUALITY } from '@/lib/pet-photo-limits';
import {
  BACKGROUND_DISTANCE,
  DEFAULT_COMPARE_WEIGHTS,
  DEFAULT_EDGE_GRID_SIZE,
  DEFAULT_FINGERPRINT_OPTIONS,
  FINGERPRINT_READ_SIZE,
  KMEANS_ROUNDS,
  QUICK_CHECK_WEIGHTS,
  histogramLevels,
} from '@/lib/visual-fingerprint';
import { DEFAULT_MATCHER_SETTINGS, MAX_LIGHTING_CORRECTION, REGION_MOVED_LEVELS } from '@/lib/subject-matcher';
import {
  DB_NAME,
  DB_VERSION,
  MAX_CACHED_ALERTS,
  MAX_INTRUSION_FRAMES,
  MAX_MONITORING_ALERTS,
  MAX_WILDLIFE_SIGHTINGS,
} from '@/lib/storage-limits';
import {
  AUDIO_INTERVAL_MS,
  LOST_FOUND_INTERVAL_MS,
  MOTION_INTERVAL_MS,
  PEOPLE_ALERT_RECHECK_MS,
  PICTURE_CHANGE_SEVERITY_RATIOS,
  SERVER_FRAME_QUALITY,
  SEVERITY_POINTS,
  SHORTEST_INTERVAL_MS,
  STILLNESS_CHECK_MS,
  WILDLIFE_INTERVAL_MS,
  WILDLIFE_MOVEMENT_LINE,
  WILDLIFE_SCORE_LINE,
  lineForSensitivity,
} from '@/lib/watch-numbers';
import facts from '@/lib/facts.json';

const seconds = (ms: number) => ms / 1000;
const oneDecimal = (value: number) =>
  new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
const whole = (value: number) => new Intl.NumberFormat('en').format(value);

/** The gate's reading for a cell whose pixels all change by `levels` in each colour over `share` of its area. */
export function gateReading(levels: number, share: number): number {
  return (levels * share * 100) / 255;
}

const defaultPreset = DEFAULT_PRESETS.maximum;
const pictureSensitivity = lineForSensitivity(defaultPreset.pixelThreshold);

// The escalation levels' own waits, and the moment each starts after the alert.
const levels = [...DEFAULT_ALERT_ESCALATION_LEVELS].sort((a, b) => a.level - b.level);
const waits = levels.slice(1).map((level) => level.delaySeconds);
const starts = levels.map((_, index) => levels.slice(1, index + 1).reduce((sum, level) => sum + level.delaySeconds, 0));

const measureBy = (slowdown: number, name: string) => {
  const found = facts.measure.classes.find((c) => c.slowdown === slowdown && c.name === name);
  if (!found) throw new Error(`facts.json has no Measure figure for ${name} x${slowdown}`);
  return found;
};

export const N = {
  // The model
  modelMb: MODEL_SIZE_MB,
  manifestBytes: whole(MODEL_MANIFEST_BYTES),
  weightsBytes: whole(MODEL_WEIGHTS_BYTES),
  modelCache: MODEL_CACHE,
  weightsMillions: oneDecimal(facts.model.float32Weights / 1_000_000),
  graphNodes: whole(facts.model.graphNodes),
  inputSize: facts.model.inputSize,
  classes: facts.model.classes,
  animals: COCO_ANIMAL_CLASSES.length,
  animalNames: COCO_ANIMAL_CLASSES,
  scoreLine: DEFAULT_DETECTOR_CONFIG.confidenceThreshold,
  maxBoxes: DEFAULT_DETECTOR_CONFIG.maxDetections,
  canvasWidth: DEFAULT_DETECTOR_CONFIG.detectionWidth,
  canvasHeight: DEFAULT_DETECTOR_CONFIG.detectionHeight,

  // The gate
  gateColumns: GATE_COLUMNS,
  gateRows: GATE_ROWS,
  gateCell: DEFAULT_DETECTOR_CONFIG.detectionWidth / GATE_COLUMNS,
  gateLine: DEFAULT_DETECTOR_CONFIG.motionThreshold,
  exampleLevels: 80,
  exampleHalf: oneDecimal(gateReading(80, 1 / 2)),
  exampleThird: oneDecimal(gateReading(80, 1 / 3)),
  wildlifeMovementMin: WILDLIFE_MOVEMENT_LINE.min,
  wildlifeMovementMax: WILDLIFE_MOVEMENT_LINE.max,
  wildlifeScoreMin: WILDLIFE_SCORE_LINE.min,
  wildlifeScoreMax: WILDLIFE_SCORE_LINE.max,
  peopleIntervalMs: DEFAULT_DETECTOR_CONFIG.minDetectionInterval,
  shortestIntervalMs: SHORTEST_INTERVAL_MS,
  wildlifeIntervalS: seconds(WILDLIFE_INTERVAL_MS),
  peopleRecheckS: seconds(PEOPLE_ALERT_RECHECK_MS),

  // Motion and sound
  cameraWidth: CAMERA_IDEAL_WIDTH,
  cameraHeight: CAMERA_IDEAL_HEIGHT,
  motionMs: MOTION_INTERVAL_MS,
  audioMs: AUDIO_INTERVAL_MS,
  checksPerSecond: 1000 / MOTION_INTERVAL_MS,
  readsPerSecond: 1000 / AUDIO_INTERVAL_MS,
  downsample: DOWNSAMPLE,
  samplesShare: DOWNSAMPLE * DOWNSAMPLE,
  greyStep: PIXEL_THRESHOLD,
  defaultPresetName: defaultPreset.name,
  defaultMotionSensitivity: defaultPreset.motionSensitivity,
  defaultMotionLine: lineForSensitivity(defaultPreset.motionSensitivity),
  regionColumns: REGION_GRID.columns,
  regionRows: REGION_GRID.rows,
  luminance: LUMINANCE_WEIGHTS,
  pictureLevel: pixelLevelForThreshold(pictureSensitivity),
  pictureShare: DEFAULT_MIN_CHANGE_PERCENT,
  pictureGrid: PICTURE_GRID_SIZE,
  pictureBackMs: 2 * MOTION_INTERVAL_MS,
  pictureRatios: PICTURE_CHANGE_SEVERITY_RATIOS,
  severityPoints: SEVERITY_POINTS,
  analyserSize: ANALYSER_SIZE,
  bins: ANALYSER_SIZE / 2,
  pitchAnalyserSize: PITCH_RANGE_ANALYSER_SIZE,
  escalationLevels: levels.length,
  escalationWaits: waits,
  escalationStarts: starts,
  stillnessMin: STILLNESS_ALERT_MIN_MINUTES,
  stillnessMax: STILLNESS_ALERT_MAX_MINUTES,
  stillnessCheckS: seconds(STILLNESS_CHECK_MS),
  frameEdge: FRAME_LONG_EDGE,
  frameQuality: FRAME_QUALITY,
  closeUpEdge: CLOSE_UP_LONG_EDGE,
  closeUpQuality: CLOSE_UP_QUALITY,
  darkMean: DARK_MEAN,
  keepDays: DEFAULT_DELETE_AFTER_DAYS,
  keepChoices: DELETE_AFTER_CHOICES.filter((days) => days !== null && days !== DEFAULT_DELETE_AFTER_DAYS) as number[],

  // Lost and Found
  petPhotosMin: MIN_PET_PHOTOS,
  petPhotosMax: MAX_PET_PHOTOS,
  petPhotoMb: PET_PHOTO_MAX_MB,
  petPhotoEdge: PET_PHOTO_LONG_EDGE,
  petPhotoQuality: PET_PHOTO_QUALITY,
  readSize: FINGERPRINT_READ_SIZE,
  histogramKept: DEFAULT_FINGERPRINT_OPTIONS.histogramBuckets,
  histogramLevels: histogramLevels(DEFAULT_FINGERPRINT_OPTIONS.histogramBuckets),
  histogramBuckets: histogramLevels(DEFAULT_FINGERPRINT_OPTIONS.histogramBuckets) ** 3,
  mainColours: DEFAULT_FINGERPRINT_OPTIONS.dominantColorCount,
  kmeansRounds: KMEANS_ROUNDS,
  edgeGrid: DEFAULT_EDGE_GRID_SIZE,
  backgroundDistance: BACKGROUND_DISTANCE,
  weights: DEFAULT_COMPARE_WEIGHTS,
  quick: QUICK_CHECK_WEIGHTS,
  compareMs: LOST_FOUND_INTERVAL_MS.local,
  compareOtherMs: LOST_FOUND_INTERVAL_MS.other,
  sightingLine: DEFAULT_MATCHER_SETTINGS.minConfidenceForAlert,
  saveLine: DEFAULT_MATCHER_SETTINGS.minConfidenceForRecord,
  quickStop: DEFAULT_MATCHER_SETTINGS.minConfidenceForRecord / 2,
  scanGrid: DEFAULT_MATCHER_SETTINGS.scanGridSize,
  regions: (DEFAULT_MATCHER_SETTINGS.scanGridSize - 1) ** 2,
  movedLevels: REGION_MOVED_LEVELS,
  lightingLevels: MAX_LIGHTING_CORRECTION,
  colourSensitivity: DEFAULT_MATCHER_SETTINGS.colorSensitivity,

  // Storage
  dbName: DB_NAME,
  dbVersion: DB_VERSION,
  maxAlerts: MAX_CACHED_ALERTS,
  maxMonitoringAlerts: MAX_MONITORING_ALERTS,
  maxPeoplePictures: MAX_INTRUSION_FRAMES,
  maxWildlife: MAX_WILDLIFE_SIGHTINGS,

  // The server
  serverFrameQuality: SERVER_FRAME_QUALITY,
  analysisIntervalS: defaultPreset.analysisInterval,
  serverBufferMinutes: facts.server.bufferMinutes.value,
  serverQueueMotion: facts.server.queueMotion.value,
  serverQueueSound: facts.server.queueSound.value,
  serverFrameMiB: facts.server.frameMaxMiB.value,
  serverFrameMegapixels: facts.server.frameMaxPixels.value / 1_000_000,
  serverFramesPerMinute: facts.server.framesPerMinute.value,
  serverAnalysesAtOnce: facts.server.analysesAtOnce.value,
  serverCooldownMinutes: facts.server.deliveryCooldownMinutes.value,
  moondreamGB: facts.serverModels.moondreamGB,
  llavaGB: facts.serverModels.llavaGB,

  // Measure
  measure: facts.measure,
  laptopInferenceS: oneDecimal(measureBy(1, 'Laptop class').inferenceMedianMs / 1000),
  phoneSlowestInferenceS: oneDecimal(measureBy(6, 'Phone class').inferenceMedianMs / 1000),
  laptopLostFound: measureBy(1, 'Laptop class').lostFoundPerSecond,
  phoneSlowestLostFound: measureBy(6, 'Phone class').lostFoundPerSecond,
  slowdowns: facts.measure.classes.map((c) => c.slowdown),
} as const;

/** "a, b, c and d", or with "or" for a choice. */
export function listOf(items: readonly (string | number)[], joiner: 'and' | 'or' = 'and'): string {
  const words = items.map(String);
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${joiner} ${words[words.length - 1]}`;
}
