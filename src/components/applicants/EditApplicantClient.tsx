"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { photoVariantUrl } from "@/lib/photo-variants";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Field, FIELD_WIDE, FORM_GRID, FormSection } from "@/components/ui/form-section";
import { Separator } from "@/components/ui/separator";
import { updateApplicant } from "@/lib/actions";
import { KjseaResultsEditor } from "@/components/applicants/KjseaResults";
import { KJSEA_MAX_POINTS, isKjseaComplete, kjseaTotalPoints } from "@/lib/kjsea";
import {
  ACADEMIC_INCOMPLETE_LABEL,
  ACADEMIC_LABELS,
  isAcademicIncomplete,
} from "@/lib/scoring";
import type { Applicant, ApplicantStatus, KjseaGrades } from "@/types";

const STATUS_OPTIONS: Array<{ value: ApplicantStatus; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "reviewed", label: "Reviewed" },
  { value: "selected", label: "Selected" },
  { value: "rejected", label: "Rejected" },
];

const HARDSHIP_FLAGS = [
  { key: "hardshipChronicallyIll" as const, label: "Has a chronically ill family member" },
  { key: "hardshipDistanceToSchool" as const, label: "Lives far from school" },
  { key: "hardshipHeavyChores" as const, label: "Responsible for heavy domestic chores" },
  { key: "hardshipNoCleanWater" as const, label: "Lack of clean water and connection to the power grid" },
] as const;

const LEAVE_WARNING = "You have unsaved changes. Leave this page and lose them?";

interface Props {
  applicant: Applicant;
}

export default function EditApplicantClient({ applicant: original }: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(original.profilePhotoUrl ?? null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /*
   * The KJSEA grades are a map, not a scalar, so they sit beside the flat form
   * rather than inside it. The whole stored map is kept, including any key the
   * editor does not render, so a save never drops a grade.
   */
  const [kjseaGrades, setKjseaGrades] = useState<KjseaGrades>(original.kjseaGrades ?? {});
  const [form, setForm] = useState({
    firstName: original.firstName,
    lastName: original.lastName,
    email: original.email,
    dateOfBirth: original.dateOfBirth,
    /*
     * Nationality and Programme / Subject are no longer shown or edited here,
     * but they are still read in and submitted back exactly as they were. The
     * action writes every field of this form, so leaving them out of the
     * payload would overwrite the stored values with nothing -- and the
     * applicants list, its search and the CSV export all still read them.
     */
    nationality: original.nationality,
    institution: original.institution,
    program: original.program,
    yearOfStudy: String(original.yearOfStudy),
    location: original.location,
    age: String(original.age),
    childStatus: original.childStatus,
    guardianName: original.guardianName,
    guardianContact: original.guardianContact,
    academicMerit: original.academicMerit,
    characterLeadership: original.characterLeadership,
    hardshipChronicallyIll: original.hardshipChronicallyIll,
    hardshipDistanceToSchool: original.hardshipDistanceToSchool,
    hardshipHeavyChores: original.hardshipHeavyChores,
    hardshipNoCleanWater: original.hardshipNoCleanWater,
    notes: original.notes,
    status: original.status as ApplicantStatus,
  });

  /*
   * The two folding sections open when the record already holds something for
   * them and close when it does not, worked out once from the record rather
   * than from the live form -- a section must not shut itself while it is
   * being filled in.
   */
  const [initial] = useState(() => ({
    family: Boolean(original.childStatus || original.guardianName || original.guardianContact),
    assessment: Boolean(
      original.academicMerit ||
        original.characterLeadership ||
        original.notes ||
        original.hardshipChronicallyIll ||
        original.hardshipDistanceToSchool ||
        original.hardshipHeavyChores ||
        original.hardshipNoCleanWater
    ),
  }));

  /*
   * Whether anything has actually been typed, so that closing the tab or
   * following the Back link can ask first. Compared against the record it was
   * loaded from, not a flag set on the first keystroke, so typing a character
   * and deleting it again leaves the form clean.
   */
  const dirty = useMemo(() => {
    if (profilePhoto) return true;
    if (JSON.stringify(kjseaGrades) !== JSON.stringify(original.kjseaGrades ?? {})) return true;
    return (
      form.firstName !== original.firstName ||
      form.lastName !== original.lastName ||
      form.email !== original.email ||
      form.dateOfBirth !== original.dateOfBirth ||
      form.institution !== original.institution ||
      form.yearOfStudy !== String(original.yearOfStudy) ||
      form.location !== original.location ||
      form.age !== String(original.age) ||
      form.childStatus !== original.childStatus ||
      form.guardianName !== original.guardianName ||
      form.guardianContact !== original.guardianContact ||
      form.academicMerit !== original.academicMerit ||
      form.characterLeadership !== original.characterLeadership ||
      form.hardshipChronicallyIll !== original.hardshipChronicallyIll ||
      form.hardshipDistanceToSchool !== original.hardshipDistanceToSchool ||
      form.hardshipHeavyChores !== original.hardshipHeavyChores ||
      form.hardshipNoCleanWater !== original.hardshipNoCleanWater ||
      form.notes !== original.notes ||
      form.status !== original.status
    );
  }, [form, kjseaGrades, profilePhoto, original]);

  // Closing or reloading the tab. Saving redirects, which is a navigation of
  // its own, so the listener comes off the moment the form stops being dirty.
  useEffect(() => {
    if (!dirty || saving) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    setProfilePhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  function set(key: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function toggle(key: keyof typeof form) {
    setForm((f) => ({ ...f, [key]: !f[key] }));
  }

  // `beforeunload` covers the tab; an in-app link needs asking by hand,
  // because the App Router navigates without ever unloading the document.
  function handleLeave(event: React.MouseEvent) {
    if (!dirty) return;
    event.preventDefault();
    if (window.confirm(LEAVE_WARNING)) router.push(`/applicants/${original.id}`);
  }

  /*
   * Where academic merit is coming from, in one phrase: the finished result
   * sheet, the legacy CBC level, or nowhere at all. Read live off the form so
   * that entering the ninth grade changes the sentence without a save.
   */
  const scoredApplicant = { academicMerit: form.academicMerit, kjseaGrades };
  const academicSource = isKjseaComplete(kjseaGrades)
    ? `from KJSEA — ${kjseaTotalPoints(kjseaGrades)} of ${KJSEA_MAX_POINTS} points`
    : isAcademicIncomplete(scoredApplicant)
      ? `${ACADEMIC_INCOMPLETE_LABEL} — scored 0 until all nine learning areas are entered`
      : `from the stored CBC level, ${ACADEMIC_LABELS[form.academicMerit] ?? form.academicMerit}`;

  async function handleSave() {
    setSaving(true);
    setError(null);
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
    fd.append("kjseaGrades", JSON.stringify(kjseaGrades));
    fd.append("existingPhotoUrl", original.profilePhotoUrl ?? "");
    if (profilePhoto) fd.append("profilePhoto", profilePhoto);
    const result = await updateApplicant(original.id, null, fd);
    setSaving(false);
    if (result?.error) setError(result.error);
  }

  return (
    <main className="flex-1 max-w-5xl p-6 lg:p-8">
      {/*
        * Sticky under the app's own 56px top bar, so Status and Save stay
        * reachable from the bottom of the form. It pulls out to the page's
        * padding and paints the background back in, otherwise the fields
        * would show through it as they scroll past.
        */}
      <div className="sticky top-14 z-20 -mx-6 -mt-6 mb-4 border-b border-border bg-background/95 px-6 pb-3 pt-6 backdrop-blur lg:-mx-8 lg:-mt-8 lg:px-8 lg:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link
                href={`/applicants/${original.id}`}
                onClick={handleLeave}
                className="flex items-center gap-1.5 text-muted-foreground"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </Link>
            </Button>
            <Separator orientation="vertical" className="h-4" />
            <h1 className="min-w-0 truncate text-xl font-bold lg:text-2xl">
              Edit {original.firstName} {original.lastName}
            </h1>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            {/*
              * Status sits in the header, the first control on the page, because
              * it is the field most often the only reason to open this form. It
              * appears once: the Family section below no longer carries a copy.
              * Same state, same save -- `updateApplicant` writes it and checks
              * `applicants.edit` exactly as it did before.
              */}
            <div className="flex items-center gap-2">
              <Label htmlFor="status" className="whitespace-nowrap text-muted-foreground">
                Status
              </Label>
              <Select value={form.status} onValueChange={(v) => set("status", v)}>
                <SelectTrigger id="status" className="w-[136px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5">
              <Save className="w-4 h-4" />
              {saving ? "Saving…" : (
                <span>
                  Save<span className="hidden sm:inline"> changes</span>
                </span>
              )}
            </Button>
          </div>
        </div>
        {error && (
          <p role="alert" className="mt-2 rounded-md bg-brick-soft px-4 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <div className="space-y-4">
        <FormSection title="Learner">
          <div className="space-y-2.5">
            {/* Photo picker */}
            <div className="flex items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label={photoPreview ? "Change profile photo" : "Upload profile photo"}
                className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-md border-2 border-dashed border-primary/30 bg-sky-soft transition-colors hover:border-primary/60 flex items-center justify-center"
              >
                {photoPreview ? (
                  <Image
                    src={photoVariantUrl(photoPreview, 600) ?? photoPreview}
                    alt="Profile"
                    fill
                    unoptimized
                    loading="eager"
                    className="object-cover"
                    sizes="48px"
                  />
                ) : (
                  <Camera className="h-5 w-5 text-primary/50 transition-colors group-hover:text-primary/80" />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="h-4 w-4 text-white" />
                </div>
              </button>
              <p className="text-xs text-muted-foreground">
                Profile photo &mdash; {photoPreview ? "click to change" : "click to upload"}
              </p>
            </div>

            <div className={FORM_GRID}>
              <Field>
                <Label htmlFor="first-name">First name</Label>
                <Input id="first-name" value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
              </Field>
              <Field>
                <Label htmlFor="last-name">Last name</Label>
                <Input id="last-name" value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
              </Field>
              <Field className={FIELD_WIDE}>
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
              </Field>
              <Field className={FIELD_WIDE}>
                <Label htmlFor="date-of-birth">Date of birth</Label>
                <Input id="date-of-birth" type="date" value={form.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} />
              </Field>
              <Field>
                <Label htmlFor="age">Age</Label>
                <Input id="age" type="number" min="10" max="20" value={form.age} onChange={(e) => set("age", e.target.value)} />
              </Field>
              <Field>
                <Label htmlFor="location">Location</Label>
                <Input id="location" value={form.location} onChange={(e) => set("location", e.target.value)} />
              </Field>
            </div>
          </div>
        </FormSection>

        <FormSection
          title="School & KJSEA results"
          description="Learning-area levels run EE1 (8 points) down to BE2 (1 point)."
        >
          <div className="space-y-2.5">
            <div className={FORM_GRID}>
              <Field className="col-span-2 sm:col-span-1 lg:col-span-2">
                <Label htmlFor="school">School</Label>
                <Input id="school" value={form.institution} onChange={(e) => set("institution", e.target.value)} />
              </Field>
              <Field>
                <Label htmlFor="grade">Grade</Label>
                <Select value={form.yearOfStudy} onValueChange={(v) => set("yearOfStudy", v)}>
                  <SelectTrigger id="grade"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[7, 8, 9, 10, 11, 12].map((g) => (
                      <SelectItem key={g} value={String(g)}>Grade {g}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Separator />
            <KjseaResultsEditor
              grades={kjseaGrades}
              onChange={setKjseaGrades}
              academicMerit={form.academicMerit}
            />
          </div>
        </FormSection>

        <FormSection title="Family" collapsible defaultOpen={initial.family}>
          <div className={FORM_GRID}>
            <Field className={FIELD_WIDE}>
              <Label htmlFor="child-status">Family situation</Label>
              <Select value={form.childStatus} onValueChange={(v) => set("childStatus", v)}>
                <SelectTrigger id="child-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="double_orphan">Double Orphan (Both Parents Deceased)</SelectItem>
                  <SelectItem value="single_orphan">Single Orphan (One Parent Deceased)</SelectItem>
                  <SelectItem value="child_of_disabled">Child of Disabled Parent</SelectItem>
                  <SelectItem value="guardian_only">Raised by Guardian</SelectItem>
                  <SelectItem value="both_parents">Both Parents Present</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <Label htmlFor="guardian-name">Guardian name</Label>
              <Input id="guardian-name" value={form.guardianName} onChange={(e) => set("guardianName", e.target.value)} />
            </Field>
            <Field>
              <Label htmlFor="guardian-contact">Guardian contact</Label>
              <Input id="guardian-contact" value={form.guardianContact} onChange={(e) => set("guardianContact", e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Assessment" collapsible defaultOpen={initial.assessment}>
          <div className="space-y-3">
            {/*
              * Academic merit has no control here any more. KJSEA results
              * replaced the CBC level, and a dropdown that still set it would
              * let somebody override a finished result sheet with a letter.
              * The stored level is kept, still submitted untouched, and still
              * scores anyone whose sheet is not finished -- so it is shown,
              * read-only, with where the score is actually coming from.
              */}
            <p className="text-sm text-muted-foreground">
              Academic merit{" "}
              <span className="font-medium text-foreground">{academicSource}</span>
            </p>
            <div className={FORM_GRID}>
              <Field>
                <Label htmlFor="character-leadership">Character &amp; Leadership</Label>
                <Select value={form.characterLeadership} onValueChange={(v) => set("characterLeadership", v)}>
                  <SelectTrigger id="character-leadership"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="excellent">Excellent</SelectItem>
                    <SelectItem value="good">Good</SelectItem>
                    <SelectItem value="average">Average</SelectItem>
                    <SelectItem value="below_average">Below Average</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium leading-none">Hardship indicators</legend>
              <div className="grid grid-cols-1 gap-x-6 gap-y-2 pt-1 sm:grid-cols-2">
                {HARDSHIP_FLAGS.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={form[key]}
                      onChange={() => toggle(key)}
                      className="h-4 w-4 shrink-0 cursor-pointer accent-primary"
                    />
                    <span className="text-sm text-foreground">{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <Field>
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </div>
        </FormSection>
      </div>
    </main>
  );
}
