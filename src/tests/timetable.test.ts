import { describe, expect, it } from 'vitest';
import {
  buildTimetableRequirements,
  defaultSlotTemplate,
  detectTimetableConflicts,
  generateTimetable,
  isMorningPreferredSubjectName,
  isPjokSubjectName,
  jpProgress,
  parseTimetableImportRows,
  planDefaultSlots,
  slotLabel,
  timetableJpRows,
  timetableLongRows,
  validatePlacement,
  validateTeacherConstraint,
  validateTimeSlot,
  weekdayLabel,
  type TimetableRequirement
} from '../lib/timetable';
import type {
  ClassRow,
  CurriculumEntry,
  Subject,
  TeacherConstraint,
  TeachingAssignment,
  TimeSlot,
  TimetableEntry
} from '../lib/types';

const YEAR = 'year-1';
let seq = 0;
const slot = (over: Partial<TimeSlot>): TimeSlot => ({
  id: `slot-${++seq}`,
  academic_year_id: YEAR,
  day_of_week: 1,
  period_number: 1,
  starts_at: '07:00',
  ends_at: '07:40',
  kind: 'kbm',
  label: '',
  is_active: true,
  created_at: '',
  updated_at: '',
  ...over
});
const kelas = (id: string, name: string, grade: number): ClassRow => ({
  id,
  name,
  grade_level: grade,
  academic_year_id: YEAR,
  homeroom_teacher_id: null,
  capacity: 32
});
const subject = (id: string, name: string): Subject => ({ id, name, code: id, created_at: '' });
const assignment = (over: Partial<TeachingAssignment>): TeachingAssignment => ({
  id: `asg-${++seq}`,
  subject_id: 'mtk',
  class_id: 'c7a',
  teacher_id: 'g-putri',
  academic_year_id: YEAR,
  created_at: '',
  ...over
});
const structure = (subjectId: string, grade: number, jp: number): CurriculumEntry => ({
  id: `ent-${++seq}`,
  academic_year_id: YEAR,
  grade_level: grade,
  subject_id: subjectId,
  subject_name: subjectId,
  jp_per_week: jp,
  group_kind: 'wajib',
  sort_order: 0,
  note: '',
  created_at: '',
  updated_at: ''
});
const entryRow = (over: Partial<TimetableEntry>): TimetableEntry => ({
  id: `tt-${++seq}`,
  academic_year_id: YEAR,
  time_slot_id: 'slot-x',
  class_id: 'c7a',
  subject_id: 'mtk',
  teacher_id: 'g-putri',
  teaching_assignment_id: null,
  note: '',
  created_at: '',
  updated_at: '',
  ...over
});
const constraint = (over: Partial<TeacherConstraint>): TeacherConstraint => ({
  id: `kc-${++seq}`,
  academic_year_id: YEAR,
  teacher_id: 'g-putri',
  day_of_week: null,
  kind: 'day_off',
  value: null,
  created_at: '',
  updated_at: '',
  ...over
});

const classes = [kelas('c7a', '7A', 7), kelas('c7b', '7B', 7), kelas('c8a', '8A', 8)];
const subjects = [subject('mtk', 'Matematika'), subject('bin', 'Bahasa Indonesia'), subject('ipa', 'IPA')];
const names = {
  className: (id: string) => classes.find((c) => c.id === id)?.name ?? id,
  subjectName: (id: string) => subjects.find((s) => s.id === id)?.name ?? id,
  teacherName: (id: string | null) => (id === 'g-putri' ? 'Putri Ayu' : id === 'g-budi' ? 'Budi Santoso' : 'Guru')
};

function smallSchool() {
  seq = 0;
  const slots: TimeSlot[] = [];
  for (const day of [1, 2, 3]) {
    for (let p = 1; p <= 4; p += 1) {
      slots.push(slot({ day_of_week: day, period_number: p, starts_at: `0${6 + p}:00`, ends_at: `0${6 + p}:40` }));
    }
  }
  const entries = [
    structure('mtk', 7, 3),
    structure('bin', 7, 2),
    structure('ipa', 8, 2),
    structure('mtk', 8, 3)
  ];
  const assignments = [
    assignment({ subject_id: 'mtk', class_id: 'c7a', teacher_id: 'g-putri' }),
    assignment({ subject_id: 'bin', class_id: 'c7a', teacher_id: 'g-budi' }),
    assignment({ subject_id: 'mtk', class_id: 'c7b', teacher_id: 'g-putri' }),
    assignment({ subject_id: 'ipa', class_id: 'c8a', teacher_id: 'g-budi' }),
    assignment({ subject_id: 'mtk', class_id: 'c8a', teacher_id: 'g-putri' })
  ];
  const requirements = buildTimetableRequirements({ assignments, classes, subjects, entries, academicYearId: YEAR });
  return { slots, requirements, assignments };
}

describe('generator jadwal otomatis', () => {
  it('menghasilkan jadwal bebas bentrok dengan JP sesuai struktur', () => {
    const { slots, requirements } = smallSchool();
    const result = generateTimetable({ slots, requirements, constraints: [], names, seed: 7 });
    expect(result.complete).toBe(true);
    expect(result.entries).toHaveLength(requirements.reduce((n, r) => n + (r.requiredJp ?? 0), 0));
    const slotIds = new Set(result.entries.map((e) => e.time_slot_id));
    expect(slotIds.size).toBeGreaterThan(0);
    const classSlot = new Set(result.entries.map((e) => `${e.time_slot_id}|${e.class_id}`));
    expect(classSlot.size).toBe(result.entries.length);
    const teacherSlot = new Set(
      result.entries.filter((e) => e.teacher_id).map((e) => `${e.time_slot_id}|${e.teacher_id}`)
    );
    expect(teacherSlot.size).toBe(result.entries.length);
    const asRows: TimetableEntry[] = result.entries.map((e, i) => entryRow({ ...e, id: `ttg-${i}` }));
    expect(jpProgress(requirements, asRows).every((p) => p.status === 'pas')).toBe(true);
    const slotsById = new Map(slots.map((s) => [s.id, s]));
    expect(detectTimetableConflicts(asRows, slotsById, { names, requirements })).toEqual([]);
  });

  it('deterministik untuk benih yang sama', () => {
    const { slots, requirements } = smallSchool();
    const a = generateTimetable({ slots, requirements, constraints: [], seed: 42 });
    const b = generateTimetable({ slots, requirements, constraints: [], seed: 42 });
    expect(a.entries).toEqual(b.entries);
  });

  it('menghormati hari libur dan batas jam guru', () => {
    const { slots, requirements } = smallSchool();
    const constraints: TeacherConstraint[] = [
      constraint({ teacher_id: 'g-putri', day_of_week: 1, kind: 'day_off' }),
      constraint({ teacher_id: 'g-budi', kind: 'not_before', value: 2 }),
      constraint({ teacher_id: 'g-budi', kind: 'max_periods_per_day', value: 2 })
    ];
    const result = generateTimetable({ slots, requirements, constraints, names, seed: 3 });
    const slotsById = new Map(slots.map((s) => [s.id, s]));
    for (const e of result.entries) {
      const s = slotsById.get(e.time_slot_id) as TimeSlot;
      if (e.teacher_id === 'g-putri') expect(s.day_of_week).not.toBe(1);
      if (e.teacher_id === 'g-budi') {
        expect(s.period_number).toBeGreaterThanOrEqual(2);
        const sameDay = result.entries.filter(
          (x) => x.teacher_id === 'g-budi' && slotsById.get(x.time_slot_id)?.day_of_week === s.day_of_week
        );
        expect(sameDay.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('melaporkan kebutuhan yang mustahil: guru kosong, JP belum diatur, dan slot kurang', () => {
    seq = 0;
    const slots = [slot({ day_of_week: 1, period_number: 1 })];
    const reqs: TimetableRequirement[] = [
      {
        assignment: assignment({ teacher_id: null }),
        classId: 'c7a',
        subjectId: 'mtk',
        teacherId: null,
        requiredJp: 3
      },
      {
        assignment: assignment({ subject_id: 'bin' }),
        classId: 'c7a',
        subjectId: 'bin',
        teacherId: 'g-budi',
        requiredJp: null
      },
      {
        assignment: assignment({ subject_id: 'ipa', class_id: 'c8a', teacher_id: 'g-budi' }),
        classId: 'c8a',
        subjectId: 'ipa',
        teacherId: 'g-budi',
        requiredJp: 4
      }
    ];
    const result = generateTimetable({ slots, requirements: reqs, constraints: [], names, seed: 1 });
    expect(result.complete).toBe(false);
    expect(result.entries).toHaveLength(0);
    expect(result.unplaced).toHaveLength(3);
    expect(result.unplaced[0].reason).toContain('belum ditentukan');
    expect(result.unplaced[1].reason).toContain('belum diatur');
    expect(result.unplaced[2].reason).toContain('slot');
  });

  it('slot non-KBM tidak dipakai generator', () => {
    const { slots, requirements } = smallSchool();
    const withBreak: TimeSlot[] = [
      ...slots,
      slot({ id: 'break-1', day_of_week: 1, period_number: 9, kind: 'istirahat', label: 'Istirahat' }),
      slot({ id: 'ceremony-1', day_of_week: 1, period_number: 10, kind: 'upacara', label: 'Upacara' })
    ];
    const result = generateTimetable({ slots: withBreak, requirements, constraints: [] });
    expect(result.entries.some((e) => e.time_slot_id === 'break-1' || e.time_slot_id === 'ceremony-1')).toBe(false);
  });
});

describe('validasi editor manual', () => {
  function ctx() {
    seq = 0;
    const { slots, requirements } = smallSchool();
    const slotsById = new Map(slots.map((s) => [s.id, s]));
    const first = slots[0];
    const existing: TimetableEntry[] = [
      entryRow({ time_slot_id: first.id, class_id: 'c7a', subject_id: 'mtk', teacher_id: 'g-putri' })
    ];
    return { slots, slotsById, first, existing, requirements };
  }

  it('menolak kelas dobel, guru dobel, slot non-KBM, dan JP penuh dengan pesan Indonesia', () => {
    const { slotsById, first, existing, requirements } = ctx();
    expect(
      validatePlacement(
        { time_slot_id: first.id, class_id: 'c7a', subject_id: 'bin', teacher_id: 'g-budi' },
        existing,
        { slot: first, slotsById, requirements, constraints: [], names }
      )
    ).toContain('sudah terjadwal');
    expect(
      validatePlacement(
        { time_slot_id: first.id, class_id: 'c7b', subject_id: 'mtk', teacher_id: 'g-putri' },
        existing,
        { slot: first, slotsById, requirements, constraints: [], names }
      )
    ).toContain('sudah mengajar');
    const breakSlot = slot({ kind: 'istirahat', label: 'Istirahat' });
    expect(
      validatePlacement(
        { time_slot_id: breakSlot.id, class_id: 'c7a', subject_id: 'bin', teacher_id: 'g-budi' },
        existing,
        { slot: breakSlot, slotsById, requirements, constraints: [], names }
      )
    ).toContain('bukan jam pelajaran');
    const full: TimetableEntry[] = [1, 2, 3].map((p) =>
      entryRow({ id: `full-${p}`, time_slot_id: `slot-f${p}`, class_id: 'c7a', subject_id: 'mtk', teacher_id: 'g-putri' })
    );
    const freeSlot = slot({ day_of_week: 3, period_number: 4 });
    expect(
      validatePlacement(
        { time_slot_id: freeSlot.id, class_id: 'c7a', subject_id: 'mtk', teacher_id: 'g-putri' },
        full,
        { slot: freeSlot, slotsById, requirements, constraints: [], names }
      )
    ).toContain('sudah penuh');
  });

  it('menolak penempatan yang melanggar hari libur guru', () => {
    const { slotsById, first, existing, requirements } = ctx();
    const msg = validatePlacement(
      { time_slot_id: first.id, class_id: 'c7b', subject_id: 'bin', teacher_id: 'g-putri' },
      existing,
      {
        slot: first,
        slotsById,
        requirements,
        constraints: [constraint({ teacher_id: 'g-putri', day_of_week: 1, kind: 'day_off' })],
        names
      }
    );
    expect(msg).toContain('libur');
  });

  it('menerima penempatan yang aman', () => {
    const { slots, slotsById, requirements } = ctx();
    const free = slots.find((s) => s.day_of_week === 2 && s.period_number === 3) as TimeSlot;
    expect(
      validatePlacement(
        { time_slot_id: free.id, class_id: 'c7a', subject_id: 'bin', teacher_id: 'g-budi' },
        [],
        { slot: free, slotsById, requirements, constraints: [], names }
      )
    ).toBeNull();
  });

  it('detectTimetableConflicts melaporkan dobel kelas dan guru', () => {
    const { slotsById, first } = ctx();
    const rows = [
      entryRow({ time_slot_id: first.id, class_id: 'c7a', subject_id: 'mtk', teacher_id: 'g-putri' }),
      entryRow({ time_slot_id: first.id, class_id: 'c7a', subject_id: 'bin', teacher_id: 'g-putri' })
    ];
    const msgs = detectTimetableConflicts(rows, slotsById, { names });
    expect(msgs.some((m) => m.includes('dobel jadwal'))).toBe(true);
    expect(msgs.some((m) => m.includes('dobel mengajar'))).toBe(true);
    expect(slotLabel(first)).toContain(weekdayLabel(1));
  });
});

describe('slot bawaan & validasi formulir', () => {
  it('template Senin–Sabtu berisi upacara, istirahat, dan pembiasaan', () => {
    const rows = defaultSlotTemplate();
    expect(new Set(rows.map((r) => r.day_of_week))).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    expect(rows.some((r) => r.kind === 'upacara' && r.day_of_week === 1)).toBe(true);
    expect(rows.some((r) => r.kind === 'pembiasaan' && r.day_of_week === 5)).toBe(true);
    expect(rows.filter((r) => r.kind === 'istirahat').length).toBeGreaterThanOrEqual(6);
    expect(rows.filter((r) => r.kind === 'kbm').length).toBe(44);
    const keys = new Set(rows.map((r) => `${r.day_of_week}|${r.period_number}`));
    expect(keys.size).toBe(rows.length);
  });

  it('planDefaultSlots melewati slot yang sudah ada', () => {
    const existing = [slot({ day_of_week: 1, period_number: 1, kind: 'upacara', label: 'Upacara Bendera' })];
    const planned = planDefaultSlots(existing, YEAR);
    expect(planned.some((r) => r.day_of_week === 1 && r.period_number === 1)).toBe(false);
    expect(planned.every((r) => r.academic_year_id === YEAR)).toBe(true);
  });

  it('memvalidasi slot dan kendala guru', () => {
    expect(validateTimeSlot({ day_of_week: 1, period_number: 1, starts_at: '07:00', ends_at: '06:00', label: '', kind: 'kbm' })).not.toBeNull();
    expect(validateTimeSlot({ day_of_week: 1, period_number: 1, starts_at: '07:00', ends_at: '07:40', label: '', kind: 'istirahat' })).toContain('Label');
    expect(validateTimeSlot({ day_of_week: 1, period_number: 1, starts_at: '07:00', ends_at: '07:40', label: '', kind: 'kbm' })).toBeNull();
    expect(validateTeacherConstraint({ kind: 'day_off', day_of_week: null, value: null })).not.toBeNull();
    expect(validateTeacherConstraint({ kind: 'not_before', day_of_week: null, value: 0 })).not.toBeNull();
    expect(validateTeacherConstraint({ kind: 'max_periods_per_day', day_of_week: 2, value: 4 })).toBeNull();
  });
});

describe('aturan jam per mata pelajaran', () => {
  it('mengenali PJOK dan mapel pagi (IPA/Matematika)', () => {
    expect(isPjokSubjectName('PJOK')).toBe(true);
    expect(isPjokSubjectName('Pendidikan Jasmani dan Olahraga')).toBe(true);
    expect(isPjokSubjectName('Matematika')).toBe(false);
    expect(isMorningPreferredSubjectName('IPA')).toBe(true);
    expect(isMorningPreferredSubjectName('Matematika')).toBe(true);
    expect(isMorningPreferredSubjectName('Bahasa Indonesia')).toBe(false);
  });

  it('generator tidak pernah menempatkan PJOK sesudah jam ke-4', () => {
    seq = 0;
    const slots: TimeSlot[] = [];
    for (const day of [1, 2, 3]) {
      for (let per = 1; per <= 6; per += 1) {
        slots.push(slot({ day_of_week: day, period_number: per }));
      }
    }
    const pjokNames = {
      className: (id: string) => id,
      subjectName: (id: string) => (id === 'pjok' ? 'PJOK' : 'Pendidikan Agama'),
      teacherName: () => 'Guru'
    };
    const reqs: TimetableRequirement[] = [
      {
        assignment: assignment({ subject_id: 'pjok', class_id: 'c7a', teacher_id: 'g-budi' }),
        classId: 'c7a',
        subjectId: 'pjok',
        teacherId: 'g-budi',
        requiredJp: 2
      }
    ];
    const result = generateTimetable({ slots, requirements: reqs, constraints: [], names: pjokNames, seed: 5 });
    expect(result.complete).toBe(true);
    const slotsById = new Map(slots.map((s) => [s.id, s]));
    for (const e of result.entries) {
      expect((slotsById.get(e.time_slot_id) as TimeSlot).period_number).toBeLessThanOrEqual(4);
    }
  });

  it('editor manual menolak PJOK sesudah jam ke-4 dan detektor menandainya', () => {
    seq = 0;
    const late = slot({ day_of_week: 1, period_number: 6 });
    const slotsById = new Map([[late.id, late]]);
    const pjokNames = {
      className: (id: string) => id,
      subjectName: (id: string) => (id === 'pjok' ? 'PJOK' : id),
      teacherName: () => 'Guru'
    };
    expect(
      validatePlacement(
        { time_slot_id: late.id, class_id: 'c7a', subject_id: 'pjok', teacher_id: 'g-budi' },
        [],
        { slot: late, slotsById, requirements: [], constraints: [], names: pjokNames }
      )
    ).toContain('PJOK hanya boleh');
    const msgs = detectTimetableConflicts(
      [entryRow({ time_slot_id: late.id, class_id: 'c7a', subject_id: 'pjok', teacher_id: 'g-budi' })],
      slotsById,
      { names: pjokNames }
    );
    expect(msgs.some((m) => m.includes('PJOK hanya boleh'))).toBe(true);
  });

  it('prioritas pagi yang tidak terpenuhi dilaporkan sebagai peringatan generator', () => {
    seq = 0;
    const slots: TimeSlot[] = [];
    for (let per = 1; per <= 6; per += 1) {
      slots.push(slot({ day_of_week: 1, period_number: per }));
    }
    const reqs: TimetableRequirement[] = [
      {
        assignment: assignment({ subject_id: 'ipa', class_id: 'c8a', teacher_id: 'g-budi' }),
        classId: 'c8a',
        subjectId: 'ipa',
        teacherId: 'g-budi',
        requiredJp: 2
      }
    ];
    const result = generateTimetable({
      slots,
      requirements: reqs,
      constraints: [constraint({ teacher_id: 'g-budi', kind: 'not_before', value: 5 })],
      names,
      seed: 2
    });
    expect(result.entries).toHaveLength(2);
    expect(result.warnings.some((w) => w.includes('prioritas pagi'))).toBe(true);
  });
});

describe('excel: ekspor baris dan impor jadwal', () => {
  it('timetableLongRows dan timetableJpRows berbentuk tabel siap sheet', () => {
    const { slots, requirements } = smallSchool();
    const rows = [entryRow({ time_slot_id: slots[0].id, class_id: 'c7a', subject_id: 'mtk', teacher_id: 'g-putri' })];
    const long = timetableLongRows({ slots, entries: rows, names });
    expect(long[0]).toContain('Mata Pelajaran');
    expect(long).toHaveLength(2);
    expect(long[1][5]).toBe('7A');
    expect(long[1][6]).toBe('Matematika');
    const jp = timetableJpRows(requirements, rows, names);
    expect(jp[0]).toContain('JP Struktur');
    expect(jp.length).toBe(requirements.length + 1);
  });

  it('impor menerima baris aman dan menolak baris bentrok/tidak dikenal dengan nomor baris', () => {
    const { slots, requirements } = smallSchool();
    const existing = [
      entryRow({ time_slot_id: slots[0].id, class_id: 'c7a', subject_id: 'mtk', teacher_id: 'g-putri' })
    ];
    const teachers = [
      { id: 'g-putri', full_name: 'Putri Ayu' },
      { id: 'g-budi', full_name: 'Budi Santoso' }
    ];
    const raw: unknown[][] = [
      ['Hari', 'Jam ke-', 'Kelas', 'Mata Pelajaran', 'Guru'],
      ['Selasa', 3, '7A', 'Bahasa Indonesia', 'Budi Santoso'],
      ['Senin', 1, '7A', 'Bahasa Indonesia', 'Budi Santoso'],
      ['Rabu', 2, '9Z', 'Matematika', 'Putri Ayu'],
      ['Rabu', 2, '7B', 'PJOKX', '']
    ];
    const result = parseTimetableImportRows(raw, {
      slots,
      entries: existing,
      requirements,
      constraints: [],
      classes: classes.map((c) => ({ id: c.id, name: c.name })),
      subjects,
      teachers,
      names
    });
    expect(result.planned).toHaveLength(1);
    expect(result.planned[0].teacher_id).toBe('g-budi');
    expect(result.errors).toHaveLength(3);
    expect(result.errors[0]).toContain('Baris 3');
    expect(result.errors.join(' ')).toContain('tidak ditemukan');
  });

  it('impor tanpa baris judul ditolak dengan penjelasan', () => {
    const { slots, requirements } = smallSchool();
    const result = parseTimetableImportRows([['Senin', '1', '7A', 'Matematika']], {
      slots,
      entries: [],
      requirements,
      constraints: [],
      classes: classes.map((c) => ({ id: c.id, name: c.name })),
      subjects,
      teachers: [],
      names
    });
    expect(result.planned).toHaveLength(0);
    expect(result.errors[0]).toContain('Baris judul tidak ditemukan');
  });
});
