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
  Archive,
  UserRoundX,
  RotateCcw,
  Download,
  Tag,
  Loader2,
  AlertTriangle,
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
import { ApplicantAvatar } from "@/components/ui/applicant-avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { BulkDeleteDialog } from "@/components/ui/bulk-delete-dialog";
import { ToastViewport, useToasts } from "@/components/ui/toast";
import { deleteScholar, exportScholarsCSV } from "@/lib/actions";
import { updateScholarProgramStatus } from "@/lib/actions";
import { bulkDeleteScholars, bulkUpdateScholarStatus } from "@/lib/bulk-actions";
import { useRowSelection } from "@/lib/use-row-selection";
import { csvFilename, downloadCsv } from "@/lib/download-csv";
import { isInteractive } from "@/lib/utils";
import type { Scholar, ScholarStatus } from "@/types";

const STATUS_CONFIG: Record<ScholarStatus, { label: string; className: string }> = {
  active:    { label: "Active",    className: "bg-leaf-soft text-primary" },
  completed: { label: "Graduated", className: "bg-muted text-muted-foreground" },
  deferred:  { label: "On hold",   className: "bg-marigold text-foreground" },
  archived:  { label: "Archived",  className: "bg-muted text-muted-foreground" },
  withdrawn: { label: "Removed",   className: "bg-brick-soft text-destructive" },
};

type SortKey = "firstName" | "school" | "yearJoined" | "status";

// Archiving is left out on purpose: it copies the scholar into past
// beneficiaries and deletes the original, which is not a batched write.
const BULK_STATUSES: Array<{ value: ScholarStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "deferred", label: "Deferred" },
];

interface Props {
  initialScholars: Scholar[];
}

export default function ScholarsClient({ initialScholars }: Props) {
  // Archiving has its own permission because it deletes the scholar record
  // once it has been copied across; `updateScholarProgramStatus` re-checks it.
  const canCreate = useCan("scholars.create");
  const canEdit = useCan("scholars.edit");
  const canDelete = useCan("scholars.delete");
  const canArchive = useCan("scholars.archive");
  const canExport = useCan("records.export");
  const canBulkEdit = useCan("records.bulk_edit");
  const canBulkDelete = useCan("records.bulk_delete");
  const [scholars, setScholars] = useState<Scholar[]>(initialScholars);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ScholarStatus | "all">("all");
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
    key: "firstName",
    dir: "asc",
  });
  const [deleteTarget, setDeleteTarget] = useState<Scholar | null>(null);
  const [detailTarget, setDetailTarget] = useState<Scholar | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ scholar: Scholar; status: ScholarStatus } | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [exportingView, setExportingView] = useState(false);
  const { toasts, pushToast, dismissToast } = useToasts();

  const filtered = useMemo(() => {
    let list = [...scholars];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (s) =>
          `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
          s.school.toLowerCase().includes(q) ||
          s.location.toLowerCase().includes(q)
      );
    }
    if (statusFilter !== "all") list = list.filter((s) => s.status === statusFilter);
    if (gradeFilter !== "all") list = list.filter((s) => String(s.grade) === gradeFilter);

    list.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      if (typeof av === "number" && typeof bv === "number")
        return sort.dir === "asc" ? av - bv : bv - av;
      return sort.dir === "asc"
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });

    return list;
  }, [scholars, search, statusFilter, gradeFilter, sort]);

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
    pushToast(`${result.succeeded} scholar${result.succeeded === 1 ? "" : "s"} ${done}.`);
    return true;
  }

  async function handleBulkStatus(status: ScholarStatus) {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    const result = await bulkUpdateScholarStatus(ids, status);
    setBulkBusy(false);
    const label = BULK_STATUSES.find((item) => item.value === status)?.label ?? status;
    if (reportBulk(result, `set to ${label}`)) {
      const changed = new Set(ids);
      setScholars((previous) =>
        previous.map((scholar) => (changed.has(scholar.id) ? { ...scholar, status } : scholar))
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
    const result = await exportScholarsCSV(filtered.map((scholar) => scholar.id));
    setExportingView(false);
    if (result.csv) {
      downloadCsv(result.csv, csvFilename("scholars"));
      pushToast(`Exported ${filtered.length} scholar${filtered.length === 1 ? "" : "s"}.`);
    } else {
      pushToast(result.error ?? "Could not build the export.", "error");
    }
  }

  async function handleBulkExport() {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    const result = await exportScholarsCSV(ids);
    setBulkBusy(false);
    if (result.csv) {
      downloadCsv(result.csv, csvFilename("scholars", true));
      pushToast(`Exported ${ids.length} scholar${ids.length === 1 ? "" : "s"}.`);
    } else {
      pushToast(result.error ?? "Could not build the export.", "error");
    }
  }

  async function handleBulkDelete() {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    setBulkDeleteError(null);
    const result = await bulkDeleteScholars(ids);
    setBulkBusy(false);
    if (result.error) {
      setBulkDeleteError(result.error);
      return;
    }
    const removed = new Set(ids);
    setScholars((previous) => previous.filter((scholar) => !removed.has(scholar.id)));
    setDetailTarget((previous) => (previous && removed.has(previous.id) ? null : previous));
    selection.clear();
    setBulkDeleteOpen(false);
    reportBulk(result, "deleted");
  }

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
    );
  }

  function SortIcon({ col }: { col: SortKey }) {
    if (sort.key !== col)
      return <ChevronUp className="w-3 h-3 text-muted-foreground/40 ml-1 inline" />;
    return sort.dir === "asc" ? (
      <ChevronUp className="w-3 h-3 text-primary ml-1 inline" />
    ) : (
      <ChevronDown className="w-3 h-3 text-primary ml-1 inline" />
    );
  }

  /**
   * Opens the confirmation, and closes the detail sheet on the way.
   *
   * Every delete starts here, wherever it was picked from, so the
   * confirmation is never the second dialog on screen -- the one underneath
   * would hold the focus trap and cover it.
   */
  /** The programme-status confirmation, opened the same careful way. */
  function askToChangeStatus(scholar: Scholar, status: ScholarStatus) {
    setStatusError(null);
    setDetailTarget(null);
    setStatusTarget({ scholar, status });
  }

  function askToDelete(scholar: Scholar) {
    setDeleteError(null);
    setDetailTarget(null);
    setDeleteTarget(scholar);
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
    const result = await deleteScholar(deleted.id);
    setDeleting(false);
    if (result?.error) {
      setDeleteError(result.error);
      return;
    }
    setScholars((prev) => prev.filter((s) => s.id !== deleted.id));
    selection.clear();
    closeDelete();
    pushToast(`${deleted.firstName} ${deleted.lastName} removed from scholars.`);
  }

  async function handleProgramStatusChange() {
    if (!statusTarget) return;
    setUpdatingStatus(true);
    setStatusError(null);
    const result = await updateScholarProgramStatus(statusTarget.scholar.id, statusTarget.status);
    setUpdatingStatus(false);
    if (result.error) {
      setStatusError(result.error);
      return;
    }
    if (result.beneficiaryId) {
      setScholars((previous) => previous.filter((scholar) => scholar.id !== statusTarget.scholar.id));
      setDetailTarget(null);
      setStatusTarget(null);
      return;
    }
    setScholars((previous) => previous.map((scholar) => scholar.id === statusTarget.scholar.id ? { ...scholar, status: statusTarget.status } : scholar));
    setDetailTarget((previous) => previous?.id === statusTarget.scholar.id ? { ...previous, status: statusTarget.status } : previous);
    setStatusTarget(null);
  }

  return (
    <main className="flex-1 p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Scholars</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {filtered.length} of {scholars.length} scholars in Grades 10 to 12
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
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
          {canCreate && (
            <Button asChild>
              <Link href="/scholars/new" className="flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" /> Add scholar
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <ListToolbar>
        <ListSearch
          value={search}
          onChange={setSearch}
          placeholder="Search by name or school…"
          label="Search scholars"
        />
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as ScholarStatus | "all")}>
          <SelectTrigger aria-label="Filter by status" className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="deferred">Deferred</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
            <SelectItem value="withdrawn">Removed from program</SelectItem>
          </SelectContent>
        </Select>
        <Select value={gradeFilter} onValueChange={setGradeFilter}>
          <SelectTrigger aria-label="Filter by grade" className="w-[130px]">
            <SelectValue placeholder="Grade" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All grades</SelectItem>
            <SelectItem value="10">Grade 10</SelectItem>
            <SelectItem value="11">Grade 11</SelectItem>
            <SelectItem value="12">Grade 12</SelectItem>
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
                      : `Select all ${filtered.length} scholars shown`
                  }
                />
              </TableHead>
              <TableHead
                aria-sort={sort.key === "firstName" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("firstName")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Scholar <SortIcon col="firstName" />
                </button>
              </TableHead>
              <TableHead
                className="hidden md:table-cell"
                aria-sort={sort.key === "school" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("school")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  School <SortIcon col="school" />
                </button>
              </TableHead>
              <TableHead
                className="hidden lg:table-cell"
                aria-sort={sort.key === "yearJoined" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("yearJoined")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Year joined <SortIcon col="yearJoined" />
                </button>
              </TableHead>
              <TableHead
                aria-sort={sort.key === "status" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("status")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Status <SortIcon col="status" />
                </button>
              </TableHead>
              <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                  No scholars found.{canCreate && (
                    <>
                      {" "}
                      <Link href="/scholars/new" className="text-primary underline">
                        Add the first one.
                      </Link>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((scholar, rowIndex) => {
                const cfg = STATUS_CONFIG[scholar.status] ?? STATUS_CONFIG.active;
                return (
                  <TableRow
                    key={scholar.id}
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
                      setDetailTarget(scholar);
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setDetailTarget(scholar);
                      }
                    }}
                  >
                    {/* Stops a tick from also opening the detail sheet. */}
                    <TableCell onClick={(event) => event.stopPropagation()}>
                      <Checkbox
                        checked={selection.isSelected(scholar.id)}
                        onChange={(event) =>
                          selection.toggleRow(rowIndex, (event.nativeEvent as MouseEvent).shiftKey)
                        }
                        aria-label={`Select ${scholar.firstName} ${scholar.lastName}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <ApplicantAvatar
                          firstName={scholar.firstName}
                          lastName={scholar.lastName}
                          photoUrl={scholar.profilePhotoUrl}
                          size={32}
                        />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(scholar)}
                            className="text-left text-sm font-medium hover:text-primary transition-colors truncate block"
                          >
                            {scholar.firstName} {scholar.lastName}
                          </button>
                          <p className="text-xs text-muted-foreground truncate">
                            {scholar.location}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <p className="text-sm truncate max-w-[180px]">{scholar.school || "School not recorded"}</p>
                      <p className="text-xs text-muted-foreground">Grade {scholar.grade}</p>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">
                      {scholar.yearJoined > 0 ? scholar.yearJoined : "—"}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${cfg.className}`}
                      >
                        {cfg.label}
                      </span>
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
                            <Link
                              href={`/scholars/${scholar.id}`}
                              className="flex items-center gap-2"
                            >
                              <Eye className="w-4 h-4" /> View
                            </Link>
                          </DropdownMenuItem>
                          {canEdit && (
                            <DropdownMenuItem asChild>
                              <Link
                                href={`/scholars/${scholar.id}/edit`}
                                className="flex items-center gap-2"
                              >
                                <Pencil className="w-4 h-4" /> Edit
                              </Link>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          {scholar.status === "withdrawn" || scholar.status === "archived" ? (
                            canEdit && (
                              <DropdownMenuItem onClick={() => askToChangeStatus(scholar, "active")}>
                                <RotateCcw className="mr-2 h-4 w-4" /> Restore to active
                              </DropdownMenuItem>
                            )
                          ) : (
                            <>
                              {/* Removing from the programme is an ordinary
                                  status change, so it is not gated here. */}
                              {canArchive && (
                                <DropdownMenuItem onClick={() => askToChangeStatus(scholar, "archived")}>
                                  <Archive className="mr-2 h-4 w-4" /> Archive to Past beneficiaries
                                </DropdownMenuItem>
                              )}
                              {canEdit && (
                                <DropdownMenuItem onClick={() => askToChangeStatus(scholar, "withdrawn")}>
                                  <UserRoundX className="mr-2 h-4 w-4" /> Remove from program
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                            </>
                          )}
                          {canDelete && (
                            <DropdownMenuItem
                              className="text-destructive flex items-center gap-2"
                              onClick={() => askToDelete(scholar)}
                            >
                              <Trash2 className="w-4 h-4" /> Delete
                            </DropdownMenuItem>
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
        noun="scholar"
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
        noun="scholar"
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
                  size={80}
                />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-lg font-semibold">
                    {detailTarget.firstName} {detailTarget.lastName}
                  </SheetTitle>
                  <SheetDescription className="truncate">{detailTarget.school}</SheetDescription>
                </div>
              </div>
              <span className={`inline-flex rounded px-2.5 py-1 text-xs font-medium ${STATUS_CONFIG[detailTarget.status]?.className ?? STATUS_CONFIG.active.className}`}>
                {STATUS_CONFIG[detailTarget.status]?.label ?? STATUS_CONFIG.active.label}
              </span>
              <div className="grid grid-cols-2 gap-4 border-b border-border py-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Grade</p><p className="mt-1 font-medium">{detailTarget.grade}</p></div>
                <div><p className="text-xs text-muted-foreground">Year joined</p><p className="mt-1 font-medium">{detailTarget.yearJoined || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Location</p><p className="mt-1 font-medium">{detailTarget.location || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Guardian</p><p className="mt-1 font-medium">{detailTarget.guardianName || "—"}</p></div>
                <div className="col-span-2"><p className="text-xs text-muted-foreground">Guardian contact</p><p className="mt-1 font-medium">{detailTarget.guardianContact || "—"}</p></div>
              </div>
              {detailTarget.notes && (
                <div>
                  <p className="text-xs text-muted-foreground">Notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{detailTarget.notes}</p>
                </div>
              )}
              <div className="flex gap-2">
                <Button asChild className="flex-1"><Link href={`/scholars/${detailTarget.id}`}>Open full profile</Link></Button>
                <Button asChild variant="outline"><Link href={`/scholars/${detailTarget.id}/edit`}>Edit</Link></Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={!!statusTarget} onOpenChange={(open) => { if (!open && !updatingStatus) { setStatusTarget(null); setStatusError(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {statusTarget?.status === "archived" ? "Archive to Past beneficiaries" : statusTarget?.status === "withdrawn" ? "Remove from program" : "Restore to active"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {statusTarget?.status === "archived"
              ? `${statusTarget.scholar.firstName} ${statusTarget.scholar.lastName} will move to Past beneficiaries with their profile, documents, and activity history.`
              : statusTarget?.status === "withdrawn"
                ? `${statusTarget.scholar.firstName} ${statusTarget.scholar.lastName} will be marked as removed from the program. Their profile and documents will be kept.`
                : `${statusTarget?.scholar.firstName} ${statusTarget?.scholar.lastName} will return to the active Scholars list.`}
          </p>
          {statusError && <p className="text-sm text-destructive">{statusError}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" disabled={updatingStatus} onClick={() => setStatusTarget(null)}>Cancel</Button>
            <Button variant={statusTarget?.status === "withdrawn" ? "destructive" : "default"} disabled={updatingStatus} onClick={handleProgramStatusChange}>
              {updatingStatus ? "Saving…" : statusTarget?.status === "archived" ? "Move to Past beneficiaries" : statusTarget?.status === "withdrawn" ? "Remove from program" : "Restore"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !deleting) closeDelete();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" />
              Remove scholar?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to remove{" "}
            <span className="font-semibold text-foreground">
              {deleteTarget?.firstName} {deleteTarget?.lastName}
            </span>{" "}
            from the scholars list? This action cannot be undone.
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
              {deleting ? "Removing…" : "Remove"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
