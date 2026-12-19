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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { createPastBeneficiary, updatePastBeneficiary } from "@/lib/actions";
import type { PastBeneficiary } from "@/types";

interface Props { beneficiary?: PastBeneficiary }

export default function BeneficiaryFormClient({ beneficiary }: Props) {
  const isEdit = !!beneficiary;
  const b = beneficiary;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(b?.profilePhotoUrl ?? null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    firstName: b?.firstName ?? "",
    lastName: b?.lastName ?? "",
    highSchool: b?.highSchool ?? "",
    yearGraduated: String(b?.yearGraduated ?? ""),
    currentStatus: b?.currentStatus ?? "university",
    institution: b?.institution ?? "",
    fieldOfStudy: b?.fieldOfStudy ?? "",
    location: b?.location ?? "",
    notes: b?.notes ?? "",
  });

  function set(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    setProfilePhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    if (profilePhoto) fd.append("profilePhoto", profilePhoto);
    if (isEdit) {
      fd.append("existingPhotoUrl", b!.profilePhotoUrl ?? "");
      const result = await updatePastBeneficiary(b!.id, null, fd);
      setSaving(false);
      if (result?.error) setError(result.error);
    } else {
      const result = await createPastBeneficiary(null, fd);
      setSaving(false);
      if (result?.error) setError(result.error);
    }
  }

  const institutionLabel = form.currentStatus === "career" ? "Employer / Organisation" : "University / College";
  const fieldLabel = form.currentStatus === "career" ? "Job Title / Field" : "Programme / Course";

  return (
    <main className="flex-1 p-6 lg:p-8 max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link href={isEdit ? `/past-beneficiaries/${b!.id}` : "/past-beneficiaries"} className="flex items-center gap-1.5 text-muted-foreground">
              <ArrowLeft className="w-4 h-4" /> Back
            </Link>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <h1 className="text-2xl font-bold">
            {isEdit ? `Edit ${b!.firstName} ${b!.lastName}` : "Add Past Beneficiary"}
          </h1>
        </div>
        <Button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5">
          <Save className="w-4 h-4" />
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>

      {error && (
        <p className="text-sm text-destructive bg-brick-soft px-4 py-2 rounded-md">{error}</p>
      )}

      {/* Personal */}
      <div>
        <Card>
          <CardHeader><CardTitle>Personal information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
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
                  {photoPreview ? "Click to change" : "Click to upload (optional)"}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="first-name">First name *</Label>
                <Input id="first-name" value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Kamau" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="last-name">Last name *</Label>
                <Input id="last-name" value={form.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Mwangi" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="location">Location</Label>
              <Input id="location" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Nairobi" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* High school */}
      <div>
        <Card>
          <CardHeader><CardTitle>High school</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="high-school-name">High school name *</Label>
              <Input id="high-school-name" value={form.highSchool} onChange={(e) => set("highSchool", e.target.value)} placeholder="Nyeri High School" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="year-graduated">Year graduated</Label>
              <Input id="year-graduated" type="number" min="2000" max="2030" value={form.yearGraduated} onChange={(e) => set("yearGraduated", e.target.value)} placeholder="2023" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Current Status */}
      <div>
        <Card>
          <CardHeader><CardTitle>Current Status</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="status">Status *</Label>
              <Select value={form.currentStatus} onValueChange={(v) => set("currentStatus", v)}>
                <SelectTrigger id="status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="university">In university</SelectItem>
                  <SelectItem value="career">In career</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="institution">{institutionLabel}</Label>
              <Input id="institution" value={form.institution} onChange={(e) => set("institution", e.target.value)} placeholder={form.currentStatus === "career" ? "ABC Company Ltd" : "University of Nairobi"} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="field-of-study">{fieldLabel}</Label>
              <Input id="field-of-study" value={form.fieldOfStudy} onChange={(e) => set("fieldOfStudy", e.target.value)} placeholder={form.currentStatus === "career" ? "Software Engineer" : "BSc Computer Science"} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Any additional notes…" />
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
