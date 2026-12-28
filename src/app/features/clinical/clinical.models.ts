import { FormSchema } from '../../shared';

type Num = string | number | null;

export interface Opt {
  value: string;
  label: string;
}

const opts = (values: string[], fmt: (v: string) => string = (v) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ')): Opt[] =>
  values.map((v) => ({ value: v, label: fmt(v) }));

// ------------------------------------------------------------ RME

export interface WorklistItem {
  registration_id: number;
  registration_no: string;
  registration_at: string;
  visit_type: string;
  status: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  polyclinic_id: number | null;
  polyclinic_name: string | null;
  doctor_id: number | null;
  doctor_name: string | null;
  payer_name: string;
  ticket_no: string | null;
  ticket_status: string | null;
  priority: number | null;
  triage_color: string | null;
  admission_id: number | null;
  bed_code: string | null;
  ward_name: string | null;
  allergy_count: number;
  draft_count: number;
  last_vital_at: string | null;
}

export interface TemplateRow {
  id: number;
  code: string;
  name: string;
  assessor_type: string;
  version: number;
  form_schema: FormSchema;
}

export interface AllergyRow {
  id: number;
  allergen_type: string;
  drug_id: number | null;
  allergen_name: string;
  reaction: string | null;
  severity: string | null;
}

export interface VitalRow {
  id: number;
  measured_at: string;
  systolic: number | null;
  diastolic: number | null;
  heart_rate: number | null;
  respiratory_rate: number | null;
  temperature_c: Num;
  spo2: number | null;
  gcs_eye: number | null;
  gcs_verbal: number | null;
  gcs_motor: number | null;
  gcs_total: number | null;
  pain_score: number | null;
  weight_kg: Num;
  height_cm: Num;
  blood_glucose: Num;
  bmi: Num;
  measured_by_name: string | null;
  warnings: string[] | null;
}

export interface EmrContext {
  registration: WorklistItem;
  age: string;
  blood_type: string | null;
  allergy_summary: string | null;
  allergies: AllergyRow[];
  latest_vital: VitalRow | null;
  nurse_template: TemplateRow | null;
  doctor_template: TemplateRow | null;
  specialty: string;
  previous_visits: { registration_id: number; registration_no: string; registration_at: string; visit_type: string; polyclinic: string | null; doctor: string | null; diagnosis: string | null }[];
  staff: { employee_id: number; doctor_id: number | null; name: string; profession: string; is_trainee: boolean };
  supervisor_id: number | null;
  admission_id: number | null;
}

export interface AssessmentRow {
  id: number;
  template_code: string;
  template_name: string;
  assessor_type: string;
  assessor_name: string | null;
  assessed_at: string;
  data: Record<string, unknown>;
  status: string;
  signed_at: string | null;
}

export interface CpptRow {
  id: number;
  entry_at: string;
  entry_type: string;
  author_id: number;
  author_name: string;
  profession: string;
  subjective: string | null;
  objective: string | null;
  assessment: string | null;
  plan: string | null;
  instruction: string | null;
  status: string;
  verified_by_name: string | null;
  verified_at: string | null;
  signed_at: string | null;
  signature_hash: string | null;
}

export interface DiagnosisRow {
  id: number;
  code: string;
  name: string;
  diagnosis_type: string;
  case_type: string;
  notes: string | null;
  diagnosed_by: string | null;
  diagnosed_at: string;
}

export interface ProcedureRow {
  id: number;
  code: string | null;
  name: string | null;
  performed_at: string;
  performed_by: string | null;
  quantity: Num;
  is_cito: boolean;
  findings: string | null;
  notes: string | null;
  status: string;
}

export interface CodeRow {
  id: number;
  code: string;
  name_en: string;
  name_id: string | null;
}

export interface DrugRow {
  id: number;
  code: string;
  name: string;
  generic_name: string | null;
  dosage_form: string | null;
  strength_value: Num;
  strength_unit: string | null;
  base_unit: string;
  formulary_type: string;
  drug_class: string;
  is_high_alert: boolean;
  is_lasa: boolean;
  selling_price: Num;
}

export interface CdssAlert {
  type: string;
  severity: string;
  message: string;
  blocking: boolean;
}

export interface RxItemRow {
  id: number;
  drug_name: string;
  base_unit: string;
  qty: Num;
  dose_value: Num;
  dose_unit: string | null;
  frequency: string | null;
  route: string | null;
  duration_days: number | null;
  instruction: string | null;
  is_prn: boolean;
  is_high_alert: boolean;
}

export interface RxRow {
  id: number;
  rx_no: string;
  rx_type: string;
  is_cito: boolean;
  doctor_name: string;
  status: string;
  prescribed_at: string;
  notes: string | null;
  cdss_alerts: CdssAlert[] | null;
  cdss_override_reason: string | null;
  items: RxItemRow[];
}

export interface SupervisionRow {
  id: number;
  registration_id: number;
  registration_no: string;
  patient_name: string;
  medical_record_no: string;
  trainee_name: string;
  supervisor_name: string;
  scope: string;
  status: string;
  supervisor_notes: string | null;
  cppt_entry_id: number | null;
  prescription_id: number | null;
  created_at: string;
  verified_at: string | null;
  cppt?: CpptRow;
  prescription?: RxRow;
}

export interface ConsultRow {
  id: number;
  registration_id: number;
  patient_name: string;
  medical_record_no: string;
  from_doctor_name: string;
  to_polyclinic: string | null;
  to_doctor_name: string | null;
  urgency: string;
  reason: string;
  answer: string | null;
  status: string;
  requested_at: string;
}

export interface LetterRow {
  id: number;
  letter_type: string;
  letter_no: string;
  bpjs_letter_no: string | null;
  letter_date: string;
  planned_date: string | null;
  polyclinic: string | null;
  doctor: string | null;
  diagnosis_text: string | null;
  notes: string | null;
  status: string;
}

export interface ResumeRow {
  id: number;
  dpjp_name: string | null;
  anamnesis_summary: string | null;
  physical_findings: string | null;
  supporting_results: string | null;
  therapy_given: string | null;
  hospital_course: string | null;
  discharge_condition: string | null;
  discharge_medications: string | null;
  follow_up_plan: string | null;
  patient_education: string | null;
  status: string;
  signed_at: string | null;
  signature_hash: string | null;
  diagnoses: DiagnosisRow[];
  procedures: ProcedureRow[];
}

export interface OdontogramRow {
  id: number;
  tooth_number: number;
  surface: string | null;
  condition_code: string;
  treatment_planned: string | null;
  treatment_done: string | null;
  notes: string | null;
}

export interface RefractionRow {
  od_sphere: Num;
  od_cylinder: Num;
  od_axis: number | null;
  od_add: Num;
  od_visus: string | null;
  od_iop: Num;
  os_sphere: Num;
  os_cylinder: Num;
  os_axis: number | null;
  os_add: Num;
  os_visus: string | null;
  os_iop: Num;
  pupillary_distance: Num;
  colour_vision: string | null;
  slit_lamp_findings: string | null;
  fundus_findings: string | null;
}

export interface GrowthRow {
  id: number;
  measured_at: string;
  age_months: Num;
  weight_kg: Num;
  length_height_cm: Num;
  head_circumference_cm: Num;
  bmi: Num;
  z_weight_for_age: Num;
  z_height_for_age: Num;
  z_weight_for_height: Num;
  reference_standard: string;
  nutrition_status: string | null;
}

export interface PartographRow {
  id: number;
  observed_at: string;
  fetal_heart_rate: number | null;
  amniotic_fluid: string | null;
  cervical_dilatation_cm: Num;
  head_descent: number | null;
  contractions_per_10min: number | null;
  contraction_duration_sec: number | null;
  maternal_pulse: number | null;
  maternal_bp_sys: number | null;
  maternal_bp_dia: number | null;
  maternal_temp_c: Num;
}

// ------------------------------------------------------------ Lab & Radiologi (ringkas untuk order dari RME)

export interface LabParameter {
  id: number;
  code: string;
  name: string;
  unit: string | null;
  result_type: string;
  decimals: number;
  options: string[];
}

export interface LabTest {
  id: number;
  code: string;
  name: string;
  discipline: string;
  category: string | null;
  specimen_type: string | null;
  container_type: string | null;
  tat_minutes: number | null;
  parameters: LabParameter[];
}

export interface RadExam {
  id: number;
  code: string;
  name: string;
  modality: string;
  body_part: string | null;
  contrast_required: boolean;
  est_minutes: number;
  is_ionizing: boolean;
}

// ------------------------------------------------------------ Opsi

export const DIAGNOSIS_TYPES = opts(['PRIMER', 'SEKUNDER', 'KOMPLIKASI', 'MASUK', 'KERJA', 'AKHIR']);
export const CASE_TYPES = opts(['BARU', 'LAMA']);
export const CPPT_TYPES = opts(['CPPT', 'VISITE', 'SERAH_TERIMA', 'KONSUL'], (v) => (v === 'CPPT' ? 'CPPT' : v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ')));
export const ALLERGEN_TYPES = opts(['OBAT', 'MAKANAN', 'LATEKS', 'LINGKUNGAN', 'LAINNYA']);
export const ALLERGY_SEVERITIES = opts(['RINGAN', 'SEDANG', 'BERAT', 'ANAFILAKSIS']);
export const PRIORITY_OPTS = opts(['ROUTINE', 'URGENT', 'CITO'], (v) => ({ ROUTINE: 'Rutin', URGENT: 'Urgent', CITO: 'Cito' })[v] ?? v);
export const PREGNANCY_OPTS: Opt[] = [
  { value: 'TIDAK', label: 'Tidak hamil' },
  { value: 'HAMIL', label: 'Hamil' },
  { value: 'TIDAK_TAHU', label: 'Tidak tahu / kemungkinan hamil' },
];
export const RX_FREQUENCIES = ['1x1', '2x1', '3x1', '4x1', '1x1 malam', 'Tiap 4 jam', 'Tiap 6 jam', 'Tiap 8 jam', 'Tiap 12 jam', 'Bila perlu (PRN)'].map((v) => ({ value: v, label: v }));
export const RX_ROUTES = opts(['ORAL', 'IV', 'IM', 'SC', 'TOPIKAL', 'INHALASI', 'REKTAL', 'SUBLINGUAL', 'TETES_MATA', 'TETES_TELINGA']);
export const LETTER_TYPES: Opt[] = [
  { value: 'KONTROL', label: 'Surat kontrol' },
  { value: 'SPRI', label: 'Surat perintah rawat inap (SPRI)' },
  { value: 'PRB', label: 'Program rujuk balik (PRB)' },
  { value: 'RUJUKAN_BALIK', label: 'Rujukan balik ke FKTP' },
];
export const TOOTH_CONDITIONS: Opt[] = [
  { value: 'SOUND', label: 'Sehat' },
  { value: 'CARIES', label: 'Karies' },
  { value: 'FILLING', label: 'Tambalan' },
  { value: 'MISSING', label: 'Hilang' },
  { value: 'CROWN', label: 'Mahkota' },
  { value: 'RCT', label: 'Perawatan saluran akar' },
  { value: 'FRACTURE', label: 'Fraktur' },
  { value: 'RADIX', label: 'Sisa akar' },
  { value: 'IMPACTED', label: 'Impaksi' },
  { value: 'BRIDGE', label: 'Jembatan' },
  { value: 'DENTURE', label: 'Gigi tiruan' },
  { value: 'IMPLANT', label: 'Implan' },
  { value: 'SEALANT', label: 'Sealant' },
  { value: 'MOBILITY', label: 'Goyang' },
];
export const TOOTH_SURFACES: Opt[] = [
  { value: 'WHOLE', label: 'Seluruh gigi' },
  { value: 'M', label: 'Mesial' },
  { value: 'D', label: 'Distal' },
  { value: 'O', label: 'Oklusal' },
  { value: 'B', label: 'Bukal' },
  { value: 'L', label: 'Lingual' },
  { value: 'P', label: 'Palatal' },
  { value: 'I', label: 'Insisal' },
];
export const TOOTH_COLOR: Record<string, string> = {
  SOUND: 'tooth-sound', CARIES: 'tooth-caries', FILLING: 'tooth-filling', MISSING: 'tooth-missing', CROWN: 'tooth-crown', RCT: 'tooth-rct',
  FRACTURE: 'tooth-caries', RADIX: 'tooth-missing', IMPACTED: 'tooth-crown', BRIDGE: 'tooth-crown', DENTURE: 'tooth-filling', IMPLANT: 'tooth-filling',
  SEALANT: 'tooth-filling', MOBILITY: 'tooth-caries',
};
/** Baris odontogram FDI (atas kanan → kiri, bawah kanan → kiri) sesuai tampilan klinis. */
export const FDI_ROWS: number[][] = [
  [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
  [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
  [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
];

// ------------------------------------------------------------ Util

export function num(v: Num | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso.length === 10 ? `${iso}T00:00:00` : iso));
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function ageOf(birth: string | null | undefined): string {
  if (!birth) return '-';
  const b = new Date(`${birth.slice(0, 10)}T00:00:00`);
  const now = new Date();
  let y = now.getFullYear() - b.getFullYear();
  let m = now.getMonth() - b.getMonth();
  if (now.getDate() < b.getDate()) m--;
  if (m < 0) {
    y--;
    m += 12;
  }
  return y > 0 ? `${y} th ${m} bl` : `${m} bl`;
}

/** Tanggal lokal YYYY-MM-DD. */
export function todayLocal(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Waktu lokal YYYY-MM-DDTHH:MM untuk input datetime-local. */
export function nowInput(offsetMinutes = 0): string {
  const d = new Date(Date.now() + offsetMinutes * 60000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** String kosong -> null untuk body request. */
export function nz(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

/** Angka opsional dari input -> number | null. */
export function nn(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
