"use client";

import { useState } from "react";
import Link from "next/link";
import {
  FileText,
  Plus,
  MoreHorizontal,
  Edit2,
  Archive,
  Trash2,
  Users,
  Calendar,
  ExternalLink,
  GraduationCap,
  Inbox,
  Wrench,
  BookOpen,
  FolderOpen,
  ArrowLeft,
  ClipboardList,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { useCan } from "@/components/auth/permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToastViewport, useToasts } from "@/components/ui/toast";
import { ListSearch, ListToolbar } from "@/components/ui/list-toolbar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ApplicantAvatar } from "@/components/ui/applicant-avatar";
import ManagedFiles from "@/components/resources/ManagedFiles";
import { deleteFormTemplate } from "@/lib/actions";
import { formatDate } from "@/lib/utils";
import { withBasePath } from "@/lib/base-path";
import type { FormTemplate, FormCategory, FormDocumentFolder, ManagedFormFile, Scholar, Applicant } from "@/types";

// ── Folder definitions ────────────────────────────────────────────────────────

type SpecialFolder = "submissions" | "report_cards";
type FolderKey = FormCategory | SpecialFolder;

interface FolderDef {
  key: FolderKey;
  label: string;
  description: string;
  icon: React.ElementType;
}

const FOLDERS: FolderDef[] = [
  {
    key: "scholarship_docs",
    label: "Scholarship documents",
    description: "Application forms, award letters, scholarship agreements",
    icon: GraduationCap,
  },
  {
    key: "submissions",
    label: "Submissions",
    description: "Scholar report cards and applicant uploaded documents",
    icon: Inbox,
  },
  {
    key: "report_cards",
    label: "Report cards",
    description: "Term 1, 2 and 3 report cards from current scholars",
    icon: ClipboardList,
  },
  {
    key: "tools",
    label: "Tools",
    description: "Scoring sheets, evaluation checklists, calculators",
    icon: Wrench,
  },
  {
    key: "resources",
    label: "Resources",
    description: "Guidelines, FAQs, reference materials",
    icon: BookOpen,
  },
  {
    key: "archives",
    label: "Archives",
    description: "Archived and inactive forms",
    icon: Archive,
  },
  {
    key: "other",
    label: "Other",
    description: "Miscellaneous documents",
    icon: FolderOpen,
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: FormTemplate["status"] }) {
  const styles = {
    active: "bg-leaf-soft text-primary",
    draft: "bg-marigold text-foreground",
    archived: "bg-muted text-muted-foreground",
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${styles[status]}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function DocLink({ url }: { url?: string }) {
  if (!url) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <a
      href={withBasePath(url)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-primary font-medium hover:underline"
    >
      View <ExternalLink className="w-3 h-3" />
    </a>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface Props {
  initialForms: FormTemplate[];
  scholars: Scholar[];
  applicants: Applicant[];
  initialFiles: ManagedFormFile[];
}

export default function ResourcesClient({ initialForms, scholars, applicants, initialFiles }: Props) {
  // `deleteFormTemplate` re-checks; ManagedFiles asks the same questions of
  // its own buttons rather than taking the answers as props.
  const canEditResources = useCan("resources.edit");
  const canDelete = useCan("resources.delete");
  const [forms, setForms] = useState<FormTemplate[]>(initialForms);
  const [view, setView] = useState<FolderKey | "home">("home");
  const [submissionsTab, setSubmissionsTab] = useState<"scholars" | "applicants">("scholars");
  const [folderSearch, setFolderSearch] = useState("");
  const [formStatusFilter, setFormStatusFilter] = useState<FormTemplate["status"] | "all">("all");
  // Deleting a form template used to happen on the click, with no confirmation
  // and no word of whether it worked -- the one delete in the app that asked
  // nothing. It now asks, like every other.
  const [deleteTarget, setDeleteTarget] = useState<FormTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { toasts, pushToast, dismissToast } = useToasts();

  const currentFolder = FOLDERS.find((f) => f.key === view);

  function folderCount(key: FolderKey): string {
    if (key === "submissions") {
      return `${scholars.length} scholars, ${applicants.length} applicants`;
    }
    if (key === "report_cards") {
      return `${scholars.length} scholar${scholars.length !== 1 ? "s" : ""}`;
    }
    const n = forms.filter((f) => f.category === key).length;
    return `${n} form${n !== 1 ? "s" : ""}`;
  }

  function askToDelete(form: FormTemplate) {
    setDeleteError(null);
    setDeleteTarget(form);
  }

  function closeDelete() {
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const deleted = deleteTarget;
    setDeleting(true);
    setDeleteError(null);
    const result = await deleteFormTemplate(deleted.id);
    setDeleting(false);
    if (result.error) {
      setDeleteError(result.error);
      return;
    }
    setForms((prev) => prev.filter((f) => f.id !== deleted.id));
    closeDelete();
    pushToast(`${deleted.name} deleted.`);
  }

  // ── HOME VIEW ───────────────────────────────────────────────────────────────
  if (view === "home") {
    return (
      <main className="flex-1 p-6 lg:p-8 space-y-6">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <h1 className="text-3xl font-bold">Resources</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Select a folder to view and manage documents.
          </p>
        </div>

        <div
          className="divide-y border-b border-border"
        >
          {FOLDERS.map((folder) => {
            const Icon = folder.icon;
            return (
              <button
                key={folder.key}
                onClick={() => setView(folder.key)}
                className="group flex w-full items-start gap-4 py-4 text-left transition-colors hover:bg-muted"
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center">
                    <Icon className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm group-hover:text-primary transition-colors">
                      {folder.label}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed line-clamp-2">
                      {folder.description}
                    </p>
                    <p className="text-xs font-medium text-muted-foreground mt-2">
                      {folderCount(folder.key)}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </main>
    );
  }

  // ── FOLDER VIEW — shared chrome ──────────────────────────────────────────────
  const isSpecial = view === "submissions" || view === "report_cards";
  const query = folderSearch.trim().toLowerCase();
  const folderForms = isSpecial ? [] : forms.filter((form) =>
    form.category === view &&
    (formStatusFilter === "all" || form.status === formStatusFilter) &&
    (!query || `${form.name} ${form.description}`.toLowerCase().includes(query))
  );
  const filteredScholars = scholars.filter((scholar) =>
    !query || `${scholar.firstName} ${scholar.lastName} ${scholar.school}`.toLowerCase().includes(query)
  );
  const filteredApplicants = applicants.filter((applicant) =>
    !query || `${applicant.firstName} ${applicant.lastName} ${applicant.institution} ${applicant.email}`.toLowerCase().includes(query)
  );

  return (
    <main className="flex-1 p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setView("home")} className="text-muted-foreground">
            <ArrowLeft className="w-4 h-4 mr-1" /> Resources
          </Button>
          <span className="text-muted-foreground">/</span>
          <h1 className="text-2xl font-bold">{currentFolder?.label}</h1>
        </div>
        {view !== "submissions" && (
          <Button variant="ghost" className="flex items-center gap-1.5 text-primary" size="sm">
            <Plus className="w-4 h-4" /> New form
          </Button>
        )}
      </div>

      <p className="text-sm text-muted-foreground -mt-3">{currentFolder?.description}</p>

      <ListToolbar>
        <ListSearch
          value={folderSearch}
          onChange={setFolderSearch}
          placeholder={view === "submissions" ? "Search people and documents…" : "Search this folder…"}
          label="Search current folder"
        />
        {!isSpecial && (
          <Select value={formStatusFilter} onValueChange={(value) => setFormStatusFilter(value as FormTemplate["status"] | "all")}>
            <SelectTrigger aria-label="Filter by status" className="w-full sm:w-40"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
        )}
      </ListToolbar>

      {/* ── REPORT CARDS FOLDER ─────────────────────────────────────────────── */}
      {view === "report_cards" && (
        <div>
          <div className="overflow-x-auto border-b border-border">
            <Table>
              <TableHeader>
                <TableRow className="bg-transparent">
                  <TableHead>Scholar</TableHead>
                  <TableHead className="hidden md:table-cell">School</TableHead>
                  <TableHead className="hidden sm:table-cell">Grade</TableHead>
                  <TableHead>Term 1</TableHead>
                  <TableHead>Term 2</TableHead>
                  <TableHead>Term 3</TableHead>
                  <TableHead className="w-16"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredScholars.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      No scholars yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredScholars.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <ApplicantAvatar firstName={s.firstName} lastName={s.lastName} photoUrl={s.profilePhotoUrl} size={28} />
                          <Link href={`/scholars/${s.id}`} className="text-sm font-medium hover:text-primary transition-colors truncate">
                            {s.firstName} {s.lastName}
                          </Link>
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-sm text-muted-foreground truncate max-w-[160px]">{s.school}</TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <span className="text-xs px-2 py-0.5 rounded bg-muted text-foreground font-medium">G{s.grade}</span>
                      </TableCell>
                      <TableCell><DocLink url={s.term1ReportUrl} /></TableCell>
                      <TableCell><DocLink url={s.term2ReportUrl} /></TableCell>
                      <TableCell><DocLink url={s.term3ReportUrl} /></TableCell>
                      <TableCell>
                        <Button variant="ghost" size="sm" className="h-7 text-xs" asChild>
                          <Link href={`/scholars/${s.id}`}>Open</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ── SUBMISSIONS FOLDER ─────────────────────────────────────────────── */}
      {view === "submissions" && (
        <div
          className="space-y-4"
        >
          {/* Sub-tabs */}
          <div className="flex gap-2 border-b border-border">
            {(["scholars", "applicants"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setSubmissionsTab(tab)}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  submissionsTab === tab
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab === "scholars" ? "Scholar report cards" : "Applicant documents"}
              </button>
            ))}
          </div>

          {/* Scholar report cards */}
          {submissionsTab === "scholars" && (
            <div className="overflow-x-auto border-b border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-transparent">
                    <TableHead>Scholar</TableHead>
                    <TableHead className="hidden md:table-cell">School</TableHead>
                    <TableHead className="hidden sm:table-cell">Grade</TableHead>
                    <TableHead>Term 1</TableHead>
                    <TableHead>Term 2</TableHead>
                    <TableHead>Term 3</TableHead>
                    <TableHead className="w-16"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredScholars.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                        No scholars yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredScholars.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <ApplicantAvatar firstName={s.firstName} lastName={s.lastName} photoUrl={s.profilePhotoUrl} size={28} />
                            <Link href={`/scholars/${s.id}`} className="text-sm font-medium hover:text-primary transition-colors truncate">
                              {s.firstName} {s.lastName}
                            </Link>
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm text-muted-foreground truncate max-w-[160px]">{s.school}</TableCell>
                        <TableCell className="hidden sm:table-cell">
                        <span className="text-xs px-2 py-0.5 rounded bg-muted text-foreground font-medium">G{s.grade}</span>
                        </TableCell>
                        <TableCell><DocLink url={s.term1ReportUrl} /></TableCell>
                        <TableCell><DocLink url={s.term2ReportUrl} /></TableCell>
                        <TableCell><DocLink url={s.term3ReportUrl} /></TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" className="h-7 text-xs" asChild>
                            <Link href={`/scholars/${s.id}`}>Open</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Applicant documents */}
          {submissionsTab === "applicants" && (
            <div className="overflow-x-auto border-b border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-transparent">
                    <TableHead>Applicant</TableHead>
                    <TableHead className="hidden md:table-cell">School</TableHead>
                    <TableHead>Guardian ID</TableHead>
                    <TableHead className="hidden sm:table-cell">Gr.8 Report</TableHead>
                    <TableHead className="hidden lg:table-cell">Recommendation</TableHead>
                    <TableHead>Other</TableHead>
                    <TableHead className="w-16"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredApplicants.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                        No applicants yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredApplicants.map((a) => {
                      const otherCount = a.otherDocs?.length ?? 0;
                      return (
                        <TableRow key={a.id}>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <ApplicantAvatar firstName={a.firstName} lastName={a.lastName} photoUrl={a.profilePhotoUrl} size={28} />
                              <Link href={`/applicants/${a.id}`} className="text-sm font-medium hover:text-primary transition-colors truncate">
                                {a.firstName} {a.lastName}
                              </Link>
                            </div>
                          </TableCell>
                          <TableCell className="hidden md:table-cell text-sm text-muted-foreground truncate max-w-[160px]">{a.institution}</TableCell>
                          <TableCell><DocLink url={a.guardianIdUrl} /></TableCell>
                          <TableCell className="hidden sm:table-cell"><DocLink url={a.grade8ReportUrl} /></TableCell>
                          <TableCell className="hidden lg:table-cell"><DocLink url={a.recommendationUrl} /></TableCell>
                          <TableCell>
                            {otherCount > 0 ? (
                              <span className="text-xs font-medium text-primary">{otherCount} file{otherCount !== 1 ? "s" : ""}</span>
                            ) : (
                              <span className="text-muted-foreground text-xs">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Button variant="ghost" size="sm" className="h-7 text-xs" asChild>
                              <Link href={`/applicants/${a.id}`}>Open</Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ── FORM-TEMPLATE FOLDERS ──────────────────────────────────────────── */}
      {!isSpecial && (
        <div
        >
          {folderForms.length === 0 ? (
            <div className="border-b border-border py-12 text-center text-sm text-muted-foreground">
              This folder is empty.{canEditResources && (
                <>
                  {" "}
                  <button className="text-primary underline hover:no-underline">
                    Add a form
                  </button>{" "}
                  to get started.
                </>
              )}
            </div>
          ) : (
            <div className="border-b border-border">
              {folderForms.map((form) => (
                <div
                  key={form.id}
                >
                  <Card className="group">
                    <CardContent className="flex flex-col gap-3 p-0 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                          <FileText className="h-4 w-4 text-primary" />
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={form.status} />
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label="More actions" className="h-8 w-8 text-muted-foreground">
                                <MoreHorizontal className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {canEditResources && (
                                <>
                                  <DropdownMenuItem className="flex items-center gap-2">
                                    <Edit2 className="w-4 h-4" /> Edit form
                                  </DropdownMenuItem>
                                  <DropdownMenuItem className="flex items-center gap-2">
                                    <Archive className="w-4 h-4" /> Archive
                                  </DropdownMenuItem>
                                </>
                              )}
                              {canDelete && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="flex items-center gap-2 text-destructive"
                                    onClick={() => askToDelete(form)}
                                  >
                                    <Trash2 className="w-4 h-4" /> Delete
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                      <div>
                        <h3 className="font-semibold text-sm leading-snug">{form.name}</h3>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed line-clamp-2">{form.description}</p>
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted-foreground border-t border-border pt-3">
                        <span className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {form.submissions.toLocaleString()} submissions
                        </span>
                        <span>{form.fields} fields</span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatDate(form.lastModified)}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ManagedFiles
        key={view}
        folder={view as FormDocumentFolder}
        initialFiles={initialFiles.filter((file) => file.folder === view)}
        search={folderSearch}
      />

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />

      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open && !deleting) closeDelete(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" />
              Delete form template?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This permanently deletes{" "}
            <span className="font-semibold text-foreground">{deleteTarget?.name}</span>.{" "}
            <span className="font-medium text-foreground">This cannot be undone.</span>
          </p>
          {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeDelete} disabled={deleting}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={deleting} className="gap-1.5">
              {deleting ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 aria-hidden="true" className="h-4 w-4" />
              )}
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
