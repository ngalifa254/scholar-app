"use client";

import Link from "next/link";
import { ArrowLeft, Pencil, ExternalLink, FileText, Clock3 } from "lucide-react";
import { useCan } from "@/components/auth/permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileBand } from "@/components/ui/profile-band";
import { KjseaRecordCard } from "@/components/applicants/KjseaResults";
import { withBasePath } from "@/lib/base-path";
import type { PastBeneficiary, BeneficiaryStatus } from "@/types";

const STATUS_CONFIG: Record<BeneficiaryStatus, { label: string; className: string }> = {
  university: { label: "In university", className: "bg-muted text-muted-foreground" },
  career:     { label: "In career",     className: "bg-muted text-muted-foreground" },
  other:      { label: "Other",         className: "bg-muted text-muted-foreground" },
};

interface Props { beneficiary: PastBeneficiary }

export default function BeneficiaryDetailClient({ beneficiary: b }: Props) {
  // The edit page checks the same permission on the server.
  const canEdit = useCan("beneficiaries.edit");
  const cfg = STATUS_CONFIG[b.currentStatus] ?? STATUS_CONFIG.other;

  return (
    <main className="flex-1 p-6 lg:p-8 space-y-6 max-w-5xl">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/past-beneficiaries" className="flex items-center gap-1.5 text-muted-foreground">
            <ArrowLeft className="w-4 h-4" /> Past beneficiaries
          </Link>
        </Button>
        {canEdit && (
          <Button asChild>
            <Link href={`/past-beneficiaries/${b.id}/edit`} className="flex items-center gap-1.5">
              <Pencil className="w-4 h-4" /> Edit
            </Link>
          </Button>
        )}
      </div>

      <ProfileBand
        firstName={b.firstName}
        lastName={b.lastName}
        photoUrl={b.profilePhotoUrl}
        subtitle={b.highSchool}
        status={cfg}
        details={[b.yearGraduated > 0 ? `Class of ${b.yearGraduated}` : "", b.location].filter(Boolean)}
      />

      <KjseaRecordCard
        grades={b.kjseaGrades}
        academicMerit={b.academicMerit}
        totalScore={b.totalScore}
        sourceLabel="scholar record"
      />

      {/* Info */}
      <div
        className="grid grid-cols-1 gap-x-12 gap-y-6 sm:grid-cols-2"
      >
        <Card>
          <CardHeader>
            <CardTitle>High school
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">School</span>
              <span className="font-semibold text-right">{b.highSchool || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Year graduated</span>
              <span className="font-semibold">{b.yearGraduated > 0 ? b.yearGraduated : "—"}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              {b.currentStatus === "career" ? "Current career" : "University"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{b.currentStatus === "career" ? "Employer" : "Institution"}</span>
              <span className="font-semibold text-right">{b.institution || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{b.currentStatus === "career" ? "Role / Field" : "Programme"}</span>
              <span className="font-semibold text-right">{b.fieldOfStudy || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Location</span>
              <span className="font-semibold">{b.location || "—"}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {b.sourceScholarId && (
        <Card>
          <CardHeader>
            <CardTitle>Archived scholar records
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {b.gradeAtGraduation && <p className="text-xs text-muted-foreground">Last recorded grade: {b.gradeAtGraduation}{b.yearJoined ? `, joined ${b.yearJoined}` : ""}</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["Parent / Guardian ID", b.guardianIdUrl],
                ["Grade 8 Report Card", b.grade8ReportUrl],
                ["Recommendation Letter", b.recommendationUrl],
                ["Term 1 Report Card", b.term1ReportUrl],
                ["Term 2 Report Card", b.term2ReportUrl],
                ["Term 3 Report Card", b.term3ReportUrl],
              ].filter((item): item is [string, string] => !!item[1]).map(([label, url]) => (
                <a key={label} href={withBasePath(url)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-sm border border-border px-3 py-2 text-sm hover:border-primary/40 hover:text-primary">
                  <FileText className="h-4 w-4 shrink-0" /> <span className="min-w-0 flex-1 truncate">{label}</span> <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ))}
              {(b.otherDocs ?? []).map((document) => (
                <a key={document.url} href={withBasePath(document.url)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-sm border border-border px-3 py-2 text-sm hover:border-primary/40 hover:text-primary">
                  <FileText className="h-4 w-4 shrink-0" /> <span className="min-w-0 flex-1 truncate">{document.name}</span> <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ))}
            </div>
            {(b.activityLog?.length ?? 0) > 0 && (
              <div className="border-t border-border pt-3">
                <h3 className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground"><Clock3 className="h-3.5 w-3.5" /> Activity history</h3>
                <ul className="divide-y divide-border">
                  {[...(b.activityLog ?? [])].reverse().map((entry, index) => (
                    <li key={`${entry.createdAt}-${index}`} className="py-2">
                      <p className="text-sm font-medium">{entry.subject || "Activity note"}</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted-foreground">{entry.note}</p>
                      <time dateTime={entry.createdAt} className="mt-1 block text-xs text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</time>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {b.notes && (
        <div>
          <Card>
            <CardHeader>
              <CardTitle>Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{b.notes}</p>
            </CardContent>
          </Card>
        </div>
      )}
    </main>
  );
}
