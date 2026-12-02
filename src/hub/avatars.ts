/** Selectable avatar badges for the player profile (emoji on a coloured disc). */
export type Avatar = { id: string; emoji: string; color: string; label: string };

export const AVATARS: Avatar[] = [
  { id: 'fox', emoji: '🦊', color: '#FF9600', label: 'Fox' },
  { id: 'cat', emoji: '🐱', color: '#FFC800', label: 'Cat' },
  { id: 'panda', emoji: '🐼', color: '#9AA3B5', label: 'Panda' },
  { id: 'frog', emoji: '🐸', color: '#58CC02', label: 'Frog' },
  { id: 'octo', emoji: '🐙', color: '#FF6FAE', label: 'Octopus' },
  { id: 'owl', emoji: '🦉', color: '#A0703C', label: 'Owl' },
  { id: 'robot', emoji: '🤖', color: '#1CB0F6', label: 'Robot' },
  { id: 'alien', emoji: '👾', color: '#CE82FF', label: 'Alien' },
  { id: 'dragon', emoji: '🐲', color: '#2BD4C3', label: 'Dragon' },
  { id: 'unicorn', emoji: '🦄', color: '#E0457B', label: 'Unicorn' },
  { id: 'rocket', emoji: '🚀', color: '#3A3FBF', label: 'Rocket' },
  { id: 'crown', emoji: '👑', color: '#E0AC00', label: 'Crown' },
];

export const avatarById = (id: string): Avatar => AVATARS.find((a) => a.id === id) ?? AVATARS[0];
