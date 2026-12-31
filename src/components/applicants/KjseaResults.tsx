"use client";

import {
  KJSEA_LEVELS,
  KJSEA_MAX_POINTS,
  KJSEA_PARTIAL_NOTE,
  KJSEA_SUBJECTS,
  hasKjseaGrades,
  isKjseaComplete,
  kjseaAcademicScore,
  kjseaGradedCount,
  kjseaLevelEntry,
  kjseaTotalPoints,
} from "@/lib/kjsea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { getScoreColor } from "@/lib/utils";
import type { KjseaGrades, KjseaLevel } from "@/types";

/**
 * Radix `Select` refuses an empty item value, so "not graded" travels as this
 * sentinel and is turned back into a missing key on the way out. It is never
 * stored.
 */
const BLANK = "none";

/**
 * What the grades add up to, and where academic merit is coming from because
 * of it -- on one line.
 *
 * Three states, because there are three: nothing entered, part entered, and
 * finished. The middle one is the one worth being plain about -- the points
 * are on screen but they are not what the applicant is scored on, and only
 * saying so stops the number being read as the score.
 */
function KjseaTotals({ grades }: { grades: KjseaGrades }) {
  const points = kjseaTotalPoints(grades);
  const graded = kjseaGradedCount(grades);
  const score = kjseaAcademicScore(grades);

  if (!hasKjseaGrades(grades)) {
    return (
      <p className="text-xs text-muted-foreground">
        None of the {KJSEA_SUBJECTS.length} entered &mdash; academic merit is scored from the
        CBC level.
      </p>
    );
  }

  if (!isKjseaComplete(grades) || score === null) {
    return (
      <p className="text-sm">
        <span className="font-medium">
          {graded} of {KJSEA_SUBJECTS.length} entered
        </span>
        <span className="text-muted-foreground">
          {" "}
          &middot; {points} points so far &mdash; {KJSEA_PARTIAL_NOTE}
        </span>
      </p>
    );
  }

  return (
    <p className="text-sm">
      <span className="font-medium">
        Total {points} / {KJSEA_MAX_POINTS} points
      </span>
      <span className="text-muted-foreground">
        {" "}
        &middot; academic merit{" "}
        <span className={`font-bold ${getScoreColor(score)}`}>{score}/100</span>
      </span>
    </p>
  );
}

/**
 * One dropdown per learning area, three to a row, with the running total on a
 * single line underneath.
 *
 * The option labels are `EE1 · 8` rather than the level's full name: nine of
 * these sit side by side, and the points are the part that is being compared.
 * The names are still in `kjsea.ts` and still shown in full on the profile's
 * read-only summary below.
 *
 * The whole grades map is handed back on every change, including any key that
 * is not one of the nine learning areas listed today: a record graded under a
 * since-renamed area keeps that grade rather than losing it to a save.
 */
export function KjseaResultsEditor({
  grades,
  onChange,
  disabled = false,
}: {
  grades: KjseaGrades;
  onChange: (grades: KjseaGrades) => void;
  disabled?: boolean;
}) {
  function setGrade(id: string, value: string) {
    const next = { ...grades };
    if (value === BLANK) delete next[id];
    else next[id] = value as KjseaLevel;
    onChange(next);
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {KJSEA_SUBJECTS.map((subject) => (
          <div key={subject.id} className="space-y-1.5">
            <Label htmlFor={`kjsea-${subject.id}`} className="block truncate">
              {subject.name}
            </Label>
            <Select
              value={grades[subject.id] ?? BLANK}
              disabled={disabled}
              onValueChange={(value) => setGrade(subject.id, value)}
            >
              <SelectTrigger id={`kjsea-${subject.id}`}>
                <SelectValue placeholder="Not graded" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BLANK}>Not graded</SelectItem>
                {KJSEA_LEVELS.map((level) => (
                  <SelectItem key={level.level} value={level.level}>
                    {level.level} &middot; {level.points}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <KjseaTotals grades={grades} />
    </div>
  );
}

/**
 * The same results read-only: every graded area, its points, and the total.
 *
 * Three to a row here too, and this is where the levels keep their full names
 * -- the editor's dropdowns are too narrow for them, a profile is not.
 */
export function KjseaResultsSummary({ grades }: { grades: KjseaGrades }) {
  if (!hasKjseaGrades(grades)) {
    return (
      <p className="text-sm text-muted-foreground">
        No KJSEA results recorded. Academic merit is scored from the CBC level.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
        {KJSEA_SUBJECTS.map((subject) => {
          const entry = kjseaLevelEntry(grades[subject.id]);
          return (
            <div key={subject.id} className="min-w-0 text-sm">
              <dt className="truncate text-xs text-muted-foreground">{subject.name}</dt>
              <dd className="font-semibold">
                {entry ? (
                  <>
                    {entry.level}{" "}
                    <span className="font-normal text-muted-foreground">
                      {entry.label} &middot; {entry.points}{" "}
                      {entry.points === 1 ? "point" : "points"}
                    </span>
                  </>
                ) : (
                  <span className="font-normal text-muted-foreground">Not graded</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <KjseaTotals grades={grades} />
    </div>
  );
}
