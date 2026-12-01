/**
 * Post: How SafeOS Guardian checks for motion before it runs a model
 *
 * The blog's first post: the check that runs before the detection model, the
 * gate, the model, the sound check and Lost & Found's comparison. Its links
 * to lines of code are pinned to the commit they were read at.
 *
 * @module app/blog/posts/how-safeos-guardian-works
 */

import Link from 'next/link';
import { MODEL_SIZE_MB } from '@/lib/detection-model-facts';
import { NotAMedicalDevice } from '@/components/NotAMedicalDevice';
import type { PostEntry } from './parts';

export const post: PostEntry = {
  slug: 'how-safeos-guardian-works',
  title: 'How SafeOS Guardian checks for motion before it runs a model',
  description:
    'The browser compares camera frames every 200 ms and runs the detection model when something moves. This post goes through the code: the motion check, the model, the sound check and the Lost & Found matcher.',
  date: 'January 10, 2026',
  author: 'Frame.dev Team',
  readTime: '8 min read',
  tags: ['technical', 'architecture', 'tensorflow.js', 'on-device-ai'],
  content: (
    <>
      <p className="lead">
        SafeOS Guardian watches a room from the browser of a phone, tablet or laptop. It compares
        camera frames with plain arithmetic, and on the Security and Wildlife pages it runs an
        object-detection model when something moves. This post goes through the code that does it.
      </p>

      <h2>A check first, the model second</h2>

      <p>
        Every frame goes through a cheap check first. A frame goes on to the detection model when
        its motion level crosses the threshold, so the model stays idle while the room is still.
      </p>

      <p>
        The check is a <code>setInterval</code> loop that compares pixels every 200 ms, and a{' '}
        <a
          href="https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          Web Audio AnalyserNode
        </a>{' '}
        that reads the sound&apos;s frequencies every 100 ms. Both are arithmetic on the CPU, and
        neither loads a model. The intervals are constants in{' '}
        <a
          href="https://github.com/framerslab/safeos/blob/b53259885dbdb3ccbe955810227400a8071877c0/apps/guardian-ui/src/components/CameraFeed.tsx#L99-L101"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          <code>CameraFeed.tsx</code>
        </a>{' '}
        at lines 99&ndash;101:
      </p>

      <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 my-6 type-code overflow-x-auto">
        <div className="text-emerald-400">const FRAME_INTERVAL = 1000;<span className="text-slate-500">{' // Check every second'}</span></div>
        <div className="text-emerald-400">const MOTION_INTERVAL = 200;<span className="text-slate-500">{' // Motion detection every 200ms'}</span></div>
        <div className="text-emerald-400">const AUDIO_INTERVAL = 100;<span className="text-slate-500">{' // Audio level every 100ms'}</span></div>
      </div>

      <h2>The gate</h2>

      <p>
        Object detection waits for the check to report a change. The gate is in{' '}
        <a
          href="https://github.com/framerslab/safeos/blob/b53259885dbdb3ccbe955810227400a8071877c0/apps/guardian-ui/src/lib/person-detection.ts#L233-L240"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          <code>person-detection.ts</code>
        </a>
        :
      </p>

      <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 my-6 type-code overflow-x-auto">
        <div className="text-slate-500">{`// lines 233-240: run detection when the motion level crosses its threshold`}</div>
        <div className="text-emerald-400">const motionTriggered = motionLevel &gt;= this.config.motionThreshold;</div>
        <div className="text-emerald-400">if (!motionTriggered) return null;</div>
      </div>

      <p>
        While nothing moves, the model does not run. COCO-SSD&apos;s <code>model.detect()</code> runs only in Security and Wildlife, when
        something in the frame moved enough to cross the motion threshold, at most twice a second
        in Security (<code>minDetectionInterval: 500</code>). One exception: while Security is
        triggered or sounding an alert, it runs the model every five seconds whether or not
        anything moved, to see if the person is still there (<code>forceDetection</code>).
      </p>

      <h2>One model in the browser</h2>

      <p>
        Primary detector: a pre-trained{' '}
        <a
          href="https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          COCO-SSD
        </a>{' '}
        on SSDLite MobileNet V2, its 4.5 million weights stored as 32-bit floats, run via{' '}
        <a
          href="https://www.tensorflow.org/js"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          TensorFlow.js
        </a>
        . {MODEL_SIZE_MB} MB from Google model storage, downloaded only after you agree on the Security or
        Wildlife page, then kept in the browser&apos;s Cache Storage for offline use. It knows 80
        kinds of object; SafeOS uses its person class and ten animal classes. The detection
        canvas is 320&times;240 regardless of the source video resolution.
      </p>

      <p>
        For harder scenes, the optional SafeOS server you run yourself can send frames to a
        local{' '}
        <a
          href="https://ollama.com"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          Ollama
        </a>{' '}
        install on the same network: moondream takes a first look at each frame, and llava:7b a
        closer one when the first finds a concern, and they describe the scene in words. If you also
        give that server your own OpenRouter, OpenAI or Anthropic keys, then when Ollama is down or
        its analysis fails it sends the frame to the first of these it has a key for and, if that one
        fails, to the next.
      </p>

      <h2>The sound check</h2>

      <p>
        The sound alert needs no model. The Web Audio API&apos;s{' '}
        <code>AnalyserNode</code> with <code>fftSize = 256</code> gives 128 frequency bins,
        sampled every ~100 ms. The alert goes off when the level stays above your threshold,
        whatever made the sound. A crying pattern (energy around the 300&ndash;600 Hz band, where
        a baby&apos;s cry has its fundamental) shows in the camera overlay, but it does not raise
        an alert on its own.
      </p>

      <NotAMedicalDevice />

      <h2>How Lost &amp; Found compares</h2>

      <p>
        The matcher uses no trained model. Each reference photo reduces to three
        signatures: a 32-bin color histogram, the top-5 dominant colors via k-means, and an 8&times;8
        grid of edge strengths taken from differences between neighbouring pixels. The matcher
        samples the live feed every 500 ms in Lost &amp; Found&apos;s local processing mode, its
        default, and every 900 ms in its hybrid mode. The page runs one comparison at a time, so a
        comparison that takes longer than that holds back the next one until it ends, and the feed is
        sampled fewer times. Each frame is compared on average colour first, then region by region
        on a weighted mix that counts the histogram most, then the dominant colours, then the edges,
        then the size. The code is in{' '}
        <a
          href="https://github.com/framerslab/safeos/blob/b53259885dbdb3ccbe955810227400a8071877c0/apps/guardian-ui/src/lib/visual-fingerprint.ts"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          <code>visual-fingerprint.ts</code>
        </a>
        .
      </p>

      <p>
        It compares colours and a coarse outline, so it cannot tell your dog from another dog of the
        same colour. It works without a model download, and it costs little enough to run on every
        sample. Once you agree to the download, it also runs COCO-SSD on each frame it compares, leaves out
        every region that overlaps a person box and, for a dog or a cat, compares only the model’s boxes of
        that kind. The Lost &amp; Found loop is in{' '}
        <a
          href="https://github.com/framerslab/safeos/blob/b53259885dbdb3ccbe955810227400a8071877c0/apps/guardian-ui/src/app/monitor/page.tsx#L279-L337"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          <code>monitor/page.tsx</code>
        </a>{' '}
        around lines 279&ndash;337.
      </p>

      <h2>State and storage</h2>

      <p>
        State is{' '}
        <a
          href="https://github.com/pmndrs/zustand"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          Zustand
        </a>
        : its persist middleware writes settings, and Wildlife&apos;s sightings with their
        pictures, to localStorage. Alerts, alert pictures and Lost &amp; Found&apos;s sightings go
        to IndexedDB, and People&apos;s frames and the pets to both. The interface is Next.js 14, React 18 and Tailwind. The files that do the
        watching are in <code>src/lib/</code>.
      </p>

      <h2>Known limits</h2>

      <p>
        On iOS, installing the app goes through Safari&apos;s Share menu, and listening in the
        background is limited. The detection model is an {MODEL_SIZE_MB} MB download, so on a slow
        connection the first Security or Wildlife start is slow.
        The Lost &amp; Found matcher compares colours and a coarse outline, so another animal or an object
        of the same colour can also raise a possible sighting. Most of these are tracked in{' '}
        <a
          href="https://github.com/framerslab/safeos/issues"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          GitHub issues
        </a>
        .
      </p>

      <p>
        The motion gate keeps the model idle while nothing moves. Its code is in{' '}
        <a
          href="https://github.com/framerslab/safeos/blob/b53259885dbdb3ccbe955810227400a8071877c0/apps/guardian-ui/src/lib/person-detection.ts#L233-L240"
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300"
        >
          person-detection.ts
        </a>
        .
      </p>

      <p>
        Every part of SafeOS, with its code at one commit and its limits, is on{' '}
        <Link href="/how-it-works/">How SafeOS watches a room in your browser</Link>.
      </p>
    </>
  ),
};
