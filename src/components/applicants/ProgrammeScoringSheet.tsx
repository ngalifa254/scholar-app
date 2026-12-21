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
  { key: "scoringAcademic" as const, label: "Academic merit (CBC)", desc: "EE / ME / AE / BE level" },
  { key: "scoringCharacter" as const, label: "Character & Leadership", desc: "Excellent to below average" },
  { key: "scoringHardship" as const, label: "Hardship indicators", desc: "Number of hardship factors" },
];

/**
 * Programme dates and scoring weights, in a drawer on the Applicants page.
 * These used to be the first two tabs of the Settings page; the save and
 * recompute behaviour is unchanged, except that recomputing every applicant's
 * score now asks for confirmation first.
 */
export default function ProgrammeScoringSheet({ settings }: { settings: AppSettings }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<AppSettings>(settings);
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

  async function handleSave() {
    setSaveState("saving");
    setSaveError("");
    const result = await saveSettings(form);
    if (result.error) {
      setSaveState("error");
      setSaveError(result.error);
      return;
    }
    setSaveState("saved");
    setTimeout(() => setSaveState("idle"), 2500);
  }

  async function handleRecompute() {
    if (!weightsValid) return;
    setRecomputing(true);
    setRecomputeMsg("");
    const result = await recomputeAllScores({
      scoringChildStatus: form.scoringChildStatus,
      scoringAcademic: form.scoringAcademic,
      scoringCharacter: form.scoringCharacter,
      scoringHardship: form.scoringHardship,
    });
    setRecomputing(false);
    setConfirmOpen(false);
    setRecomputeMsg(
      result.error ? `Error: ${result.error}` : `Updated scores for ${result.updated} applicants.`
    );
  }

  const saveButton = (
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
        <p className="flex items-center gap-1 text-sm text-destructive">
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
                    onChange={(event) => set("appOpenDate", event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="applications-close">Applications close</Label>
                  <Input
                    id="applications-close"
                    type="date"
                    value={form.appCloseDate}
                    onChange={(event) => set("appCloseDate", event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="selection-deadline">Selection deadline</Label>
                  <Input
                    id="selection-deadline"
                    type="date"
                    value={form.selectionDeadline}
                    onChange={(event) => set("selectionDeadline", event.target.value)}
                  />
                </div>
              </div>
              {saveButton}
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
                {saveButton}
                <Button
                  variant="outline"
                  disabled={!weightsValid || recomputing}
                  onClick={() => { setRecomputeMsg(""); setConfirmOpen(true); }}
                  className="flex items-center gap-2"
                >
                  <RefreshCw aria-hidden="true" className="h-4 w-4" />
                  Recompute all scores
                </Button>
              </div>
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
            Every applicant is re-scored with the weights shown here ({form.scoringChildStatus} /{" "}
            {form.scoringAcademic} / {form.scoringCharacter} / {form.scoringHardship}). Rankings will
            change. Save the weights first if you want them kept.
          </p>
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
