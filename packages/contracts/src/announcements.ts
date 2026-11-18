export const ANNOUNCEMENT_KINDS = ['INFO', 'PROMOTION', 'MAINTENANCE', 'IMPORTANT'] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];
export const ANNOUNCEMENT_PLACEMENTS = ['BAR', 'CENTER', 'MODAL'] as const;
export type AnnouncementPlacement = (typeof ANNOUNCEMENT_PLACEMENTS)[number];
export const ANNOUNCEMENT_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];
export type AnnouncementComputedState = AnnouncementStatus | 'SCHEDULED' | 'ACTIVE' | 'EXPIRED';
export type AnnouncementDto = {
  id: string;
  title: string;
  body: string;
  kind: AnnouncementKind;
  placements: AnnouncementPlacement[];
  priority: number;
  startsAt: string;
  endsAt: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  revision: number;
  createdAt: string;
  publishedAt: string | null;
};
export type AdminAnnouncementDto = AnnouncementDto & {
  status: AnnouncementStatus;
  computedState: AnnouncementComputedState;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
};
export type AnnouncementInput = {
  title: string;
  body: string;
  kind: AnnouncementKind;
  placements: AnnouncementPlacement[];
  priority?: number;
  startsAt?: string;
  endsAt?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
};
export type AnnouncementPatch = Partial<AnnouncementInput> & { revision: number };
export type AnnouncementPage = {
  items: AdminAnnouncementDto[];
  page: number;
  limit: number;
  total: number;
};
