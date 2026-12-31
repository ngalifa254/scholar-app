"use client";

import { useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { useCan } from "@/components/auth/permissions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetDescription, SheetTitle, SideSheetContent } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { recomputeAllScores, saveSettings } from "@/lib/actions";
import type { AppSettings } from "@/types";

type SaveState = "idle" | "saving" | "saved" | "error";

const WEIGHT_FIELDS = [
  { key: "scoringChildStatus" as const, label: "Family situation", desc: "Orphan/guardian background" },
  { key: "scoringAcademic" as const, label: "Academic merit (CBC)", desc: "KJSEA points (out of 72)" },
  { key: "scoringCharacter" as const, label: "Character & Leadership", desc: "Excellent to below average" },
  { key: "scoringHardship" as const, label: "Hardship indicators", desc: "Number of hardship factors" },
];

/**
 * Programme dates and scoring weights, in a drawer on the Applicants page.
 * These used to be the first two tabs of the Settings page.
 *
 * Three permissions, because the sheet does three things. `settings.edit`
 * covers the programme dates and the quota; `scoring.edit` the four weights,
 * which decide who is selected and so are not a programme date; and
 * `scoring.recompute` the re-scoring of every applicant. `saveSettings` and
 * `recomputeAllScores` check all three again. Only a superadmin holds any of
 * them today. Staff still see the values, read-only, because knowing how
 * applicants are scored is part of reading the scores.
 *
 * `canEdit` stays a prop because the Applicants page already asks the
 * settings question for its own header; the other two ask for themselves.
 */
export default function ProgrammeScoringSheet({
  settings,
  canEdit = false,
}: {
  /** `settings.edit`: the one permission `saveSettings` checks. */
  canEdit?: boolean;
  settings: AppSettings;
}) {
  const canEditWeights = useCan("scoring.edit");
  const canRecompute = useCan("scoring.recompute");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<AppSettings>(settings);
  // What is in settings/1, as far as this sheet knows: the server-rendered
  // values, then whatever a successful save wrote. A recompute uses these, not
  // the form, so the sheet has to track them separately.
  const [saved, setSaved] = useState<AppSettings>(settings);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [recomputeMsg, setRecomputeMsg] = useState("");

  function set<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  const weightSum =
    form.scoringChildStatus + form.scoringAcademic + form.scoringCharacter + form.scoringHardship;
  const weightsValid = weightSum === 100;

  // What a recompute would actually use: the weights saved in `settings/1`,
  // which is where the action reads them from. Unsaved edits in this form are
  // ignored, so the dialog says so rather than quoting numbers that will not
  // be applied.
  const savedWeights = [
    saved.scoringChildStatus,
    saved.scoringAcademic,
    saved.scoringCharacter,
    saved.scoringHardship,
  ];
  const savedWeightsValid = savedWeights.reduce((total, weight) => total + weight, 0) === 100;
  const weightsDirty =
    form.scoringChildStatus !== saved.scoringChildStatus ||
    form.scoringAcademic !== saved.scoringAcademic ||
    form.scoringCharacter !== saved.scoringCharacter ||
    form.scoringHardship !== saved.scoringHardship;

  async function handleSave() {
    setSaveState("saving");
    setSaveError("");
    const result = await saveSettings(form);
    if (result.error) {
      setSaveState("error");
      setSaveError(result.error);
      return;
    }
    setSaved(form);
    setSaveState("saved");
    setTimeout(() => setSaveState("idle"), 2500);
  }

  async function handleRecompute() {
    if (!savedWeightsValid) return;
    setRecomputing(true);
    setRecomputeMsg("");
    const result = await recomputeAllScores();
    setRecomputing(false);
    setConfirmOpen(false);
    setRecomputeMsg(
      result.error ? `Error: ${result.error}` : `Updated scores for ${result.updated} applicants.`
    );
  }

  // Named one by one rather than as a single sentence, because they are two
  // permissions: a role could hold one without the other.
  const restrictions = [
    canEditWeights ? "" : "change the weights",
    canRecompute ? "" : "recompute every applicant's score",
  ].filter(Boolean);

  /**
   * One button, rendered on whichever tab the person may save from. The
   * Programme tab passes `settings.edit` and the Scoring tab
   * `scoring.edit`: a role holding only one of the two still gets a Save
   * where its own fields are, and none where they are read-only.
   */
  const saveButtonFor = (allowed: boolean) => !allowed ? null : (
    <div className="flex items-center gap-3 pt-2">
      <Button onClick={handleSave} disabled={saveState === "saving"} className="flex items-center gap-2">
        {saveState === "saving" ? (
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
        ) : saveState === "saved" ? (
          <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
        ) : (
          <Save aria-hidden="true" className="h-4 w-4" />
        )}
        {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : "Save changes"}
      </Button>
      {saveState === "error" && (
        <p role="alert" className="flex items-center gap-1 text-sm text-destructive">
          <AlertCircle aria-hidden="true" className="h-4 w-4" /> {saveError}
        </p>
      )}
    </div>
  );

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className="gap-1.5">
        <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
        Programme &amp; scoring
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SideSheetContent aria-describedby="programme-scoring-description">
          <SheetTitle className="pr-8 text-2xl font-bold">Programme &amp; scoring</SheetTitle>
          <SheetDescription id="programme-scoring-description" className="mt-1 text-sm text-muted-foreground">
            The scholarship cycle and how applicants are scored.
          </SheetDescription>

          <Tabs defaultValue="programme" className="mt-5">
            <TabsList className="mb-6">
              <TabsTrigger value="programme" className="flex items-center gap-1.5">
                <Calendar aria-hidden="true" className="h-3.5 w-3.5" /> Programme
              </TabsTrigger>
              <TabsTrigger value="scoring" className="flex items-center gap-1.5">
                <BarChart3 aria-hidden="true" className="h-3.5 w-3.5" /> Scoring
              </TabsTrigger>
            </TabsList>

            <TabsContent value="programme" className="space-y-5">
              <p className="text-sm text-muted-foreground">
                Set the active scholarship year, application window and intake quota.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="scholarship-year">Scholarship year</Label>
                  <Input
                    id="scholarship-year"
                    value={form.scholarshipYear}
                    disabled={!canEdit}
                    onChange={(event) => set("scholarshipYear", event.target.value)}
                    placeholder="e.g. 2025/2026"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="intake-quota">Intake quota</Label>
                  <Input
                    id="intake-quota"
                    type="number"
                    min={1}
                    value={form.intakeQuota}
                    disabled={!canEdit}
                    onChange={(event) => set("intakeQuota", Number(event.target.value))}
                    placeholder="Number of scholarships"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="applications-open">Applications open</Label>
                  <Input
                    id="applications-open"
                    type="date"
                    value={form.appOpenDate}
                    disabled={!canEdit}
                    onChange={(event) => set("appOpenDate", event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="applications-close">Applications close</Label>
                  <Input
                    id="applications-close"
                    type="date"
                    value={form.appCloseDate}
                    disabled={!canEdit}
                    onChange={(event) => set("appCloseDate", event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="selection-deadline">Selection deadline</Label>
                  <Input
                    id="selection-deadline"
                    type="date"
                    value={form.selectionDeadline}
                    disabled={!canEdit}
                    onChange={(event) => set("selectionDeadline", event.target.value)}
                  />
                </div>
              </div>
              {saveButtonFor(canEdit)}
            </TabsContent>

            <TabsContent value="scoring" className="space-y-5">
              <p className="text-sm text-muted-foreground">
                Adjust how each dimension contributes to the total score. Weights must sum to exactly
                100%.
              </p>
              {WEIGHT_FIELDS.map(({ key, label, desc }) => (
                <div key={key} className="flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">{desc}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={form[key]}
                      disabled={!canEditWeights}
                      aria-label={`${label} weight, percent`}
                      onChange={(event) => set(key, Number(event.target.value))}
                      className="w-20 text-right"
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                </div>
              ))}

              <div
                className={`flex items-center justify-between border-t border-border px-1 pt-1 text-sm font-medium ${
                  weightsValid ? "text-primary" : "text-destructive"
                }`}
              >
                <span>Total</span>
                <span>
                  {weightSum}%{weightsValid ? "" : " (must equal 100%)"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {saveButtonFor(canEditWeights)}
                {canRecompute && (
                  <Button
                    variant="outline"
                    disabled={!savedWeightsValid || recomputing}
                    onClick={() => { setRecomputeMsg(""); setConfirmOpen(true); }}
                    className="flex items-center gap-2"
                  >
                    <RefreshCw aria-hidden="true" className="h-4 w-4" />
                    Recompute all scores
                  </Button>
                )}
              </div>
              {restrictions.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Only a superadmin can {restrictions.join(" or ")}.
                </p>
              )}
              {recomputeMsg && <p className="text-sm text-muted-foreground">{recomputeMsg}</p>}
            </TabsContent>
          </Tabs>
        </SideSheetContent>
      </Sheet>

      <Dialog open={confirmOpen} onOpenChange={(next) => { if (!recomputing) setConfirmOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recompute every applicant&apos;s score?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Every applicant is re-scored with the saved weights ({savedWeights.join(" / ")}).
            Rankings will change.
          </p>
          {weightsDirty && (
            <p className="text-sm text-destructive">
              The weights in the form have not been saved, so they will not be used. Save them
              first if you want this recompute to apply them.
            </p>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={recomputing} onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={recomputing} onClick={handleRecompute} className="gap-1.5">
              {recomputing ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
              )}
              {recomputing ? "Recomputing…" : "Recompute all scores"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
