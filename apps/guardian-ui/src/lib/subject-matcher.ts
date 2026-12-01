/**
 * Subject Matcher Library
 * 
 * Compares camera frames with a saved pet's or thing's visual fingerprint.
 * With the object-detection model's boxes (lib/lost-found-frame-guide), parts
 * over a person box are left out and a dog or a cat is compared by its own
 * boxes.
 * 
 * @module lib/subject-matcher
 */

import {
  VisualFingerprint,
  quickCompare,
  compareFingerprints,
  calculateAverageColor,
  extractDominantColors,
  extractColorHistogram,
  extractEdgeSignature,
  extractVersion1EdgeSignature,
  estimateSizeRatio,
  edgeGridSide,
  isCurrentFingerprint,
  DEFAULT_EDGE_GRID_SIZE,
  FINGERPRINT_VERSION,
  colorDistance,
} from './visual-fingerprint';
import { boxesOverlap, type BoxedKind, type FrameBox, type FrameGuide } from './lost-found-frame-guide';

// =============================================================================
// Types
// =============================================================================

export interface MatchResult {
  id: string;
  timestamp: number;
  confidence: number;
  details: {
    colorMatch: number;
    dominantMatch: number;
    edgeMatch: number;
    sizeMatch: number;
  };
  frameData?: string;
  region?: MatchRegion;
  /** The kind whose box was compared, when only the model's dog or cat boxes were. */
  kind?: BoxedKind;
  processingTimeMs: number;
}

export interface MatchRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface MatcherSettings {
  minConfidenceForAlert: number;      // 0-100, trigger sound/notification
  minConfidenceForRecord: number;     // 0-100, save frame to gallery
  colorSensitivity: number;           // 0-100: 50 leaves scores as they are, lower raises them, higher lowers near matches (an exact match stays 100)
  sizeTolerance: number;              // 0-100, the size difference (points of the picture) at which the size term reaches 0
  scanGridSize: number;               // Grid size for region scanning (4-16)
  processingMode: 'local' | 'hybrid'; // Local only or AI-enhanced
  adaptiveLighting: boolean;          // Move a brighter or darker frame back to the scene's settled brightness before it is scored
  motionPriority: boolean;            // Score only regions that cover a moving cell
}

export interface MatcherState {
  isActive: boolean;
  lastMatch: MatchResult | null;
  matchHistory: MatchResult[];
  consecutiveMatches: number;
  averageConfidence: number;
}

export const DEFAULT_MATCHER_SETTINGS: MatcherSettings = {
  minConfidenceForAlert: 70,
  minConfidenceForRecord: 50,
  colorSensitivity: 50,
  sizeTolerance: 50,
  scanGridSize: 8,
  processingMode: 'local',
  adaptiveLighting: true,
  motionPriority: true,
};

/**
 * The edge signature a region of the camera's frame is read as, on a
 * `gridSize` by `gridSize` grid: the fixed scale a subject's photos are read
 * on (extractEdgeSignature), so the same pixels read the same on both sides.
 */
export function regionEdgeSignature(imageData: ImageData, gridSize: number): number[] {
  return extractEdgeSignature(imageData, gridSize);
}

/**
 * Adaptive lighting holds each frame at the brightness the scene has settled
 * at, so a light switched on or off changes the scores less. The brightness,
 * and the spread of brightness within the cell (its texture), are kept for
 * each cell of an 8 by 8 grid.
 *
 * A change of light is judged among the background cells: those not taken up
 * by something that came into view. A cell becomes foreground when it is more
 * than FOREGROUND_LEVELS from where it settled and did not move with the
 * frame's change of light (the same way, by half to twice as much, give or
 * take FOREGROUND_LEVELS); it leaves the judging, and the settled brightness,
 * until it comes back within FOREGROUND_LEVELS of where it settled (it judges
 * the frame it is back in) or has held for FOREGROUND_FRAMES_TO_SETTLE frames.
 * With fewer than MIN_BACKGROUND_CELLS background cells, nothing is judged. A frame is moved
 * back when seven in eight of the background cells moved the same way, or
 * when half of them moved the same way and kept their texture, as a lit or
 * shaded wall, floor or shelf does and a subject in front of them does not;
 * cells that stayed as they were, such as a window when a lamp comes on, do
 * not stop it. It is moved by the median of those cells' differences. Flat
 * cells have no texture to judge, so a subject over a plain room is read as a
 * change of light only when it covers seven in eight of the cells.
 *
 * The settled brightness follows the background slowly: a scene whose light
 * holds is scored as the camera gives it, and a lasting change becomes the
 * new settled brightness.
 */

/** The most a frame is brightened or darkened, in levels of 0 to 255. */
export const MAX_LIGHTING_CORRECTION = 64;

/** A cell of the scan grid has moved when its mean change from the last frame is over this many levels. */
export const REGION_MOVED_LEVELS = 10;

/**
 * The share of each frame's brightness taken into the settled brightness. At
 * the one or two frames a second the monitor scores, half of a lasting change
 * is taken in after about 35 frames.
 */
const SCENE_ADAPTATION = 0.02;

/** The scene's brightness is read on a grid of this many cells a side. */
const LIGHTING_GRID = 8;

/** The cells of the lighting grid. */
const LIGHTING_CELLS = LIGHTING_GRID * LIGHTING_GRID;

/** A cell has moved when its brightness is more than this many levels from where it settled. */
const CELL_MOVED_LEVELS = 2;

/**
 * A change of light is judged on at least this many background cells, an
 * eighth of the grid; with fewer, the frame is scored as the camera gives it.
 */
const MIN_BACKGROUND_CELLS = 8;

/**
 * A cell has texture to judge when the brightness of its pixels spreads this
 * many levels (a standard deviation) or more.
 */
const TEXTURE_LEVELS = 4;

/**
 * A cell more than this many levels from where it settled, that did not move
 * with the frame's change of light, is foreground.
 */
const FOREGROUND_LEVELS = 10;

/**
 * Frames a cell stays foreground before its brightness becomes the settled
 * one: two and a half to five minutes at one or two frames a second.
 */
const FOREGROUND_FRAMES_TO_SETTLE = 300;

/**
 * True when a cell whose brightness spread `settledTexture` levels at
 * brightness `settledLevel` and spreads `texture` levels at brightness
 * `level` kept its texture as a change of light keeps it: a light that adds
 * levels keeps the spread, one that scales them scales it, and the spread
 * stays between the two, give or take a fifth (at least 2 levels). False for
 * a cell with too little texture to judge.
 */
function textureKept(settledTexture: number, settledLevel: number, texture: number, level: number): boolean {
  if (settledTexture < TEXTURE_LEVELS) {
    return false;
  }
  const scaled = settledLevel > 0 ? settledTexture * (level / settledLevel) : settledTexture;
  const tolerance = Math.max(2, settledTexture * 0.2);
  return (
    texture >= Math.min(settledTexture, scaled) - tolerance &&
    texture <= Math.max(settledTexture, scaled) + tolerance
  );
}

// =============================================================================
// Subject Matcher Engine
// =============================================================================

export class SubjectMatcher {
  private fingerprint: VisualFingerprint | null = null;
  private settings: MatcherSettings;
  private state: MatcherState;
  private previousFrame: ImageData | null = null;
  private motionMask: boolean[] = [];
  private frameCount: number = 0;
  // Adaptive lighting reads every frame into these buffers; none is made
  // anew for a frame.
  /** Whether a watched frame has set the scene's settled brightness. */
  private sceneSettled = false;
  /** The scene's settled brightness of each lighting cell, 0 to 255. */
  private sceneBrightness = new Float64Array(LIGHTING_CELLS);
  /** The settled spread of brightness within each lighting cell. */
  private sceneTexture = new Float64Array(LIGHTING_CELLS);
  /** For each lighting cell, the frames it has been foreground: 0 for background. */
  private foregroundFrames = new Uint16Array(LIGHTING_CELLS);
  /** The frame's brightness of each lighting cell. */
  private cellBrightness = new Float64Array(LIGHTING_CELLS);
  /** The frame's spread of brightness within each lighting cell. */
  private cellTexture = new Float64Array(LIGHTING_CELLS);
  /**
   * How each judged cell moved in the frame: 1 darker, -1 brighter, 2 or -2
   * when it also kept its texture, 0 when it held or was not judged.
   */
  private cellMoves = new Int8Array(LIGHTING_CELLS);
  /** The differences the frame's correction is the median of. */
  private lightingDifferences = new Float64Array(LIGHTING_CELLS);
  /**
   * The levels the frame's light took away from the settled brightness, the
   * median before it is capped at MAX_LIGHTING_CORRECTION: positive when the
   * light dropped, negative when it rose, 0 when it did not change.
   */
  private lightChange = 0;
  /** The stream the watched frames come from: the video element's `srcObject`. */
  private frameSource: unknown = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  /** Whether the canvas holds a frame captureFrame drew that processCaptured has not compared. */
  private captured = false;

  constructor(settings?: Partial<MatcherSettings>) {
    this.settings = { ...DEFAULT_MATCHER_SETTINGS, ...settings };
    this.state = {
      isActive: false,
      lastMatch: null,
      matchHistory: [],
      consecutiveMatches: 0,
      averageConfidence: 0,
    };

    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  private ensureCanvasSize(width: number, height: number): boolean {
    if (!this.canvas || !this.ctx) return false;

    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));

    if (this.canvas.width !== safeWidth || this.canvas.height !== safeHeight) {
      this.canvas.width = safeWidth;
      this.canvas.height = safeHeight;
      this.previousFrame = null;
      this.motionMask = [];
    }

    return true;
  }

  /**
   * Set the subject fingerprint to match against
   */
  setFingerprint(fingerprint: VisualFingerprint | null): void {
    this.fingerprint = fingerprint;
    this.reset();
  }

  /**
   * Get current fingerprint
   */
  getFingerprint(): VisualFingerprint | null {
    return this.fingerprint;
  }

  /**
   * Update matcher settings
   */
  setSettings(settings: Partial<MatcherSettings>): void {
    this.settings = { ...this.settings, ...settings };
  }

  /**
   * Get current settings
   */
  getSettings(): MatcherSettings {
    return { ...this.settings };
  }

  /**
   * Get current state
   */
  getState(): MatcherState {
    return { ...this.state };
  }

  /**
   * Activate/deactivate matching
   */
  setActive(active: boolean): void {
    this.state.isActive = active;
    if (!active) {
      this.reset();
    }
  }

  /**
   * Reset matcher state
   */
  reset(): void {
    this.state = {
      isActive: this.state.isActive,
      lastMatch: null,
      matchHistory: [],
      consecutiveMatches: 0,
      averageConfidence: 0,
    };
    this.previousFrame = null;
    this.motionMask = [];
    this.frameCount = 0;
    this.captured = false;
    this.forgetScene();
  }

  /** Forget the scene's settled brightness; the next watched frame sets it. */
  private forgetScene(): void {
    this.sceneSettled = false;
    this.foregroundFrames.fill(0);
  }

  /**
   * Compare a video frame with the subject. `guide`, from the object-detection
   * model's boxes on this frame, leaves out every part over a person box and,
   * for a dog or a cat, compares only that kind's boxes; without it the whole
   * frame is scanned.
   */
  processFrame(video: HTMLVideoElement, guide?: FrameGuide | null): MatchResult | null {
    const startTime = performance.now();
    if (!this.captureFrame(video)) return null;
    return this.processCaptured(guide, startTime);
  }

  /**
   * Draw the video's frame on the matcher's own canvas and answer that canvas,
   * for the model to read the very frame the next processCaptured compares.
   * Null while matching is off or there is no canvas.
   */
  captureFrame(video: HTMLVideoElement): HTMLCanvasElement | null {
    if (!this.state.isActive || !this.fingerprint) {
      return null;
    }

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;

    if (!this.ensureCanvasSize(width, height) || !this.canvas || !this.ctx) {
      return null;
    }

    // A camera started again, or another camera, gives the video a new
    // stream, and its frames start a new scene: the last frame and the
    // settled brightness belong to the stream before.
    const source = video.srcObject ?? null;
    if (source !== this.frameSource) {
      this.frameSource = source;
      this.previousFrame = null;
      this.motionMask = [];
      this.forgetScene();
    }

    this.ctx.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
    this.captured = true;
    return this.canvas;
  }

  /**
   * Compare the frame the last captureFrame drew, once. `guide` as for
   * processFrame.
   */
  processCaptured(guide?: FrameGuide | null, startTime: number = performance.now()): MatchResult | null {
    if (!this.captured || !this.state.isActive || !this.fingerprint || !this.canvas || !this.ctx) {
      return null;
    }
    this.captured = false;
    const frameData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);

    // Update motion mask if enabled
    if (this.settings.motionPriority && this.previousFrame) {
      this.updateMotionMask(frameData, this.previousFrame);
    }

    this.previousFrame = this.cloneImageData(frameData);
    this.frameCount++;

    // The gate and the region scores read one frame: the corrected one. The
    // frame's brightness is then taken into the scene's settled brightness.
    const litFrame = this.correctLighting(frameData, true);

    // Quick full-frame check first. A dog's or a cat's own boxes are the
    // gate instead: the whole frame holds the room around the animal.
    if (!guide?.compareOnly) {
      const quickScore = this.quickFrameCheck(litFrame);
      if (quickScore < this.settings.minConfidenceForRecord / 2) {
        // No potential match, skip detailed analysis
        return null;
      }
    }

    // Detailed region scanning
    const result = guide?.compareOnly
      ? this.scanBoxes(litFrame, this.canvas.width, this.canvas.height, startTime, guide)
      : this.scanRegions(litFrame, this.canvas.width, this.canvas.height, startTime, guide?.leaveOut ?? []);

    if (result) {
      // Update state
      this.state.lastMatch = result;
      this.state.consecutiveMatches++;
      
      // Update average
      const historyLimit = 20;
      this.state.matchHistory = [result, ...this.state.matchHistory].slice(0, historyLimit);
      this.state.averageConfidence = 
        this.state.matchHistory.reduce((s, m) => s + m.confidence, 0) / this.state.matchHistory.length;

      // Include frame data if above record threshold
      if (result.confidence >= this.settings.minConfidenceForRecord) {
        result.frameData = this.canvas.toDataURL('image/jpeg', 0.8);
      }

      return result;
    } else {
      this.state.consecutiveMatches = 0;
    }

    return null;
  }

  /**
   * Process a canvas element directly. A single picture says nothing about
   * how the light is changing, so it is held at the brightness the watched
   * frames settled at, and the settled brightness is left as it is.
   */
  processCanvas(canvas: HTMLCanvasElement): MatchResult | null {
    if (!this.state.isActive || !this.fingerprint) {
      return null;
    }

    const startTime = performance.now();
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }

    const frameData = this.correctLighting(ctx.getImageData(0, 0, canvas.width, canvas.height), false);

    // Quick check
    const quickScore = this.quickFrameCheck(frameData);
    if (quickScore < this.settings.minConfidenceForRecord / 2) {
      return null;
    }

    return this.scanRegions(frameData, canvas.width, canvas.height, startTime);
  }

  /**
   * Quick full-frame color match
   */
  private quickFrameCheck(frameData: ImageData): number {
    if (!this.fingerprint) return 0;

    return quickCompare(this.fingerprint, frameData);
  }

  /**
   * The frame the gate and the region scores read: the camera's frame moved
   * back to the scene's settled brightness, by up to MAX_LIGHTING_CORRECTION
   * levels, when its background cells changed as a change of light changes
   * them (see the notes at MAX_LIGHTING_CORRECTION). The camera's frame itself
   * when adaptive lighting is off, when the light did not change, and on the
   * first frame watched, which sets the settled brightness. With `learn`, the
   * background cells are then taken into the settled brightness and the
   * foreground cells are counted.
   */
  private correctLighting(frameData: ImageData, learn: boolean): ImageData {
    if (!this.settings.adaptiveLighting) {
      return frameData;
    }

    this.readLightingCells(frameData);
    if (!this.sceneSettled) {
      if (learn) {
        this.sceneBrightness.set(this.cellBrightness);
        this.sceneTexture.set(this.cellTexture);
        this.foregroundFrames.fill(0);
        this.sceneSettled = true;
      }
      return frameData;
    }

    const correction = Math.round(this.lightingCorrection());
    if (learn) {
      this.learnScene();
    }
    return this.adjustLighting(frameData, correction);
  }

  /**
   * Read the mean brightness, 0 to 255, and the spread of brightness of each
   * cell of the lighting grid over the frame, row by row, into cellBrightness
   * and cellTexture.
   */
  private readLightingCells(frameData: ImageData): void {
    const { data, width, height } = frameData;

    for (let gy = 0; gy < LIGHTING_GRID; gy++) {
      const y0 = Math.floor((gy * height) / LIGHTING_GRID);
      const y1 = Math.floor(((gy + 1) * height) / LIGHTING_GRID);
      for (let gx = 0; gx < LIGHTING_GRID; gx++) {
        const x0 = Math.floor((gx * width) / LIGHTING_GRID);
        const x1 = Math.floor(((gx + 1) * width) / LIGHTING_GRID);
        let sum = 0;
        let sumOfSquares = 0;
        let pixels = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * width + x) * 4;
            const level = (data[i] + data[i + 1] + data[i + 2]) / 3;
            sum += level;
            sumOfSquares += level * level;
            pixels++;
          }
        }
        // A frame smaller than the grid has empty cells; they read as black
        // and flat in every frame, so they never move.
        const cell = gy * LIGHTING_GRID + gx;
        const mean = pixels > 0 ? sum / pixels : 0;
        this.cellBrightness[cell] = mean;
        this.cellTexture[cell] = pixels > 0 ? Math.sqrt(Math.max(0, sumOfSquares / pixels - mean * mean)) : 0;
      }
    }
  }

  /**
   * The levels to add to the frame read into cellBrightness to bring it back
   * to the scene's settled brightness: the median of the differences of the
   * background cells that moved with the change of light, and 0 when the
   * light did not change. Sets lightChange and cellMoves.
   */
  private lightingCorrection(): number {
    const settled = this.sceneBrightness;
    const cells = this.cellBrightness;
    const foreground = this.foregroundFrames;
    // A cell a subject took up and has left is back at its settled
    // brightness: it judges the light in the frame it is back in, so the
    // cells a moving subject went into are not all that is judged.
    const aside = (i: number) => foreground[i] > 0 && Math.abs(settled[i] - cells[i]) > FOREGROUND_LEVELS;

    let judged = 0;
    for (let i = 0; i < LIGHTING_CELLS; i++) {
      if (!aside(i)) judged++;
    }
    this.lightChange = 0;
    if (judged < MIN_BACKGROUND_CELLS) {
      this.cellMoves.fill(0);
      return 0;
    }

    let darker = 0;
    let brighter = 0;
    let texturedDarker = 0;
    let texturedBrighter = 0;
    for (let i = 0; i < LIGHTING_CELLS; i++) {
      this.cellMoves[i] = 0;
      if (aside(i)) continue;
      const difference = settled[i] - cells[i];
      if (Math.abs(difference) <= CELL_MOVED_LEVELS) continue;
      const kept = textureKept(this.sceneTexture[i], settled[i], this.cellTexture[i], cells[i]);
      if (difference > 0) {
        darker++;
        if (kept) texturedDarker++;
        this.cellMoves[i] = kept ? 2 : 1;
      } else {
        brighter++;
        if (kept) texturedBrighter++;
        this.cellMoves[i] = kept ? -2 : -1;
      }
    }

    // Seven in eight of the judged cells moved the same way, or half of them
    // did and kept their texture.
    let direction = 0;
    let texturedOnly = false;
    if (darker * 8 >= judged * 7) {
      direction = 1;
    } else if (brighter * 8 >= judged * 7) {
      direction = -1;
    } else if (texturedDarker * 2 >= judged && texturedDarker > texturedBrighter) {
      direction = 1;
      texturedOnly = true;
    } else if (texturedBrighter * 2 >= judged && texturedBrighter > texturedDarker) {
      direction = -1;
      texturedOnly = true;
    }
    if (direction === 0) {
      return 0;
    }

    // The median of the differences of the cells that moved that way: the
    // rest of the buffer is filled with Infinity, which sorts last.
    const differences = this.lightingDifferences;
    let count = 0;
    for (let i = 0; i < LIGHTING_CELLS; i++) {
      const moved = this.cellMoves[i];
      if (moved === 0 || Math.sign(moved) !== direction || (texturedOnly && Math.abs(moved) !== 2)) continue;
      differences[count++] = settled[i] - cells[i];
    }
    differences.fill(Infinity, count);
    differences.sort();
    const middle = Math.floor(count / 2);
    const median = count % 2 === 1 ? differences[middle] : (differences[middle - 1] + differences[middle]) / 2;
    this.lightChange = median;
    return Math.max(-MAX_LIGHTING_CORRECTION, Math.min(MAX_LIGHTING_CORRECTION, median));
  }

  /**
   * Take the frame read into cellBrightness into the scene. A cell within
   * FOREGROUND_LEVELS of where it settled, or that moved with the frame's
   * change of light (lightChange), is background: its settled brightness and
   * texture follow it slowly. Any other cell, such as a subject that came into
   * view as the light changed, is foreground and leaves the settled brightness
   * as it is, until it has been foreground for FOREGROUND_FRAMES_TO_SETTLE
   * frames, when its brightness becomes the settled one.
   */
  private learnScene(): void {
    const settled = this.sceneBrightness;
    const texture = this.sceneTexture;
    const cells = this.cellBrightness;
    const foreground = this.foregroundFrames;

    const light = this.lightChange;
    const lightLevels = Math.abs(light);
    for (let i = 0; i < LIGHTING_CELLS; i++) {
      const difference = settled[i] - cells[i];
      const levels = Math.abs(difference);
      const movedWithLight =
        light !== 0 &&
        Math.sign(difference) === Math.sign(light) &&
        levels >= lightLevels / 2 - FOREGROUND_LEVELS &&
        levels <= lightLevels * 2 + FOREGROUND_LEVELS;
      if (levels > FOREGROUND_LEVELS && !movedWithLight) {
        if (foreground[i] + 1 >= FOREGROUND_FRAMES_TO_SETTLE) {
          settled[i] = cells[i];
          texture[i] = this.cellTexture[i];
          foreground[i] = 0;
        } else {
          foreground[i]++;
        }
        continue;
      }

      foreground[i] = 0;
      settled[i] += (cells[i] - settled[i]) * SCENE_ADAPTATION;
      texture[i] += (this.cellTexture[i] - texture[i]) * SCENE_ADAPTATION;
    }
  }

  /**
   * Scan regions of the frame for potential matches
   */
  private scanRegions(
    frameData: ImageData,
    width: number,
    height: number,
    startTime: number,
    leaveOut: FrameBox[] = []
  ): MatchResult | null {
    if (!this.fingerprint) return null;

    const gridSize = this.settings.scanGridSize;
    const cellWidth = Math.floor(width / gridSize);
    const cellHeight = Math.floor(height / gridSize);

    let bestMatch: MatchResult | null = null;
    let bestConfidence = 0;

    // Scan grid cells
    for (let gy = 0; gy < gridSize - 1; gy++) {
      for (let gx = 0; gx < gridSize - 1; gx++) {
        // Skip if no motion in this region (when motion priority enabled).
        // A region covers four cells of the motion mask; it is scanned when
        // any of them moved, so motion in the last column or row of cells is
        // covered by the regions that end there.
        if (this.settings.motionPriority && this.motionMask.length > 0) {
          const maskIdx = gy * gridSize + gx;
          const moved =
            this.motionMask[maskIdx] ||
            this.motionMask[maskIdx + 1] ||
            this.motionMask[maskIdx + gridSize] ||
            this.motionMask[maskIdx + gridSize + 1];
          if (!moved) {
            continue;
          }
        }

        // Extract region (2x2 cells for overlap)
        const regionX = gx * cellWidth;
        const regionY = gy * cellHeight;
        const regionW = cellWidth * 2;
        const regionH = cellHeight * 2;

        // A region over any part of a person box is never compared.
        const region = { x: regionX, y: regionY, width: regionW, height: regionH };
        if (leaveOut.some((person) => boxesOverlap(region, person))) continue;

        const regionData = this.extractRegion(
          frameData,
          width,
          height,
          regionX,
          regionY,
          regionW,
          regionH
        );

        if (!regionData) continue;

        // Compare region to fingerprint
        const regionFingerprint = this.createQuickFingerprint(regionData);
        const comparison = compareFingerprints(
          this.fingerprint,
          regionFingerprint,
          undefined,
          this.settings.sizeTolerance
        );

        // Apply sensitivity adjustment
        const adjustedConfidence = this.applySensitivity(comparison.overall);

        if (adjustedConfidence > bestConfidence && adjustedConfidence >= this.settings.minConfidenceForRecord) {
          bestConfidence = adjustedConfidence;
          bestMatch = {
            id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            timestamp: Date.now(),
            confidence: adjustedConfidence,
            details: {
              colorMatch: comparison.colorMatch,
              dominantMatch: comparison.dominantMatch,
              edgeMatch: comparison.edgeMatch,
              sizeMatch: comparison.sizeMatch,
            },
            region: {
              x: regionX,
              y: regionY,
              width: regionW,
              height: regionH,
              centerX: regionX + regionW / 2,
              centerY: regionY + regionH / 2,
            },
            processingTimeMs: performance.now() - startTime,
          };
        }
      }
    }

    return bestMatch;
  }

  /**
   * Compare only the boxes of the pet's kind (guide.compareOnly): each box
   * that overlaps no person box and, with motion priority, covers a cell that
   * moved. The best box at or over the record line is the result, with the
   * box as its region.
   */
  private scanBoxes(
    frameData: ImageData,
    width: number,
    height: number,
    startTime: number,
    guide: FrameGuide
  ): MatchResult | null {
    if (!this.fingerprint || !guide.compareOnly) return null;

    let bestMatch: MatchResult | null = null;
    let bestConfidence = 0;

    for (const pet of guide.compareOnly) {
      if (guide.leaveOut.some((person) => boxesOverlap(pet, person))) continue;
      if (this.settings.motionPriority && this.motionMask.length > 0 && !this.boxMoved(pet, width, height)) continue;

      const x = Math.max(0, Math.floor(pet.x));
      const y = Math.max(0, Math.floor(pet.y));
      const w = Math.min(width - x, Math.ceil(pet.width));
      const h = Math.min(height - y, Math.ceil(pet.height));
      const regionData = this.extractRegion(frameData, width, height, x, y, w, h);
      if (!regionData) continue;

      const comparison = compareFingerprints(
        this.fingerprint,
        this.createQuickFingerprint(regionData),
        undefined,
        this.settings.sizeTolerance
      );
      const adjustedConfidence = this.applySensitivity(comparison.overall);
      if (adjustedConfidence > bestConfidence && adjustedConfidence >= this.settings.minConfidenceForRecord) {
        bestConfidence = adjustedConfidence;
        bestMatch = {
          id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          timestamp: Date.now(),
          confidence: adjustedConfidence,
          details: {
            colorMatch: comparison.colorMatch,
            dominantMatch: comparison.dominantMatch,
            edgeMatch: comparison.edgeMatch,
            sizeMatch: comparison.sizeMatch,
          },
          region: { x, y, width: w, height: h, centerX: x + w / 2, centerY: y + h / 2 },
          kind: guide.kind ?? undefined,
          processingTimeMs: performance.now() - startTime,
        };
      }
    }

    return bestMatch;
  }

  /** Whether any cell of the motion mask under `box` moved. */
  private boxMoved(box: FrameBox, width: number, height: number): boolean {
    const gridSize = this.settings.scanGridSize;
    const cellWidth = Math.floor(width / gridSize);
    const cellHeight = Math.floor(height / gridSize);
    if (cellWidth <= 0 || cellHeight <= 0) return true;
    const firstX = Math.max(0, Math.floor(box.x / cellWidth));
    const firstY = Math.max(0, Math.floor(box.y / cellHeight));
    const lastX = Math.min(gridSize - 1, Math.floor((box.x + box.width - 1) / cellWidth));
    const lastY = Math.min(gridSize - 1, Math.floor((box.y + box.height - 1) / cellHeight));
    for (let gy = firstY; gy <= lastY; gy++) {
      for (let gx = firstX; gx <= lastX; gx++) {
        if (this.motionMask[gy * gridSize + gx]) return true;
      }
    }
    return false;
  }

  /**
   * Extract a region from image data
   */
  private extractRegion(
    source: ImageData,
    sourceWidth: number,
    sourceHeight: number,
    x: number,
    y: number,
    w: number,
    h: number
  ): ImageData | null {
    // Clamp bounds
    const sx = Math.max(0, Math.min(x, sourceWidth - 1));
    const sy = Math.max(0, Math.min(y, sourceHeight - 1));
    const sw = Math.min(w, sourceWidth - sx);
    const sh = Math.min(h, sourceHeight - sy);

    if (sw <= 0 || sh <= 0) return null;

    const regionData = new Uint8ClampedArray(sw * sh * 4);

    for (let ry = 0; ry < sh; ry++) {
      for (let rx = 0; rx < sw; rx++) {
        const srcIdx = ((sy + ry) * sourceWidth + (sx + rx)) * 4;
        const dstIdx = (ry * sw + rx) * 4;

        regionData[dstIdx] = source.data[srcIdx];
        regionData[dstIdx + 1] = source.data[srcIdx + 1];
        regionData[dstIdx + 2] = source.data[srcIdx + 2];
        regionData[dstIdx + 3] = source.data[srcIdx + 3];
      }
    }

    return new ImageData(regionData, sw, sh);
  }

  /**
   * Create a quick fingerprint from image data (for comparison)
   */
  private createQuickFingerprint(imageData: ImageData): VisualFingerprint {
    const colorHistogram = extractColorHistogram(imageData, 16);
    const dominantColors = extractDominantColors(imageData, 3);
    const averageColor = calculateAverageColor(imageData);
    // Edge signatures are compared cell by cell, so the region is read on the
    // grid the subject was enrolled on. A subject whose signature is not a
    // square grid has no cells to line up with; its region is read on the
    // default grid and its edge term is 0.
    const edgeGrid = edgeGridSide(this.fingerprint?.edgeSignature ?? []) || DEFAULT_EDGE_GRID_SIZE;
    // A subject saved by version 1 that has not been rebuilt from its photos has
    // edges scaled to each photo's strongest cell; the region is read the
    // same way, so the two are compared on one scale.
    const current = this.fingerprint === null || isCurrentFingerprint(this.fingerprint);
    const edgeSignature = current
      ? regionEdgeSignature(imageData, edgeGrid)
      : extractVersion1EdgeSignature(imageData, edgeGrid);
    const sizeRatio = estimateSizeRatio(imageData);

    return {
      id: 'temp',
      name: 'temp',
      colorHistogram,
      dominantColors,
      averageColor,
      colorVariance: 0,
      estimatedSizeRatio: sizeRatio,
      edgeSignature,
      referenceImages: [],
      createdAt: new Date().toISOString(),
      version: current ? FINGERPRINT_VERSION : undefined,
    };
  }

  /**
   * Update motion mask from frame comparison
   */
  private updateMotionMask(current: ImageData, previous: ImageData): void {
    const gridSize = this.settings.scanGridSize;
    const cellWidth = Math.floor(current.width / gridSize);
    const cellHeight = Math.floor(current.height / gridSize);

    this.motionMask = [];

    for (let gy = 0; gy < gridSize; gy++) {
      for (let gx = 0; gx < gridSize; gx++) {
        let diff = 0;
        let samples = 0;

        const startX = gx * cellWidth;
        const startY = gy * cellHeight;

        // Sample pixels in cell
        for (let y = startY; y < startY + cellHeight; y += 4) {
          for (let x = startX; x < startX + cellWidth; x += 4) {
            const idx = (y * current.width + x) * 4;
            if (idx + 2 < current.data.length && idx + 2 < previous.data.length) {
              diff += Math.abs(current.data[idx] - previous.data[idx]);
              diff += Math.abs(current.data[idx + 1] - previous.data[idx + 1]);
              diff += Math.abs(current.data[idx + 2] - previous.data[idx + 2]);
              samples++;
            }
          }
        }

        // Mark cell as having motion if average diff > threshold
        const avgDiff = samples > 0 ? diff / (samples * 3) : 0;
        this.motionMask.push(avgDiff > REGION_MOVED_LEVELS);
      }
    }
  }

  /**
   * Apply lighting adjustment to frame: the same number of levels on red,
   * green and blue, so the frame gets brighter or darker and keeps its
   * colours.
   */
  private adjustLighting(frameData: ImageData, offset: number): ImageData {
    if (offset === 0) {
      return frameData;
    }

    const adjusted = new Uint8ClampedArray(frameData.data.length);
    
    for (let i = 0; i < frameData.data.length; i += 4) {
      adjusted[i] = Math.max(0, Math.min(255, frameData.data[i] + offset));
      adjusted[i + 1] = Math.max(0, Math.min(255, frameData.data[i + 1] + offset));
      adjusted[i + 2] = Math.max(0, Math.min(255, frameData.data[i + 2] + offset));
      adjusted[i + 3] = frameData.data[i + 3];
    }

    return new ImageData(adjusted, frameData.width, frameData.height);
  }

  /**
   * Apply sensitivity settings to confidence score
   */
  private applySensitivity(rawConfidence: number): number {
    // colorSensitivity: 0 = very lenient, 100 = very strict
    // At 50, no adjustment
    const sensitivity = Math.max(0, Math.min(100, this.settings.colorSensitivity));

    if (sensitivity < 50) {
      // Lenient - boost scores, up to double at 0
      return Math.round(Math.min(100, rawConfidence * ((100 - sensitivity) / 50)));
    }

    // Strict - a score loses more of its distance from a perfect match, up
    // to twice that distance at 100. A perfect match reads 100 at every
    // setting, so the strict end lowers near matches and never turns
    // matching off.
    return Math.round(Math.max(0, 100 - (100 - rawConfidence) * (sensitivity / 50)));
  }

  /**
   * Clone ImageData
   */
  private cloneImageData(imageData: ImageData): ImageData {
    return new ImageData(
      new Uint8ClampedArray(imageData.data),
      imageData.width,
      imageData.height
    );
  }

  /**
   * The canvas that holds the frame of the last `processFrame`, as the camera
   * gave it and before any JPEG is made of it, until the next check draws
   * over it. An alert's picture and close-up are cut from it in the check's
   * own tick. Null before the first check.
   */
  frameCanvas(): HTMLCanvasElement | null {
    return this.canvas && this.frameCount > 0 ? this.canvas : null;
  }

  /**
   * Check if current match exceeds alert threshold
   */
  shouldAlert(): boolean {
    return (
      this.state.lastMatch !== null &&
      this.state.lastMatch.confidence >= this.settings.minConfidenceForAlert
    );
  }

  /**
   * Check if current match should be recorded
   */
  shouldRecord(): boolean {
    return (
      this.state.lastMatch !== null &&
      this.state.lastMatch.confidence >= this.settings.minConfidenceForRecord
    );
  }

  /**
   * Get match history
   */
  getMatchHistory(): MatchResult[] {
    return [...this.state.matchHistory];
  }

  /**
   * Clear match history
   */
  clearHistory(): void {
    this.state.matchHistory = [];
    this.state.averageConfidence = 0;
  }
}

// =============================================================================
// Singleton Instance
// =============================================================================

let matcherInstance: SubjectMatcher | null = null;

export function getSubjectMatcher(settings?: Partial<MatcherSettings>): SubjectMatcher {
  if (!matcherInstance) {
    matcherInstance = new SubjectMatcher(settings);
  } else if (settings) {
    matcherInstance.setSettings(settings);
  }
  return matcherInstance;
}

export function resetSubjectMatcher(): void {
  if (matcherInstance) {
    matcherInstance.reset();
  }
  matcherInstance = null;
}
