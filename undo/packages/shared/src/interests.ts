// Interest catalogue. Slugs are stored in profiles.interests and must never be renamed;
// add new slugs instead and retire old ones by removing them from the picker only.

export type InterestCategory =
  | 'outdoors'
  | 'culture'
  | 'music'
  | 'food'
  | 'sport'
  | 'games'
  | 'going_out'
  | 'lifestyle'
  | 'ideas';

export interface Interest {
  slug: string;
  label: string;
  category: InterestCategory;
}

export const INTEREST_CATEGORIES: ReadonlyArray<{ id: InterestCategory; label: string }> = [
  { id: 'going_out', label: 'Going out' },
  { id: 'music', label: 'Music' },
  { id: 'food', label: 'Food & drink' },
  { id: 'sport', label: 'Sport & fitness' },
  { id: 'outdoors', label: 'Outdoors' },
  { id: 'culture', label: 'Arts & culture' },
  { id: 'games', label: 'Games & tech' },
  { id: 'lifestyle', label: 'Lifestyle' },
  { id: 'ideas', label: 'Ideas' },
];

export const INTERESTS: ReadonlyArray<Interest> = [
  { slug: 'comedy', label: 'Comedy', category: 'going_out' },
  { slug: 'festivals', label: 'Festivals', category: 'going_out' },
  { slug: 'clubbing', label: 'Clubbing', category: 'going_out' },
  { slug: 'karaoke', label: 'Karaoke', category: 'going_out' },
  { slug: 'pub_quizzes', label: 'Pub quizzes', category: 'going_out' },
  { slug: 'bowling', label: 'Bowling', category: 'going_out' },
  { slug: 'cinema', label: 'Cinema', category: 'going_out' },
  { slug: 'escape_rooms', label: 'Escape rooms', category: 'going_out' },
  { slug: 'live_music', label: 'Live music', category: 'music' },
  { slug: 'jazz', label: 'Jazz', category: 'music' },
  { slug: 'hip_hop', label: 'Hip hop', category: 'music' },
  { slug: 'indie', label: 'Indie', category: 'music' },
  { slug: 'techno', label: 'Techno', category: 'music' },
  { slug: 'house', label: 'House', category: 'music' },
  { slug: 'classical', label: 'Classical', category: 'music' },
  { slug: 'rnb', label: 'R&B', category: 'music' },
  { slug: 'afrobeats', label: 'Afrobeats', category: 'music' },
  { slug: 'kpop', label: 'K-pop', category: 'music' },
  { slug: 'singing', label: 'Singing', category: 'music' },
  { slug: 'playing_music', label: 'Playing an instrument', category: 'music' },
  { slug: 'cooking', label: 'Cooking', category: 'food' },
  { slug: 'baking', label: 'Baking', category: 'food' },
  { slug: 'coffee', label: 'Coffee', category: 'food' },
  { slug: 'wine', label: 'Wine', category: 'food' },
  { slug: 'craft_beer', label: 'Craft beer', category: 'food' },
  { slug: 'cocktails', label: 'Cocktails', category: 'food' },
  { slug: 'plant_based', label: 'Plant-based food', category: 'food' },
  { slug: 'street_food', label: 'Street food', category: 'food' },
  { slug: 'brunch', label: 'Brunch', category: 'food' },
  { slug: 'gym', label: 'Gym', category: 'sport' },
  { slug: 'running', label: 'Running', category: 'sport' },
  { slug: 'yoga', label: 'Yoga', category: 'sport' },
  { slug: 'pilates', label: 'Pilates', category: 'sport' },
  { slug: 'football', label: 'Football', category: 'sport' },
  { slug: 'basketball', label: 'Basketball', category: 'sport' },
  { slug: 'tennis', label: 'Tennis', category: 'sport' },
  { slug: 'padel', label: 'Padel', category: 'sport' },
  { slug: 'boxing', label: 'Boxing', category: 'sport' },
  { slug: 'martial_arts', label: 'Martial arts', category: 'sport' },
  { slug: 'dancing', label: 'Dancing', category: 'sport' },
  { slug: 'swimming', label: 'Swimming', category: 'sport' },
  { slug: 'hiking', label: 'Hiking', category: 'outdoors' },
  { slug: 'climbing', label: 'Climbing', category: 'outdoors' },
  { slug: 'cycling', label: 'Cycling', category: 'outdoors' },
  { slug: 'camping', label: 'Camping', category: 'outdoors' },
  { slug: 'surfing', label: 'Surfing', category: 'outdoors' },
  { slug: 'skiing', label: 'Skiing', category: 'outdoors' },
  { slug: 'gardening', label: 'Gardening', category: 'outdoors' },
  { slug: 'art', label: 'Art', category: 'culture' },
  { slug: 'museums', label: 'Museums', category: 'culture' },
  { slug: 'theatre', label: 'Theatre', category: 'culture' },
  { slug: 'photography', label: 'Photography', category: 'culture' },
  { slug: 'film', label: 'Film', category: 'culture' },
  { slug: 'reading', label: 'Reading', category: 'culture' },
  { slug: 'writing', label: 'Writing', category: 'culture' },
  { slug: 'poetry', label: 'Poetry', category: 'culture' },
  { slug: 'design', label: 'Design', category: 'culture' },
  { slug: 'fashion', label: 'Fashion', category: 'culture' },
  { slug: 'video_games', label: 'Video games', category: 'games' },
  { slug: 'board_games', label: 'Board games', category: 'games' },
  { slug: 'chess', label: 'Chess', category: 'games' },
  { slug: 'anime', label: 'Anime', category: 'games' },
  { slug: 'tech', label: 'Tech', category: 'games' },
  { slug: 'coding', label: 'Coding', category: 'games' },
  { slug: 'travel', label: 'Travel', category: 'lifestyle' },
  { slug: 'languages', label: 'Learning languages', category: 'lifestyle' },
  { slug: 'volunteering', label: 'Volunteering', category: 'lifestyle' },
  { slug: 'dogs', label: 'Dogs', category: 'lifestyle' },
  { slug: 'cats', label: 'Cats', category: 'lifestyle' },
  { slug: 'meditation', label: 'Meditation', category: 'lifestyle' },
  { slug: 'sustainability', label: 'Sustainability', category: 'lifestyle' },
  { slug: 'faith', label: 'Faith', category: 'lifestyle' },
  { slug: 'science', label: 'Science', category: 'ideas' },
  { slug: 'history', label: 'History', category: 'ideas' },
  { slug: 'politics', label: 'Politics', category: 'ideas' },
  { slug: 'philosophy', label: 'Philosophy', category: 'ideas' },
  { slug: 'podcasts', label: 'Podcasts', category: 'ideas' },
  { slug: 'startups', label: 'Startups', category: 'ideas' },
];

export const INTEREST_SLUGS: ReadonlySet<string> = new Set(INTERESTS.map((i) => i.slug));

const LABELS = new Map(INTERESTS.map((i) => [i.slug, i.label]));
export function interestLabel(slug: string): string {
  return LABELS.get(slug) ?? slug;
}

const CATEGORIES = new Map(INTERESTS.map((i) => [i.slug, i.category]));
export function interestCategory(slug: string): InterestCategory | null {
  return CATEGORIES.get(slug) ?? null;
}
