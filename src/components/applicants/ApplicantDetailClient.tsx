"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Mail,
  Calendar,
  GraduationCap,
  Loader2,
} from "lucide-react";
import { useCan } from "@/components/auth/permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import {
  getStatusConfig,
  getScoreColor,
  getScoreBarColor,
  formatDate,
} from "@/lib/utils";
import { ApplicantAvatar } from "@/components/ui/applicant-avatar";
import {
  CHILD_STATUS_LABELS,
  ACADEMIC_INCOMPLETE_LABEL,
  ACADEMIC_LABELS,
  CHARACTER_LABELS,
  isAcademicIncomplete,
  scoreDimensions,
  scoredFromKjsea,
} from "@/lib/scoring";
import {
  KJSEA_MAX_POINTS,
  KJSEA_PARTIAL_NOTE,
  kjseaProgressLabel,
  kjseaTotalPoints,
} from "@/lib/kjsea";
import { KjseaResultsSummary } from "@/components/applicants/KjseaResults";
import DocumentsTab from "@/components/applicants/DocumentsTab";
import { addSelectedApplicantToScholars, updateApplicantStatus } from "@/lib/actions";
import type { Applicant, ApplicantStatus } from "@/types";

interface Props {
  applicant: Applicant;
}

const STATUS_ACTIONS: Record<
  ApplicantStatus,
  { label: string; value: ApplicantStatus; variant: "default" | "destructive" | "outline" }[]
> = {
  pending: [
    { label: "Mark reviewed", value: "reviewed", variant: "outline" },
    { label: "Select", value: "selected", variant: "default" },
    { label: "Reject", value: "rejected", variant: "destructive" },
  ],
  reviewed: [
    { label: "Select", value: "selected", variant: "default" },
    { label: "Reject", value: "rejected", variant: "destructive" },
  ],
  selected: [
    { label: "Reject", value: "rejected", variant: "destructive" },
  ],
  rejected: [
    { label: "Restore to pending", value: "pending", variant: "outline" },
  ],
};

export default function ApplicantDetailClient({ applicant: app }: Props) {
  // `updateApplicantStatus` and `addSelectedApplicantToScholars` check these
  // again; so does the edit page this links to.
  const canEdit = useCan("applicants.edit");
  const canSetStatus = useCan("applicants.status");
  const canPromote = useCan("applicants.promote");
  const router = useRouter();
  const [currentStatus, setCurrentStatus] = useState<ApplicantStatus>(app.status);
  const [updating, setUpdating] = useState(false);
  const [addingToScholars, setAddingToScholars] = useState(false);
  const [conversionError, setConversionError] = useState<string | null>(null);

  async function handleStatusChange(newStatus: ApplicantStatus) {
    setUpdating(true);
    const result = await updateApplicantStatus(app.id, newStatus);
    if (!result.error) setCurrentStatus(newStatus);
    setUpdating(false);
  }

  async function handleAddToScholars() {
    setAddingToScholars(true);
    setConversionError(null);
    const result = await addSelectedApplicantToScholars(app.id);
    setAddingToScholars(false);
    if (result.error) {
      setConversionError(result.error);
      return;
    }
    if (result.scholarId) router.push(`/scholars/${result.scholarId}`);
  }

  const hardshipCount = [
    app.hardshipChronicallyIll,
    app.hardshipDistanceToSchool,
    app.hardshipHeavyChores,
    app.hardshipNoCleanWater,
  ].filter(Boolean).length;

  /*
   * Read from the same functions the score was written with, so the breakdown
   * cannot drift from the total above it -- and so academic merit reads from
   * the KJSEA points exactly when the scoring does.
   */
  const dimensions = scoreDimensions(app);
  const fromKjsea = scoredFromKjsea(app);
  const partialProgress = kjseaProgressLabel(app.kjseaGrades);
  const academicIncomplete = isAcademicIncomplete(app);
  const hardshipScore = dimensions.hardship;

  const breakdown = [
    { label: "Family situation", weight: "40%", score: dimensions.childStatus, note: "" },
    {
      label: "Academic merit",
      weight: "30%",
      score: dimensions.academic,
      // Names the source every time, because there are two and the number
      // alone does not say which one produced it.
      note: fromKjsea
        ? `from KJSEA, ${kjseaTotalPoints(app.kjseaGrades)} of ${KJSEA_MAX_POINTS} points`
        : academicIncomplete
          ? `${ACADEMIC_INCOMPLETE_LABEL} — ${
              partialProgress ? `only ${partialProgress} KJSEA areas entered` : "no KJSEA results"
            }, and no CBC level on this record`
          : partialProgress
            ? `from the CBC level — ${partialProgress} KJSEA areas entered, ${KJSEA_PARTIAL_NOTE}`
            : "from the CBC level — no KJSEA results entered",
    },
    { label: "Character & Leadership", weight: "20%", score: dimensions.character, note: "" },
    { label: "Hardship indicators", weight: "10%", score: hardshipScore, note: "" },
  ];

  return (
    <main className="flex-1 p-6 lg:p-8 space-y-6 max-w-5xl">
      {/* Back + Actions */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/applicants" className="flex items-center gap-1.5 text-muted-foreground">
            <ArrowLeft className="w-4 h-4" />
            All applicants
          </Link>
        </Button>
        {canEdit && (
          <Button asChild>
            <Link href={`/applicants/${app.id}/edit`} className="flex items-center gap-1.5">
              <Pencil className="w-4 h-4" />
              Edit
            </Link>
          </Button>
        )}
      </div>

      {/* Hero Card */}
      <div>
        <Card>
          <CardContent className="p-0">
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              <ApplicantAvatar
                firstName={app.firstName}
                lastName={app.lastName}
                photoUrl={app.profilePhotoUrl}
                size={112}
                thumbnailWidth={600}
                loading="eager"
              />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-3 mb-1">
                  <h1 className="text-3xl font-bold">
                    {app.firstName} {app.lastName}
                  </h1>
                  <span className={`px-2.5 py-0.5 rounded text-xs font-medium ${getStatusConfig(currentStatus).className}`}>
                    {getStatusConfig(currentStatus).label}
                  </span>
                  {app.rank && (
                    <span className="px-2.5 py-0.5 rounded text-xs font-medium bg-marigold text-foreground">
                      Rank #{app.rank}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 my-3">
                  {canSetStatus && STATUS_ACTIONS[currentStatus].map((action) => (
                    <Button
                      key={action.value}
                      variant={action.variant}
                      size="sm"
                      disabled={updating}
                      onClick={() => handleStatusChange(action.value)}
                      className="h-8 px-3 text-sm"
                    >
                      {action.label}
                    </Button>
                  ))}
                  {canPromote && currentStatus === "selected" && (
                    <Button size="sm" disabled={addingToScholars || updating} onClick={handleAddToScholars} className="h-8 gap-1.5 px-3 text-sm">
                      {addingToScholars ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GraduationCap className="h-3.5 w-3.5" />}
                      {addingToScholars ? "Adding…" : "Add to scholars"}
                    </Button>
                  )}
                  {updating && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
                </div>
                {conversionError && <p className="mb-2 text-xs text-destructive">{conversionError}</p>}
                <p className="text-sm text-muted-foreground">
                  {[app.institution, `Grade ${app.yearOfStudy}`, app.location].filter(Boolean).join(", ")}
                </p>
                <div className="flex flex-wrap gap-4 mt-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5" /> {app.email || "—"}
                  </span>
                  {app.age > 0 && (
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> Age {app.age}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" /> Applied {formatDate(app.appliedDate)}
                  </span>
                </div>
              </div>
              <div className="shrink-0 sm:text-right">
                <div className={`font-heading text-5xl font-bold leading-none ${getScoreColor(app.totalScore)}`}>
                  {app.totalScore > 0 ? app.totalScore.toFixed(0) : "–"}
                </div>
                <p className="text-xs text-muted-foreground mt-1.5">{app.totalScore > 0 ? "Total score out of 100" : "Not scored yet"}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div
      >
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="scores">Score breakdown</TabsTrigger>
            {app.notes && <TabsTrigger value="notes">Notes</TabsTrigger>}
            <TabsTrigger value="documents">Documents</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-4 space-y-4">
            <Card>
              {/*
                * No subtitle repeating the progress: the totals line under
                * the grid already gives it, and it is the one that knows
                * whether there is a CBC level to fall back on. Two sentences
                * about the same thing is how one of them goes stale.
                */}
              <CardHeader>
                <CardTitle>KJSEA results</CardTitle>
              </CardHeader>
              <CardContent>
                <KjseaResultsSummary grades={app.kjseaGrades ?? {}} academicMerit={app.academicMerit} />
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-12 gap-y-6">
              {/* Academic */}
              <Card>
                <CardHeader>
                  <CardTitle>Academic
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">Academic merit</span>
                    <span className="text-right font-semibold">
                      {fromKjsea
                        ? `KJSEA ${kjseaTotalPoints(app.kjseaGrades)}/${KJSEA_MAX_POINTS}`
                        : academicIncomplete
                          ? ACADEMIC_INCOMPLETE_LABEL
                          : ACADEMIC_LABELS[app.academicMerit]}
                    </span>
                  </div>
                  {/*
                    * Only when there is one. The CBC level is no longer asked
                    * for anywhere; it is shown here because it is still what
                    * an older record is scored on, and leaving it off would
                    * make that score unexplainable.
                    */}
                  {!fromKjsea && !academicIncomplete && (
                    <div className="flex justify-between gap-4 text-sm">
                      <span className="text-muted-foreground">CBC level (legacy)</span>
                      <span className="font-semibold">{app.academicMerit.toUpperCase()}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">Character</span>
                    <span className="font-semibold">{CHARACTER_LABELS[app.characterLeadership] ?? "—"}</span>
                  </div>
                </CardContent>
              </Card>

              {/* Family */}
              <Card>
                <CardHeader>
                  <CardTitle>Family
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Family situation</span>
                    <span className="font-semibold text-right">{CHILD_STATUS_LABELS[app.childStatus] ?? "—"}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Guardian</span>
                    <span className="font-semibold">{app.guardianName || "—"}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Contact</span>
                    <span className="font-semibold">{app.guardianContact || "—"}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Date of birth</span>
                    <span className="font-semibold">{app.dateOfBirth ? formatDate(app.dateOfBirth) : "—"}</span>
                  </div>
                </CardContent>
              </Card>

              {/* Hardship */}
              <Card>
                <CardHeader>
                  <CardTitle>Hardship
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {app.hardshipChronicallyIll && (
                      <span className="text-xs bg-muted text-foreground px-2 py-0.5 rounded">Ill family member</span>
                    )}
                    {app.hardshipDistanceToSchool && (
                      <span className="text-xs bg-muted text-foreground px-2 py-0.5 rounded">Far from school</span>
                    )}
                    {app.hardshipHeavyChores && (
                      <span className="text-xs bg-muted text-foreground px-2 py-0.5 rounded">Heavy chores</span>
                    )}
                    {app.hardshipNoCleanWater && (
                      <span className="text-xs bg-muted text-foreground px-2 py-0.5 rounded">No water/power</span>
                    )}
                    {hardshipCount === 0 && (
                      <span className="text-xs text-muted-foreground">None recorded</span>
                    )}
                  </div>
                  <div className="flex justify-between text-sm pt-1">
                    <span className="text-muted-foreground">Indicators</span>
                    <span className="font-semibold">{hardshipCount} / 4</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Hardship score</span>
                    <span className={`font-semibold ${getScoreColor(hardshipScore)}`}>{hardshipScore}/100</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="scores" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Score breakdown</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Weighted composite total:{" "}
                  <span className={`font-bold ${getScoreColor(app.totalScore)}`}>
                    {app.totalScore.toFixed(0)}
                  </span>
                </p>
              </CardHeader>
              <CardContent className="space-y-5">
                {breakdown.map((d) => (
                  <div key={d.label}>
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="text-sm font-medium">{d.label}</span>
                        <span className="text-xs text-muted-foreground">({d.weight} weight)</span>
                        {d.note && <span className="text-xs text-muted-foreground">· {d.note}</span>}
                      </div>
                      <span className={`text-sm font-bold ${getScoreColor(d.score)}`}>
                        {d.score}/100
                      </span>
                    </div>
                    <Progress
                      value={d.score}
                      className="h-2"
                      indicatorClassName={getScoreBarColor(d.score)}
                    />
                  </div>
                ))}
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Weighted total</span>
                  <span className={`text-lg font-bold ${getScoreColor(app.totalScore)}`}>
                    {app.totalScore.toFixed(0)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {app.notes && (
            <TabsContent value="notes" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Notes</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap">{app.notes}</p>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="documents" className="mt-4">
            <DocumentsTab applicant={app} />
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}
