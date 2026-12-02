// Own lanes and shared rows (FR-015, AC-20, AC-21, AC-22, research R4).
import { describe, expect, it } from 'vitest';
import type { AssignedLine } from '../../../src/graph/lines';
import { assignLines } from '../../../src/graph/lines';
import { assignLanes } from '../../../src/graph/lanes';
import { branch, c, indexOfCommit, onBranch } from './helpers';

function line(
  id: number,
  patch: Partial<AssignedLine> & Pick<AssignedLine, 'spanStart' | 'spanEnd'>,
): AssignedLine {
  return {
    id,
    branch: `branch-${id}`,
    kind: 'other',
    colorKey: 'violet',
    own: false,
    label: null,
    ...patch,
  };
}

const own = (
  id: number,
  kind: AssignedLine['kind'],
  name: string,
  start = 0,
  end = 99,
): AssignedLine =>
  line(id, { branch: name, kind, own: true, label: name, spanStart: start, spanEnd: end });

describe('own lanes', () => {
  it('puts main, master, develop, the priority branch and HEAD first, in that order', () => {
    const lines = [
      own(0, 'head', 'HEAD'),
      own(1, 'other', 'zeta'),
      own(2, 'develop', 'develop'),
      own(3, 'main', 'master'),
      own(4, 'main', 'main'),
    ];
    const { laneOfLine, lanes } = assignLanes(lines);
    expect(laneOfLine).toEqual([4, 3, 2, 1, 0]);
    expect(lanes.map((l) => l.label)).toEqual(['main', 'master', 'develop', 'zeta', 'HEAD']);
    expect(lanes.every((l) => l.own)).toBe(true);
  });

  it('keeps every segment of develop in the lane of develop', () => {
    const lines = [
      own(0, 'main', 'main'),
      own(1, 'develop', 'develop', 0, 5),
      { ...own(2, 'develop', 'develop', 3, 9), branch: null },
    ];
    const { laneOfLine, lanes } = assignLanes(lines);
    expect(laneOfLine[1]).toBe(laneOfLine[2]);
    expect(lanes).toHaveLength(2);
    expect(lanes[laneOfLine[1] as number]).toMatchObject({ own: true, label: 'develop' });
  });

  it('numbers lanes from 0 with no gaps', () => {
    const { lanes } = assignLanes([own(0, 'main', 'main'), line(1, { spanStart: 0, spanEnd: 3 })]);
    expect(lanes.map((l) => l.index)).toEqual([0, 1]);
  });
});

describe('shared rows', () => {
  it('puts lines that are open at the same time in different rows (AC-20)', () => {
    const lines = [
      own(0, 'main', 'main'),
      line(1, { spanStart: 2, spanEnd: 10 }),
      line(2, { spanStart: 4, spanEnd: 12 }),
    ];
    const { laneOfLine } = assignLanes(lines);
    expect(new Set(laneOfLine).size).toBe(3);
  });

  it('shares a row between lines that were not open at the same time (AC-21)', () => {
    const lines = [
      own(0, 'main', 'main'),
      own(1, 'develop', 'develop'),
      line(2, { spanStart: 2, spanEnd: 5 }),
      line(3, { spanStart: 6, spanEnd: 9 }),
    ];
    const { laneOfLine, lanes } = assignLanes(lines);
    expect(laneOfLine[2]).toBe(laneOfLine[3]);
    expect(laneOfLine[2]).toBeGreaterThan(laneOfLine[1] as number);
    expect(lanes).toHaveLength(3);
    expect(lanes[laneOfLine[2] as number]).toMatchObject({ own: false, label: null });
  });

  it('does not share a row when the second line starts where the first one ends', () => {
    const lines = [line(0, { spanStart: 0, spanEnd: 5 }), line(1, { spanStart: 5, spanEnd: 8 })];
    const { laneOfLine } = assignLanes(lines);
    expect(laneOfLine[0]).not.toBe(laneOfLine[1]);
  });

  it('never leaves two overlapping lines in the same row (any history)', () => {
    let state = 11;
    const random = (): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    const lines: AssignedLine[] = [own(0, 'main', 'main', 0, 400)];
    for (let id = 1; id <= 120; id++) {
      const start = Math.floor(random() * 380);
      lines.push(line(id, { spanStart: start, spanEnd: start + 1 + Math.floor(random() * 40) }));
    }
    const { laneOfLine } = assignLanes(lines);
    const byLane = new Map<number, AssignedLine[]>();
    lines.forEach((l, i) =>
      byLane.set(laneOfLine[i] as number, [...(byLane.get(laneOfLine[i] as number) ?? []), l]),
    );
    for (const [lane, inLane] of byLane) {
      if (lane === 0) continue;
      const sorted = [...inLane].sort((a, b) => a.spanStart - b.spanStart);
      for (let i = 1; i < sorted.length; i++) {
        expect((sorted[i] as AssignedLine).spanStart).toBeGreaterThan(
          (sorted[i - 1] as AssignedLine).spanEnd,
        );
      }
    }
  });

  it('uses as few rows as the overlap needs', () => {
    const lines = Array.from({ length: 6 }, (_, i) =>
      line(i, { spanStart: i * 10, spanEnd: i * 10 + 5 }),
    );
    expect(assignLanes(lines).lanes).toHaveLength(1);
  });

  it('is deterministic', () => {
    const make = (): AssignedLine[] => [
      own(0, 'main', 'main'),
      line(1, { spanStart: 3, spanEnd: 6 }),
      line(2, { spanStart: 3, spanEnd: 6 }),
      line(3, { spanStart: 7, spanEnd: 9 }),
    ];
    expect(assignLanes(make())).toEqual(assignLanes(make()));
  });

  it('handles no lines', () => {
    expect(assignLanes([])).toEqual({ laneOfLine: [], lanes: [] });
  });
});

describe('with real assignments', () => {
  it('puts claude/x, which leaves develop, in a shared row and keeps develop in its lane (AC-22)', () => {
    // main: 1 <- 2; develop: 3 <- 4 over 1; claude/x: 5 <- 6 over 4.
    const commits = [c(1, []), c(2, [1]), c(3, [1]), c(4, [3]), c(5, [4]), c(6, [5])];
    const assigned = assignLines(
      commits,
      [branch('main', 2), branch('develop', 4), branch('claude/x', 6)],
      null,
    );
    const { laneOfLine, lanes } = assignLanes(assigned.lines);
    const laneOf = (n: number): number =>
      laneOfLine[assigned.lineOfCommit[indexOfCommit(commits, n)] as number] as number;
    expect(laneOf(3)).toBe(laneOf(4));
    expect(lanes[laneOf(3)]).toMatchObject({ own: true, label: 'develop' });
    expect(laneOf(5)).toBe(laneOf(6));
    expect(laneOf(5)).not.toBe(laneOf(3));
    expect(lanes[laneOf(5)]?.own).toBe(false);
    expect(lanes[laneOf(1)]).toMatchObject({ own: true, label: 'main' });
  });

  it('makes the priority branch (HEAD) an own lane (FR-015)', () => {
    const commits = [c(1, []), c(2, [1]), c(3, [1])];
    const assigned = assignLines(
      commits,
      [branch('main', 2), branch('feature/x', 3, true)],
      onBranch('feature/x', 3),
    );
    const { lanes, laneOfLine } = assignLanes(assigned.lines);
    const featureLine = assigned.lines.findIndex((l) => l.branch === 'feature/x');
    expect(lanes[laneOfLine[featureLine] as number]).toMatchObject({
      own: true,
      label: 'feature/x',
    });
  });
});
