import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppBarcodeComponent,
  AppButtonComponent,
  AppCellDirective,
  AppCheckboxComponent,
  AppDataTableComponent,
  AppFileUploaderComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  AppTabsComponent,
  SelectOption,
  TabItem,
  TableColumn,
  TableFilter,
  applyServerErrors,
} from '../../shared';
import { FrontOfficeLookupService } from './front-office-lookup.service';
import {
  Attachment,
  BAND_COLORS,
  BAND_HEX,
  BLOOD_TYPES,
  DuplicateCheck,
  EDUCATIONS,
  GENDERS,
  Insurance,
  MARITAL,
  OCRParse,
  OCR_DOC_TYPES,
  PATIENT_STATUSES,
  Patient,
  RELIGIONS,
  RHESUS,
  VisitSummary,
  Wristband,
  blank,
  formatDateTime,
  nowLocalInput,
} from './front-office.models';
import { PatientMergeComponent } from './patient-merge.component';

interface OCRDocument {
  id: number;
  doc_type: string;
  file_path: string;
  fields: Record<string, string>;
  confidence: number | null;
  status: string;
  created_at: string;
}

const OCR_FIELD_LABEL: Record<string, string> = {
  nik: 'NIK', full_name: 'Nama', birth_place: 'Tempat lahir', birth_date: 'Tanggal lahir', gender: 'Jenis kelamin',
  blood_type: 'Gol. darah', address: 'Alamat', rt: 'RT', rw: 'RW', village_name: 'Kel/Desa', district_name: 'Kecamatan',
  city_name: 'Kab/Kota', province_name: 'Provinsi', religion: 'Agama', marital_status: 'Status kawin', occupation: 'Pekerjaan',
  nationality: 'Kewarganegaraan', bpjs_card_no: 'No. BPJS',
};

/** EMPI: registrasi pasien baru/lama, deteksi & merge duplikasi, penjamin, dokumen/OCR, dan cetak gelang. */
@Component({
  selector: 'app-patients-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppModalComponent,
    AppTabsComponent,
    AppFormInputComponent,
    AppSelectSearchComponent,
    AppCheckboxComponent,
    AppStatusBadgeComponent,
    AppFileUploaderComponent,
    AppBarcodeComponent,
    PatientMergeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Data Pasien (EMPI)" subtitle="Pendaftaran pasien baru/lama, No. RM otomatis, penjamin, dokumen identitas, dan gelang pasien" [breadcrumbs]="[{ label: 'Front Office' }, { label: 'Pasien' }]">
      <ng-container actions>
        <app-button *hasPermission="'pasien.merge'" variant="secondary" (click)="mergeOpen.set(true)">Duplikasi & Merge</app-button>
        <app-button *hasPermission="'pasien.create'" (click)="openCreate()">Pasien Baru</app-button>
      </ng-container>
    </app-page-header>

    <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters" searchPlaceholder="Cari nama, No. RM, NIK, No. BPJS, telepon, scan barcode gelang...">
      <ng-template appCell="full_name" let-row>
        <div class="min-w-0">
          <p class="truncate font-medium text-slate-800">
            {{ row.full_name }}
            @if (row.is_vip) { <span class="ml-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">VIP</span> }
          </p>
          <p class="truncate text-xs text-slate-500">NIK {{ row.nik || '-' }}{{ row.bpjs_card_no ? ' - BPJS ' + row.bpjs_card_no : '' }}</p>
        </div>
      </ng-template>
      <ng-template appCell="gender" let-row>
        <span class="text-sm">{{ row.gender === 'L' ? 'Laki-laki' : 'Perempuan' }}, {{ row.age }}</span>
      </ng-template>
      <ng-template appCell="status" let-row>
        @if (row.is_deceased) {
          <app-status-badge status="HITAM" label="Meninggal" size="sm" />
        } @else {
          <app-status-badge [status]="row.status" size="sm" />
        }
      </ng-template>
      <ng-template appRowActions let-row>
        <app-button size="sm" variant="ghost" (click)="openEdit(row)">{{ auth.has('pasien.update') ? 'Ubah' : 'Detail' }}</app-button>
        @if (row.status === 'AKTIF') {
          <app-button *hasPermission="'pasien.print_wristband'" size="sm" variant="ghost" (click)="openWristband(row)">Gelang</app-button>
        }
      </ng-template>
    </app-data-table>

    <!-- ====================== Form pasien ====================== -->
    <app-modal [(open)]="formOpen" [title]="editing() ? editing()!.full_name : 'Pendaftaran Pasien Baru'" [subtitle]="editing() ? 'No. RM ' + editing()!.medical_record_no + ' - ' + editing()!.age : 'No. RM dibuat otomatis saat disimpan'" size="xl" [dismissible]="!saving()">
      @if (editing()?.status === 'MERGED') {
        <div class="mb-4 rounded-lg border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700">No. RM ini sudah di-merge ke pasien lain (ID {{ editing()!.merged_into_id }}). Data hanya dapat dilihat.</div>
      }
      @if (editing()?.is_deceased) {
        <div class="mb-4 rounded-lg border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white">Pasien tercatat meninggal pada {{ fmt(editing()!.deceased_at) }}.</div>
      }
      <app-tabs [tabs]="tabs()" [(active)]="tab" class="mb-5" />

      <form [formGroup]="form" (ngSubmit)="save(false)" id="patient-form" [hidden]="tab() !== 'data'">
        @if (!editing()) {
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary-200 bg-primary-50 px-4 py-3">
            <p class="text-sm text-primary-900">Tempel hasil OCR KTP/kartu BPJS untuk mengisi form otomatis{{ ocrPending() ? ' (hasil OCR siap disimpan ke dokumen pasien)' : '' }}.</p>
            <app-button size="sm" variant="secondary" (click)="openOcr()">Isi dari OCR</app-button>
          </div>
        }
        <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <h3 class="text-sm font-semibold text-slate-700 md:col-span-3">Identitas</h3>
          <app-form-input label="Nama lengkap" formControlName="full_name" [required]="true" class="md:col-span-2" hint="Sesuai KTP, tanpa gelar" />
          <app-form-input label="No. RM" formControlName="medical_record_no" [readonly]="!!editing()" [hint]="editing() ? 'Permanen' : 'Kosongkan untuk nomor otomatis (isi hanya untuk migrasi No. RM lama)'" />
          <app-form-input label="NIK" formControlName="nik" [maxlength]="16" hint="16 digit" />
          <app-form-input label="No. kartu BPJS" formControlName="bpjs_card_no" [maxlength]="13" hint="13 digit" />
          <app-form-input label="ID SATUSEHAT (IHS)" formControlName="ihs_patient_id" />
          <app-select-search label="Jenis kelamin" formControlName="gender" [options]="genderOptions" [searchable]="false" [clearable]="false" [required]="true" />
          <app-form-input label="Tempat lahir" formControlName="birth_place" />
          <app-form-input label="Tanggal lahir" type="date" formControlName="birth_date" [required]="true" />
          <app-select-search label="Golongan darah" formControlName="blood_type" [options]="bloodOptions" [searchable]="false" />
          <app-select-search label="Rhesus" formControlName="rhesus" [options]="rhesusOptions" [searchable]="false" />
          <app-select-search label="Agama" formControlName="religion" [options]="religionOptions" [searchable]="false" />
          <app-select-search label="Status perkawinan" formControlName="marital_status" [options]="maritalOptions" [searchable]="false" />
          <app-select-search label="Pendidikan" formControlName="education" [options]="educationOptions" [searchable]="false" />
          <app-form-input label="Pekerjaan" formControlName="occupation" />
          <app-form-input label="Kewarganegaraan" formControlName="nationality" />
          <app-form-input label="Nama ibu kandung" formControlName="mother_name" />
          <app-form-input label="Tag RFID gelang" formControlName="rfid_tag" />

          <h3 class="mt-2 text-sm font-semibold text-slate-700 md:col-span-3">Alamat & Kontak</h3>
          <app-form-input label="Alamat" type="textarea" formControlName="address" [rows]="2" class="md:col-span-3" />
          <app-form-input label="RT" formControlName="rt" [maxlength]="5" />
          <app-form-input label="RW" formControlName="rw" [maxlength]="5" />
          <app-form-input label="Kelurahan/Desa" formControlName="village_name" />
          <app-form-input label="Kecamatan" formControlName="district_name" />
          <app-form-input label="Kabupaten/Kota" formControlName="city_name" />
          <app-form-input label="Provinsi" formControlName="province_name" />
          <app-form-input label="Kode pos" formControlName="postal_code" [maxlength]="10" />
          <app-form-input label="Telepon" type="tel" formControlName="phone" />
          <app-form-input label="WhatsApp" type="tel" formControlName="whatsapp_no" hint="Untuk pengingat kontrol" />
          <app-form-input label="Email" type="email" formControlName="email" />

          <h3 class="mt-2 text-sm font-semibold text-slate-700 md:col-span-3">Penanggung Jawab & Klinis</h3>
          <app-form-input label="Nama penanggung jawab" formControlName="guardian_name" />
          <app-form-input label="Hubungan" formControlName="guardian_relation" placeholder="Suami/Istri/Anak/Orang tua" />
          <app-form-input label="Telepon penanggung jawab" type="tel" formControlName="guardian_phone" />
          <app-form-input label="Ringkasan alergi" type="textarea" formControlName="allergy_summary" [rows]="2" class="md:col-span-2" hint="Wajib diisi bila mencetak gelang merah (alergi)" />
          <app-checkbox formControlName="is_vip" label="Pasien VIP" variant="switch" />
        </div>
      </form>

      @if (tab() === 'insurance' && editing()) {
        <div class="mb-3 flex items-center justify-between">
          <p class="text-sm text-slate-600">Penjamin aktif dipakai saat registrasi (BPJS, asuransi, perusahaan).</p>
          @if (canEdit()) {
            <app-button size="sm" (click)="openInsurance(null)">Tambah Penjamin</app-button>
          }
        </div>
        <app-data-table [columns]="insColumns" [data]="insurances()" [searchable]="false" [paginated]="false" [toolbar]="false" emptyText="Belum ada penjamin (pasien umum)">
          <ng-template appCell="payer" let-row>
            <p class="text-sm font-medium">{{ row.payer?.name }}</p>
            <p class="text-xs text-slate-500">{{ row.payer?.payer_type }}{{ row.is_primary ? ' - utama' : '' }}</p>
          </ng-template>
          <ng-template appCell="validity" let-row>
            <span class="text-xs">{{ row.valid_from || '...' }} s.d. {{ row.valid_to || '...' }}</span>
          </ng-template>
          <ng-template appCell="is_valid" let-row>
            <app-status-badge [status]="row.is_valid ? 'AKTIF' : 'KEDALUWARSA'" [label]="row.is_valid ? 'Berlaku' : (row.is_active ? 'Tidak berlaku' : 'Nonaktif')" size="sm" />
          </ng-template>
          <ng-template appRowActions let-row>
            @if (canEdit()) {
              <app-button size="sm" variant="ghost" (click)="openInsurance(row)">Ubah</app-button>
              <app-button size="sm" variant="ghost" (click)="removeInsurance(row)">Hapus</app-button>
            }
          </ng-template>
        </app-data-table>
      }

      @if (tab() === 'documents' && editing()) {
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div>
            <h3 class="mb-2 text-sm font-semibold text-slate-700">Lampiran (scan KTP, kartu, foto)</h3>
            @if (canEdit()) {
              <div class="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <app-select-search label="Kategori" [options]="attachmentCategories" [searchable]="false" [clearable]="false" [formControl]="attachmentCategory" />
                <app-button [loading]="uploading()" [disabled]="!pendingFiles().length" (click)="upload()">Unggah</app-button>
              </div>
              @if (!uploading()) {
                <app-file-uploader accept=".pdf,image/jpeg,image/png,image/webp" [maxSizeMb]="10" [multiple]="true" [maxFiles]="5" (filesChange)="pendingFiles.set($event)" />
              }
            }
            <ul class="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              @for (a of attachments(); track a.id) {
                <li class="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div class="min-w-0">
                    <p class="truncate font-medium">{{ a.file_name }}</p>
                    <p class="text-xs text-slate-500">{{ a.category }} - {{ fmt(a.created_at) }} - {{ sizeLabel(a.file_size) }}</p>
                  </div>
                  <div class="flex shrink-0 gap-1">
                    <app-button size="sm" variant="ghost" (click)="openAttachment(a)">Lihat</app-button>
                    @if (canEdit()) {
                      <app-button size="sm" variant="ghost" (click)="removeAttachment(a)">Hapus</app-button>
                    }
                  </div>
                </li>
              } @empty {
                <li class="px-3 py-4 text-center text-sm text-slate-500">Belum ada lampiran</li>
              }
            </ul>
          </div>
          <div>
            <h3 class="mb-2 text-sm font-semibold text-slate-700">Dokumen OCR terverifikasi</h3>
            <ul class="divide-y divide-slate-100 rounded-lg border border-slate-200">
              @for (d of ocrDocs(); track d.id) {
                <li class="px-3 py-2 text-sm">
                  <p class="font-medium">{{ d.doc_type }} <span class="text-xs font-normal text-slate-500">- {{ fmt(d.created_at) }} - keyakinan {{ d.confidence ?? '-' }}%</span></p>
                  <p class="text-xs text-slate-600">{{ ocrSummary(d.fields) }}</p>
                </li>
              } @empty {
                <li class="px-3 py-4 text-center text-sm text-slate-500">Belum ada dokumen OCR</li>
              }
            </ul>
            @if (canEdit()) {
              <app-button class="mt-3" size="sm" variant="secondary" (click)="openOcr()">Tambah dari OCR</app-button>
            }
          </div>
        </div>
      }

      @if (tab() === 'visits' && editing()) {
        <app-data-table [columns]="visitColumns" [loader]="loadVisits" [searchable]="false" [toolbar]="false" emptyText="Belum ada kunjungan">
          <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
        </app-data-table>
      }

      @if (tab() === 'merge' && editing()) {
        <app-patient-merge [patientId]="editing()!.id" (merged)="afterMerge()" />
      }

      <ng-container footer>
        @if (editing() && canEdit() && editing()!.status !== 'MERGED') {
          <div class="mr-auto flex flex-wrap gap-2">
            <app-button size="sm" variant="ghost" (click)="toggleStatus()">{{ editing()!.status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan' }}</app-button>
            @if (!editing()!.is_deceased) {
              <app-button size="sm" variant="ghost" (click)="openDeceased()">Tandai meninggal</app-button>
            }
            <app-button *hasPermission="'pasien.delete'" size="sm" variant="ghost" (click)="remove()">Hapus</app-button>
          </div>
        }
        <app-button variant="secondary" [disabled]="saving()" (click)="formOpen.set(false)">Tutup</app-button>
        @if (tab() === 'data' && canEdit() && editing()?.status !== 'MERGED') {
          <app-button variant="secondary" [disabled]="saving()" (click)="checkDuplicates()">Cek duplikat</app-button>
          <app-button type="submit" form="patient-form" [loading]="saving()">Simpan</app-button>
        }
      </ng-container>
    </app-modal>

    <!-- ====================== Duplikat ====================== -->
    <app-modal [(open)]="dupOpen" title="Kemungkinan pasien sudah terdaftar" subtitle="Periksa daftar berikut sebelum membuat No. RM baru" size="lg">
      @for (w of dup()?.warnings ?? []; track w) {
        <div class="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{{ w }}</div>
      }
      @if ((dup()?.matches ?? []).length === 0) {
        <p class="py-6 text-center text-sm text-slate-600">Tidak ditemukan pasien yang mirip.</p>
      }
      <ul class="divide-y divide-slate-100">
        @for (m of dup()?.matches ?? []; track m.patient.id) {
          <li class="flex flex-wrap items-center justify-between gap-3 py-3">
            <div class="min-w-0">
              <p class="font-medium">{{ m.patient.full_name }} <span class="text-sm text-slate-500">({{ m.patient.medical_record_no }})</span></p>
              <p class="text-xs text-slate-500">{{ m.patient.gender === 'L' ? 'L' : 'P' }} - {{ m.patient.birth_date }} - NIK {{ m.patient.nik || '-' }} - {{ m.patient.address || 'alamat kosong' }}</p>
              <p class="text-xs text-slate-600">{{ m.reasons.join(', ') }}</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-sm font-semibold" [class]="m.similarity >= 90 ? 'text-red-700' : 'text-amber-700'">{{ m.similarity }}%</span>
              <app-button size="sm" variant="secondary" (click)="useExisting(m.patient)">Gunakan pasien ini</app-button>
            </div>
          </li>
        }
      </ul>
      <ng-container footer>
        <app-button variant="secondary" (click)="dupOpen.set(false)">Kembali ke form</app-button>
        @if (!editing() && (dup()?.matches ?? []).length > 0 && dupFromSave()) {
          <app-button variant="danger" [loading]="saving()" (click)="save(true)">Tetap simpan sebagai pasien baru</app-button>
        }
      </ng-container>
    </app-modal>

    <!-- ====================== OCR ====================== -->
    <app-modal [(open)]="ocrOpen" title="Isi data dari OCR" subtitle="Tempel teks hasil pemindai/aplikasi OCR, periksa hasilnya, lalu terapkan" size="lg">
      <div class="grid grid-cols-1 gap-4">
        <app-select-search label="Jenis dokumen" [options]="ocrTypes" [searchable]="false" [clearable]="false" [formControl]="ocrType" />
        <app-form-input label="Teks OCR" type="textarea" [rows]="8" [formControl]="ocrText" placeholder="NIK : 3171...&#10;Nama : ...&#10;Tempat/Tgl Lahir : JAKARTA, 17-08-1980" />
        <div><app-button variant="secondary" [loading]="ocrParsing()" (click)="parseOcr()">Baca teks</app-button></div>
        @if (ocrResult(); as r) {
          <div class="rounded-lg border border-slate-200">
            <div class="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-sm">
              <span class="font-medium">Hasil pembacaan</span>
              <span [class]="r.confidence >= 80 ? 'text-green-700' : 'text-amber-700'">Keyakinan {{ r.confidence }}%</span>
            </div>
            <dl class="grid grid-cols-1 gap-x-4 gap-y-1 px-3 py-2 text-sm sm:grid-cols-2">
              @for (k of ocrKeys(); track k) {
                <div class="flex gap-2"><dt class="w-28 shrink-0 text-slate-500">{{ ocrLabel(k) }}</dt><dd class="font-medium">{{ r.fields[k] }}</dd></div>
              }
            </dl>
            @if (r.missing.length) {
              <p class="border-t border-slate-200 px-3 py-2 text-xs text-amber-800">Tidak terbaca: {{ missingText(r.missing) }}. Lengkapi manual.</p>
            }
          </div>
        }
      </div>
      <ng-container footer>
        <app-button variant="secondary" (click)="ocrOpen.set(false)">Batal</app-button>
        <app-button [disabled]="!ocrResult()" [loading]="ocrSaving()" (click)="applyOcr()">{{ editing() ? 'Simpan ke dokumen pasien' : 'Terapkan ke form' }}</app-button>
      </ng-container>
    </app-modal>

    <!-- ====================== Penjamin ====================== -->
    <app-modal [(open)]="insOpen" [title]="insEditing() ? 'Ubah Penjamin' : 'Tambah Penjamin'" [dismissible]="!insSaving()">
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" [formGroup]="insForm" (ngSubmit)="saveInsurance()" id="ins-form">
        <app-select-search label="Penjamin" formControlName="payer_id" [options]="payerOptions()" [required]="true" [clearable]="false" class="sm:col-span-2" />
        <app-form-input label="No. kartu/peserta" formControlName="card_no" [required]="true" />
        <app-form-input label="No. polis" formControlName="policy_no" />
        <app-form-input label="Hak kelas" formControlName="member_class" placeholder="1 / 2 / 3 / VIP" />
        <app-form-input label="Nama pemegang kartu" formControlName="holder_name" />
        <app-form-input label="Hubungan dengan pemegang" formControlName="relation" />
        <div></div>
        <app-form-input label="Berlaku mulai" type="date" formControlName="valid_from" />
        <app-form-input label="Berlaku sampai" type="date" formControlName="valid_to" />
        <app-checkbox formControlName="is_primary" label="Penjamin utama" variant="switch" />
        <app-checkbox formControlName="is_active" label="Aktif" variant="switch" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="insSaving()" (click)="insOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="ins-form" [loading]="insSaving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- ====================== Gelang ====================== -->
    <app-modal [(open)]="bandOpen" title="Cetak Gelang Pasien" [subtitle]="bandPatient() ? bandPatient()!.full_name + ' - ' + bandPatient()!.medical_record_no : ''">
      <div class="grid grid-cols-1 gap-4 no-print">
        <app-select-search label="Warna gelang" [options]="bandColors" [searchable]="false" [clearable]="false" [formControl]="bandColor" />
        <app-form-input label="Tag RFID (opsional)" [formControl]="bandRfid" hint="Tempelkan kartu ke pembaca RFID atau ketik nomor tag" />
      </div>
      @if (band(); as b) {
        <div class="print-area mt-4 inline-flex items-center gap-3 rounded-md border-l-8 bg-white p-3 text-black" [style.border-left-color]="bandHex(b.band_color)" style="width: 96mm">
          <div class="min-w-0 flex-1 text-[11px] leading-tight">
            <p class="truncate text-[13px] font-bold">{{ b.full_name }}</p>
            <p>No. RM: <b>{{ b.medical_record_no }}</b></p>
            <p>{{ b.gender === 'L' ? 'Laki-laki' : 'Perempuan' }} - Lahir {{ b.birth_date }} ({{ b.age }})</p>
            @if (b.allergy_summary && b.band_color === 'MERAH') {
              <p class="truncate font-semibold">ALERGI: {{ b.allergy_summary }}</p>
            }
          </div>
          <app-barcode [value]="b.barcode_value" [height]="36" [moduleWidth]="1.3" />
        </div>
        <p class="mt-2 text-xs text-slate-500 no-print">{{ b.band_meaning }} - cetakan ke-{{ b.print_count }}</p>
      }
      <ng-container footer>
        <app-button variant="secondary" (click)="bandOpen.set(false)">Tutup</app-button>
        <app-button [loading]="bandPrinting()" (click)="printBand()">{{ band() ? 'Cetak ulang' : 'Cetak' }}</app-button>
      </ng-container>
    </app-modal>

    <!-- ====================== Meninggal ====================== -->
    <app-modal [(open)]="deceasedOpen" title="Tandai Pasien Meninggal" size="sm">
      <app-form-input label="Waktu meninggal" type="datetime-local" [formControl]="deceasedAt" [required]="true" />
      <ng-container footer>
        <app-button variant="secondary" (click)="deceasedOpen.set(false)">Batal</app-button>
        <app-button variant="danger" (click)="markDeceased()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- ====================== Duplikasi global ====================== -->
    <app-modal [(open)]="mergeOpen" title="Duplikasi & Merge No. RM" size="xl">
      @if (mergeOpen()) {
        <app-patient-merge (merged)="table.reload()" />
      }
    </app-modal>
  `,
})
export class PatientsPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly auth = inject(AuthService);
  private readonly lookup = inject(FrontOfficeLookupService);
  protected readonly table = viewChild.required<AppDataTableComponent<Patient>>('table');

  protected readonly columns: TableColumn<Patient>[] = [
    { key: 'medical_record_no', label: 'No. RM', sortable: true, width: '120px' },
    { key: 'full_name', label: 'Nama', sortable: true, width: 'minmax(240px,2fr)' },
    { key: 'gender', label: 'JK / Umur', width: 'minmax(150px,1fr)' },
    { key: 'birth_date', label: 'Tgl lahir', type: 'date', sortable: true, width: '130px' },
    { key: 'phone', label: 'Telepon', width: '140px' },
    { key: 'status', label: 'Status', width: '120px' },
  ];
  protected readonly filters: TableFilter[] = [
    { key: 'gender', label: 'Jenis kelamin', options: GENDERS },
    { key: 'status', label: 'Status', options: PATIENT_STATUSES },
  ];
  protected readonly insColumns: TableColumn<Insurance>[] = [
    { key: 'payer', label: 'Penjamin', width: 'minmax(180px,1.5fr)' },
    { key: 'card_no', label: 'No. kartu', width: 'minmax(150px,1fr)' },
    { key: 'member_class', label: 'Kelas', width: '80px' },
    { key: 'validity', label: 'Masa berlaku', width: 'minmax(170px,1fr)' },
    { key: 'is_valid', label: 'Status', width: '130px' },
  ];
  protected readonly visitColumns: TableColumn<VisitSummary>[] = [
    { key: 'registration_at', label: 'Tanggal', type: 'datetime', width: '160px' },
    { key: 'registration_no', label: 'No. registrasi', width: '170px' },
    { key: 'visit_type', label: 'Jenis', width: '130px', value: (r) => r.visit_type.replace(/_/g, ' ') },
    { key: 'polyclinic', label: 'Poli/Unit', width: 'minmax(150px,1fr)' },
    { key: 'doctor', label: 'Dokter', width: 'minmax(160px,1fr)' },
    { key: 'payer', label: 'Penjamin', width: '140px' },
    { key: 'status', label: 'Status', width: '150px' },
  ];

  protected readonly genderOptions: SelectOption[] = GENDERS;
  protected readonly bloodOptions: SelectOption[] = BLOOD_TYPES;
  protected readonly rhesusOptions: SelectOption[] = RHESUS;
  protected readonly religionOptions: SelectOption[] = RELIGIONS;
  protected readonly maritalOptions: SelectOption[] = MARITAL;
  protected readonly educationOptions: SelectOption[] = EDUCATIONS;
  protected readonly bandColors: SelectOption[] = BAND_COLORS;
  protected readonly ocrTypes: SelectOption[] = OCR_DOC_TYPES;
  protected readonly attachmentCategories: SelectOption[] = [
    { value: 'KTP', label: 'Scan KTP' }, { value: 'KARTU_BPJS', label: 'Kartu BPJS' }, { value: 'KARTU_ASURANSI', label: 'Kartu asuransi' },
    { value: 'KK', label: 'Kartu keluarga' }, { value: 'FOTO', label: 'Foto pasien' }, { value: 'LAINNYA', label: 'Lainnya' },
  ];
  protected readonly payerOptions = signal<SelectOption[]>([]);

  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<Patient | null>(null);
  protected readonly tab = signal('data');
  protected readonly canEdit = computed(() => {
    const e = this.editing();
    if (e?.status === 'MERGED') return false;
    return this.auth.has(e ? 'pasien.update' : 'pasien.create');
  });
  protected readonly tabs = computed<TabItem[]>(() => [
    { key: 'data', label: 'Data Pasien' },
    { key: 'insurance', label: 'Penjamin', disabled: !this.editing(), badge: this.editing() ? this.insurances().length : null },
    { key: 'documents', label: 'Dokumen', disabled: !this.editing() },
    { key: 'visits', label: 'Riwayat Kunjungan', disabled: !this.editing() },
    { key: 'merge', label: 'Duplikasi', disabled: !this.editing() || !this.auth.has('pasien.merge') },
  ]);

  protected readonly form = this.fb.group({
    medical_record_no: [''],
    nik: ['', Validators.pattern(/^\d{16}$/)],
    bpjs_card_no: ['', Validators.pattern(/^\d{13}$/)],
    ihs_patient_id: [''],
    full_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
    gender: ['L', Validators.required],
    birth_place: [''],
    birth_date: ['', Validators.required],
    blood_type: [null as string | null],
    rhesus: [null as string | null],
    religion: [null as string | null],
    marital_status: [null as string | null],
    education: [null as string | null],
    occupation: [''],
    nationality: ['WNI'],
    mother_name: [''],
    address: [''],
    rt: [''],
    rw: [''],
    village_name: [''],
    district_name: [''],
    city_name: [''],
    province_name: [''],
    postal_code: [''],
    phone: [''],
    whatsapp_no: [''],
    email: ['', Validators.email],
    guardian_name: [''],
    guardian_relation: [''],
    guardian_phone: [''],
    allergy_summary: [''],
    rfid_tag: [''],
    is_vip: [false],
  });

  // Duplikat
  protected readonly dupOpen = signal(false);
  protected readonly dup = signal<DuplicateCheck | null>(null);
  protected readonly dupFromSave = signal(false);

  // OCR
  protected readonly ocrOpen = signal(false);
  protected readonly ocrParsing = signal(false);
  protected readonly ocrSaving = signal(false);
  protected readonly ocrResult = signal<OCRParse | null>(null);
  protected readonly ocrPending = signal<{ doc_type: string; raw_text: string; result: OCRParse } | null>(null);
  protected readonly ocrType = this.fb.control('KTP');
  protected readonly ocrText = this.fb.control('');
  protected readonly ocrKeys = computed(() => Object.keys(this.ocrResult()?.fields ?? {}));
  protected readonly ocrDocs = signal<OCRDocument[]>([]);

  // Penjamin
  protected readonly insurances = signal<Insurance[]>([]);
  protected readonly insOpen = signal(false);
  protected readonly insSaving = signal(false);
  protected readonly insEditing = signal<Insurance | null>(null);
  protected readonly insForm = this.fb.group({
    payer_id: [null as number | null, Validators.required],
    card_no: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(40)]],
    policy_no: [''],
    member_class: [''],
    holder_name: [''],
    relation: [''],
    valid_from: [''],
    valid_to: [''],
    is_primary: [false],
    is_active: [true],
  });

  // Dokumen
  protected readonly attachments = signal<Attachment[]>([]);
  protected readonly pendingFiles = signal<File[]>([]);
  protected readonly uploading = signal(false);
  protected readonly attachmentCategory = this.fb.control('KTP');

  // Gelang
  protected readonly bandOpen = signal(false);
  protected readonly bandPatient = signal<Patient | null>(null);
  protected readonly band = signal<Wristband | null>(null);
  protected readonly bandPrinting = signal(false);
  protected readonly bandColor = this.fb.control('BIRU');
  protected readonly bandRfid = this.fb.control('');

  // Lainnya
  protected readonly deceasedOpen = signal(false);
  protected readonly deceasedAt = this.fb.control(nowLocalInput());
  protected readonly mergeOpen = signal(false);

  protected readonly load = (q: TableQuery) => this.api.getPage<Patient>('/patients', q);
  protected readonly loadVisits = (q: TableQuery) => this.api.getPage<VisitSummary>(`/patients/${this.editing()?.id}/visits`, q);
  protected readonly fmt = formatDateTime;
  protected readonly bandHex = (c: string) => BAND_HEX[c] ?? '#94a3b8';
  protected readonly ocrLabel = (k: string) => OCR_FIELD_LABEL[k] ?? k;
  protected readonly missingText = (keys: string[]) => keys.map((k) => OCR_FIELD_LABEL[k] ?? k).join(', ');
  protected readonly ocrSummary = (f: Record<string, string>) =>
    ['nik', 'full_name', 'birth_date', 'bpjs_card_no'].filter((k) => f[k]).map((k) => `${OCR_FIELD_LABEL[k]}: ${f[k]}`).join(' - ') || '-';

  ngOnInit(): void {
    this.lookup.payerOptions().subscribe((o) => this.payerOptions.set(o));
  }

  protected sizeLabel(n: number | null): string {
    if (!n) return '-';
    return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;
  }

  // ------------------------------------------------------------ Form pasien

  protected openCreate(): void {
    this.editing.set(null);
    this.tab.set('data');
    this.ocrPending.set(null);
    this.insurances.set([]);
    this.form.reset({ gender: 'L', nationality: 'WNI', is_vip: false });
    this.form.enable();
    this.form.controls.medical_record_no.enable();
    this.formOpen.set(true);
  }

  protected openEdit(row: Patient): void {
    this.api.get<Patient>(`/patients/${row.id}`).subscribe({
      next: (p) => {
        this.fillForm(p);
        this.tab.set('data');
        this.formOpen.set(true);
        this.loadRelated(p.id);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  private fillForm(p: Patient): void {
    this.editing.set(p);
    this.form.reset({
      medical_record_no: p.medical_record_no, nik: p.nik ?? '', bpjs_card_no: p.bpjs_card_no ?? '', ihs_patient_id: p.ihs_patient_id ?? '',
      full_name: p.full_name, gender: p.gender, birth_place: p.birth_place ?? '', birth_date: p.birth_date, blood_type: p.blood_type,
      rhesus: p.rhesus, religion: p.religion, marital_status: p.marital_status, education: p.education, occupation: p.occupation ?? '',
      nationality: p.nationality, mother_name: p.mother_name ?? '', address: p.address ?? '', rt: p.rt ?? '', rw: p.rw ?? '',
      village_name: p.village_name ?? '', district_name: p.district_name ?? '', city_name: p.city_name ?? '', province_name: p.province_name ?? '',
      postal_code: p.postal_code ?? '', phone: p.phone ?? '', whatsapp_no: p.whatsapp_no ?? '', email: p.email ?? '',
      guardian_name: p.guardian_name ?? '', guardian_relation: p.guardian_relation ?? '', guardian_phone: p.guardian_phone ?? '',
      allergy_summary: p.allergy_summary ?? '', rfid_tag: p.rfid_tag ?? '', is_vip: p.is_vip,
    });
    if (this.canEdit()) this.form.enable();
    else this.form.disable();
  }

  private loadRelated(id: number): void {
    this.api.get<Insurance[]>(`/patients/${id}/insurances`).subscribe({ next: (l) => this.insurances.set(l), error: () => this.insurances.set([]) });
    this.api.get<Attachment[]>('/attachments', { owner_table: 'patients', owner_id: id }).subscribe({ next: (l) => this.attachments.set(l), error: () => this.attachments.set([]) });
    if (this.auth.has('pasien.view')) {
      this.api.get<OCRDocument[]>(`/patients/${id}/ocr-documents`).subscribe({ next: (l) => this.ocrDocs.set(l), error: () => this.ocrDocs.set([]) });
    }
  }

  private body(ignoreDuplicates: boolean) {
    const v = this.form.getRawValue();
    return {
      medical_record_no: this.editing() ? null : blank(v.medical_record_no),
      nik: blank(v.nik), bpjs_card_no: blank(v.bpjs_card_no), ihs_patient_id: blank(v.ihs_patient_id), full_name: v.full_name,
      gender: v.gender, birth_place: blank(v.birth_place), birth_date: v.birth_date, blood_type: v.blood_type || null, rhesus: v.rhesus || null,
      religion: v.religion || null, marital_status: v.marital_status || null, education: v.education || null, occupation: blank(v.occupation),
      nationality: blank(v.nationality), mother_name: blank(v.mother_name), address: blank(v.address), rt: blank(v.rt), rw: blank(v.rw),
      village_name: blank(v.village_name), district_name: blank(v.district_name), city_name: blank(v.city_name), province_name: blank(v.province_name),
      postal_code: blank(v.postal_code), phone: blank(v.phone), whatsapp_no: blank(v.whatsapp_no), email: blank(v.email),
      guardian_name: blank(v.guardian_name), guardian_relation: blank(v.guardian_relation), guardian_phone: blank(v.guardian_phone),
      allergy_summary: blank(v.allergy_summary), rfid_tag: blank(v.rfid_tag), is_vip: !!v.is_vip, ignore_duplicates: ignoreDuplicates,
    };
  }

  protected save(ignoreDuplicates: boolean): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.tab.set('data');
      return;
    }
    const current = this.editing();
    const body = this.body(ignoreDuplicates);
    const req$ = current ? this.api.put<Patient>(`/patients/${current.id}`, body) : this.api.post<Patient>('/patients', body);
    this.saving.set(true);
    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.dupOpen.set(false);
        this.toast.success(current ? 'Data pasien diperbarui' : `Pasien terdaftar dengan No. RM ${saved.medical_record_no}`);
        this.table().reload();
        this.fillForm(saved);
        this.loadRelated(saved.id);
        if (!current) this.saveOcrPending(saved.id);
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const data = e.data as DuplicateCheck | undefined;
        if (e.status === 409 && data?.matches) {
          this.dup.set(data);
          this.dupFromSave.set(true);
          this.dupOpen.set(true);
          return;
        }
        const rest = applyServerErrors(this.form, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected checkDuplicates(): void {
    const v = this.form.getRawValue();
    if (!v.full_name || !v.birth_date) {
      this.toast.warning('Isi nama dan tanggal lahir terlebih dahulu');
      return;
    }
    this.api
      .post<DuplicateCheck>('/patients/check-duplicates', {
        except_id: this.editing()?.id ?? 0, full_name: v.full_name, birth_date: v.birth_date, gender: v.gender,
        nik: blank(v.nik), bpjs_card_no: blank(v.bpjs_card_no), phone: blank(v.phone),
      })
      .subscribe({
        next: (r) => {
          this.dup.set(r);
          this.dupFromSave.set(false);
          this.dupOpen.set(true);
        },
        error: (e: ApiError) => this.toast.error(e.message),
      });
  }

  protected useExisting(p: Patient): void {
    this.dupOpen.set(false);
    this.openEdit(p);
  }

  protected afterMerge(): void {
    const e = this.editing();
    this.table().reload();
    if (e) this.openEdit(e);
  }

  protected toggleStatus(): void {
    const e = this.editing();
    if (!e) return;
    const status = e.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    this.api.patch<Patient>(`/patients/${e.id}/status`, { status }).subscribe({
      next: (p) => {
        this.toast.success(`Pasien ${status === 'AKTIF' ? 'diaktifkan' : 'dinonaktifkan'}`);
        this.fillForm(p);
        this.table().reload();
      },
      error: (err: ApiError) => this.toast.error(err.message),
    });
  }

  protected openDeceased(): void {
    this.deceasedAt.setValue(nowLocalInput());
    this.deceasedOpen.set(true);
  }

  protected async markDeceased(): Promise<void> {
    const e = this.editing();
    if (!e || !this.deceasedAt.value) return;
    const ok = await this.confirm.ask({ title: 'Tandai meninggal?', message: `${e.full_name} tidak dapat didaftarkan kunjungan baru setelah ini.`, variant: 'danger' });
    if (!ok) return;
    this.api.post<Patient>(`/patients/${e.id}/deceased`, { deceased_at: this.deceasedAt.value }).subscribe({
      next: (p) => {
        this.deceasedOpen.set(false);
        this.toast.success('Status meninggal dicatat');
        this.fillForm(p);
        this.table().reload();
      },
      error: (err: ApiError) => this.toast.error(err.message),
    });
  }

  protected async remove(): Promise<void> {
    const e = this.editing();
    if (!e) return;
    const ok = await this.confirm.ask({ title: 'Hapus pasien?', message: `${e.full_name} (${e.medical_record_no}) akan dihapus. Hanya pasien tanpa riwayat kunjungan yang dapat dihapus.`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/patients/${e.id}`).subscribe({
      next: () => {
        this.toast.success('Pasien dihapus');
        this.formOpen.set(false);
        this.table().reload();
      },
      error: (err: ApiError) => this.toast.error(err.message),
    });
  }

  // ------------------------------------------------------------ OCR

  protected openOcr(): void {
    this.ocrResult.set(null);
    this.ocrText.setValue('');
    this.ocrType.setValue('KTP');
    this.ocrOpen.set(true);
  }

  protected parseOcr(): void {
    const text = (this.ocrText.value ?? '').trim();
    if (text.length < 10) {
      this.toast.warning('Teks OCR terlalu pendek');
      return;
    }
    this.ocrParsing.set(true);
    this.api.post<OCRParse>('/patients/ocr/parse', { doc_type: this.ocrType.value, raw_text: text }).subscribe({
      next: (r) => {
        this.ocrParsing.set(false);
        this.ocrResult.set(r);
      },
      error: (e: ApiError) => {
        this.ocrParsing.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected applyOcr(): void {
    const r = this.ocrResult();
    if (!r) return;
    const pending = { doc_type: this.ocrType.value ?? 'KTP', raw_text: this.ocrText.value ?? '', result: r };
    const current = this.editing();
    if (current) {
      this.ocrSaving.set(true);
      this.saveOcr(current.id, pending, () => {
        this.ocrSaving.set(false);
        this.ocrOpen.set(false);
      });
      return;
    }
    const patch: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.fields)) {
      if (k in this.form.controls) patch[k] = v;
    }
    this.form.patchValue(patch);
    this.form.markAllAsTouched();
    this.ocrPending.set(pending);
    this.ocrOpen.set(false);
    this.toast.info('Data OCR diterapkan. Periksa kembali sebelum menyimpan.');
  }

  private saveOcrPending(patientId: number): void {
    const p = this.ocrPending();
    if (!p) return;
    this.ocrPending.set(null);
    this.saveOcr(patientId, p);
  }

  private saveOcr(patientId: number, p: { doc_type: string; raw_text: string; result: OCRParse }, done?: () => void): void {
    this.api
      .post(`/patients/${patientId}/ocr-documents`, { doc_type: p.doc_type, raw_text: p.raw_text, fields: p.result.fields, confidence: p.result.confidence })
      .subscribe({
        next: () => {
          done?.();
          this.toast.success('Dokumen OCR disimpan ke data pasien');
          this.loadRelated(patientId);
        },
        error: (e: ApiError) => {
          done?.();
          this.toast.error(e.message);
        },
      });
  }

  // ------------------------------------------------------------ Penjamin

  protected openInsurance(row: Insurance | null): void {
    this.insEditing.set(row);
    this.insForm.reset({
      payer_id: row?.payer?.id ?? null, card_no: row?.card_no ?? '', policy_no: row?.policy_no ?? '', member_class: row?.member_class ?? '',
      holder_name: row?.holder_name ?? '', relation: row?.relation ?? '', valid_from: row?.valid_from ?? '', valid_to: row?.valid_to ?? '',
      is_primary: row?.is_primary ?? this.insurances().length === 0, is_active: row?.is_active ?? true,
    });
    this.insOpen.set(true);
  }

  protected saveInsurance(): void {
    const p = this.editing();
    if (!p) return;
    if (this.insForm.invalid) {
      this.insForm.markAllAsTouched();
      return;
    }
    const v = this.insForm.getRawValue();
    const body = {
      payer_id: v.payer_id, card_no: v.card_no, policy_no: blank(v.policy_no), member_class: blank(v.member_class), holder_name: blank(v.holder_name),
      relation: blank(v.relation), valid_from: blank(v.valid_from), valid_to: blank(v.valid_to), is_primary: !!v.is_primary, is_active: !!v.is_active,
    };
    const row = this.insEditing();
    const req$ = row ? this.api.put(`/patients/${p.id}/insurances/${row.id}`, body) : this.api.post(`/patients/${p.id}/insurances`, body);
    this.insSaving.set(true);
    req$.subscribe({
      next: () => {
        this.insSaving.set(false);
        this.insOpen.set(false);
        this.toast.success('Penjamin disimpan');
        this.loadRelated(p.id);
        this.api.get<Patient>(`/patients/${p.id}`).subscribe((fresh) => this.editing.set(fresh));
      },
      error: (e: ApiError) => {
        this.insSaving.set(false);
        const rest = applyServerErrors(this.insForm, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected async removeInsurance(row: Insurance): Promise<void> {
    const p = this.editing();
    if (!p) return;
    const ok = await this.confirm.ask({ title: 'Hapus penjamin?', message: `${row.payer?.name} - ${row.card_no}`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/patients/${p.id}/insurances/${row.id}`).subscribe({
      next: () => {
        this.toast.success('Penjamin dihapus');
        this.loadRelated(p.id);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ------------------------------------------------------------ Lampiran

  protected upload(): void {
    const p = this.editing();
    const files = this.pendingFiles();
    if (!p || !files.length) return;
    this.uploading.set(true);
    let remaining = files.length;
    let failed = 0;
    const finish = () => {
      if (--remaining > 0) return;
      this.uploading.set(false);
      this.pendingFiles.set([]);
      if (failed < files.length) this.toast.success(`${files.length - failed} berkas diunggah`);
      this.loadRelated(p.id);
    };
    for (const f of files) {
      const fd = new FormData();
      fd.append('owner_table', 'patients');
      fd.append('owner_id', String(p.id));
      fd.append('category', this.attachmentCategory.value ?? 'LAINNYA');
      fd.append('file', f, f.name);
      this.api.upload<Attachment>('/attachments', fd).subscribe({
        next: () => finish(),
        error: (e: ApiError) => {
          failed++;
          this.toast.error(`${f.name}: ${e.message}`);
          finish();
        },
      });
    }
  }

  protected openAttachment(a: Attachment): void {
    const win = window.open('', '_blank');
    this.api.getBlob(`/attachments/${a.id}/download`).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        if (win) win.location.href = url;
        else window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: (e: ApiError) => {
        win?.close();
        this.toast.error(e.message);
      },
    });
  }

  protected async removeAttachment(a: Attachment): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus lampiran?', message: a.file_name, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/attachments/${a.id}`).subscribe({
      next: () => {
        this.toast.success('Lampiran dihapus');
        const p = this.editing();
        if (p) this.loadRelated(p.id);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ------------------------------------------------------------ Gelang

  protected openWristband(row: Patient): void {
    this.bandPatient.set(row);
    this.band.set(null);
    this.bandColor.setValue(row.gender === 'P' ? 'PINK' : 'BIRU');
    this.bandRfid.setValue(row.rfid_tag ?? '');
    this.bandOpen.set(true);
  }

  protected printBand(): void {
    const p = this.bandPatient();
    if (!p) return;
    this.bandPrinting.set(true);
    this.api.post<Wristband>(`/patients/${p.id}/wristbands`, { band_color: this.bandColor.value, rfid_tag: blank(this.bandRfid.value) }).subscribe({
      next: (w) => {
        this.bandPrinting.set(false);
        this.band.set(w);
        // Beri waktu render barcode sebelum dialog cetak browser dibuka.
        setTimeout(() => window.print(), 150);
      },
      error: (e: ApiError) => {
        this.bandPrinting.set(false);
        this.toast.error(e.message);
      },
    });
  }
}
