// Player faces: DiceBear "jonna-kids", hashed from the player's name (same name -> same face).
export function avatarUrl(name: string): string {
  return `https://api.dicebear.com/11.x/jonna-kids/svg?seed=${encodeURIComponent(name || 'player')}`
}
