import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('checks for the pictures label when a pull request opens or updates', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/pictures.yml', import.meta.url), 'utf8');
  const types = workflow.match(/pull_request:\s*\n\s+types:\s*\[([^\]]+)\]/)?.[1]
    .split(',').map(value => value.trim());
  expect(types).toEqual(expect.arrayContaining(['opened', 'labeled', 'synchronize', 'reopened']));
});

it('gates every capture job on the pictures label and keeps recording manual', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/pictures.yml', import.meta.url), 'utf8');
  const jobs = workflow.split('\njobs:\n')[1];
  const conditions = Array.from(jobs.matchAll(/^    if: (.+)$/gm), ([, condition]) => condition);
  const labelGate = "${{ !inputs.record && (github.event_name != 'pull_request' || contains(github.event.pull_request.labels.*.name, 'pictures')) }}";
  expect(conditions).toEqual([
    labelGate, labelGate, labelGate, labelGate,
    "github.event_name == 'workflow_dispatch' && inputs.record",
    labelGate,
  ]);
});
