import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/guards/auth.guard';
import { permissionGuard } from './core/guards/permission.guard';
import { AuthService } from './core/services/auth.service';
import { MainLayoutComponent } from './layout/main-layout.component';

/** User dengan password sementara wajib menggantinya sebelum membuka halaman lain. */
const passwordChangedGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.mustChangePassword() ? inject(Router).createUrlTree(['/akun/password']) : true;
};

const perm = (...permissions: string[]) => ({ canActivate: [permissionGuard], data: { permissions } });

export const routes: Routes = [
  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage), title: 'Masuk - SIMRS' },
  // Layar display antrean (TV ruang tunggu) tanpa sidebar/topbar.
  {
    path: 'display/antrean',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['antrean.view'] },
    loadComponent: () => import('./features/front-office/queue-display.page').then((m) => m.QueueDisplayPage),
    title: 'Display Antrean',
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'akun/password', loadComponent: () => import('./features/auth/change-password.page').then((m) => m.ChangePasswordPage), title: 'Ubah Password' },
      {
        path: '',
        canActivateChild: [passwordChangedGuard],
        children: [
          { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage), title: 'Dashboard' },

          // Administrasi sistem
          { path: 'admin/user', ...perm('user.view'), loadComponent: () => import('./features/admin/users.page').then((m) => m.UsersPage), title: 'Manajemen User' },
          { path: 'admin/role', ...perm('role.view'), loadComponent: () => import('./features/admin/roles.page').then((m) => m.RolesPage), title: 'Role & Permission' },

          // HRIS (Fase 3)
          { path: 'hris/pegawai', ...perm('pegawai.view'), loadComponent: () => import('./features/hris/employees.page').then((m) => m.EmployeesPage), title: 'Data Pegawai' },
          { path: 'hris/kredensial', ...perm('kredensial.view'), loadComponent: () => import('./features/hris/credentials.page').then((m) => m.CredentialsPage), title: 'Kredensial STR/SIP' },
          { path: 'hris/shift', ...perm('shift.view', 'presensi.view'), loadComponent: () => import('./features/hris/shift.page').then((m) => m.ShiftPage), title: 'Shift & Presensi' },
          { path: 'hris/gaji-dokter', ...perm('gaji_dokter.view', 'jasa_medis.view'), loadComponent: () => import('./features/hris/doctor-salary.page').then((m) => m.DoctorSalaryPage), title: 'Gaji Dokter' },
          { path: 'hris/remunerasi', ...perm('remunerasi.view'), loadComponent: () => import('./features/hris/remuneration.page').then((m) => m.RemunerationPage), title: 'Remunerasi' },

          // Front Office & ADT (Fase 4A)
          { path: 'front-office/pasien', ...perm('pasien.view'), loadComponent: () => import('./features/front-office/patients.page').then((m) => m.PatientsPage), title: 'Data Pasien' },
          { path: 'front-office/booking', ...perm('booking.view'), loadComponent: () => import('./features/front-office/booking.page').then((m) => m.BookingPage), title: 'Booking' },
          { path: 'front-office/antrean', ...perm('antrean.view'), loadComponent: () => import('./features/front-office/queue.page').then((m) => m.QueuePage), title: 'Antrean' },
          { path: 'front-office/registrasi', ...perm('registrasi.view'), loadComponent: () => import('./features/front-office/registration.page').then((m) => m.RegistrationPage), title: 'Registrasi Kunjungan' },
          { path: 'front-office/adt', ...perm('adt.view'), loadComponent: () => import('./features/front-office/adt.page').then((m) => m.AdtPage), title: 'ADT & Peta Bed' },
          { path: 'front-office/customer-care', ...perm('customer_care.view'), loadComponent: () => import('./features/front-office/customer-care.page').then((m) => m.CustomerCarePage), title: 'Customer Care' },
          { path: 'poliklinik/jadwal', ...perm('jadwal_dokter.view'), loadComponent: () => import('./features/front-office/doctor-schedule.page').then((m) => m.DoctorSchedulePage), title: 'Jadwal Dokter' },

          // Pelayanan klinis (Fase 4B)
          { path: 'klinis/nurse-station', ...perm('rme.view'), loadComponent: () => import('./features/clinical/nurse-station/nurse-station.page').then((m) => m.NurseStationPage), title: 'Nurse Station' },
          { path: 'klinis/poliklinik', ...perm('rme.view'), loadComponent: () => import('./features/clinical/poliklinik/poliklinik.page').then((m) => m.PoliklinikPage), title: 'Pemeriksaan Dokter' },
          { path: 'klinis/supervisi-ppds', ...perm('rme.verify'), loadComponent: () => import('./features/clinical/supervisi-ppds/supervisi-ppds.page').then((m) => m.SupervisiPpdsPage), title: 'Supervisi PPDS' },
          { path: 'klinis/igd', ...perm('igd.view'), loadComponent: () => import('./features/clinical/igd/igd.page').then((m) => m.IgdPage), title: 'IGD & Triase' },
          { path: 'klinis/rawat-inap', ...perm('ranap.view'), loadComponent: () => import('./features/clinical/rawat-inap/rawat-inap.page').then((m) => m.RawatInapPage), title: 'Rawat Inap' },
          { path: 'klinis/icu', ...perm('icu.view'), loadComponent: () => import('./features/clinical/icu/icu.page').then((m) => m.IcuPage), title: 'ICU / NICU / PICU' },

          // Penunjang (Fase 4B)
          { path: 'penunjang/kamar-operasi', ...perm('operasi.view'), loadComponent: () => import('./features/support/kamar-operasi/kamar-operasi.page').then((m) => m.KamarOperasiPage), title: 'Kamar Operasi' },
          { path: 'penunjang/laboratorium', ...perm('lab.view'), loadComponent: () => import('./features/support/laboratorium/laboratorium.page').then((m) => m.LaboratoriumPage), title: 'Laboratorium & Bank Darah' },
          { path: 'penunjang/radiologi', ...perm('radiologi.view'), loadComponent: () => import('./features/support/radiologi/radiologi.page').then((m) => m.RadiologiPage), title: 'Radiologi' },
          { path: 'penunjang/gizi', ...perm('gizi.view'), loadComponent: () => import('./features/support/gizi/gizi.page').then((m) => m.GiziPage), title: 'Diet Pasien (Gizi)' },

          { path: 'forbidden', loadComponent: () => import('./features/errors/error.pages').then((m) => m.ForbiddenPage), title: 'Akses ditolak' },
          { path: '**', loadComponent: () => import('./features/errors/error.pages').then((m) => m.NotFoundPage), title: 'Belum tersedia' },
        ],
      },
    ],
  },
];
