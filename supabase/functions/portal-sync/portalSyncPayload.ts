/**
 * Kontrak payload sinkron SiKANDA -> website portal (SEARAH, baca-saja di website).
 * Modul murni: dipakai Edge Function dan diuji di aplikasi.
 *
 * PRIVASI: hanya identitas dasar, status alumni, mutasi ringkas, dan prestasi
 * yang dipublikasikan. NIK/KK/akta/alamat/telepon/orang tua/kesehatan/nilai/
 * kehadiran TIDAK PERNAH dimasukkan ke payload.
 */

export interface PortalSyncStudentInput {
  id: string;
  nisn: string | null;
  nis: string | null;
  full_name: string;
  class_id: string | null;
  is_active: boolean;
  updated_at?: string | null;
}

export interface PortalSyncMutationInput {
  student_id: string;
  kind: string;
  effective_date: string;
  note?: string | null;
}

export interface PortalSyncAchievementInput {
  student_id: string;
  title: string;
  level: string;
  issuer?: string | null;
  achieved_on: string;
}

export interface PortalSyncGraduationInput {
  student_id: string;
  graduation_year: string;
}

export interface PortalSyncPayload {
  version: 1;
  source: 'SiKANDA-45-3';
  generatedAt: string;
  students: Array<{
    sourceId: string;
    nisn: string | null;
    nis: string | null;
    fullName: string;
    className: string | null;
    status: 'aktif' | 'alumni' | 'nonaktif';
    graduationYear: string | null;
    mutations: Array<{ kind: string; effectiveDate: string; note: string }>;
    achievements: Array<{ title: string; level: string; issuer: string; achievedOn: string }>;
    updatedAt: string;
  }>;
}

const clean = (value: unknown, max = 200): string => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Menyusun payload portal. Hanya kolom yang diizinkan diambil dari input;
 * properti lain pada objek siswa (mis. portal_email) diabaikan.
 */
export function buildPortalSyncPayload(input: {
  students: PortalSyncStudentInput[];
  classes: Array<{ id: string; name: string }>;
  mutations?: PortalSyncMutationInput[];
  achievements?: PortalSyncAchievementInput[];
  graduations?: PortalSyncGraduationInput[];
  generatedAt?: string;
}): PortalSyncPayload {
  const classNameById = new Map(input.classes.map((item) => [item.id, item.name]));
  const graduationByStudent = new Map(input.graduations?.map((item) => [item.student_id, item.graduation_year]) ?? []);
  const mutationsByStudent = new Map<string, PortalSyncMutationInput[]>();
  for (const mutation of input.mutations ?? []) {
    const list = mutationsByStudent.get(mutation.student_id) ?? [];
    list.push(mutation);
    mutationsByStudent.set(mutation.student_id, list);
  }
  const achievementsByStudent = new Map<string, PortalSyncAchievementInput[]>();
  for (const achievement of input.achievements ?? []) {
    const list = achievementsByStudent.get(achievement.student_id) ?? [];
    list.push(achievement);
    achievementsByStudent.set(achievement.student_id, list);
  }

  const students = input.students
    .map((student) => {
      const mutations = mutationsByStudent.get(student.id) ?? [];
      const graduationYear = graduationByStudent.get(student.id) ?? null;
      const isAlumni = Boolean(graduationYear) || mutations.some((item) => item.kind === 'lulus');
      return {
        sourceId: student.id,
        nisn: student.nisn ? clean(student.nisn, 20) : null,
        nis: student.nis ? clean(student.nis, 20) : null,
        fullName: clean(student.full_name),
        className: student.class_id ? classNameById.get(student.class_id) ?? null : null,
        status: student.is_active ? ('aktif' as const) : isAlumni ? ('alumni' as const) : ('nonaktif' as const),
        graduationYear: isAlumni ? graduationYear ?? '' : null,
        mutations: mutations
          .map((item) => ({ kind: clean(item.kind, 30), effectiveDate: clean(item.effective_date, 10), note: clean(item.note, 200) }))
          .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
          .slice(0, 20),
        achievements: (achievementsByStudent.get(student.id) ?? [])
          .map((item) => ({
            title: clean(item.title),
            level: clean(item.level, 30),
            issuer: clean(item.issuer, 120),
            achievedOn: clean(item.achieved_on, 10)
          }))
          .sort((a, b) => b.achievedOn.localeCompare(a.achievedOn))
          .slice(0, 20),
        updatedAt: clean(student.updated_at, 30) || new Date(0).toISOString()
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));

  return {
    version: 1,
    source: 'SiKANDA-45-3',
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    students
  };
}
