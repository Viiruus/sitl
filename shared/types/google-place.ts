export type GooglePlaceReview = {
  authorName: string | null
  authorUrl: string | null
  authorPhotoUrl: string | null
  rating: number | null
  relativeTime: string | null
  publishedAt: string | null
  visitDate: string | null
  url: string | null
  text: string
}

export type GooglePlaceSummary = {
  source?: 'places' | 'business-profile'
  url: string | null
  writeReviewUrl: string | null
  reviewsUrl: string | null
  rating: number | null
  reviewCount: number | null
  reviews: GooglePlaceReview[]
}
