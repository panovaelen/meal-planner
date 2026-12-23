// Small photos for shopping list items. Mealie foods have no pictures, so photos come by food name
// (lower case) from a map. Only the phone preview sets one, from TheMealDB's ingredient photos
// (Lena, 23 Dec 2026). A food with no photo gets none: Lena prefers an empty space to a drawn picture.
let photos: Record<string, string> = {}
export function setFoodPhotos(map: Record<string, string>) {
  photos = map
}
/** True when any food photos are set, so rows keep the photo column (empty where a food has none). */
export const hasFoodPhotos = () => Object.keys(photos).length > 0

/** The photo for a food, as an address relative to the app, or undefined. */
export function foodIcon(name: string) {
  const photo = photos[name.toLowerCase().trim()]
  return photo ? `${import.meta.env.BASE_URL}${photo}` : undefined
}
