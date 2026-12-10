import { z } from 'zod';
import { LINK_PATTERN } from './schemas';

/**
 * Profile Coach: the member describes themselves, and Claude (called from the server, never the
 * app) reviews each photo, suggests an order, writes three bios in their voice and helps with
 * prompt answers. Nothing it writes goes on the profile until the member chooses to use it.
 */

export const COACH_ABOUT_MIN = 20;
export const COACH_ABOUT_MAX = 1000;
/** Reviews a member can ask for per day. */
export const COACH_DAILY_REVIEWS = 5;
/** Bio options are kept shorter than the 500-character bio limit, so they stay easy to read. */
export const COACH_BIO_MAX = 300;

export const CoachInput = z.object({
  about: z
    .string()
    .trim()
    .min(COACH_ABOUT_MIN, `Write at least ${COACH_ABOUT_MIN} characters about yourself`)
    .max(COACH_ABOUT_MAX, `Keep it under ${COACH_ABOUT_MAX} characters`)
    .refine((v) => !LINK_PATTERN.test(v), 'Links are not allowed here'),
});
export type CoachInput = z.infer<typeof CoachInput>;

/** What the coach can point out about a photo. */
export const PHOTO_ISSUES = [
  'lighting',
  'face_hidden',
  'sunglasses_or_hat',
  'group_shot',
  'blurry',
  'too_far',
  'heavy_filter',
  'busy_background',
  'similar',
  'not_you',
] as const;
export type PhotoIssue = (typeof PHOTO_ISSUES)[number];
export const PHOTO_ISSUE_LABELS: Record<PhotoIssue, string> = {
  lighting: 'Lighting',
  face_hidden: 'Face hard to see',
  sunglasses_or_hat: 'Sunglasses or hat',
  group_shot: 'Group shot',
  blurry: 'Blurry',
  too_far: 'Too far away',
  heavy_filter: 'Heavy filter',
  busy_background: 'Busy background',
  similar: 'Like another photo',
  not_you: 'Might not show you',
};

export interface CoachPhotoDto {
  photoId: string;
  thumbUrl: string;
  /** 1 to 10: how well the photo works on a dating profile (never a score of the person). */
  score: number;
  strengths: string;
  improvements: string;
  issues: PhotoIssue[];
}

export interface CoachPromptDto {
  promptId: string;
  question: string;
  /** The suggested answer. */
  answer: string;
  tip: string;
  /** Their saved answer to this prompt, or null when it's a prompt they haven't answered. */
  current: string | null;
}

export interface CoachReviewDto {
  createdAt: string;
  /** What they wrote about themselves for this review. */
  about: string;
  summary: string;
  /** The photos reviewed that are still on the profile, in the order they were reviewed. */
  photos: CoachPhotoDto[];
  /** Those photos in the suggested order. */
  suggestedOrder: string[];
  orderReason: string;
  variety: string;
  bios: string[];
  prompts: CoachPromptDto[];
  /** Photos were added, removed or replaced since the review. */
  photosChanged: boolean;
  /** The profile's photos are already in the suggested order. */
  orderApplied: boolean;
  model: string;
}

export interface CoachStateDto {
  review: CoachReviewDto | null;
}
