"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  UserPlus,
  ChevronUp,
  ChevronDown,
  MoreHorizontal,
  Eye,
  Pencil,
  Trash2,
  AlertTriangle,
  Loader2,
  Download,
  Tag,
} from "lucide-react";
import { useCan } from "@/components/auth/permissions";
import { Button } from "@/components/ui/button";
import { ListSearch, ListToolbar } from "@/components/ui/list-toolbar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { BulkDeleteDialog } from "@/components/ui/bulk-delete-dialog";
import { ToastViewport, useToasts } from "@/components/ui/toast";
import { clearApplicants, deleteApplicant, exportApplicantsCSV } from "@/lib/actions";
import { CLEAR_APPLICANTS_CONFIRMATION } from "@/lib/confirmations";
import { bulkDeleteApplicants, bulkUpdateApplicantStatus } from "@/lib/bulk-actions";
import ProgrammeScoringSheet from "@/components/applicants/ProgrammeScoringSheet";
import { useRowSelection } from "@/lib/use-row-selection";
import { csvFilename, downloadCsv } from "@/lib/download-csv";
import {
  getStatusConfig,
  getScoreColor,
  formatDate,
  isInteractive,
} from "@/lib/utils";
import { ApplicantAvatar } from "@/components/ui/applicant-avatar";
import {
  ACADEMIC_INCOMPLETE_LABEL,
  ACADEMIC_LABELS,
  CHILD_STATUS_LABELS,
  isAcademicIncomplete,
} from "@/lib/scoring";
import {
  KJSEA_BANDS,
  KJSEA_PARTIAL_NOTE,
  kjseaPointsLabel,
  kjseaProgressLabel,
} from "@/lib/kjsea";
import { visibleApplicants, type SortKey } from "@/lib/applicant-list";
import type { Applicant, ApplicantStatus, AcademicMerit, AppSettings } from "@/types";

/**
 * The arrow on a sortable column heading.
 *
 * Declared here rather than inside the list, which would make it a new
 * component on every render -- and the lint rule that says so had five
 * findings in this file before the Academic column added a sixth.
 */
function SortIcon({ col, sort }: { col: SortKey; sort: { key: SortKey; dir: "asc" | "desc" } }) {
  if (sort.key !== col)
    return <ChevronUp className="w-3 h-3 text-muted-foreground/40 ml-1 inline" />;
  return sort.dir === "asc" ? (
    <ChevronUp className="w-3 h-3 text-primary ml-1 inline" />
  ) : (
    <ChevronDown className="w-3 h-3 text-primary ml-1 inline" />
  );
}

const BULK_STATUSES: Array<{ value: ApplicantStatus; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "reviewed", label: "Reviewed" },
  { value: "selected", label: "Selected" },
  { value: "rejected", label: "Rejected" },
];

interface Props {
  initialApplicants: Applicant[];
  initialStatus?: ApplicantStatus | "all";
  /**
   * Programme dates and scoring weights, edited in the side panel. `null` for
   * a role without `settings.view`, which gets no sheet rather than an empty
   * one -- the page does not send the values at all.
   */
  settings: AppSettings | null;
}

export default function ApplicantsClient({
  initialApplicants,
  initialStatus = "all",
  settings,
}: Props) {
  /*
   * One question per button, asked of the signed-in person's resolved
   * permissions rather than of one "is this a superadmin" prop. Every one of
   * these is checked again inside the server action behind the button: a
   * server action is a public endpoint, so hiding the button is not the
   * control. Hooks, so they are read here and not inside the row loop.
   */
  const canCreate = useCan("applicants.create");
  const canEdit = useCan("applicants.edit");
  const canDelete = useCan("applicants.delete");
  const canPurge = useCan("applicants.purge");
  const canExport = useCan("records.export");
  const canBulkEdit = useCan("records.bulk_edit");
  const canBulkDelete = useCan("records.bulk_delete");
  const canEditSettings = useCan("settings.edit");
  const [applicants, setApplicants] = useState<Applicant[]>(initialApplicants);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ApplicantStatus | "all">(initialStatus);
  const [academicFilter, setAcademicFilter] = useState<AcademicMerit | "all" | "incomplete">("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
    key: "totalScore",
    dir: "desc",
  });
  const [deleteTarget, setDeleteTarget] = useState<Applicant | null>(null);
  const [detailTarget, setDetailTarget] = useState<Applicant | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [clearAllError, setClearAllError] = useState<string | null>(null);
  const [clearConfirmation, setClearConfirmation] = useState("");
  const [clearNotice, setClearNotice] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [exportingView, setExportingView] = useState(false);
  const { toasts, pushToast, dismissToast } = useToasts();

  // Filtering and ordering live in src/lib/applicant-list.ts, where they are
  // tested against real applicants. Export writes exactly these rows.
  const filtered = useMemo(
    () =>
      visibleApplicants(
        applicants,
        { search, status: statusFilter, academic: academicFilter },
        sort
      ),
    [applicants, search, statusFilter, academicFilter, sort]
  );

  const selection = useRowSelection(filtered);

  /** Reports what a bulk action managed, including partial success. */
  function reportBulk(result: { succeeded: number; failed: number; error?: string }, done: string) {
    if (result.error) {
      pushToast(result.error, "error");
      return false;
    }
    if (result.failed > 0) {
      pushToast(
        `${result.succeeded} ${done}, ${result.failed} could not be. Try again or check the record.`,
        result.succeeded > 0 ? "info" : "error"
      );
      return result.succeeded > 0;
    }
    pushToast(`${result.succeeded} applicant${result.succeeded === 1 ? "" : "s"} ${done}.`);
    return true;
  }

  async function handleBulkStatus(status: ApplicantStatus) {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    const result = await bulkUpdateApplicantStatus(ids, status);
    setBulkBusy(false);
    const label = BULK_STATUSES.find((item) => item.value === status)?.label ?? status;
    if (reportBulk(result, `set to ${label}`)) {
      const changed = new Set(ids);
      setApplicants((previous) =>
        previous.map((applicant) => (changed.has(applicant.id) ? { ...applicant, status } : applicant))
      );
      setDetailTarget((previous) =>
        previous && changed.has(previous.id) ? { ...previous, status } : previous
      );
      selection.clear();
    }
  }

  /** Exports exactly the rows the filters currently leave on screen. */
  async function handleExportView() {
    if (filtered.length === 0) return;
    setExportingView(true);
    const result = await exportApplicantsCSV(filtered.map((applicant) => applicant.id));
    setExportingView(false);
    if (result.csv) {
      downloadCsv(result.csv, csvFilename("applicants"));
      pushToast(`Exported ${filtered.length} applicant${filtered.length === 1 ? "" : "s"}.`);
    } else {
      pushToast(result.error ?? "Could not build the export.", "error");
    }
  }

  async function handleBulkExport() {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    const result = await exportApplicantsCSV(ids);
    setBulkBusy(false);
    if (result.csv) {
      downloadCsv(result.csv, csvFilename("applicants", true));
      pushToast(`Exported ${ids.length} applicant${ids.length === 1 ? "" : "s"}.`);
    } else {
      pushToast(result.error ?? "Could not build the export.", "error");
    }
  }

  async function handleBulkDelete() {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    setBulkDeleteError(null);
    const result = await bulkDeleteApplicants(ids);
    setBulkBusy(false);
    if (result.error) {
      setBulkDeleteError(result.error);
      return;
    }
    const removed = new Set(ids);
    setApplicants((previous) => previous.filter((applicant) => !removed.has(applicant.id)));
    setDetailTarget((previous) => (previous && removed.has(previous.id) ? null : previous));
    selection.clear();
    setBulkDeleteOpen(false);
    reportBulk(result, "deleted");
  }

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }
    );
  }

  /**
   * Opens the confirmation, and closes the detail sheet on the way.
   *
   * Every delete starts here, wherever it was picked from, so the
   * confirmation is never the second dialog on screen -- the one underneath
   * would hold the focus trap and cover it.
   */
  function askToDelete(applicant: Applicant) {
    setDeleteError(null);
    setDetailTarget(null);
    setDeleteTarget(applicant);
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
    const result = await deleteApplicant(deleted.id);
    setDeleting(false);
    if (result.error) {
      setDeleteError(result.error);
      return;
    }
    setApplicants((prev) => prev.filter((a) => a.id !== deleted.id));
    selection.clear();
    closeDelete();
    pushToast(`${deleted.firstName} ${deleted.lastName} deleted.`);
  }

  async function handleClearAll() {
    setClearingAll(true);
    setClearAllError(null);
    const result = await clearApplicants(clearConfirmation.trim());
    setClearingAll(false);
    if (result.error) {
      setClearAllError(result.error);
      return;
    }
    setApplicants([]);
    setDetailTarget(null);
    setClearAllOpen(false);
    setClearConfirmation("");
    setClearNotice(
      result.fileDeleteFailures
        ? `Cleared ${result.deletedCount ?? 0} applicants. ${result.fileDeleteFailures} uploaded file${result.fileDeleteFailures === 1 ? "" : "s"} could not be removed.`
        : `Cleared ${result.deletedCount ?? 0} applicants.`
    );
  }

  return (
    <main className="flex-1 p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Applicants</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {filtered.length} of {applicants.length} applicants
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {settings && <ProgrammeScoringSheet settings={settings} canEdit={canEditSettings} />}
          {canExport && (
            <Button
              type="button"
              variant="outline"
              disabled={exportingView || filtered.length === 0}
              onClick={handleExportView}
              className="gap-1.5"
            >
              {exportingView ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Download aria-hidden="true" className="h-4 w-4" />
              )}
              Export
            </Button>
          )}
          {canPurge && applicants.length > 0 && (
            <Button type="button" variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => { setClearAllError(null); setClearConfirmation(""); setDetailTarget(null); setClearAllOpen(true); }}>
              <Trash2 className="h-4 w-4" /> Clear applicants
            </Button>
          )}
          {canCreate && (
            <Button asChild>
              <Link href="/applicants/new" className="flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" />
                New applicant
              </Link>
            </Button>
          )}
        </div>
      </div>
      {clearNotice && <p role="status" className="text-sm text-muted-foreground">{clearNotice}</p>}

      {/* Filters */}
      <ListToolbar>
        <ListSearch
          value={search}
          onChange={setSearch}
          placeholder="Search applicants..."
          label="Search applicants"
        />
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as ApplicantStatus | "all")}>
          <SelectTrigger aria-label="Filter by status" className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="reviewed">Reviewed</SelectItem>
            <SelectItem value="selected">Selected</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        {/*
          * One filter for both kinds of applicant: a graded one is banded from
          * their KJSEA points, an ungraded one from their CBC level, and the
          * same four values mean the same thing either way.
          */}
        <Select
          value={academicFilter}
          onValueChange={(v) => setAcademicFilter(v as AcademicMerit | "all" | "incomplete")}
        >
          <SelectTrigger aria-label="Filter by academic band" className="w-[230px]">
            <SelectValue placeholder="Academic" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All academic levels</SelectItem>
            {KJSEA_BANDS.map((band) => (
              <SelectItem key={band.id} value={band.id}>
                {band.label}
                {band.minPointsOfNine > 0 && (
                  <span className="text-muted-foreground"> · {band.minPointsOfNine}+ pts</span>
                )}
              </SelectItem>
            ))}
            {/*
              * Its own option, not a band. These applicants score 0, and 0
              * bands as "be" -- offering them under Below Expectation would
              * put a blank result sheet beside a child who really scored
              * there.
              */}
            <SelectItem value="incomplete">{ACADEMIC_INCOMPLETE_LABEL}</SelectItem>
          </SelectContent>
        </Select>
      </ListToolbar>

      {/* Table */}
      <div
        className="overflow-x-auto border-b border-border"
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-transparent">
              <TableHead className="w-10">
                <Checkbox
                  checked={selection.allSelected}
                  indeterminate={selection.someSelected}
                  onChange={selection.toggleAll}
                  disabled={filtered.length === 0}
                  aria-label={
                    selection.allSelected
                      ? "Clear selection"
                      : `Select all ${filtered.length} applicants shown`
                  }
                />
              </TableHead>
              <TableHead className="w-10">#</TableHead>
              <TableHead
                aria-sort={sort.key === "firstName" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("firstName")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Applicant <SortIcon col="firstName" sort={sort} />
                </button>
              </TableHead>
              <TableHead
                className="hidden md:table-cell"
                aria-sort={sort.key === "institution" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("institution")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  School <SortIcon col="institution" sort={sort} />
                </button>
              </TableHead>
              <TableHead className="hidden lg:table-cell">Family situation</TableHead>
              <TableHead
                className="hidden lg:table-cell"
                aria-sort={sort.key === "academic" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("academic")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Academic <SortIcon col="academic" sort={sort} />
                </button>
              </TableHead>
              <TableHead
                aria-sort={sort.key === "totalScore" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("totalScore")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Score <SortIcon col="totalScore" sort={sort} />
                </button>
              </TableHead>
              <TableHead>Status</TableHead>
              <TableHead
                className="hidden xl:table-cell"
                aria-sort={sort.key === "appliedDate" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("appliedDate")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Applied <SortIcon col="appliedDate" sort={sort} />
                </button>
              </TableHead>
              <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="text-center py-12 text-muted-foreground">
                  No applicants found.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((app, i) => {
                const status = getStatusConfig(app.status);
                return (
                  <TableRow
                    key={app.id}
                    className="group cursor-pointer hover:bg-muted"
                    tabIndex={0}
                    onClick={(event) => {
                      /*
                       * Anything interactive inside the row speaks for itself.
                       * Asked of the element rather than of its tag name: a
                       * menu item is a div with role="menuitem", and reading
                       * only for <a> and <button> is what let picking Delete
                       * open this sheet on top of the confirmation. The menu
                       * panel stops its own clicks too, so this is the second
                       * of two guards, not the only one.
                       */
                      if (isInteractive(event.target as HTMLElement)) return;
                      setDetailTarget(app);
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setDetailTarget(app);
                      }
                    }}
                  >
                    {/* Stops a tick from also opening the detail sheet. */}
                    <TableCell onClick={(event) => event.stopPropagation()}>
                      <Checkbox
                        checked={selection.isSelected(app.id)}
                        onChange={(event) =>
                          selection.toggleRow(i, (event.nativeEvent as MouseEvent).shiftKey)
                        }
                        aria-label={`Select ${app.firstName} ${app.lastName}`}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs tabular-nums">
                      {i + 1}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <ApplicantAvatar
                          firstName={app.firstName}
                          lastName={app.lastName}
                          photoUrl={app.profilePhotoUrl}
                          size={32}
                        />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(app)}
                            className="text-left text-sm font-medium hover:text-primary transition-colors truncate block"
                          >
                            {app.firstName} {app.lastName}
                          </button>
                          <p className="text-xs text-muted-foreground truncate">{app.location || app.nationality}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <p className="text-sm truncate max-w-[180px]">{app.institution}</p>
                      <p className="text-xs text-muted-foreground">Grade {app.yearOfStudy}</p>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="text-sm">
                        {CHILD_STATUS_LABELS[app.childStatus] ?? app.childStatus}
                      </span>
                    </TableCell>
                    {/*
                      * KJSEA points for a finished result sheet, and the CBC
                      * level otherwise -- the same choice the score itself
                      * makes. A part-entered sheet shows the level it is
                      * actually scored on, with how far along it is beside
                      * it, so the row never implies points it was not scored
                      * on and the gap is still visible from the list.
                      */}
                    <TableCell className="hidden lg:table-cell">
                      {kjseaPointsLabel(app.kjseaGrades) ? (
                        <span className="text-sm font-medium tabular-nums">
                          {kjseaPointsLabel(app.kjseaGrades)}
                        </span>
                      ) : (
                        <span className="whitespace-nowrap text-sm">
                          {isAcademicIncomplete(app) ? (
                            <span className="text-muted-foreground">Incomplete</span>
                          ) : (
                            app.academicMerit.toUpperCase()
                          )}
                          {kjseaProgressLabel(app.kjseaGrades) && (
                            <span className="text-muted-foreground">
                              {" "}&middot; {kjseaProgressLabel(app.kjseaGrades)}
                            </span>
                          )}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className={`text-sm font-bold ${getScoreColor(app.totalScore)}`}>
                        {app.totalScore > 0 ? app.totalScore.toFixed(1) : <span className="font-normal text-muted-foreground">Not scored</span>}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${status.className}`}>
                        {status.label}
                      </span>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap xl:table-cell text-xs text-muted-foreground">
                      {formatDate(app.appliedDate)}
                    </TableCell>
                    {/* Stops the ⋯ trigger from also opening the detail sheet. */}
                    <TableCell onClick={(event) => event.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon" aria-label="More actions"
                            className="h-8 w-8 text-muted-foreground"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link href={`/applicants/${app.id}`} className="flex items-center gap-2">
                              <Eye className="w-4 h-4" /> View
                            </Link>
                          </DropdownMenuItem>
                          {canEdit && (
                            <DropdownMenuItem asChild>
                              <Link href={`/applicants/${app.id}/edit`} className="flex items-center gap-2">
                                <Pencil className="w-4 h-4" /> Edit
                              </Link>
                            </DropdownMenuItem>
                          )}
                          {/* applicants.delete; `deleteApplicant` re-checks. */}
                          {canDelete && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive flex items-center gap-2"
                                onClick={() => askToDelete(app)}
                              >
                                <Trash2 className="w-4 h-4" /> Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <BulkActionBar
        count={selection.selectedCount}
        noun="applicant"
        busy={bulkBusy}
        onClear={selection.clear}
      >
        {canBulkEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" disabled={bulkBusy} className="gap-1.5">
                <Tag aria-hidden="true" className="h-3.5 w-3.5" /> Set status
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {BULK_STATUSES.map((item) => (
                <DropdownMenuItem key={item.value} onClick={() => handleBulkStatus(item.value)}>
                  {item.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {canExport && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={bulkBusy}
            onClick={handleBulkExport}
            className="gap-1.5"
          >
            <Download aria-hidden="true" className="h-3.5 w-3.5" /> Export selected
          </Button>
        )}
        {canBulkDelete && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={bulkBusy}
            // Closes the detail sheet first, for the same reason a single
            // delete does: the confirmation has to be the only dialog open.
            onClick={() => { setBulkDeleteError(null); setDetailTarget(null); setBulkDeleteOpen(true); }}
            className="gap-1.5 text-destructive hover:text-destructive"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Delete selected
          </Button>
        )}
      </BulkActionBar>

      <BulkDeleteDialog
        open={bulkDeleteOpen}
        count={selection.selectedCount}
        noun="applicant"
        busy={bulkBusy}
        error={bulkDeleteError}
        onOpenChange={(open) => { setBulkDeleteOpen(open); if (!open) setBulkDeleteError(null); }}
        onConfirm={handleBulkDelete}
      />

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />

      <Sheet open={!!detailTarget} onOpenChange={(open) => { if (!open) setDetailTarget(null); }}>
        <SheetContent>
          {detailTarget && (
            <div className="space-y-6 pt-5">
              <div className="flex items-center gap-3 pr-8">
                <ApplicantAvatar
                  firstName={detailTarget.firstName}
                  lastName={detailTarget.lastName}
                  photoUrl={detailTarget.profilePhotoUrl}
                  size={52}
                />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-lg font-semibold">
                    {detailTarget.firstName} {detailTarget.lastName}
                  </SheetTitle>
                  <SheetDescription className="truncate">{detailTarget.email}</SheetDescription>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className={`rounded px-2.5 py-1 text-xs font-medium ${getStatusConfig(detailTarget.status).className}`}>
                  {getStatusConfig(detailTarget.status).label}
                </span>
                <span className="rounded bg-muted px-2.5 py-1 text-xs text-secondary-foreground">
                  {detailTarget.totalScore > 0 ? `Score ${detailTarget.totalScore.toFixed(1)}` : "Not scored"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 border-b border-border py-4 text-sm">
                <div><p className="text-xs text-muted-foreground">School</p><p className="mt-1 font-medium">{detailTarget.institution}</p></div>
                <div><p className="text-xs text-muted-foreground">Program</p><p className="mt-1 font-medium">{detailTarget.program}</p></div>
                <div><p className="text-xs text-muted-foreground">Year of study</p><p className="mt-1 font-medium">{detailTarget.yearOfStudy}</p></div>
                <div><p className="text-xs text-muted-foreground">Applied</p><p className="mt-1 font-medium">{formatDate(detailTarget.appliedDate)}</p></div>
                <div><p className="text-xs text-muted-foreground">Family situation</p><p className="mt-1 font-medium">{CHILD_STATUS_LABELS[detailTarget.childStatus] ?? detailTarget.childStatus}</p></div>
                {/* The same rule as the row, so the two always agree. */}
                <div>
                  <p className="text-xs text-muted-foreground">Academic merit</p>
                  <p className="mt-1 font-medium">
                    {kjseaPointsLabel(detailTarget.kjseaGrades)
                      ? `KJSEA ${kjseaPointsLabel(detailTarget.kjseaGrades)} points`
                      : isAcademicIncomplete(detailTarget)
                        ? ACADEMIC_INCOMPLETE_LABEL
                        : ACADEMIC_LABELS[detailTarget.academicMerit]}
                  </p>
                  {kjseaProgressLabel(detailTarget.kjseaGrades) && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {kjseaProgressLabel(detailTarget.kjseaGrades)} entered &mdash; {KJSEA_PARTIAL_NOTE}
                    </p>
                  )}
                </div>
                <div><p className="text-xs text-muted-foreground">Guardian</p><p className="mt-1 font-medium">{detailTarget.guardianName || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Guardian contact</p><p className="mt-1 font-medium">{detailTarget.guardianContact || "—"}</p></div>
              </div>
              {detailTarget.notes && (
                <div>
                  <p className="text-xs text-muted-foreground">Notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{detailTarget.notes}</p>
                </div>
              )}
              <div className="flex gap-2">
                <Button asChild className="flex-1"><Link href={`/applicants/${detailTarget.id}`}>Open full profile</Link></Button>
                <Button asChild variant="outline"><Link href={`/applicants/${detailTarget.id}/edit`}>Edit</Link></Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={clearAllOpen} onOpenChange={(open) => { if (!clearingAll) { setClearAllOpen(open); if (!open) { setClearAllError(null); setClearConfirmation(""); } } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> Clear all applicants?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This permanently removes all {applicants.length} applicant records and their uploaded files. Files also used by existing scholar profiles will be kept. Make sure the selection cycle is complete before continuing.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="clear-applicants-confirmation" className="text-sm font-normal text-muted-foreground">
              Type <span className="font-semibold text-foreground">{CLEAR_APPLICANTS_CONFIRMATION}</span> to confirm.
            </Label>
            <Input
              id="clear-applicants-confirmation"
              value={clearConfirmation}
              onChange={(event) => setClearConfirmation(event.target.value)}
              disabled={clearingAll}
              autoComplete="off"
              placeholder={CLEAR_APPLICANTS_CONFIRMATION}
            />
          </div>
          {clearAllError && <p className="text-sm text-destructive">{clearAllError}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={clearingAll} onClick={() => setClearAllOpen(false)}>Cancel</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                clearingAll ||
                applicants.length === 0 ||
                clearConfirmation.trim() !== CLEAR_APPLICANTS_CONFIRMATION
              }
              onClick={handleClearAll}
              className="gap-1.5"
            >
              {clearingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {clearingAll ? "Clearing…" : "Clear all applicants"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open && !deleting) closeDelete(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" />
              Delete applicant?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete{" "}
            <span className="font-semibold text-foreground">
              {deleteTarget?.firstName} {deleteTarget?.lastName}
            </span>
            ? This action cannot be undone.
          </p>
          {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
          <div className="flex justify-end gap-2 mt-2">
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
