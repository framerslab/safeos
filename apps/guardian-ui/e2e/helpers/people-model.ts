/**
 * People's person model for the browser walks: a fixture graph served in
 * place of the real download that answers two people for every frame, at the
 * left and the right of the frame, as scripts/watch-page-captures.mjs builds it.
 *
 * @module e2e/helpers/people-model
 */

import type { BrowserContext } from '@playwright/test';

const MODEL_DIRECTORY = 'https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/';

/** A graph model that answers two people, at the left and the right of the frame. */
export async function supplyTwoPeople(context: BrowserContext): Promise<void> {
  const classes = [1, 1];
  const scores = classes.flatMap((id) => Array.from({ length: 90 }, (_, i) => (i + 1 === id ? 0.82 : 0)));
  const boxes = classes.flatMap((_, i) => [0.2, 0.15 + i * 0.45, 0.8, 0.35 + i * 0.45]);
  const weights = [
    { name: 'fixture_scores', shape: [1, classes.length, 90], dtype: 'float32' },
    { name: 'fixture_boxes', shape: [1, classes.length, 1, 4], dtype: 'float32' },
  ];
  const manifest = {
    format: 'graph-model',
    modelTopology: {
      versions: { producer: 1, minConsumer: 0 },
      node: [
        { name: 'image_tensor', op: 'Placeholder', attr: { dtype: { type: 'DT_INT32' } } },
        ...weights.map(({ name }) => ({ name, op: 'Const', attr: { dtype: { type: 'DT_FLOAT' } } })),
        ...weights.map(({ name }, i) => ({
          name: i === 0 ? 'scores' : 'boxes', op: 'Identity',
          input: [name, '^image_tensor'], attr: { T: { type: 'DT_FLOAT' } },
        })),
      ],
    },
    weightsManifest: [{ paths: ['people-fixture.bin'], weights }],
  };
  const bytes = Buffer.alloc((scores.length + boxes.length) * 4);
  [...scores, ...boxes].forEach((value, i) => bytes.writeFloatLE(value, i * 4));
  const headers = { 'access-control-allow-origin': '*' };
  await context.route(MODEL_DIRECTORY + 'model.json', (route) => route.fulfill({ json: manifest, headers }));
  await context.route(MODEL_DIRECTORY + 'people-fixture.bin', (route) => route.fulfill({ body: bytes, headers }));
}

