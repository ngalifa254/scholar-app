"use client";

import { useState, useRef } from "react";
import Image from "next/image";
import { photoVariantUrl } from "@/lib/photo-variants";
import Link from "next/link";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { updateApplicant } from "@/lib/actions";
import { KjseaResultsEditor } from "@/components/applicants/KjseaResults";
import { KJSEA_PARTIAL_NOTE, kjseaProgressLabel } from "@/lib/kjsea";
import type { Applicant, ApplicantStatus, KjseaGrades } from "@/types";

const STATUS_OPTIONS: Array<{ value: ApplicantStatus; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "reviewed", label: "Reviewed" },
  { value: "selected", label: "Selected" },
  { value: "rejected", label: "Rejected" },
];

interface Props {
  applicant: Applicant;
}

export default function EditApplicantClient({ applicant: original }: Props) {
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
    <main className="flex-1 p-6 lg:p-8 max-w-2xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/applicants/${original.id}`} className="flex items-center gap-1.5 text-muted-foreground">
              <ArrowLeft className="w-4 h-4" />
              Back
            </Link>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <h1 className="text-2xl font-bold">
            Edit {original.firstName} {original.lastName}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {/*
            * Status sits in the header, the first control on the page, because
            * it is the field most often the only reason to open this form. It
            * appears once: the Family card below no longer carries a copy.
            * Same state, same save -- `updateApplicant` writes it and checks
            * `applicants.edit` exactly as it did before.
            */}
          <div className="flex items-center gap-2">
            <Label htmlFor="status" className="whitespace-nowrap text-muted-foreground">
              Status
            </Label>
            <Select value={form.status} onValueChange={(v) => set("status", v)}>
              <SelectTrigger id="status" className="w-[150px]">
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
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-destructive bg-brick-soft px-4 py-2 rounded-md">{error}</p>
      )}

      {/* Personal */}
      <div>
        <Card>
          <CardHeader><CardTitle>Personal information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {/* Photo picker */}
            <div className="flex items-center gap-4">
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
                className="group relative w-16 h-16 rounded-md overflow-hidden bg-sky-soft flex items-center justify-center border-2 border-dashed border-primary/30 hover:border-primary/60 transition-colors shrink-0"
              >
                {photoPreview ? (
                  <Image
                    src={photoVariantUrl(photoPreview, 600) ?? photoPreview}
                    alt="Profile"
                    fill
                    unoptimized
                    loading="eager"
                    className="object-cover"
                    sizes="64px"
                  />
                ) : (
                  <Camera className="w-6 h-6 text-primary/50 group-hover:text-primary/80 transition-colors" />
                )}
                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Camera className="w-4 h-4 text-white" />
                </div>
              </button>
              <div>
                <p className="text-sm font-medium">Profile photo</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {photoPreview ? "Click photo to change" : "Click to upload a photo"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="first-name">First name</Label>
                <Input id="first-name" value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="last-name">Last name</Label>
                <Input id="last-name" value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="date-of-birth">Date of birth</Label>
                <Input id="date-of-birth" type="date" value={form.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="age">Age</Label>
                <Input id="age" type="number" min="10" max="20" value={form.age} onChange={(e) => set("age", e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="location">Location</Label>
              <Input id="location" value={form.location} onChange={(e) => set("location", e.target.value)} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* School */}
      <div>
        <Card>
          <CardHeader><CardTitle>School</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="school">School</Label>
              <Input id="school" value={form.institution} onChange={(e) => set("institution", e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="grade">Grade</Label>
                <Select value={form.yearOfStudy} onValueChange={(v) => set("yearOfStudy", v)}>
                  <SelectTrigger id="grade"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[7, 8, 9, 10, 11, 12].map((g) => (
                      <SelectItem key={g} value={String(g)}>Grade {g}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Family */}
      <div>
        <Card>
          <CardHeader><CardTitle>Family</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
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
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="guardian-name">Guardian name</Label>
                <Input id="guardian-name" value={form.guardianName} onChange={(e) => set("guardianName", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="guardian-contact">Guardian contact</Label>
                <Input id="guardian-contact" value={form.guardianContact} onChange={(e) => set("guardianContact", e.target.value)} />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Assessment */}
      <div>
        <Card>
          <CardHeader><CardTitle>Academic assessment</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-3">
              <div>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <h3 className="text-sm font-medium leading-none">KJSEA results</h3>
                  {kjseaProgressLabel(kjseaGrades) && (
                    <p className="text-xs text-muted-foreground">
                      {kjseaProgressLabel(kjseaGrades)} entered &mdash; {KJSEA_PARTIAL_NOTE}
                    </p>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  One level per learning area, EE1 (8 points) down to BE2 (1 point). All nine
                  score academic merit from the points; fewer leaves it on the CBC level, so a
                  part-entered sheet is never compared against a full one.
                </p>
              </div>
              <KjseaResultsEditor grades={kjseaGrades} onChange={setKjseaGrades} />
            </div>

            <Separator />

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="academic-merit-cbc">Academic merit (CBC)</Label>
                <Select value={form.academicMerit} onValueChange={(v) => set("academicMerit", v)}>
                  <SelectTrigger id="academic-merit-cbc"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ee">Exceeds Expectation (EE)</SelectItem>
                    <SelectItem value="me">Meets Expectation (ME)</SelectItem>
                    <SelectItem value="ae">Approaches Expectation (AE)</SelectItem>
                    <SelectItem value="be">Below Expectation (BE)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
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
              </div>
            </div>

            <div className="space-y-2">
              <Label>Hardship indicators</Label>
              <div className="space-y-2.5 pt-1">
                {([
                  { key: "hardshipChronicallyIll" as const, label: "Has a chronically ill family member" },
                  { key: "hardshipDistanceToSchool" as const, label: "Lives far from school" },
                  { key: "hardshipHeavyChores" as const, label: "Responsible for heavy domestic chores" },
                  { key: "hardshipNoCleanWater" as const, label: "Lack of clean water and connection to the power grid" },
                ] as const).map(({ key, label }) => (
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
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes"
                rows={4}
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5">
          <Save className="w-4 h-4" />
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </main>
  );
}
