type Num = string | number | null;

export interface Opt {
  value: string;
  label: string;
}

const opts = (values: string[], fmt: (v: string) => string = (v) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ')): Opt[] =>
  values.map((v) => ({ value: v, label: fmt(v) }));

// ------------------------------------------------------------ Laboratorium

export interface LabOrderRow {
  id: number;
  order_no: string;
  registration_id: number;
  registration_no: string;
  visit_type: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  location: string | null;
  ordered_by_name: string | null;
  priority: string;
  clinical_info: string | null;
  fasting: boolean | null;
  status: string;
  ordered_at: string;
  test_names: string;
  critical_count: number;
  tat_minutes: number | null;
}

export interface LabResultRow {
  id: number | null;
  parameter_id: number;
  parameter_code: string;
  parameter_name: string;
  result_type: string;
  decimals: number;
  options: string[];
  result_value: string | null;
  result_numeric: Num;
  unit: string | null;
  reference_text: string | null;
  flag: string | null;
  is_critical: boolean;
  critical_notified_at: string | null;
  status: string | null;
  validated_at: string | null;
  previous_value: string | null;
  previous_at: string | null;
}

export interface Sensitivity {
  id?: number;
  antibiotic: string;
  mic_value: string | null;
  zone_mm: Num;
  interpretation: string;
}

export interface CultureRow {
  id: number;
  specimen_source: string | null;
  gram_stain: string | null;
  organism: string | null;
  colony_count: string | null;
  growth_status: string | null;
  is_mdro: boolean;
  reported_at: string | null;
  sensitivities: Sensitivity[];
}

export interface PathologyRow {
  id: number;
  specimen_site: string | null;
  macroscopic: string | null;
  microscopic: string | null;
  conclusion: string | null;
  pathologist_name: string | null;
  status: string;
  signed_at: string | null;
}

export interface LabItemRow {
  id: number;
  test_id: number;
  test_code: string;
  test_name: string;
  discipline: string;
  kind: 'PARAMETER' | 'KULTUR' | 'PA';
  status: string;
  results: LabResultRow[];
  culture: CultureRow | null;
  pathology: PathologyRow | null;
}

export interface SpecimenRow {
  id: number;
  specimen_barcode: string;
  specimen_type: string;
  container_type: string | null;
  collected_at: string | null;
  collected_by_name: string | null;
  received_at: string | null;
  received_by_name: string | null;
  rejection_reason: string | null;
  status: string;
}

export interface LabOrderDetail extends LabOrderRow {
  age_days: number;
  items: LabItemRow[];
  specimens: SpecimenRow[];
}

// ------------------------------------------------------------ Bank darah

/** Kunjungan aktif dari GET /lab/patients. */
export interface PatientLookup {
  registration_id: number;
  registration_no: string;
  visit_type: string;
  status: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  blood_type: string | null;
  rhesus: string | null;
  location: string | null;
}

export interface StockRow {
  abo_group: string;
  rhesus: string;
  component: string;
  available: number;
  reserved: number;
  expiring_3d: number;
}

export interface BagRow {
  id: number;
  bag_no: string;
  abo_group: string;
  rhesus: string;
  component: string;
  volume_ml: number;
  source_name: string;
  collected_date: string;
  expiry_date: string;
  received_at: string;
  storage_location: string | null;
  unit_price: Num;
  status: string;
  screening: Record<string, string>;
  days_to_expiry: number;
}

export interface BloodRequestRow {
  id: number;
  request_no: string;
  registration_id: number;
  registration_no: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  location: string | null;
  requested_by_name: string | null;
  patient_abo: string | null;
  patient_rhesus: string | null;
  component: string;
  qty_bags: number;
  urgency: string;
  indication: string | null;
  hb_value: Num;
  status: string;
  requested_at: string;
  compatible_count: number;
  issued_count: number;
}

export interface CrossmatchRow {
  id: number;
  blood_bag_id: number;
  bag_no: string;
  abo_group: string;
  rhesus: string;
  component: string;
  volume_ml: number;
  expiry_date: string;
  bag_status: string;
  major_result: string;
  minor_result: string;
  auto_control: string | null;
  tested_by_name: string | null;
  tested_at: string;
  valid_until: string | null;
  is_compatible: boolean;
}

export interface TransfusionRow {
  id: number;
  blood_bag_id: number;
  bag_no: string;
  started_at: string;
  ended_at: string | null;
  volume_given_ml: number | null;
  reaction: string | null;
  administered_by_name: string | null;
  verified_by_name: string | null;
}

export interface BloodRequestDetail extends BloodRequestRow {
  crossmatches: CrossmatchRow[];
  transfusions: TransfusionRow[];
}

// ------------------------------------------------------------ Radiologi

export interface RadOrderRow {
  id: number;
  order_no: string;
  accession_no: string;
  registration_id: number;
  registration_no: string;
  visit_type: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  allergy_summary: string | null;
  location: string | null;
  exam_id: number;
  exam_code: string;
  exam_name: string;
  modality: string;
  body_part: string | null;
  contrast_required: boolean;
  ordered_by_name: string | null;
  priority: string;
  clinical_info: string | null;
  pregnancy_status: string | null;
  creatinine_value: Num;
  scheduled_at: string | null;
  modality_aet: string | null;
  worklist_sent_at: string | null;
  status: string;
  ordered_at: string;
  is_critical: boolean;
}

export interface RadStudy {
  id: number;
  study_instance_uid: string;
  modality: string | null;
  study_date: string | null;
  series_count: number;
  image_count: number;
  pacs_viewer_url: string | null;
  performed_by_name: string | null;
  dose_dlp_mgycm: Num;
}

export interface RadReport {
  id: number;
  findings: string | null;
  impression: string | null;
  recommendation: string | null;
  radiologist_name: string | null;
  is_critical: boolean;
  status: string;
  verified_at: string | null;
  signature_hash: string | null;
  updated_at: string;
}

export interface RadOrderDetail extends RadOrderRow {
  study: RadStudy | null;
  report: RadReport | null;
  prior_studies: RadOrderRow[];
  next_actions: string[];
}

export interface AttachmentRow {
  id: number;
  category: string;
  file_name: string;
  mime_type: string | null;
  file_size: number | null;
  created_at: string;
}

// ------------------------------------------------------------ Kamar operasi

export interface OrRoom {
  id: number;
  code: string;
  name: string;
  room_type: string;
  is_active: boolean;
}

export interface OrScheduleRow {
  id: number;
  schedule_no: string;
  registration_id: number;
  registration_no: string;
  visit_type: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  allergy_summary: string | null;
  operating_room_id: number;
  room_code: string;
  room_name: string;
  icd9cm_id: number | null;
  icd9cm_code: string | null;
  procedure_name: string;
  surgery_class: string;
  urgency: string;
  planned_start: string;
  planned_end: string;
  actual_start: string | null;
  actual_end: string | null;
  operator_id: number | null;
  operator_name: string | null;
  anesthesiologist_id: number | null;
  anesthesiologist_name: string | null;
  pre_diagnosis: string | null;
  status: string;
  postpone_reason: string | null;
  checklist_done: number;
  report_status: string | null;
  implant_count: number;
}

export interface RoomBoard extends OrRoom {
  schedules: OrScheduleRow[];
  in_use: boolean;
}

export interface TeamRow {
  id: number;
  employee_id: number;
  full_name: string;
  profession: string;
  role_type: string;
}

export interface ChecklistItem {
  key: string;
  label: string;
  value: string;
  note?: string | null;
}

export interface ChecklistRow {
  phase: string;
  items: ChecklistItem[];
  is_complete: boolean;
  completed_by_name: string | null;
  completed_at: string | null;
}

export interface ChecklistPhaseDef {
  phase: string;
  title: string;
  description: string;
  items: { key: string; label: string; allow_na: boolean }[];
}

export interface OpReport {
  id: number;
  post_diagnosis: string | null;
  procedure_performed: string;
  findings: string | null;
  technique: string | null;
  blood_loss_ml: Num;
  duration_minutes: number | null;
  specimen_sent: boolean;
  specimen_description: string | null;
  complications: string | null;
  post_op_orders: string | null;
  status: string;
  signed_by_name: string | null;
  signed_at: string | null;
  signature_hash: string | null;
}

export interface ImplantRow {
  id: number;
  or_schedule_id: number;
  schedule_no: string;
  procedure_name: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  implant_name: string;
  manufacturer: string | null;
  brand: string | null;
  model_no: string | null;
  serial_number: string;
  lot_number: string | null;
  size_spec: string | null;
  expiry_date: string | null;
  body_site: string | null;
  unit_price: Num;
  is_consignment: boolean;
  implanted_at: string;
  explanted_at: string | null;
}

export interface OrScheduleDetail extends OrScheduleRow {
  team: TeamRow[];
  checklists: ChecklistRow[];
  report: OpReport | null;
  implants: ImplantRow[];
  next_statuses: string[];
}

export interface CandidateRow {
  registration_id: number;
  registration_no: string;
  visit_type: string;
  status: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  location: string | null;
}

// ------------------------------------------------------------ ICU

export interface IcuWard {
  id: number;
  code: string;
  name: string;
  ward_class: string;
  total_beds: number;
  occupied: number;
}

export interface IcuPatient {
  registration_id: number;
  admission_id: number;
  admission_no: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  ward_id: number;
  ward_name: string;
  ward_class: string;
  bed_code: string;
  dpjp_name: string | null;
  admitted_at: string;
  diagnosis_on_admit: string | null;
  on_ventilator: boolean;
  last_recorded_at: string | null;
  balance_today_ml: Num;
  weight_kg: Num;
  last_news2: Num;
  last_sofa: Num;
  payer_name: string;
}

export interface FlowsheetRow {
  id: number;
  recorded_at: string;
  heart_rate: number | null;
  systolic: number | null;
  diastolic: number | null;
  map_mmhg: number | null;
  respiratory_rate: number | null;
  spo2: number | null;
  temperature_c: Num;
  cvp_cmh2o: Num;
  gcs_total: number | null;
  rass_score: number | null;
  pain_score: number | null;
  inotropes: { drug: string; dose: string; unit: string }[] | null;
  infusions: { drug: string; dose: string; unit: string }[] | null;
  nursing_notes: string | null;
  recorded_by_name: string | null;
}

export interface FluidRow {
  id: number;
  recorded_at: string;
  direction: string;
  fluid_type: string;
  description: string | null;
  volume_ml: Num;
  recorded_by: string | null;
}

export interface FluidSummary {
  entries: FluidRow[];
  daily: { balance_date: string; intake_ml: Num; output_ml: Num; balance_ml: Num }[];
  cumulative_ml: Num;
  urine_ml_kg_h_6h: Num;
}

export interface VentilatorRow {
  id: number;
  recorded_at: string;
  mode: string;
  fio2_pct: number | null;
  peep_cmh2o: Num;
  tidal_volume_ml: number | null;
  rr_set: number | null;
  rr_total: number | null;
  pressure_support: Num;
  peak_pressure: Num;
  plateau_pressure: Num;
  minute_volume: Num;
  ett_size: string | null;
  ett_depth_cm: Num;
  cuff_pressure: Num;
  abg_ph: Num;
  abg_pco2: Num;
  abg_po2: Num;
  abg_hco3: Num;
  abg_be: Num;
  vent_day: number | null;
  recorded_by_name: string | null;
  pf_ratio: Num;
  alerts: string[];
}

export interface ScoreRow {
  id: number;
  score_type: string;
  total_score: Num;
  components: Record<string, number> | null;
  interpretation: string | null;
  scored_at: string;
  scored_by: string | null;
}

// ------------------------------------------------------------ Gizi

export interface DietType {
  id: number;
  code: string;
  name: string;
  description: string | null;
  kcal_target: number | null;
  restrictions: string | null;
}

export interface NutritionWard {
  id: number;
  code: string;
  name: string;
  ward_class: string;
  patients: number;
  with_diet: number;
  without_diet: number;
}

export interface NutritionPatient {
  registration_id: number;
  admission_id: number;
  admission_no: string;
  patient_id: number;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  allergy_summary: string | null;
  ward_id: number;
  ward_name: string;
  bed_code: string;
  dpjp_name: string | null;
  diagnosis_on_admit: string | null;
  admitted_at: string;
  diet_order_id: number | null;
  diet_type_id: number | null;
  diet_code: string | null;
  diet_name: string | null;
  texture: string | null;
  food_allergies: string | null;
  diet_start_date: string | null;
  diet_end_date: string | null;
  ordered_by_name: string | null;
}

export interface DietOrderRow {
  id: number;
  diet_code: string;
  diet_name: string;
  texture: string;
  food_allergies: string | null;
  start_date: string;
  end_date: string | null;
  status: string;
  ordered_by_name: string | null;
  created_at: string;
}

export interface MealRow {
  id: number;
  diet_order_id: number;
  service_date: string;
  meal_time: string;
  menu_text: string | null;
  portion_eaten_pct: number | null;
  status: string;
  delivered_by_name: string | null;
  delivered_at: string | null;
  registration_id: number;
  medical_record_no: string;
  patient_name: string;
  ward_name: string | null;
  bed_code: string | null;
  diet_code: string;
  diet_name: string;
  texture: string;
  food_allergies: string | null;
}

export interface MealList {
  items: MealRow[];
  production: { meal_time: string; diet_code: string; diet_name: string; texture: string; portions: number }[];
  by_status: Record<string, number>;
}

// ------------------------------------------------------------ Opsi

export const LAB_STATUSES = opts(['DIORDER', 'SPESIMEN_DIAMBIL', 'DITERIMA_LAB', 'DIPROSES', 'HASIL_TERSEDIA', 'DIVALIDASI', 'BATAL']);
export const LAB_DISCIPLINES = opts(['HEMATOLOGI', 'KIMIA', 'URINALISIS', 'IMUNOLOGI', 'MIKROBIOLOGI', 'PATOLOGI_KLINIK', 'PATOLOGI_ANATOMI']);
export const GROWTH_STATUSES = opts(['TUMBUH', 'TIDAK_TUMBUH', 'KONTAMINASI', 'BELUM_FINAL']);
export const SIR = [
  { value: 'S', label: 'S (sensitif)' },
  { value: 'I', label: 'I (intermediet)' },
  { value: 'R', label: 'R (resisten)' },
];
export const ABO = opts(['A', 'B', 'AB', 'O'], (v) => v);
export const RHESUS = [
  { value: '+', label: 'Positif (+)' },
  { value: '-', label: 'Negatif (-)' },
];
export const BLOOD_COMPONENTS: Opt[] = [
  { value: 'PRC', label: 'PRC (packed red cell)' },
  { value: 'WB', label: 'Whole blood' },
  { value: 'TC', label: 'Trombosit konsentrat' },
  { value: 'FFP', label: 'Fresh frozen plasma' },
  { value: 'LP', label: 'Liquid plasma' },
  { value: 'CRYO', label: 'Kriopresipitat' },
  { value: 'AHF', label: 'AHF' },
  { value: 'WE', label: 'Washed erythrocyte' },
  { value: 'LEUKO_POOR', label: 'Leukodepleted' },
];
export const BLOOD_URGENCY = opts(['ROUTINE', 'URGENT', 'CITO', 'MTP'], (v) => ({ ROUTINE: 'Rutin', URGENT: 'Urgent', CITO: 'Cito', MTP: 'Massive transfusion (MTP)' })[v] ?? v);
export const BAG_STATUSES = opts(['TERSEDIA', 'DICADANGKAN', 'DIKELUARKAN', 'DITRANSFUSIKAN', 'KEDALUWARSA', 'DIBUANG', 'DIKEMBALIKAN']);
export const BLOOD_REQUEST_STATUSES = opts(['DIAJUKAN', 'CROSSMATCH', 'SIAP', 'DIKELUARKAN', 'SELESAI', 'BATAL']);
export const SCREENING_KEYS = ['HIV', 'HBSAG', 'HCV', 'SIFILIS'];
export const RAD_STATUSES = opts(['DIORDER', 'TERJADWAL', 'DIPERIKSA', 'MENUNGGU_BACA', 'DIBACA', 'FINAL', 'BATAL']);
export const MODALITIES = opts(['CR', 'DX', 'CT', 'MR', 'US', 'MG', 'XA', 'NM', 'RF', 'BMD'], (v) => v);
export const OR_STATUSES = opts(['TERJADWAL', 'PRA_OP', 'BERLANGSUNG', 'RECOVERY', 'SELESAI', 'DITUNDA', 'BATAL']);
export const SURGERY_CLASSES = opts(['KECIL', 'SEDANG', 'BESAR', 'KHUSUS']);
export const URGENCIES = opts(['ELEKTIF', 'URGENT', 'CITO']);
export const TEAM_ROLES = opts(['OPERATOR', 'ASISTEN_1', 'ASISTEN_2', 'ANESTESI', 'PENATA_ANESTESI', 'SCRUB_NURSE', 'SIRKULER', 'PERAWAT_RECOVERY', 'DPJP_ANAK', 'PERFUSIONIS']);
export const FLUID_INTAKE = opts(['INFUS', 'OBAT_IV', 'ORAL', 'NGT', 'TRANSFUSI']);
export const FLUID_OUTPUT = opts(['URINE', 'DRAIN', 'MUNTAH', 'BAB', 'IWL', 'NGT_RESIDU', 'PERDARAHAN']);
export const VENT_MODES = opts(['SIMV', 'PC', 'VC', 'PSV', 'CPAP', 'BIPAP', 'PRVC', 'HFNC', 'LEPAS'], (v) => v);
export const TEXTURES = opts(['BIASA', 'LUNAK', 'SARING', 'CAIR', 'ENTERAL_NGT', 'PUASA']);
export const MEAL_TIMES = opts(['PAGI', 'SNACK_1', 'SIANG', 'SNACK_2', 'SORE', 'MALAM']);
export const MEAL_STATUSES = opts(['DIJADWALKAN', 'DISIAPKAN', 'DIANTAR', 'DITOLAK', 'TIDAK_DIMAKAN']);

/** Komponen skor klinis ICU beserta rentang nilai (sesuai validasi backend). */
export const SCORE_DEFS: Record<string, { label: string; components: { key: string; label: string; min: number; max: number }[] }> = {
  GCS: {
    label: 'GCS',
    components: [
      { key: 'eye', label: 'Mata (E)', min: 1, max: 4 },
      { key: 'verbal', label: 'Verbal (V)', min: 1, max: 5 },
      { key: 'motor', label: 'Motorik (M)', min: 1, max: 6 },
    ],
  },
  SOFA: {
    label: 'SOFA',
    components: ['respiration', 'coagulation', 'liver', 'cardiovascular', 'cns', 'renal'].map((k) => ({
      key: k,
      label: { respiration: 'Respirasi (P/F)', coagulation: 'Koagulasi (trombosit)', liver: 'Hati (bilirubin)', cardiovascular: 'Kardiovaskular', cns: 'SSP (GCS)', renal: 'Ginjal (kreatinin/UO)' }[k] as string,
      min: 0,
      max: 4,
    })),
  },
  NEWS2: {
    label: 'NEWS2',
    components: ['respiration_rate', 'spo2', 'air_or_oxygen', 'systolic', 'pulse', 'consciousness', 'temperature'].map((k) => ({
      key: k,
      label: { respiration_rate: 'Laju napas', spo2: 'SpO2', air_or_oxygen: 'Udara/oksigen', systolic: 'Sistolik', pulse: 'Nadi', consciousness: 'Kesadaran (ACVPU)', temperature: 'Suhu' }[k] as string,
      min: 0,
      max: 3,
    })),
  },
  RASS: { label: 'RASS', components: [{ key: 'rass', label: 'Skor RASS', min: -5, max: 4 }] },
  CAM_ICU: {
    label: 'CAM-ICU',
    components: [
      { key: 'feature1', label: '1. Onset akut/fluktuasi (0/1)', min: 0, max: 1 },
      { key: 'feature2', label: '2. Inatensi (0/1)', min: 0, max: 1 },
      { key: 'feature3', label: '3. Perubahan kesadaran (0/1)', min: 0, max: 1 },
      { key: 'feature4', label: '4. Pikiran tidak terorganisir (0/1)', min: 0, max: 1 },
    ],
  },
  BRADEN: {
    label: 'Braden',
    components: [
      { key: 'sensory', label: 'Persepsi sensori', min: 1, max: 4 },
      { key: 'moisture', label: 'Kelembapan', min: 1, max: 4 },
      { key: 'activity', label: 'Aktivitas', min: 1, max: 4 },
      { key: 'mobility', label: 'Mobilitas', min: 1, max: 4 },
      { key: 'nutrition', label: 'Nutrisi', min: 1, max: 4 },
      { key: 'friction', label: 'Gesekan', min: 1, max: 3 },
    ],
  },
  MORSE_FALL: {
    label: 'Morse Fall',
    components: [
      { key: 'history', label: 'Riwayat jatuh (0/25)', min: 0, max: 25 },
      { key: 'secondary_dx', label: 'Diagnosis sekunder (0/15)', min: 0, max: 15 },
      { key: 'aid', label: 'Alat bantu (0/15/30)', min: 0, max: 30 },
      { key: 'iv', label: 'Infus (0/20)', min: 0, max: 20 },
      { key: 'gait', label: 'Gaya berjalan (0/10/20)', min: 0, max: 20 },
      { key: 'mental', label: 'Status mental (0/15)', min: 0, max: 15 },
    ],
  },
};

export function nfmt(v: Num | undefined, digits = 1): string {
  if (v === null || v === undefined || v === '') return '-';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('id-ID', { maximumFractionDigits: digits }) : String(v);
}

export function n(v: Num | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}

/** Ekstrak kesimpulan hasil lab untuk ditampilkan (nilai + satuan + flag). */
export function resultText(r: LabResultRow): string {
  if (!r.result_value) return '-';
  return `${r.result_value}${r.unit ? ' ' + r.unit : ''}`;
}

export const FLAG_CLASS: Record<string, string> = { H: 'flag-high', HH: 'flag-crit', L: 'flag-low', LL: 'flag-crit', A: 'flag-high', POS: 'flag-high', N: 'flag-ok', NEG: 'flag-ok' };
