import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/AdminLayout';
import { homeFor } from './lib/access';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ApkInstallBanner } from './components/ApkInstallBanner';
import { TeacherLayout } from './components/TeacherLayout';
import { LoadingState } from './components/ui';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { SchoolSettingsProvider } from './hooks/useSchoolSettings';
import { supabaseConfig } from './lib/env';
import { LoginPage } from './pages/LoginPage';
import { SetupPage } from './pages/SetupPage';
import { StudioLayout } from './pages/admin/StudioLayout';
import { DataIndukLayout } from './pages/admin/DataIndukLayout';
import { PresensiLayout } from './pages/admin/PresensiLayout';
import { KegiatanUjianLayout } from './pages/admin/KegiatanUjianLayout';

/**
 * Halaman dimuat sesuai kebutuhan (code splitting): bundel awal tetap ringan
 * di HP, dan service worker PWA tetap menyimpan semua potongan untuk offline.
 */
function lazyPage<T>(loader: () => Promise<T>, name: keyof T & string) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[name] as ComponentType<any> };
  });
}

const AcademicYearsPage = lazyPage(() => import('./pages/admin/AcademicYearsPage'), 'AcademicYearsPage');
const ActivitiesPage = lazyPage(() => import('./pages/admin/ActivitiesPage'), 'ActivitiesPage');
const PresensiKelasPage = lazyPage(() => import('./pages/admin/PresensiKelasPage'), 'PresensiKelasPage');
const PresensiKegiatanPage = lazyPage(() => import('./pages/admin/PresensiKegiatanPage'), 'PresensiKegiatanPage');
const PresensiRekapPage = lazyPage(() => import('./pages/admin/PresensiRekapPage'), 'PresensiRekapPage');
const AdministrasiPage = lazyPage(() => import('./pages/admin/AdministrasiPage'), 'AdministrasiPage');
const LegalReferencesPage = lazyPage(() => import('./pages/admin/LegalReferencesPage'), 'LegalReferencesPage');
const AcademicPage = lazyPage(() => import('./pages/admin/AcademicPage'), 'AcademicPage');
const KurikulumPage = lazyPage(() => import('./pages/admin/KurikulumPage'), 'KurikulumPage');
const SiasPage = lazyPage(() => import('./pages/admin/SiasPage'), 'SiasPage');
const SiproksPage = lazyPage(() => import('./pages/admin/SiproksPage'), 'SiproksPage');
const EducationCalendarPage = lazyPage(() => import('./pages/admin/EducationCalendarPage'), 'EducationCalendarPage');
const StudentRecordPage = lazyPage(() => import('./pages/admin/StudentRecordPage'), 'StudentRecordPage');
const StudentScoresPage = lazyPage(() => import('./pages/admin/StudentScoresPage'), 'StudentScoresPage');
const SiasDocumentsPage = lazyPage(() => import('./pages/admin/SiasDocumentsPage'), 'SiasDocumentsPage');
const ClassesPage = lazyPage(() => import('./pages/admin/ClassesPage'), 'ClassesPage');
const DashboardPage = lazyPage(() => import('./pages/admin/DashboardPage'), 'DashboardPage');
const QrCodesPage = lazyPage(() => import('./pages/admin/QrCodesPage'), 'QrCodesPage');
const CertificatesPage = lazyPage(() => import('./pages/admin/CertificatesPage'), 'CertificatesPage');
const DesignStudioPage = lazyPage(() => import('./pages/admin/DesignStudioPage'), 'DesignStudioPage');
const ExamsPage = lazyPage(() => import('./pages/admin/ExamsPage'), 'ExamsPage');
const SettingsPage = lazyPage(() => import('./pages/admin/SettingsPage'), 'SettingsPage');
const StudentsPage = lazyPage(() => import('./pages/admin/StudentsPage'), 'StudentsPage');
const TeachersPage = lazyPage(() => import('./pages/admin/TeachersPage'), 'TeachersPage');
const HistoryPage = lazyPage(() => import('./pages/teacher/HistoryPage'), 'HistoryPage');
const HomePage = lazyPage(() => import('./pages/teacher/HomePage'), 'HomePage');
const ProfilePage = lazyPage(() => import('./pages/teacher/ProfilePage'), 'ProfilePage');
const ScannerPage = lazyPage(() => import('./pages/teacher/ScannerPage'), 'ScannerPage');
const ClassAttendancePage = lazyPage(() => import('./pages/teacher/ClassAttendancePage'), 'ClassAttendancePage');
const SyncPage = lazyPage(() => import('./pages/teacher/SyncPage'), 'SyncPage');
const JadwalSayaPage = lazyPage(() => import('./pages/teacher/JadwalSayaPage'), 'JadwalSayaPage');

/**
 * Aplikasi selalu mengikuti orientasi sensor perangkat (rotasi otomatis HP).
 * Bingkai potret/lanskap manual lama dihapus agar seluruh halaman ikut berputar
 * saat mode auto-rotate HP menyala.
 */
function OrientationFrame({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function RootRedirect() {
  const { profile, loading } = useAuth();
  if (loading) return <LoadingState label="Menyiapkan aplikasi…" />;
  if (!profile) {
    // Pertahankan query SSO callback (code/state) saat dialihkan ke login.
    const search = typeof window !== 'undefined' ? window.location.search : '';
    return <Navigate to={`/login${search}`} replace />;
  }
  return <Navigate to={homeFor(profile)} replace />;
}

export default function App() {
  if (!supabaseConfig.configured) return <SetupPage />;

  return (
    <AuthProvider>
      <SchoolSettingsProvider>
        <OrientationFrame>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Suspense fallback={<LoadingState label="Memuat halaman…" />}>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />

            <Route element={<ProtectedRoute roles={['administrator', 'teacher']} staffAccess />}>
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="data" element={<DataIndukLayout />}>
                  <Route index element={<Navigate to="siswa" replace />} />
                  <Route path="siswa" element={<StudentsPage />} />
                  <Route path="guru" element={<TeachersPage />} />
                  <Route path="kelas" element={<ClassesPage />} />
                  <Route path="tahun" element={<AcademicYearsPage />} />
                </Route>
                <Route path="students" element={<Navigate to="/admin/data/siswa" replace />} />
                <Route path="teachers" element={<Navigate to="/admin/data/guru" replace />} />
                <Route path="classes" element={<Navigate to="/admin/data/kelas" replace />} />
                <Route path="academic-years" element={<Navigate to="/admin/data/tahun" replace />} />
                <Route path="sias" element={<SiasPage />} />
                <Route path="sias/dokumen" element={<SiasDocumentsPage />} />
                <Route path="sias/buku-induk" element={<StudentRecordPage />} />
                <Route path="sias/buku-induk/nilai" element={<StudentScoresPage />} />
                <Route path="administrasi" element={<AdministrasiPage />} />
                <Route path="sias/regulasi" element={<LegalReferencesPage />} />
                <Route path="siproks" element={<SiproksPage />} />
                <Route path="kalender" element={<EducationCalendarPage />} />
                <Route path="academic" element={<AcademicPage />} />
                <Route path="kurikulum" element={<KurikulumPage />} />
                <Route path="studio" element={<StudioLayout />}>
                  <Route index element={<Navigate to="kartu" replace />} />
                  <Route path="kartu" element={<QrCodesPage />} />
                  <Route path="sertifikat" element={<CertificatesPage />} />
                  <Route path="pustaka" element={<DesignStudioPage />} />
                </Route>
                <Route path="qr-codes" element={<Navigate to="/admin/studio/kartu" replace />} />
                <Route path="certificates" element={<Navigate to="/admin/studio/sertifikat" replace />} />
                <Route path="design-studio" element={<Navigate to="/admin/studio/pustaka" replace />} />
                <Route path="kegiatan-ujian" element={<KegiatanUjianLayout />}>
                  <Route index element={<Navigate to="ujian" replace />} />
                  <Route path="ujian" element={<ExamsPage />} />
                  <Route path="kegiatan" element={<ActivitiesPage />} />
                </Route>
                <Route path="exams" element={<Navigate to="/admin/kegiatan-ujian/ujian" replace />} />
                <Route path="activities" element={<Navigate to="/admin/kegiatan-ujian/kegiatan" replace />} />
                <Route path="presensi" element={<PresensiLayout />}>
                  <Route index element={<Navigate to="kelas" replace />} />
                  <Route path="kelas" element={<PresensiKelasPage />} />
                  <Route path="kegiatan" element={<PresensiKegiatanPage />} />
                  <Route path="rekap" element={<PresensiRekapPage />} />
                  <Route path="masuk" element={<Navigate to="kelas" replace />} />
                  <Route path="pulang" element={<Navigate to="kelas" replace />} />
                </Route>
                <Route path="check-in" element={<Navigate to="/admin/presensi/kelas" replace />} />
                <Route path="check-out" element={<Navigate to="/admin/presensi/kelas" replace />} />
                <Route path="recap" element={<Navigate to="/admin/presensi/rekap" replace />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="profile" element={<Navigate to="/admin/settings?tab=akun" replace />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['teacher']} />}>
              <Route path="/teacher" element={<TeacherLayout />}>
                <Route index element={<HomePage />} />
                <Route path="scanner" element={<ScannerPage />} />
                <Route path="presensi-kelas" element={<ClassAttendancePage />} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="jadwal" element={<JadwalSayaPage />} />
                <Route path="sync" element={<SyncPage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
        <ApkInstallBanner />
        </OrientationFrame>
      </SchoolSettingsProvider>
    </AuthProvider>
  );
}
