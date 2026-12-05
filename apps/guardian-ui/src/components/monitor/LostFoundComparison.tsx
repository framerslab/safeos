'use client';

import { useId, useRef, useState } from 'react';
import { ModelDownloadProgress } from '../ModelDownloadProgress';
import { setPetComparison, type SubjectProfileDB } from '../../lib/client-db';
import { readAccountClearMarker } from '../../lib/local-data-generation';
import { boxedKind, PET_KINDS, type PetKind } from '../../lib/lost-found-frame-guide';

export type ComparisonStatus = 'loading' | 'ready' | 'failing';

export function LostFoundComparison({
  pet, petsMarker, onSaved, status,
}: {
  pet: SubjectProfileDB;
  petsMarker: () => string;
  onSaved: (pet: SubjectProfileDB) => void;
  status: ComparisonStatus;
}) {
  const descriptionId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const kind = boxedKind(pet.petKind);
  const enabled = pet.compareByKind === true;
  const label = kind ? `Compare only ${kind}s` : 'Leave people out';

  async function save(enabled: boolean, kind?: PetKind) {
    const marker = petsMarker();
    setSaving(true);
    setError(false);
    try {
      const updated = await setPetComparison(pet.id, enabled, () => readAccountClearMarker() === marker, kind);
      if (!updated) {
        setError(true);
        return;
      }
      setAsking(false);
      onSaved(updated);
      if (kind) toggleRef.current?.focus();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  function toggle() {
    if (saving) return;
    if (!pet.petKind) setAsking(!asking);
    else void save(!enabled);
  }

  return (
    <div className="watch-comparison" data-lost-found-model={enabled ? status : 'off'}>
      <button
        type="button"
        ref={toggleRef}
        className="watch-comparison__switch"
        role="switch"
        aria-checked={enabled}
        aria-describedby={pet.petKind ? descriptionId : undefined}
        aria-expanded={pet.petKind ? undefined : asking}
        aria-disabled={saving}
        onClick={toggle}
      >
        {pet.petKind ? label : 'Compare by animal kind'}
        <span className="watch-comparison__track" aria-hidden="true" />
      </button>
      {pet.petKind && (
        <p id={descriptionId} className="watch-pet__limits">
          {kind
            ? `Compares only what the model names a ${kind}, and leaves out people and other animals.`
            : 'Leaves people out of the comparison.'}
        </p>
      )}
      {asking && (
        <fieldset className="watch-comparison__kinds" disabled={saving}>
          <legend>What kind of animal?</legend>
          {PET_KINDS.map(({ kind, label }) => (
            <button key={kind} type="button" className="watch-key" onClick={() => void save(true, kind)}>{label}</button>
          ))}
        </fieldset>
      )}
      {enabled && status === 'loading' && (
        <>
          <ModelDownloadProgress compact />
          <p role="status" className="watch-pet__limits">Comparison waits while the model and photos are prepared.</p>
        </>
      )}
      {enabled && status === 'failing' && (
        <p role="status" className="watch-pet__limits">Comparison is paused while the model cannot read the picture or photos.</p>
      )}
      {error && <p role="alert" className="watch-pet__limits">The setting could not be saved. Try again.</p>}
    </div>
  );
}
