export type ApplicantStatus = 'pending' | 'reviewed' | 'selected' | 'rejected';

export type ChildStatus =
  | 'double_orphan'
  | 'single_orphan'
  | 'child_of_disabled'
  | 'guardian_only'
  | 'both_parents';

export type AcademicMerit = 'ee' | 'me' | 'ae' | 'be';

/**
 * What an applicant's `academic_merit` field may hold.
 *
 * The CBC level is no longer asked for: KJSEA results replaced it, and the
 * dropdown that set it is gone from both forms. A record entered before that
 * keeps its level and is still scored on it, so the four values stay -- but a
 * record created since has none, and the empty string is what "none" looks
 * like in Firestore. It is a legacy reading, not a blank waiting to be filled.
 */
export type StoredAcademicMerit = AcademicMerit | '';

/**
 * A KJSEA achievement level, one per learning area. The points, the labels and
 * the learning areas themselves live in `src/lib/kjsea.ts`.
 */
export type KjseaLevel = 'EE1' | 'EE2' | 'ME1' | 'ME2' | 'AE1' | 'AE2' | 'BE1' | 'BE2';

/**
 * Grades by learning area id, as stored in an applicant's `kjsea_grades` map.
 * Keyed by a plain string rather than by the nine subject ids, so a record
 * graded under a learning area that has since been renamed still parses.
 */
export type KjseaGrades = Record<string, KjseaLevel>;

export type CharacterLeadership = 'excellent' | 'good' | 'average' | 'below_average';

export interface Applicant {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth: string;
  nationality: string;
  institution: string;
  program: string;
  yearOfStudy: number;
  location: string;
  age: number;
  childStatus: ChildStatus;
  academicMerit: StoredAcademicMerit;
  /**
   * KJSEA results, when they have been entered. Additive: an applicant
   * recorded before this field existed has none, and academic merit is still
   * scored from `academicMerit` for them.
   */
  kjseaGrades?: KjseaGrades;
  characterLeadership: CharacterLeadership;
  guardianName: string;
  guardianContact: string;
  hardshipChronicallyIll: boolean;
  hardshipDistanceToSchool: boolean;
  hardshipHeavyChores: boolean;
  hardshipNoCleanWater: boolean;
  notes: string;
  status: ApplicantStatus;
  totalScore: number;
  appliedDate: string;
  rank?: number;
  profilePhotoUrl?: string;
  guardianIdUrl?: string;
  grade8ReportUrl?: string;
  recommendationUrl?: string;
  otherDocs?: Array<{ name: string; url: string }>;
}

export type FormCategory = 'scholarship_docs' | 'tools' | 'resources' | 'archives' | 'other';
export type FormDocumentFolder = FormCategory | 'submissions' | 'report_cards';

export interface ManagedFormFile {
  id: string;
  folder: FormDocumentFolder;
  name: string;
  fileName: string;
  fileUrl: string;
  storagePath: string;
  createdAt: string;
}

export interface FormTemplate {
  id: string;
  name: string;
  description: string;
  fields: number;
  submissions: number;
  status: 'active' | 'draft' | 'archived';
  category: FormCategory;
  createdAt: string;
  lastModified: string;
}

export interface SortConfig {
  key: keyof Applicant | null;
  direction: 'asc' | 'desc';
}

export type ScholarStatus = 'active' | 'completed' | 'deferred' | 'archived' | 'withdrawn';

export interface ScholarActivityEntry {
  subject: string;
  note: string;
  createdAt: string;
}

export interface Scholar {
  id: string;
  firstName: string;
  lastName: string;
  profilePhotoUrl?: string;
  school: string;
  grade: number;
  location: string;
  guardianName: string;
  guardianContact: string;
  yearJoined: number;
  notes: string;
  status: ScholarStatus;
  createdAt: string;
  sourceApplicantId?: string;
  activityLog?: ScholarActivityEntry[];
  guardianIdUrl?: string;
  grade8ReportUrl?: string;
  recommendationUrl?: string;
  otherDocs?: Array<{ name: string; url: string }>;
  term1ReportUrl?: string;
  term2ReportUrl?: string;
  term3ReportUrl?: string;
  /**
   * Carried over from the applicant record this person was made from, and
   * never edited here: a KJSEA result sheet belongs to the learner, not to
   * the stage of the programme they are at. Optional, because a scholar
   * created by hand has no applicant behind them, and because records
   * promoted before this was carried have none either.
   */
  kjseaGrades?: KjseaGrades;
  /** The legacy CBC level, when the applicant record carried one. */
  academicMerit?: StoredAcademicMerit;
  /** The applicant's final weighted score at the moment they were promoted. */
  totalScore?: number;
}

export type BeneficiaryStatus = 'university' | 'career' | 'other';

export interface AppSettings {
  scholarshipYear: string;
  appOpenDate: string;
  appCloseDate: string;
  selectionDeadline: string;
  intakeQuota: number;
  orgName: string;
  orgTagline: string;
  orgEmail: string;
  orgPhone: string;
  scoringChildStatus: number;
  scoringAcademic: number;
  scoringCharacter: number;
  scoringHardship: number;
}

export interface PastBeneficiary {
  id: string;
  firstName: string;
  lastName: string;
  profilePhotoUrl?: string;
  highSchool: string;
  yearGraduated: number;
  currentStatus: BeneficiaryStatus;
  institution: string;
  fieldOfStudy: string;
  location: string;
  notes: string;
  createdAt: string;
  sourceScholarId?: string;
  gradeAtGraduation?: number;
  yearJoined?: number;
  guardianName?: string;
  guardianContact?: string;
  guardianIdUrl?: string;
  grade8ReportUrl?: string;
  recommendationUrl?: string;
  otherDocs?: Array<{ name: string; url: string }>;
  term1ReportUrl?: string;
  term2ReportUrl?: string;
  term3ReportUrl?: string;
  activityLog?: ScholarActivityEntry[];
  /**
   * Carried over from the applicant record this person was made from, and
   * never edited here: a KJSEA result sheet belongs to the learner, not to
   * the stage of the programme they are at. Optional, because a scholar
   * created by hand has no applicant behind them, and because records
   * promoted before this was carried have none either.
   */
  kjseaGrades?: KjseaGrades;
  /** The legacy CBC level, when the applicant record carried one. */
  academicMerit?: StoredAcademicMerit;
  /** The applicant's final weighted score at the moment they were promoted. */
  totalScore?: number;
}
