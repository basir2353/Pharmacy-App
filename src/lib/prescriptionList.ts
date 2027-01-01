/**
 * Merges a newly uploaded prescription into the history without replacing,
 * overwriting, or removing any previous prescription record.
 */
export function addUploadedPrescription<T extends { number: string }>(
  items: readonly T[],
  created: T,
): T[] {
  return [created, ...items.filter((item) => item.number !== created.number)];
}

export function uploadPrescriptionActionLabel(existingCount: number): string {
  return existingCount > 0 ? 'Upload Another Prescription' : 'Upload Prescription';
}
