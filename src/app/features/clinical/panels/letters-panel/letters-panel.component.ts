import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppCheckboxComponent, AppFormInputComponent, AppSelectSearchComponent, AppStatusBadgeComponent, applyServerErrors } from '../../../../shared';
import { FrontOfficeLookupService } from '../../../front-office/front-office-lookup.service';
import { ConsultRow, LETTER_TYPES, LetterRow, PRIORITY_OPTS, fmtDate, fmtDateTime, nz } from '../../clinical.models';

/** Surat kontrol / SPRI / PRB / rujukan balik dan konsul antar-poli/antar-dokter. */
@Component({
  selector: 'app-letters-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppCheckboxComponent, AppFormInputComponent, AppSelectSearchComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './letters-panel.component.html',
  styleUrls: ['../panel-common.css', './letters-panel.component.css'],
})
export class LettersPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  protected readonly fo = inject(FrontOfficeLookupService);

  readonly registrationId = input.required<number>();
  readonly readonly = input(false);

  protected readonly letters = signal<LetterRow[]>([]);
  protected readonly consults = signal<ConsultRow[]>([]);
  protected readonly savingLetter = signal(false);
  protected readonly savingConsult = signal(false);
  protected readonly printLetter = signal<LetterRow | null>(null);
  protected readonly letterTypes = LETTER_TYPES;
  protected readonly urgencies = PRIORITY_OPTS;
  protected readonly fmtDate = fmtDate;
  protected readonly fmt = fmtDateTime;

  protected readonly letterForm = this.fb.group({
    letter_type: this.fb.control<string | null>('KONTROL', Validators.required),
    polyclinic_id: this.fb.control<number | null>(null),
    doctor_id: this.fb.control<number | null>(null),
    planned_date: this.fb.control<string | null>(null),
    diagnosis_text: this.fb.control<string | null>(null),
    bpjs_letter_no: this.fb.control<string | null>(null),
    notes: this.fb.control<string | null>(null),
    remind: this.fb.control(true, { nonNullable: true }),
  });
  protected readonly letterDoctors = this.fo.doctorFetcher(() => this.letterForm.controls.polyclinic_id.value);

  protected readonly consultForm = this.fb.group({
    to_polyclinic_id: this.fb.control<number | null>(null),
    to_doctor_id: this.fb.control<number | null>(null),
    urgency: this.fb.control<string | null>('ROUTINE'),
    reason: this.fb.control<string | null>(null, [Validators.required, Validators.minLength(5)]),
  });
  protected readonly consultDoctors = this.fo.doctorFetcher(() => this.consultForm.controls.to_polyclinic_id.value);

  constructor() {
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    this.api.get<LetterRow[]>(`/emr/registrations/${id}/letters`).subscribe((r) => this.letters.set(r ?? []));
    this.api.get<ConsultRow[]>(`/emr/registrations/${id}/consults`).subscribe((r) => this.consults.set(r ?? []));
  }

  protected createLetter(): void {
    if (this.letterForm.invalid) {
      this.letterForm.markAllAsTouched();
      return;
    }
    const v = this.letterForm.getRawValue();
    const body = {
      letter_type: v.letter_type,
      polyclinic_id: v.polyclinic_id,
      doctor_id: v.doctor_id,
      planned_date: nz(v.planned_date),
      diagnosis_text: nz(v.diagnosis_text),
      bpjs_letter_no: nz(v.bpjs_letter_no),
      notes: nz(v.notes),
      remind: v.letter_type === 'KONTROL' && v.remind,
    };
    this.savingLetter.set(true);
    this.api.post<LetterRow[]>(`/emr/registrations/${this.registrationId()}/letters`, body).subscribe({
      next: (rows) => {
        this.savingLetter.set(false);
        this.letters.set(rows ?? []);
        this.letterForm.reset({ letter_type: 'KONTROL', remind: true });
        this.toast.success('Surat dibuat');
      },
      error: (e: ApiError) => {
        this.savingLetter.set(false);
        applyServerErrors(this.letterForm, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }

  protected print(l: LetterRow): void {
    this.printLetter.set(l);
    setTimeout(() => window.print(), 150);
  }

  protected letterLabel(type: string): string {
    return LETTER_TYPES.find((t) => t.value === type)?.label ?? type;
  }

  protected requestConsult(): void {
    if (this.consultForm.invalid) {
      this.consultForm.markAllAsTouched();
      return;
    }
    const v = this.consultForm.getRawValue();
    if (!v.to_polyclinic_id && !v.to_doctor_id) {
      this.toast.warning('Pilih poliklinik atau dokter tujuan konsul');
      return;
    }
    this.savingConsult.set(true);
    this.api.post<ConsultRow[]>(`/emr/registrations/${this.registrationId()}/consults`, v).subscribe({
      next: (rows) => {
        this.savingConsult.set(false);
        this.consults.set(rows ?? []);
        this.consultForm.reset({ urgency: 'ROUTINE' });
        this.toast.success('Konsul dikirim');
      },
      error: (e: ApiError) => {
        this.savingConsult.set(false);
        applyServerErrors(this.consultForm, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }
}
