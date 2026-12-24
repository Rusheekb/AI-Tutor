import { describe, expect, it } from "vitest";
import { SKILLS, ancestorsOf, getSkill, renderCatalog } from "@/lib/curriculum";
import { MASTERY, SECURE_ENOUGH, decayed, prior, update } from "@/lib/learner/bkt";
import { applyEvidence, estimate, frontier, type LearnerState } from "@/lib/learner/model";
import { CalculationError, describe as describeValue, evaluate } from "@/lib/math/rational";

const NOW = Date.UTC(2026, 0, 15);
const DAY = 24 * 60 * 60 * 1000;

describe("curriculum", () => {
  it("has unique ids and only known prerequisites", () => {
    const ids = new Set(SKILLS.map((skill) => skill.id));
    expect(ids.size).toBe(SKILLS.length);
    for (const skill of SKILLS) {
      for (const prerequisite of skill.prerequisites) {
        expect(ids.has(prerequisite), `${skill.id} -> ${prerequisite}`).toBe(true);
      }
    }
  });

  it("never builds on a skill from a later grade, so the graph has no cycles", () => {
    for (const skill of SKILLS) {
      for (const prerequisite of skill.prerequisites) {
        const before = getSkill(prerequisite)!;
        expect(before.grade, `${skill.id} -> ${prerequisite}`).toBeLessThanOrEqual(skill.grade);
      }
      expect(ancestorsOf(skill.id).some((ancestor) => ancestor.id === skill.id)).toBe(false);
    }
  });

  it("covers every grade from kindergarten to 8", () => {
    for (let grade = 0; grade <= 8; grade += 1) {
      expect(SKILLS.filter((skill) => skill.grade === grade).length).toBeGreaterThanOrEqual(5);
    }
  });

  it("renders the same catalog every time, so the prompt cache holds", () => {
    expect(renderCatalog()).toBe(renderCatalog());
    expect(renderCatalog().split("\n")).toHaveLength(SKILLS.length);
  });
});

describe("knowledge tracing", () => {
  it("moves up on success and down on a miss", () => {
    expect(update(0.25, "correct")).toBeGreaterThan(0.25);
    expect(update(0.6, "incorrect")).toBeLessThan(0.6);
  });

  it("trusts an explanation most and a hinted answer least", () => {
    const explained = update(0.3, "explained");
    const correct = update(0.3, "correct");
    const helped = update(0.3, "correct_with_help");
    expect(explained).toBeGreaterThan(correct);
    expect(correct).toBeGreaterThan(helped);
    expect(helped).toBeGreaterThan(0.3);
  });

  it("treats a miss after a hint as worse than a first-try miss", () => {
    expect(update(0.5, "incorrect_after_help")).toBeLessThan(update(0.5, "incorrect"));
  });

  it("needs repeated success, not one lucky answer, to call a grade-level skill mastered", () => {
    let p = prior(4, 4);
    p = update(p, "correct");
    expect(p).toBeLessThan(MASTERY);
    p = update(p, "correct");
    p = update(p, "correct");
    expect(p).toBeGreaterThanOrEqual(MASTERY);
  });

  it("stays inside (0, 1) however long the streak", () => {
    let up = 0.5;
    let down = 0.5;
    for (let i = 0; i < 50; i += 1) {
      up = update(up, "explained");
      down = update(down, "incorrect_after_help");
    }
    expect(up).toBeLessThan(1);
    expect(down).toBeGreaterThan(0);
  });

  it("forgets slowly toward a resting point, never below it", () => {
    expect(decayed(0.97, 0, 0.7)).toBe(0.97);
    expect(decayed(0.97, 60, 0.7)).toBeCloseTo(0.835, 3);
    expect(decayed(0.97, 10_000, 0.7)).toBeCloseTo(0.7, 3);
    expect(decayed(0.4, 365, 0.7)).toBe(0.4);
  });

  it("assumes earlier grades are known and later ones are not", () => {
    expect(prior(2, 5)).toBeGreaterThan(prior(4, 5));
    expect(prior(4, 5)).toBeGreaterThanOrEqual(SECURE_ENOUGH);
    expect(prior(5, 5)).toBeLessThan(SECURE_ENOUGH);
    expect(prior(7, 5)).toBeLessThan(prior(6, 5));
  });
});

describe("learner model", () => {
  it("starts a new child at grade level, on skills whose foundations are assumed", () => {
    const top = frontier(new Map(), 4, NOW, { limit: 5 });
    expect(top.length).toBe(5);
    for (const item of top) expect(item.skill.grade).toBe(4);
  });

  it("recommends raising difficulty after a streak, then advancing on mastery", () => {
    const states: LearnerState = new Map();
    const first = applyEvidence(states, 3, "g3-mult-concept", "correct", NOW);
    expect(first.recommendation.action).toBe("continue");
    const second = applyEvidence(states, 3, "g3-mult-concept", "correct", NOW);
    expect(second.recommendation.action).toBe("raise_difficulty");
    const third = applyEvidence(states, 3, "g3-mult-concept", "explained", NOW);
    expect(third.newlyMastered).toBe(true);
    expect(third.recommendation.action).toBe("advance");
    expect(third.recommendation.skillId).not.toBe("g3-mult-concept");
    // It moves on to something this skill unlocked.
    expect(getSkill(third.recommendation.skillId)!.prerequisites).toContain("g3-mult-concept");
  });

  it("steps back to the foundation after two misses in a row", () => {
    const states: LearnerState = new Map();
    applyEvidence(states, 4, "g4-fractions-equivalent", "incorrect", NOW);
    const second = applyEvidence(states, 4, "g4-fractions-equivalent", "incorrect_after_help", NOW);
    expect(second.recommendation.action).toBe("step_back");
    expect(getSkill("g4-fractions-equivalent")!.prerequisites).toContain(second.recommendation.skillId);
    expect(second.after).toBeLessThan(second.before);
  });

  it("puts unchecked foundations in doubt after a miss, so they surface for practice", () => {
    const states: LearnerState = new Map();
    const before = estimate(states, getSkill("g3-fractions-compare-same")!, 4, NOW).p;
    applyEvidence(states, 4, "g4-fractions-equivalent", "incorrect", NOW);
    applyEvidence(states, 4, "g4-fractions-equivalent", "incorrect", NOW);
    const after = estimate(states, getSkill("g3-fractions-compare-same")!, 4, NOW);
    expect(after.p).toBeLessThan(before);
    expect(after.p).toBeLessThan(SECURE_ENOUGH);
    const top = frontier(states, 4, NOW, { limit: 3 }).map((item) => item.skill.id);
    expect(top.some((id) => getSkill("g4-fractions-equivalent")!.prerequisites.includes(id))).toBe(true);
    // The harder skill waits until its foundations are back.
    expect(frontier(states, 4, NOW).map((item) => item.skill.id)).not.toContain("g4-fractions-equivalent");
  });

  it("reteaches instead of stepping back when the foundations are proven", () => {
    const states: LearnerState = new Map();
    for (const id of getSkill("g3-div-concept")!.prerequisites) {
      for (let i = 0; i < 4; i += 1) applyEvidence(states, 3, id, "explained", NOW);
    }
    applyEvidence(states, 3, "g3-div-concept", "incorrect", NOW);
    const second = applyEvidence(states, 3, "g3-div-concept", "incorrect", NOW);
    expect(second.recommendation.action).toBe("reteach");
    expect(second.recommendation.level).toBe("intro");
  });

  it("credits the skills underneath when a harder one is mastered", () => {
    const states: LearnerState = new Map();
    let result = applyEvidence(states, 6, "g7-two-step-equations", "explained", NOW);
    for (let i = 0; i < 4 && !result.newlyMastered; i += 1) {
      result = applyEvidence(states, 6, "g7-two-step-equations", "explained", NOW);
    }
    expect(result.newlyMastered).toBe(true);
    const underneath = estimate(states, getSkill("g6-one-step-equations")!, 6, NOW);
    expect(underneath.p).toBeGreaterThanOrEqual(0.9);
    expect(underneath.status).toBe("assumed");
  });

  it("never overwrites direct evidence with an inference", () => {
    const states: LearnerState = new Map();
    applyEvidence(states, 6, "g6-expressions", "incorrect", NOW);
    applyEvidence(states, 6, "g6-expressions", "incorrect", NOW);
    const observed = states.get("g6-expressions")!.pKnown;
    for (let i = 0; i < 5; i += 1) applyEvidence(states, 6, "g6-one-step-equations", "explained", NOW);
    expect(states.get("g6-expressions")!.pKnown).toBe(observed);
  });

  it("brings a mastered skill back for review after a long gap", () => {
    const states: LearnerState = new Map();
    for (let i = 0; i < 4; i += 1) applyEvidence(states, 3, "g3-mult-facts", "correct", NOW);
    const skill = getSkill("g3-mult-facts")!;
    expect(estimate(states, skill, 3, NOW + 7 * DAY).status).toBe("mastered");
    expect(estimate(states, skill, 3, NOW + 120 * DAY).status).toBe("review");
    const later = frontier(states, 3, NOW + 120 * DAY);
    expect(later.find((item) => item.skill.id === "g3-mult-facts")?.kind).toBe("review");
    // Even faded, it still counts as a foundation for what comes after it.
    expect(estimate(states, skill, 3, NOW + 2000 * DAY).p).toBeGreaterThanOrEqual(SECURE_ENOUGH);
  });

  it("lets a child who is ahead move past their grade", () => {
    const states: LearnerState = new Map();
    for (const skill of SKILLS.filter((item) => item.grade === 2)) {
      for (let i = 0; i < 4; i += 1) applyEvidence(states, 2, skill.id, "explained", NOW);
    }
    const top = frontier(states, 2, NOW, { limit: 3 });
    expect(top.length).toBeGreaterThan(0);
    for (const item of top) expect(item.skill.grade).toBe(3);
  });
});

describe("calculator", () => {
  const value = (expression: string) => evaluate(expression).toFractionString();

  it("does exact fraction arithmetic", () => {
    expect(value("1/2 + 1/3")).toBe("5/6");
    expect(value("3/4 - 1/4")).toBe("1/2");
    expect(value("2/3 * 3/4")).toBe("1/2");
    expect(value("(1/2) / (1/4)")).toBe("2");
    expect(value("0.1 + 0.2")).toBe("3/10");
  });

  it("follows the order of operations", () => {
    expect(value("2 + 3 * 4")).toBe("14");
    expect(value("(2 + 3) * 4")).toBe("20");
    expect(value("2 ^ 3 ^ 2")).toBe("512");
    expect(value("-2 ^ 2")).toBe("-4");
    expect(value("2(3 + 4)")).toBe("14");
    expect(value("10 - 4 - 3")).toBe("3");
    expect(value("2 ^ -2")).toBe("1/4");
  });

  it("reads the symbols children and worksheets use", () => {
    expect(value("6 × 7")).toBe("42");
    expect(value("84 ÷ 7")).toBe("12");
    expect(value("9 − 12")).toBe("-3");
    expect(value("15% * 80")).toBe("12");
    expect(value("1,250 + 750")).toBe("2000");
  });

  it("describes a result in the forms a child might answer in", () => {
    expect(describeValue(evaluate("7/4"))).toBe("7/4 = 1 3/4 = 1.75");
    expect(describeValue(evaluate("1/3"))).toContain("0.3333333333…");
    expect(describeValue(evaluate("12 * 12"))).toBe("144");
  });

  it("rejects what it cannot read instead of guessing", () => {
    for (const bad of ["1/0", "2 +", "(3", "1 3/4", "2 * x + 1", "process.exit()", "1.2.3", "2 ^ 0.5", "9^99"]) {
      expect(() => evaluate(bad), bad).toThrow(CalculationError);
    }
    expect(() => evaluate("((((2^64)^64)^64)^64)^64")).toThrow(CalculationError);
  });
});
