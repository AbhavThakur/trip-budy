import type { ChecklistMark } from '../types/ledger';
import type { ID, PoseGroup, PoseIdea, Trip } from '../types/trip';

export interface ResolvedPose extends PoseIdea {
  custom?: boolean;
  createdBy?: ID;
  shot: boolean;
  fileId?: ID;
  receiptPath?: string;
  markId?: ID;
}

export const POSE_CUSTOM_PREFIX = 'posecustom:';
export const POSE_DONE_PREFIX = 'posedone:';

export const poseCustomMarkId = (tripId: ID, poseId: ID) => `${tripId}:${POSE_CUSTOM_PREFIX}${poseId}:`;
export const poseDoneMarkId = (tripId: ID, poseId: ID) => `${tripId}:${POSE_DONE_PREFIX}${poseId}:`;
export const newPoseId = () => `ps-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const poseFileId = (poseId: ID) => `pose-${poseId}`;

const VALID_GROUPS = new Set<PoseGroup>(['couples', 'family', 'parents', 'solo']);

/**
 * Merges curated destination photo poses (`trip.poses`) with family-uploaded custom poses,
 * reference photos, and "shot ✓" completion marks.
 */
export function resolvePoses(trip: Trip, marks: Record<ID, ChecklistMark>): ResolvedPose[] {
  const shotSet = new Set<ID>();
  const custom: ResolvedPose[] = [];

  for (const m of Object.values(marks)) {
    if (m.tripId !== trip.id || m.deleted) continue;
    if (m.itemId.startsWith(POSE_DONE_PREFIX)) {
      if (m.done) shotSet.add(m.itemId.slice(POSE_DONE_PREFIX.length));
      continue;
    }
    if (m.itemId.startsWith(POSE_CUSTOM_PREFIX)) {
      const id = m.itemId.slice(POSE_CUSTOM_PREFIX.length);
      const group = VALID_GROUPS.has(m.category as PoseGroup) ? (m.category as PoseGroup) : 'family';
      custom.push({
        id,
        group,
        dayIndex: typeof m.dayIndex === 'number' ? m.dayIndex : undefined,
        title: m.title?.trim() || 'Photo idea',
        spot: m.place?.trim() || 'Any scenic spot',
        framing: m.label?.trim() || '0.5x wide or portrait',
        cue: m.note?.trim() || '',
        custom: true,
        createdBy: m.updatedBy,
        shot: false,
        fileId: m.fileId,
        receiptPath: m.receiptPath,
        markId: m.id,
      });
    }
  }

  const base = (trip.poses ?? []).map<ResolvedPose>((p) => ({ ...p, shot: false }));
  return [...custom.sort((a, b) => a.title.localeCompare(b.title)), ...base].map((p) => ({
    ...p,
    shot: shotSet.has(p.id),
  }));
}
