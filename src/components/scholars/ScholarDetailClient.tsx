"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Upload,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { useCan } from "@/components/auth/permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileBand } from "@/components/ui/profile-band";
import ScholarDocuments from "@/components/scholars/ScholarDocuments";
import { KjseaRecordCard } from "@/components/applicants/KjseaResults";
import ScholarManageMenu from "@/components/scholars/ScholarManageMenu";
import { uploadScholarReportCard } from "@/lib/actions";
import { withBasePath } from "@/lib/base-path";
import type { Scholar, ScholarStatus } from "@/types";

const STATUS_CONFIG: Record<ScholarStatus, { label: string; className: string }> = {
  active:    { label: "Active",    className: "bg-leaf-soft text-primary" },
  completed: { label: "Graduated", className: "bg-muted text-muted-foreground" },
  deferred:  { label: "On hold",  className: "bg-marigold text-foreground" },
  archived:  { label: "Archived", className: "bg-muted text-muted-foreground" },
  withdrawn: { label: "Removed from program", className: "bg-brick-soft text-destructive" },
};

interface Props { scholar: Scholar }

export default function ScholarDetailClient({ scholar }: Props) {
  const cfg = STATUS_CONFIG[scholar.status] ?? STATUS_CONFIG.active;
  // Archiving copies the scholar across and deletes the original, so it is its
  // own permission; `updateScholarProgramStatus` checks it again.
  const canArchive = useCan("scholars.archive");
  const canEdit = useCan("scholars.edit");
  // `uploadScholarReportCard` checks this again.
  const canUpload = useCan("documents.upload");

  const [reportUrls, setReportUrls] = useState<Record<1 | 2 | 3, string | undefined>>({
    1: scholar.term1ReportUrl,
    2: scholar.term2ReportUrl,
    3: scholar.term3ReportUrl,
  });
  const [uploadingTerm, setUploadingTerm] = useState<1 | 2 | 3 | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingTermRef = useRef<1 | 2 | 3 | null>(null);

  function triggerUpload(term: 1 | 2 | 3) {
    pendingTermRef.current = term;
    setUploadError(null);
    fileInputRef.current?.click();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const term = pendingTermRef.current;
    if (!file || !term) return;

    e.target.value = "";
    setUploadingTerm(term);
    setUploadError(null);

    const fd = new FormData();
    fd.append("file", file);
    const result = await uploadScholarReportCard(scholar.id, term, fd);

    setUploadingTerm(null);
    if (result.error) {
      setUploadError(result.error);
    } else if (result.url) {
      setReportUrls((prev) => ({ ...prev, [term]: result.url }));
    }
  }

  return (
    <main className="flex-1 p-6 lg:p-8 space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/scholars" className="flex items-center gap-1.5 text-muted-foreground">
            <ArrowLeft className="w-4 h-4" /> Scholars
          </Link>
        </Button>
        <ScholarManageMenu scholar={scholar} canArchive={canArchive} canEdit={canEdit} />
      </div>

      <ProfileBand
        firstName={scholar.firstName}
        lastName={scholar.lastName}
        photoUrl={scholar.profilePhotoUrl}
        subtitle={scholar.school || "School not recorded"}
        status={cfg}
        details={[
          `Grade ${scholar.grade}`,
          scholar.location,
          scholar.yearJoined > 0 ? `Joined ${scholar.yearJoined}` : "",
        ].filter(Boolean)}
      />

      <KjseaRecordCard
        grades={scholar.kjseaGrades}
        academicMerit={scholar.academicMerit}
        totalScore={scholar.totalScore}
        sourceLabel="applicant record"
      />

      {/* Info cards */}
      <div
        className="grid grid-cols-1 gap-x-12 gap-y-6 sm:grid-cols-2"
      >
        <Card>
          <CardHeader>
            <CardTitle>School
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">School</span>
              <span className="font-semibold text-right">{scholar.school || "Not recorded"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Grade</span>
              <span className="font-semibold">Grade {scholar.grade}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Year joined</span>
              <span className="font-semibold">{scholar.yearJoined > 0 ? scholar.yearJoined : "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Location</span>
              <span className="font-semibold">{scholar.location || "—"}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Guardian
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Name</span>
              <span className="font-semibold">{scholar.guardianName || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Contact</span>
              <span className="font-semibold">{scholar.guardianContact || "—"}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <ScholarDocuments scholar={scholar} />

      {/* Report cards */}
      <div
      >
        <Card>
          <CardHeader>
            <CardTitle>Report cards
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {uploadError && (
              <p className="text-xs text-destructive bg-brick-soft px-3 py-1.5 rounded-md">
                {uploadError}
              </p>
            )}

            {([1, 2, 3] as const).map((term) => {
              const url = reportUrls[term];
              const isUploading = uploadingTerm === term;
              return (
                <div key={term} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-7 h-7 rounded flex items-center justify-center text-xs font-bold shrink-0 ${url ? "bg-leaf-soft text-primary" : "bg-muted text-muted-foreground"}`}>
                      {term}
                    </div>
                    <div>
                      <p className="text-sm font-medium">Term {term}</p>
                      {url ? (
                        <a
                          href={withBasePath(url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary flex items-center gap-0.5 hover:underline"
                        >
                          View report card <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <p className="text-xs text-muted-foreground">Not uploaded</p>
                      )}
                    </div>
                  </div>
                  {canUpload && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isUploading}
                      onClick={() => triggerUpload(term)}
                      className="h-7 text-xs gap-1.5"
                    >
                      {isUploading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Upload className="w-3 h-3" />
                      )}
                      {url ? "Replace" : "Upload"}
                    </Button>
                  )}
                </div>
              );
            })}

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="hidden"
              onChange={handleFileChange}
            />
            <p className="text-[11px] text-muted-foreground pt-1">
              Accepted: PDF, JPG, PNG. Files are saved automatically on selection.
            </p>
          </CardContent>
        </Card>
      </div>

      {scholar.notes && (
        <div>
          <Card>
            <CardHeader>
              <CardTitle>Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{scholar.notes}</p>
            </CardContent>
          </Card>
        </div>
      )}
    </main>
  );
}
