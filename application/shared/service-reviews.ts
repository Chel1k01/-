export const serviceReviewStatuses = {
  PENDING: "На проверке",
  PUBLISHED: "Опубликованные",
  HIDDEN: "Скрытые"
} as const;

export type ServiceReviewStatus = keyof typeof serviceReviewStatuses;

export type ServiceReview = {
  id: number;
  authorName: string;
  serviceName: string;
  rating: number;
  text: string;
  hasPhoto: boolean;
  createdAt: string;
};

export type ServiceReviewFeed = {
  rating: number | null;
  reviewCount: number;
  servicedClients: number;
  showcaseClientCount?: number;
  reviews: ServiceReview[];
};

export type ReviewModerationPage = {
  reviews: ReviewModerationEntry[];
  nextBefore: number | null;
  counts: Record<ServiceReviewStatus, number>;
};

export type ReviewModerationEntry = ServiceReview & { commentCount: number };

export type ReviewComment = {
  id: number;
  authorName: string;
  text: string;
  createdAt: string;
};

export const publicReviewCommentMaxLength = 1000;

export type PublicReviewThread = {
  review: ServiceReview;
  comments: ReviewComment[];
  nextBefore: number | null;
};
