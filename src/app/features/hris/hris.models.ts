export interface RefItem {
  id: number;
  code: string;
  name: string;
}

export interface DoctorProfile {
  id: number;
  bpjs_doctor_code: string | null;
  is_dpjp: boolean;
  is_consultant: boolean;
  is_surgeon: boolean;
  is_anesthesiologist: boolean;
  is_radiologist: boolean;
  is_pathologist: boolean;
  main_polyclinic: RefItem | null;
}

export interface PracticeStatus {
  requires_license: boolean;
  can_practice: boolean;
  reasons: string[];
  nearest_expiry: string | null;
  days_remaining: number | null;
}

export interface Employee {
  id: number;
  employee_no: string;
  full_name: string;
  display_name: string;
  front_title: string | null;
  back_title: string | null;
  nik: string | null;
  gender: 'L' | 'P';
  birth_place: string | null;
  birth_date: string | null;
  employee_type: string;
  profession: string;
  specialization: string | null;
  position_title: string | null;
  unit: RefItem | null;
  department: RefItem | null;
  join_date: string | null;
  end_date: string | null;
  marital_status: string | null;
  ptkp_status: string;
  npwp: string | null;
  bpjs_kes_no: string | null;
  bpjs_tk_no: string | null;
  bank_name: string | null;
  bank_account_no: string | null;
  bank_account_name: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  ihs_practitioner_id: string | null;
  rfid_tag: string | null;
  status: string;
  doctor: DoctorProfile | null;
  practice?: PracticeStatus;
}

export interface Credential {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_no?: string;
  profession?: string;
  credential_type: string;
  credential_no: string;
  issuer: string | null;
  issued_date: string | null;
  expiry_date: string | null;
  file_path: string | null;
  reminder_days: number;
  stored_status: string;
  computed_status: 'AKTIF' | 'HAMPIR_HABIS' | 'KEDALUWARSA' | 'DICABUT' | 'DALAM_PERPANJANGAN';
  days_remaining: number | null;
  blocks_practice: boolean;
  notes: string | null;
}

export interface ShiftPattern {
  id: number;
  code: string;
  name: string;
  shift_type: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  work_hours: string;
  is_active: boolean;
}

export interface EmployeeBrief {
  id: number;
  employee_no: string;
  full_name: string;
  profession: string;
}

export interface Shift {
  id: number;
  employee: EmployeeBrief | null;
  shift_date: string;
  pattern: ShiftPattern | null;
  unit: RefItem | null;
  status: string;
  notes: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

export interface Attendance {
  id: number;
  employee: EmployeeBrief | null;
  employee_shift_id: number | null;
  shift_name: string | null;
  attendance_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_method: string | null;
  check_out_method: string | null;
  late_minutes: number;
  early_leave_minutes: number;
  status: string;
  device_id: string | null;
  notes: string | null;
}

export interface ShiftSwap {
  id: number;
  requester_shift: Shift | null;
  target_shift: Shift | null;
  reason: string | null;
  status: string;
  approved_at: string | null;
  created_at: string;
}

export interface BulkShiftResult {
  created: number;
  skipped: { employee_id: number; shift_date: string; reason: string }[];
}

export interface SalaryConfig {
  id: number;
  employee: { id: number; employee_no: string; full_name: string; display_name: string; employee_type: string; profession: string } | null;
  scheme_type: 'TETAP' | 'MITRA';
  base_salary: string;
  functional_allowance: string;
  duty_pay_per_shift: string;
  oncall_pay_per_shift: string;
  medical_fee_enabled: boolean;
  fee_for_service_pct: string;
  minimum_guarantee: string;
  minimum_guarantee_enabled: boolean;
  tax_method: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  is_current: boolean;
  monthly_fixed: string;
}

export interface SalarySimulation {
  employee: SalaryConfig['employee'];
  scheme_type: string;
  tax_method: string;
  duty_shifts: number;
  oncall_shifts: number;
  lines: { code: string; label: string; basis: string; amount: string }[];
  gross_total: string;
  note: string;
}

export interface FeeRule {
  id: number;
  employee: SalaryConfig['employee'];
  polyclinic: RefItem | null;
  role_type: string;
  service_group: string;
  payer_type: string;
  share_pct: string;
  fixed_amount: string | null;
  release_trigger: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
}

export interface RemunIndex {
  id: number;
  category: string;
  code: string;
  name: string;
  points: string;
  is_active: boolean;
  used_count: number;
}

export interface EmployeeRemunIndex {
  id: number;
  index_id: number;
  category: string;
  code: string;
  name: string;
  points: string;
  effective_from: string;
  effective_to: string | null;
}

export interface RemunPointsRow {
  employee_id: number;
  employee_no: string;
  full_name: string;
  profession: string;
  unit_name: string | null;
  total_points: string;
  index_count: number;
  breakdown: string;
}

export interface KPIScore {
  employee_id: number;
  period_year: number;
  period_month: number;
  score: string;
  notes: string | null;
}

export interface RemunSimulation {
  pool_amount: string;
  total_points: string;
  point_value: string;
  employee_count: number;
  distributed_sum: string;
  allocations: {
    employee_id: number;
    employee_no: string;
    full_name: string;
    profession: string;
    base_points: string;
    kpi_score: string | null;
    kpi_factor: string;
    weighted_points: string;
    amount: string;
  }[];
}

/** Label enum yang dipakai bersama halaman HRIS. */
export const EMPLOYEE_TYPES = [
  { value: 'TETAP', label: 'Pegawai Tetap' },
  { value: 'KONTRAK', label: 'Kontrak' },
  { value: 'MITRA', label: 'Dokter Mitra/Tamu' },
  { value: 'PPDS', label: 'PPDS' },
  { value: 'KOAS', label: 'Koas' },
  { value: 'MAGANG', label: 'Magang' },
  { value: 'HONORER', label: 'Honorer' },
];

export const PROFESSIONS = [
  { value: 'DOKTER_UMUM', label: 'Dokter Umum' },
  { value: 'DOKTER_SPESIALIS', label: 'Dokter Spesialis' },
  { value: 'DOKTER_SUBSPESIALIS', label: 'Dokter Subspesialis' },
  { value: 'DOKTER_GIGI', label: 'Dokter Gigi' },
  { value: 'DOKTER_GIGI_SPESIALIS', label: 'Dokter Gigi Spesialis' },
  { value: 'PERAWAT', label: 'Perawat' },
  { value: 'BIDAN', label: 'Bidan' },
  { value: 'APOTEKER', label: 'Apoteker' },
  { value: 'TTK', label: 'Tenaga Teknis Kefarmasian' },
  { value: 'AHLI_GIZI', label: 'Ahli Gizi' },
  { value: 'ANALIS_LAB', label: 'Analis/ATLM' },
  { value: 'RADIOGRAFER', label: 'Radiografer' },
  { value: 'FISIOTERAPIS', label: 'Fisioterapis' },
  { value: 'PSIKOLOG', label: 'Psikolog Klinis' },
  { value: 'SANITARIAN', label: 'Sanitarian' },
  { value: 'REKAM_MEDIS', label: 'Perekam Medis' },
  { value: 'TEKNISI', label: 'Teknisi/Elektromedis' },
  { value: 'ADMINISTRASI', label: 'Administrasi' },
  { value: 'KEUANGAN', label: 'Keuangan' },
  { value: 'LOGISTIK', label: 'Logistik' },
  { value: 'SECURITY', label: 'Keamanan' },
  { value: 'DRIVER', label: 'Pengemudi' },
  { value: 'MANAJEMEN', label: 'Manajemen' },
  { value: 'LAINNYA', label: 'Lainnya' },
];

export const DOCTOR_PROFESSIONS = new Set(['DOKTER_UMUM', 'DOKTER_SPESIALIS', 'DOKTER_SUBSPESIALIS', 'DOKTER_GIGI', 'DOKTER_GIGI_SPESIALIS']);

export const EMPLOYEE_STATUSES = ['AKTIF', 'CUTI', 'NONAKTIF', 'RESIGN', 'PENSIUN'].map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }));

export const PTKP = ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'].map((s) => ({ value: s, label: s }));

export const CREDENTIAL_TYPES = [
  { value: 'STR', label: 'STR - Surat Tanda Registrasi' },
  { value: 'SIP', label: 'SIP - Surat Izin Praktik' },
  { value: 'SIK', label: 'SIK - Surat Izin Kerja' },
  { value: 'SIPA', label: 'SIPA - Izin Praktik Apoteker' },
  { value: 'SIPP', label: 'SIPP - Izin Praktik Perawat' },
  { value: 'SIKTTK', label: 'SIKTTK - Izin Kerja TTK' },
  { value: 'ACLS', label: 'Sertifikat ACLS' },
  { value: 'BTCLS', label: 'Sertifikat BTCLS' },
  { value: 'BLS', label: 'Sertifikat BLS' },
  { value: 'PPGD', label: 'Sertifikat PPGD' },
  { value: 'KEMOTERAPI', label: 'Sertifikat Kemoterapi' },
  { value: 'LAINNYA', label: 'Lainnya' },
];

export const SHIFT_TYPES = [
  { value: 'PAGI', label: 'Pagi' },
  { value: 'SIANG', label: 'Siang' },
  { value: 'MALAM', label: 'Malam' },
  { value: 'LONG_SHIFT', label: 'Long Shift' },
  { value: 'ON_CALL', label: 'On-Call' },
  { value: 'NON_SHIFT', label: 'Non-Shift (kantor)' },
  { value: 'OFF', label: 'Libur' },
];

export const FEE_ROLES = ['DPJP', 'KONSULEN', 'OPERATOR', 'ASISTEN', 'ANESTESI', 'PENATA_ANESTESI', 'VISITE', 'RADIOLOG', 'PATOLOG'].map((v) => ({
  value: v,
  label: v.replace('_', ' '),
}));

export const PAYER_TYPES = [
  { value: '*', label: 'Semua penjamin' },
  { value: 'UMUM', label: 'Umum' },
  { value: 'BPJS', label: 'BPJS Kesehatan' },
  { value: 'ASURANSI', label: 'Asuransi' },
  { value: 'KORPORAT', label: 'Korporat' },
  { value: 'TPA', label: 'TPA' },
  { value: 'CSR', label: 'CSR' },
  { value: 'PEMERINTAH', label: 'Pemerintah' },
  { value: 'PEGAWAI', label: 'Pegawai' },
];

export const REMUN_CATEGORIES = ['JABATAN', 'RISIKO', 'KEGAWATAN', 'PENDIDIKAN', 'MASA_KERJA', 'KPI', 'TEMPAT_TUGAS'].map((v) => ({
  value: v,
  label: v.replace('_', ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
}));

export function labelOf(list: { value: string; label: string }[], value: string | null | undefined): string {
  return list.find((x) => x.value === value)?.label ?? value ?? '-';
}

export function toNumber(v: string | number | null | undefined): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
export function formatRupiah(v: string | number | null | undefined): string {
  return rupiah.format(toNumber(v));
}
