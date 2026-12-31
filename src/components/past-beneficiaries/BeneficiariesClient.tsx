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
  Download,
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
import { ApplicantAvatar } from "@/components/ui/applicant-avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { BulkDeleteDialog } from "@/components/ui/bulk-delete-dialog";
import { ToastViewport, useToasts } from "@/components/ui/toast";
import { deletePastBeneficiary, exportBeneficiariesCSV } from "@/lib/actions";
import { bulkDeletePastBeneficiaries } from "@/lib/bulk-actions";
import { useRowSelection } from "@/lib/use-row-selection";
import { csvFilename, downloadCsv } from "@/lib/download-csv";
import type { PastBeneficiary, BeneficiaryStatus } from "@/types";

const STATUS_CONFIG: Record<BeneficiaryStatus, { label: string; className: string }> = {
  university: { label: "University", className: "bg-muted text-muted-foreground" },
  career:     { label: "Career",     className: "bg-muted text-muted-foreground" },
  other:      { label: "Other",      className: "bg-muted text-muted-foreground" },
};

type SortKey = "firstName" | "highSchool" | "yearGraduated" | "currentStatus";

interface Props {
  initialBeneficiaries: PastBeneficiary[];
}

export default function BeneficiariesClient({ initialBeneficiaries }: Props) {
  // Every server action behind these re-checks; the buttons only follow.
  const canCreate = useCan("beneficiaries.create");
  const canEdit = useCan("beneficiaries.edit");
  const canDelete = useCan("beneficiaries.delete");
  const canExport = useCan("records.export");
  const canBulkDelete = useCan("records.bulk_delete");
  const [beneficiaries, setBeneficiaries] = useState<PastBeneficiary[]>(initialBeneficiaries);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<BeneficiaryStatus | "all">("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
    key: "firstName",
    dir: "asc",
  });
  const [deleteTarget, setDeleteTarget] = useState<PastBeneficiary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [exportingView, setExportingView] = useState(false);
  const { toasts, pushToast, dismissToast } = useToasts();

  const filtered = useMemo(() => {
    let list = [...beneficiaries];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (b) =>
          `${b.firstName} ${b.lastName}`.toLowerCase().includes(q) ||
          b.highSchool.toLowerCase().includes(q) ||
          b.institution.toLowerCase().includes(q) ||
          b.fieldOfStudy.toLowerCase().includes(q)
      );
    }
    if (statusFilter !== "all") list = list.filter((b) => b.currentStatus === statusFilter);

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
  }, [beneficiaries, search, statusFilter, sort]);

  const selection = useRowSelection(filtered);

  /** Exports exactly the rows the filters currently leave on screen. */
  async function handleExportView() {
    if (filtered.length === 0) return;
    setExportingView(true);
    const result = await exportBeneficiariesCSV(filtered.map((item) => item.id));
    setExportingView(false);
    if (result.csv) {
      downloadCsv(result.csv, csvFilename("past-beneficiaries"));
      pushToast(`Exported ${filtered.length} record${filtered.length === 1 ? "" : "s"}.`);
    } else {
      pushToast(result.error ?? "Could not build the export.", "error");
    }
  }

  async function handleBulkExport() {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    const result = await exportBeneficiariesCSV(ids);
    setBulkBusy(false);
    if (result.csv) {
      downloadCsv(result.csv, csvFilename("past-beneficiaries", true));
      pushToast(`Exported ${ids.length} record${ids.length === 1 ? "" : "s"}.`);
    } else {
      pushToast(result.error ?? "Could not build the export.", "error");
    }
  }

  async function handleBulkDelete() {
    const ids = selection.selectedIdList;
    if (ids.length === 0) return;
    setBulkBusy(true);
    setBulkDeleteError(null);
    const result = await bulkDeletePastBeneficiaries(ids);
    setBulkBusy(false);
    if (result.error) {
      setBulkDeleteError(result.error);
      return;
    }
    const removed = new Set(ids);
    setBeneficiaries((previous) => previous.filter((item) => !removed.has(item.id)));
    selection.clear();
    setBulkDeleteOpen(false);
    if (result.failed > 0) {
      pushToast(
        `${result.succeeded} deleted, ${result.failed} could not be. Try again or check the record.`,
        result.succeeded > 0 ? "info" : "error"
      );
    } else {
      pushToast(`${result.succeeded} record${result.succeeded === 1 ? "" : "s"} deleted.`);
    }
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
   * Opens the confirmation. The rows of this list are not clickable, so there
   * is no detail sheet to close first -- but every delete still starts in one
   * place, so the three lists behave the same way.
   */
  function askToDelete(beneficiary: PastBeneficiary) {
    setDeleteError(null);
    setDeleteTarget(beneficiary);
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
    const result = await deletePastBeneficiary(deleted.id);
    setDeleting(false);
    if (result?.error) {
      setDeleteError(result.error);
      return;
    }
    setBeneficiaries((prev) => prev.filter((b) => b.id !== deleted.id));
    selection.clear();
    closeDelete();
    pushToast(`${deleted.firstName} ${deleted.lastName} removed from past beneficiaries.`);
  }

  return (
    <main className="flex-1 p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Past beneficiaries</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {filtered.length} of {beneficiaries.length} scholarship graduates, in university or work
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
              <Link href="/past-beneficiaries/new" className="flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" /> Add beneficiary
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
          placeholder="Search by name, school, or institution…"
          label="Search past beneficiaries"
        />
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as BeneficiaryStatus | "all")}
        >
          <SelectTrigger aria-label="Filter by status" className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="university">University</SelectItem>
            <SelectItem value="career">Career</SelectItem>
            <SelectItem value="other">Other</SelectItem>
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
                      : `Select all ${filtered.length} records shown`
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
                  Name <SortIcon col="firstName" />
                </button>
              </TableHead>
              <TableHead
                className="hidden md:table-cell"
                aria-sort={sort.key === "highSchool" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("highSchool")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  High school <SortIcon col="highSchool" />
                </button>
              </TableHead>
              <TableHead className="hidden lg:table-cell">Institution</TableHead>
              <TableHead
                aria-sort={sort.key === "currentStatus" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("currentStatus")}
                  className="cursor-pointer whitespace-nowrap rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Status <SortIcon col="currentStatus" />
                </button>
              </TableHead>
              <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                  No records found.{canCreate && (
                    <>
                      {" "}
                      <Link href="/past-beneficiaries/new" className="text-primary underline">
                        Add the first one.
                      </Link>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((b, rowIndex) => {
                const cfg = STATUS_CONFIG[b.currentStatus] ?? STATUS_CONFIG.other;
                return (
                  <TableRow key={b.id} className="group">
                    <TableCell>
                      <Checkbox
                        checked={selection.isSelected(b.id)}
                        onChange={(event) =>
                          selection.toggleRow(rowIndex, (event.nativeEvent as MouseEvent).shiftKey)
                        }
                        aria-label={`Select ${b.firstName} ${b.lastName}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <ApplicantAvatar
                          firstName={b.firstName}
                          lastName={b.lastName}
                          photoUrl={b.profilePhotoUrl}
                          size={32}
                        />
                        <div className="min-w-0">
                          <Link
                            href={`/past-beneficiaries/${b.id}`}
                            className="text-sm font-medium hover:text-primary transition-colors truncate block"
                          >
                            {b.firstName} {b.lastName}
                          </Link>
                          <p className="text-xs text-muted-foreground truncate">{b.location}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <p className="text-sm truncate max-w-[180px]">{b.highSchool}</p>
                      {b.yearGraduated > 0 && (
                        <p className="text-xs text-muted-foreground">Class of {b.yearGraduated}</p>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {b.institution && (
                        <p className="text-sm truncate max-w-[200px]">{b.institution}</p>
                      )}
                      {b.fieldOfStudy && (
                        <p className="text-xs text-muted-foreground truncate">{b.fieldOfStudy}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${cfg.className}`}
                      >
                        {b.sourceScholarId ? "Scholar alumni" : cfg.label}
                      </span>
                    </TableCell>
                    <TableCell>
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
                              href={`/past-beneficiaries/${b.id}`}
                              className="flex items-center gap-2"
                            >
                              <Eye className="w-4 h-4" /> View
                            </Link>
                          </DropdownMenuItem>
                          {canEdit && (
                            <DropdownMenuItem asChild>
                              <Link
                                href={`/past-beneficiaries/${b.id}/edit`}
                                className="flex items-center gap-2"
                              >
                                <Pencil className="w-4 h-4" /> Edit
                              </Link>
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive flex items-center gap-2"
                                onClick={() => askToDelete(b)}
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
        noun="record"
        busy={bulkBusy}
        onClear={selection.clear}
      >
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
            onClick={() => { setBulkDeleteError(null); setBulkDeleteOpen(true); }}
            className="gap-1.5 text-destructive hover:text-destructive"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Delete selected
          </Button>
        )}
      </BulkActionBar>

      <BulkDeleteDialog
        open={bulkDeleteOpen}
        count={selection.selectedCount}
        noun="record"
        busy={bulkBusy}
        error={bulkDeleteError}
        onOpenChange={(open) => { setBulkDeleteOpen(open); if (!open) setBulkDeleteError(null); }}
        onConfirm={handleBulkDelete}
      />

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />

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
              Remove beneficiary?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to remove{" "}
            <span className="font-semibold text-foreground">
              {deleteTarget?.firstName} {deleteTarget?.lastName}
            </span>{" "}
            from the past beneficiaries list? This action cannot be undone.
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
