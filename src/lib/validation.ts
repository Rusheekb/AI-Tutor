import { z } from "zod";

export const AVATARS = ["fox", "owl", "panda", "tiger", "frog", "unicorn", "octopus", "turtle"] as const;
export type Avatar = (typeof AVATARS)[number];

export const AVATAR_EMOJI: Record<Avatar, string> = {
  fox: "🦊",
  owl: "🦉",
  panda: "🐼",
  tiger: "🐯",
  frog: "🐸",
  unicorn: "🦄",
  octopus: "🐙",
  turtle: "🐢",
};

export function avatarEmoji(avatar: string): string {
  return AVATAR_EMOJI[avatar as Avatar] ?? AVATAR_EMOJI.fox;
}

export const Credentials = z.object({
  email: z.email("Enter a valid email address.").max(200).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(8, "Use at least 8 characters for your password.").max(200),
});

export const ChildInput = z.object({
  name: z.string().trim().min(1, "Enter a first name.").max(40),
  grade: z.number().int().min(0).max(8),
  interests: z.string().trim().max(200).default(""),
  avatar: z.enum(AVATARS).default("fox"),
});

export const MODES = ["practice", "homework", "explore"] as const;
