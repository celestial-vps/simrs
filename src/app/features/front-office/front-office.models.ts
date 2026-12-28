/** Model data Front Office & ADT (Fase 4A), mengikuti DTO backend. */

export interface RefBrief {
  id: number;
  name: string;
}

export interface Patient {
  id: number;
  medical_record_no: string;
  nik: string | null;
  bpjs_card_no: string | null;
  ihs_patient_id: string | null;
  full_name: string;
  gender: 'L' | 'P';
  birth_place: string | null;
  birth_date: string;
  age: string;
  age_years: number;
  blood_type: string | null;
  rhesus: string | null;
  religion: string | null;
  marital_status: string | null;
  education: string | null;
  occupation: string | null;
  nationality: string;
  mother_name: string | null;
  address: string | null;
  rt: string | null;
  rw: string | null;
  village_name: string | null;
  district_name: string | null;
  city_name: string | null;
  province_name: string | null;
  postal_code: string | null;
  phone: string | null;
  whatsapp_no: string | null;
  email: string | null;
  guardian_name: string | null;
  guardian_relation: string | null;
  guardian_phone: string | null;
  allergy_summary: string | null;
  barcode_value: string | null;
  rfid_tag: string | null;
  is_vip: boolean;
  is_deceased: boolean;
  deceased_at: string | null;
  status: 'AKTIF' | 'MERGED' | 'NONAKTIF';
  merged_into_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface DuplicateMatch {
  patient: Patient;
  similarity: number;
  reasons: string[];
}

export interface DuplicateCheck {
  matches: DuplicateMatch[];
  warnings: string[];
}

export interface DuplicateCandidate {
  id: number;
  patient_a: Patient;
  patient_b: Patient;
  similarity: number;
  match_reason: string | null;
  status: string;
  reviewed_at: string | null;
  created_at: string;
}

export interface MergeLog {
  id: number;
  source: Patient | null;
  target: Patient | null;
  reason: string | null;
  moved_count: Record<string, number>;
  merged_at: string;
  is_reverted: boolean;
  reverted_at: string | null;
}

export interface Payer {
  id: number;
  code: string;
  name: string;
  payer_type: string;
}

export interface Insurance {
  id: number;
  payer: Payer | null;
  card_no: string;
  policy_no: string | null;
  member_class: string | null;
  holder_name: string | null;
  relation: string | null;
  valid_from: string | null;
  valid_to: string | null;
  is_primary: boolean;
  is_active: boolean;
  is_valid: boolean;
}

export interface OCRParse {
  fields: Record<string, string>;
  confidence: number;
  missing: string[];
}

export interface Wristband {
  id: number;
  medical_record_no: string;
  full_name: string;
  gender: string;
  birth_date: string;
  age: string;
  barcode_value: string;
  rfid_tag: string | null;
  band_color: string;
  band_meaning: string;
  allergy_summary: string | null;
  print_count: number;
  printed_at: string;
}

export interface VisitSummary {
  id: number;
  registration_no: string;
  visit_type: string;
  registration_at: string;
  polyclinic: string | null;
  doctor: string | null;
  payer: string | null;
  status: string;
}

export interface Attachment {
  id: number;
  owner_table: string;
  owner_id: number;
  category: string;
  file_name: string;
  mime_type: string | null;
  file_size: number | null;
  download_url: string;
  created_at: string;
}

export interface PolyclinicLookup {
  id: number;
  code: string;
  name: string;
  category: string;
  queue_cluster: string;
  avg_service_minutes: number;
  is_executive: boolean;
}

export interface DoctorLookup {
  id: number;
  employee_id: number;
  name: string;
  employee_no: string;
  specialization: string | null;
  main_polyclinic_id: number | null;
}

export interface Schedule {
  id: number;
  doctor: RefBrief;
  polyclinic: RefBrief;
  day_of_week: number;
  day_name: string;
  session_no: number;
  start_time: string;
  end_time: string;
  quota_jkn: number;
  quota_general: number;
  quota_insurance: number;
  quota_total: number;
  quota_online_pct: number;
  room_name: string | null;
  valid_from: string;
  valid_to: string | null;
  is_active: boolean;
  blocked_reason: string | null;
  updated_at: string;
}

export interface ScheduleException {
  id: number;
  doctor: RefBrief;
  schedule_id: number | null;
  schedule_label: string | null;
  exception_date: string;
  exception_type: string;
  replacement: RefBrief | null;
  reason: string | null;
  active_bookings: number;
  created_at: string;
}

export interface QuotaInfo {
  category: 'JKN' | 'ASURANSI' | 'UMUM';
  quota: number;
  used: number;
  remaining: number;
  online_quota: number;
  online_used: number;
}

export interface SessionAvailability {
  schedule_id: number;
  date: string;
  doctor: RefBrief;
  acting_doctor: RefBrief;
  polyclinic: RefBrief;
  queue_cluster: string;
  session_no: number;
  start_time: string;
  end_time: string;
  room_name: string | null;
  avg_service_minutes: number;
  quotas: QuotaInfo[];
  total_used: number;
  available: boolean;
  unavailable_reason: string | null;
  estimated_next_time: string;
}

export interface Booking {
  id: number;
  booking_code: string;
  patient_id: number | null;
  patient_name: string | null;
  medical_record_no: string | null;
  guest_name: string | null;
  guest_nik: string | null;
  guest_phone: string | null;
  display_name: string;
  is_new_patient: boolean;
  polyclinic_id: number;
  polyclinic_name: string;
  doctor_id: number | null;
  doctor_name: string | null;
  schedule_id: number | null;
  session_time: string | null;
  booking_date: string;
  estimated_time: string | null;
  queue_no: string | null;
  channel: string;
  payer_type: string;
  payer_id: number | null;
  payer_name: string | null;
  bpjs_referral_no: string | null;
  bpjs_control_letter_no: string | null;
  status: string;
  cancel_reason: string | null;
  checkin_at: string | null;
  created_at: string;
}

export interface QueueTicket {
  id: number;
  cluster_id: number;
  cluster_code: string;
  cluster_name: string;
  queue_date: string;
  ticket_no: string;
  sequence_no: number;
  stage: string;
  polyclinic_id: number | null;
  polyclinic_name: string | null;
  doctor_id: number | null;
  doctor_name: string | null;
  counter_id: number | null;
  counter_name: string | null;
  patient_id: number | null;
  patient_name: string | null;
  medical_record_no: string | null;
  booking_id: number | null;
  registration_id: number | null;
  priority: number;
  status: string;
  call_count: number;
  issued_at: string;
  called_at: string | null;
  served_at: string | null;
  finished_at: string | null;
  waiting_minutes: number;
  announcement: string;
}

export interface QueueCounter {
  id: number;
  code: string;
  name: string;
}

export interface QueueCluster {
  id: number;
  code: string;
  name: string;
  prefix: string;
  display_color: string | null;
  counters: QueueCounter[];
}

export interface QueueBoard {
  cluster: QueueCluster;
  date: string;
  calling: QueueTicket[];
  waiting: QueueTicket[];
  counts: Record<string, number>;
  server_time: string;
}

export interface CheckInResult {
  booking: Booking;
  ticket: QueueTicket | null;
}

export interface Registration {
  id: number;
  registration_no: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  patient_gender: string;
  patient_birth_date: string;
  visit_type: string;
  registration_at: string;
  polyclinic_id: number | null;
  polyclinic_name: string | null;
  doctor_id: number | null;
  doctor_name: string | null;
  schedule_id: number | null;
  booking_id: number | null;
  booking_code: string | null;
  parent_registration_id: number | null;
  parent_registration_no: string | null;
  payer_id: number;
  payer_name: string;
  payer_type: string;
  member_class: string | null;
  is_new_patient: boolean;
  referral_type: string | null;
  referral_no: string | null;
  referral_from: string | null;
  visit_reason: string | null;
  status: string;
  sep_no: string | null;
  bill_status: string;
  closed_at: string | null;
}

export interface RegistrationResult {
  registration: Registration;
  ticket: QueueTicket | null;
}

export interface BedItem {
  bed_id: number;
  bed_code: string;
  status: string;
  room_id: number;
  room_name: string;
  admission_id: number | null;
  patient_id: number | null;
  medical_record_no: string | null;
  patient_name: string | null;
  patient_gender: string | null;
  occupied_since: string | null;
  reservation_id: number | null;
  reserved_for: string | null;
  reserved_until: string | null;
}

export interface WardMap {
  ward_id: number;
  ward_name: string;
  ward_class: string;
  gender_policy: string;
  is_critical_care: boolean;
  counts: Record<string, number>;
  total: number;
  occupancy_pct: number;
  beds: BedItem[];
}

export interface BedMap {
  wards: WardMap[];
  summary: Record<string, number>;
  total: number;
  generated_at: string;
}

export interface WardLookup {
  id: number;
  code: string;
  name: string;
  ward_class: string;
  gender_policy: string;
  is_critical_care: boolean;
}

export interface Reservation {
  id: number;
  patient_id: number;
  patient_name: string;
  medical_record_no: string;
  bed_id: number;
  bed_code: string;
  ward_name: string;
  registration_id: number | null;
  reserved_from: string;
  reserved_until: string;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface BedHistory {
  id: number;
  bed_id: number;
  bed_code: string;
  room_name: string;
  ward_name: string;
  ward_class: string;
  start_at: string;
  end_at: string | null;
  reason: string;
  notes: string | null;
}

export interface DischargePlan {
  id: number;
  planned_date: string | null;
  needs_home_care: boolean;
  needs_equipment: boolean;
  education_given: boolean;
  transport_plan: string | null;
  medication_plan: string | null;
  follow_up_plan: string | null;
  social_issues: string | null;
  checklist: Record<string, boolean>;
  status: string;
  updated_at: string;
}

export interface Admission {
  id: number;
  admission_no: string;
  registration_id: number;
  registration_no: string;
  payer_name: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  patient_gender: string;
  patient_birth_date: string;
  admitted_at: string;
  admission_source: string;
  dpjp_id: number | null;
  dpjp_name: string | null;
  ward_class_right: string | null;
  ward_class_actual: string | null;
  diagnosis_on_admit: string | null;
  planned_los_days: number | null;
  los_days: number;
  spri_no: string | null;
  bed_id: number | null;
  bed_code: string | null;
  room_name: string | null;
  ward_id: number | null;
  ward_name: string | null;
  ward_class: string | null;
  discharged_at: string | null;
  discharge_type: string | null;
  discharge_condition: string | null;
  death_at: string | null;
  status: string;
  history?: BedHistory[];
  discharge_plan?: DischargePlan;
}

export interface Complaint {
  id: number;
  ticket_no: string;
  patient_id: number | null;
  patient_name: string | null;
  medical_record_no: string | null;
  reporter_name: string | null;
  reporter_contact: string | null;
  channel: string;
  category: string;
  unit_id: number | null;
  unit_name: string | null;
  description: string;
  severity: string;
  status: string;
  assigned_to: number | null;
  assignee_name: string | null;
  due_at: string | null;
  is_overdue: boolean;
  resolution: string | null;
  resolved_at: string | null;
  first_response_at: string | null;
  created_at: string;
}

export interface ComplaintSummary {
  by_status: Record<string, number>;
  by_severity: Record<string, number>;
  overdue: number;
  avg_resolve_hours: number;
  sla_compliance_pct: number;
  avg_response_hours: number;
}

export interface IKMElement {
  code: string;
  label: string;
}

export interface Survey {
  id: number;
  patient_id: number | null;
  patient_name: string | null;
  registration_id: number | null;
  unit_id: number | null;
  unit_name: string | null;
  survey_date: string;
  answers: Record<string, number>;
  ikm_score: number | null;
  comment: string | null;
  channel: string;
  created_at: string;
}

export interface IKMSummary {
  date_from: string;
  date_to: string;
  respondents: number;
  elements: { code: string; label: string; nrr: number; converted: number }[];
  ikm: number;
  grade: string;
  grade_label: string;
}

export interface Reminder {
  id: number;
  patient_id: number;
  patient_name: string;
  medical_record_no: string;
  phone: string | null;
  registration_id: number | null;
  polyclinic_id: number | null;
  polyclinic_name: string | null;
  doctor_id: number | null;
  doctor_name: string | null;
  control_date: string;
  remind_at: string;
  channel: string;
  status: string;
  sent_at: string | null;
}

type Opt = { value: string; label: string };
const opts = (list: string[], label?: (v: string) => string): Opt[] =>
  list.map((v) => ({ value: v, label: label ? label(v) : v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') }));

export const GENDERS: Opt[] = [
  { value: 'L', label: 'Laki-laki' },
  { value: 'P', label: 'Perempuan' },
];
export const PATIENT_STATUSES = opts(['AKTIF', 'NONAKTIF', 'MERGED']);
export const BLOOD_TYPES = opts(['A', 'B', 'AB', 'O'], (v) => v);
export const RHESUS: Opt[] = [
  { value: '+', label: 'Positif (+)' },
  { value: '-', label: 'Negatif (-)' },
];
export const RELIGIONS = opts(['ISLAM', 'KRISTEN', 'KATOLIK', 'HINDU', 'BUDDHA', 'KONGHUCU', 'KEPERCAYAAN']);
export const MARITAL = opts(['BELUM KAWIN', 'KAWIN', 'CERAI HIDUP', 'CERAI MATI']);
export const EDUCATIONS = opts(['TIDAK SEKOLAH', 'SD', 'SMP', 'SMA', 'D1', 'D3', 'D4', 'S1', 'S2', 'S3']);
export const BAND_COLORS: Opt[] = [
  { value: 'BIRU', label: 'Biru - identitas laki-laki' },
  { value: 'PINK', label: 'Pink - identitas perempuan' },
  { value: 'PUTIH', label: 'Putih - jenis kelamin belum dapat ditentukan' },
  { value: 'MERAH', label: 'Merah - alergi' },
  { value: 'KUNING', label: 'Kuning - risiko jatuh' },
  { value: 'UNGU', label: 'Ungu - Do Not Resuscitate (DNR)' },
  { value: 'HIJAU', label: 'Hijau - alergi lateks' },
];
export const BAND_HEX: Record<string, string> = {
  BIRU: '#3b82f6', PINK: '#ec4899', PUTIH: '#e2e8f0', MERAH: '#dc2626', KUNING: '#f59e0b', UNGU: '#7c3aed', HIJAU: '#16a34a',
};
export const OCR_DOC_TYPES = opts(['KTP', 'KARTU_BPJS', 'KARTU_ASURANSI', 'KK', 'PASPOR', 'RUJUKAN'], (v) => v.replace(/_/g, ' '));
export const BOOKING_CHANNELS = opts(['ONSITE', 'APM', 'MOBILE_JKN', 'WHATSAPP', 'WEB', 'CALL_CENTER', 'MOBILE_APP'], (v) => v.replace(/_/g, ' '));
export const BOOKING_STATUSES = opts(['DIBOOKING', 'CHECK_IN', 'SELESAI', 'DIBATALKAN', 'TIDAK_HADIR']);
export const VISIT_TYPES: Opt[] = [
  { value: 'RAWAT_JALAN', label: 'Rawat jalan' },
  { value: 'IGD', label: 'IGD' },
  { value: 'PENUNJANG', label: 'Penunjang (lab/radiologi langsung)' },
  { value: 'PONEK', label: 'PONEK' },
  { value: 'HEMODIALISIS', label: 'Hemodialisis' },
  { value: 'KEMOTERAPI', label: 'Kemoterapi' },
  { value: 'MCU', label: 'Medical check-up' },
];
export const ALL_VISIT_TYPES: Opt[] = [...VISIT_TYPES, { value: 'RAWAT_INAP', label: 'Rawat inap' }];
export const REFERRAL_TYPES = opts(['DATANG_SENDIRI', 'FKTP', 'RS_LAIN', 'POLI_LAIN', 'IGD', 'KONTROL', 'PRB']);
export const REGISTRATION_STATUSES = opts([
  'TERDAFTAR', 'MENUNGGU_PERAWAT', 'DIPERIKSA_PERAWAT', 'MENUNGGU_DOKTER', 'DIPERIKSA_DOKTER', 'PENUNJANG', 'FARMASI', 'KASIR', 'SELESAI', 'BATAL', 'PULANG', 'DIRAWAT',
]);
export const QUEUE_STAGES: Opt[] = [
  { value: 'ADMISI', label: 'Pendaftaran' },
  { value: 'NURSE_STATION', label: 'Nurse station' },
  { value: 'DOKTER', label: 'Dokter' },
  { value: 'FARMASI', label: 'Farmasi' },
  { value: 'KASIR', label: 'Kasir' },
];
export const QUEUE_STATUSES = opts(['MENUNGGU', 'DIPANGGIL', 'DILAYANI', 'DILEWATI', 'SELESAI', 'BATAL']);
export const PRIORITIES: Opt[] = [
  { value: '0', label: 'Normal' },
  { value: '1', label: 'Prioritas (lansia/disabilitas/hamil)' },
  { value: '2', label: 'Prioritas medis' },
];
export const DAYS: Opt[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].map((d, i) => ({ value: String(i + 1), label: d }));
export const EXCEPTION_TYPES = opts(['LIBUR', 'CUTI', 'SEMINAR', 'OPERASI', 'PENGGANTI', 'TAMBAHAN']);
export const ADMISSION_SOURCES = opts(['IGD', 'POLI', 'RUJUKAN', 'VK', 'OK', 'TRANSFER'], (v) => v);
export const TRANSFER_REASONS = opts(['MUTASI', 'NAIK_KELAS', 'TURUN_KELAS', 'ISOLASI', 'KE_ICU', 'DARI_ICU']);
export const DISCHARGE_TYPES = opts(['SEMBUH', 'MEMBAIK', 'RUJUK', 'PULANG_PAKSA', 'MENINGGAL', 'KABUR', 'PINDAH_RS', 'LAINNYA']);
export const ADMISSION_STATUSES: Opt[] = [
  { value: 'AKTIF', label: 'Sedang dirawat' },
  { value: 'DIRAWAT', label: 'Dirawat' },
  { value: 'PERSIAPAN_PULANG', label: 'Persiapan pulang' },
  { value: 'PULANG', label: 'Pulang' },
  { value: 'BATAL', label: 'Batal' },
];
export const BED_STATUSES = opts(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING', 'MAINTENANCE', 'BLOCKED']);
export const BED_STATUS_LABEL: Record<string, string> = {
  AVAILABLE: 'Kosong', OCCUPIED: 'Terisi', RESERVED: 'Dipesan', CLEANING: 'Dibersihkan', MAINTENANCE: 'Perbaikan', BLOCKED: 'Diblokir',
};
export const BED_STATUS_CLASS: Record<string, string> = {
  AVAILABLE: 'border-green-300 bg-green-50 text-green-800',
  OCCUPIED: 'border-sky-300 bg-sky-50 text-sky-900',
  RESERVED: 'border-amber-300 bg-amber-50 text-amber-900',
  CLEANING: 'border-violet-300 bg-violet-50 text-violet-900',
  MAINTENANCE: 'border-slate-300 bg-slate-100 text-slate-700',
  BLOCKED: 'border-red-300 bg-red-50 text-red-800',
};
export const DISCHARGE_CHECKLIST: Opt[] = [
  { value: 'resume_medis', label: 'Resume medis selesai' },
  { value: 'obat_pulang', label: 'Obat pulang disiapkan' },
  { value: 'edukasi', label: 'Edukasi pasien & keluarga' },
  { value: 'surat_kontrol', label: 'Surat kontrol dibuat' },
  { value: 'administrasi', label: 'Administrasi/billing diselesaikan' },
  { value: 'lepas_infus', label: 'Akses infus/alat dilepas' },
];
export const COMPLAINT_CHANNELS = opts(['LANGSUNG', 'TELEPON', 'WHATSAPP', 'EMAIL', 'WEB', 'KOTAK_SARAN', 'SOSMED']);
export const COMPLAINT_CATEGORIES = opts(['PELAYANAN_MEDIS', 'KEPERAWATAN', 'ADMINISTRASI', 'BIAYA', 'FASILITAS', 'KEBERSIHAN', 'PERILAKU_PETUGAS', 'WAKTU_TUNGGU', 'LAINNYA']);
export const SEVERITIES = opts(['RENDAH', 'SEDANG', 'TINGGI', 'KRITIS']);
export const COMPLAINT_STATUSES = opts(['BARU', 'DIPROSES', 'DIESKALASI', 'SELESAI', 'DITUTUP']);
export const REMINDER_CHANNELS = opts(['WHATSAPP', 'EMAIL', 'SMS'], (v) => v);
export const REMINDER_STATUSES = opts(['TERJADWAL', 'TERKIRIM', 'GAGAL', 'DIBATALKAN', 'HADIR']);
export const IKM_SCALE: Opt[] = [
  { value: '1', label: '1 - Tidak baik' },
  { value: '2', label: '2 - Kurang baik' },
  { value: '3', label: '3 - Baik' },
  { value: '4', label: '4 - Sangat baik' },
];

/** Waktu lokal sekarang dalam format input datetime-local (YYYY-MM-DDTHH:MM). */
export function nowLocalInput(offsetMinutes = 0): string {
  const d = new Date(Date.now() + offsetMinutes * 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Mengosongkan string kosong menjadi null untuk body request. */
export function blank(s: string | null | undefined): string | null {
  return s && String(s).trim() ? String(s).trim() : null;
}

/** Format tanggal-jam Indonesia singkat. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
