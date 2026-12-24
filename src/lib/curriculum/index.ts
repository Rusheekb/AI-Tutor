import { SKILLS, type Skill } from "./skills";

export * from "./skills";

const BY_ID = new Map<string, Skill>(SKILLS.map((skill) => [skill.id, skill]));

const DEPENDENTS = new Map<string, string[]>();
for (const skill of SKILLS) {
  for (const prerequisite of skill.prerequisites) {
    const list = DEPENDENTS.get(prerequisite) ?? [];
    list.push(skill.id);
    DEPENDENTS.set(prerequisite, list);
  }
}

export const SKILL_IDS: string[] = SKILLS.map((skill) => skill.id);

export function getSkill(id: string): Skill | undefined {
  return BY_ID.get(id);
}

export function requireSkill(id: string): Skill {
  const skill = BY_ID.get(id);
  if (!skill) throw new Error(`Unknown skill: ${id}`);
  return skill;
}

/** Skills that list `id` as a direct prerequisite. */
export function dependentsOf(id: string): Skill[] {
  return (DEPENDENTS.get(id) ?? []).map(requireSkill);
}

/** Every skill `id` builds on, directly or not. */
export function ancestorsOf(id: string): Skill[] {
  const seen = new Set<string>();
  const stack = [...requireSkill(id).prerequisites];
  while (stack.length > 0) {
    const next = stack.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    stack.push(...requireSkill(next).prerequisites);
  }
  return [...seen].map(requireSkill);
}

export function gradeLabel(grade: number): string {
  return grade === 0 ? "Kindergarten" : `Grade ${grade}`;
}

export function shortGrade(grade: number): string {
  return grade === 0 ? "K" : `G${grade}`;
}

/**
 * The catalog as the tutor sees it. It is part of the cached system prompt, so
 * it must render identically on every request.
 */
export function renderCatalog(): string {
  return SKILLS.map((skill) => {
    const needs = skill.prerequisites.length > 0 ? ` | builds on: ${skill.prerequisites.join(", ")}` : "";
    return `${skill.id} | ${shortGrade(skill.grade)} | ${skill.name}: ${skill.description}${needs}`;
  }).join("\n");
}
