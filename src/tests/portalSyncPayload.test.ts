import { describe, expect, it } from 'vitest';
import { buildPortalSyncPayload } from '../../supabase/functions/portal-sync/portalSyncPayload.ts';

const students = [
  {
    id: 's-1',
    nisn: '0012345678',
    nis: '2019001',
    full_name: '  Ahmad   Fauzi ',
    class_id: 'c-9',
    is_active: false,
    updated_at: '2026-06-30T00:00:00Z'
  },
  {
    id: 's-2',
    nisn: null,
    nis: '2026002',
    full_name: 'Bunga Lestari',
    class_id: 'c-7',
    is_active: true,
    updated_at: '2026-07-01T00:00:00Z'
  }
];

describe('payload sinkron portal', () => {
  it('hanya memuat identitas dasar, status, mutasi, dan prestasi', () => {
    const payload = buildPortalSyncPayload({
      students,
      classes: [
        { id: 'c-9', name: '9A' },
        { id: 'c-7', name: '7B' }
      ],
      mutations: [
        { student_id: 's-1', kind: 'lulus', effective_date: '2026-06-30', note: 'Lulus' },
        { student_id: 's-1', kind: 'masuk', effective_date: '2023-07-15', note: '' }
      ],
      achievements: [
        { student_id: 's-1', title: 'Juara 1 Lomba', level: 'kabupaten', issuer: 'Dinas', achieved_on: '2025-05-01' }
      ],
      graduations: [{ student_id: 's-1', graduation_year: '2026' }],
      generatedAt: '2026-12-20T00:00:00Z'
    });
    expect(payload.version).toBe(1);
    expect(payload.source).toBe('SiKANDA-45-3');
    expect(payload.students.map((item) => item.fullName)).toEqual(['Ahmad Fauzi', 'Bunga Lestari']);
    expect(payload.students[0]).toMatchObject({
      sourceId: 's-1',
      className: '9A',
      status: 'alumni',
      graduationYear: '2026'
    });
    expect(payload.students[0].mutations[0]).toMatchObject({ kind: 'lulus', effectiveDate: '2026-06-30' });
    expect(payload.students[0].achievements[0]).toMatchObject({ title: 'Juara 1 Lomba', level: 'kabupaten' });
    expect(payload.students[1]).toMatchObject({ status: 'aktif', className: '7B', graduationYear: null });
  });

  it('tidak pernah membawa data pribadi (NIK, alamat, telepon, orang tua, kesehatan, nilai, kehadiran)', () => {
    const payload = buildPortalSyncPayload({
      students: [
        {
          ...students[1],
          // properti tambahan yang mungkin muncul dari select('*') harus diabaikan
          portal_email: 'rahasia@contoh.id',
          nik: '3524xxxx',
          address: 'Jl. Rahasia',
          phone: '0812',
          parent_name: 'Orang Tua',
          blood_type: 'O'
        } as unknown as typeof students[1]
      ],
      classes: []
    });
    const text = JSON.stringify(payload);
    for (const forbidden of ['rahasia@contoh.id', '3524xxxx', 'Jl. Rahasia', '0812', 'Orang Tua', '"blood_type"', 'score', 'attendance']) {
      expect(text).not.toContain(forbidden);
    }
    expect(Object.keys(payload.students[0]).sort()).toEqual(
      ['achievements', 'className', 'fullName', 'graduationYear', 'mutations', 'nis', 'nisn', 'sourceId', 'status', 'updatedAt'].sort()
    );
  });

  it('siswa nonaktif tanpa kelulusan berstatus nonaktif, dan payload stabil untuk upsert', () => {
    const base = {
      students: [{ ...students[1], is_active: false }],
      classes: [],
      generatedAt: '2026-12-20T00:00:00Z'
    };
    expect(buildPortalSyncPayload(base).students[0].status).toBe('nonaktif');
    expect(buildPortalSyncPayload(base)).toEqual(buildPortalSyncPayload(base));
  });
});
