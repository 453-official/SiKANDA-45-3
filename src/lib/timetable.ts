import { buildJpLookup, jpForAssignment } from './curriculum';
import type {
  ClassRow,
  CurriculumEntry,
  Subject,
  TeacherConstraint,
  TeachingAssignment,
  TimeSlot,
  TimeSlotKind,
  TimetableEntry
} from './types';

/**
 * Kurikulum K2: jadwal pelajaran mingguan.
 * Generator otomatis dan validasi bentrok adalah fungsi murni di sini
 * (dites tanpa jaringan/database): guru tidak dobel pada jam yang sama,
 * kelas tidak dobel, JP per kelas-mapel mengikuti struktur kurikulum K1,
 * dan kendala guru (hari libur, batas jam) dihormati atau dilaporkan.
 */

export const WEEKDAY_LABELS: Record<number, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
  7: 'Minggu'
};

export const SCHOOL_DAYS = [1, 2, 3, 4, 5, 6];

export function weekdayLabel(day: number): string {
  return WEEKDAY_LABELS[day] ?? `Hari ${day}`;
}

export const SLOT_KIND_LABELS: Record<TimeSlotKind, string> = {
  kbm: 'Jam pelajaran (KBM)',
  upacara: 'Upacara',
  istirahat: 'Istirahat',
  pembiasaan: 'Pembiasaan'
};

export function slotKindLabel(kind: string): string {
  return SLOT_KIND_LABELS[kind as TimeSlotKind] ?? kind;
}

export function isKbmSlot(slot: TimeSlot): boolean {
  return slot.kind === 'kbm' && slot.is_active !== false;
}

export function timeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function slotLabel(slot: TimeSlot): string {
  const jam = slot.label.trim()
    ? `${slot.label.trim()}`
    : `Jam ke-${slot.period_number}`;
  return `${weekdayLabel(slot.day_of_week)} ${jam} (${slot.starts_at.slice(0, 5)}–${slot.ends_at.slice(0, 5)})`;
}

export function sortSlots(slots: TimeSlot[]): TimeSlot[] {
  return [...slots].sort(
    (a, b) => a.day_of_week - b.day_of_week || a.period_number - b.period_number
  );
}

/** Hari-hari yang benar-benar ada slotnya, terurut. */
export function daysWithSlots(slots: TimeSlot[]): number[] {
  return [...new Set(slots.map((s) => s.day_of_week))].sort((a, b) => a - b);
}

export function groupSlotsByDay(slots: TimeSlot[]): Map<number, TimeSlot[]> {
  const map = new Map<number, TimeSlot[]>();
  for (const slot of sortSlots(slots)) {
    map.set(slot.day_of_week, [...(map.get(slot.day_of_week) ?? []), slot]);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Kebutuhan JP per penugasan (dari teaching_assignments + struktur K1)
// ---------------------------------------------------------------------------

export interface TimetableRequirement {
  assignment: TeachingAssignment;
  classId: string;
  subjectId: string;
  teacherId: string | null;
  /** null bila JP belum diatur di struktur kurikulum. */
  requiredJp: number | null;
}

export function buildTimetableRequirements(input: {
  assignments: TeachingAssignment[];
  classes: ClassRow[];
  subjects: Subject[];
  entries: CurriculumEntry[];
  academicYearId: string;
}): TimetableRequirement[] {
  const classesById = new Map(input.classes.map((c) => [c.id, c]));
  const subjectsById = new Map(input.subjects.map((s) => [s.id, s]));
  const jpLookup = buildJpLookup(
    input.entries.filter((e) => e.academic_year_id === input.academicYearId)
  );
  return input.assignments
    .filter((a) => a.academic_year_id === input.academicYearId)
    .map((assignment) => ({
      assignment,
      classId: assignment.class_id,
      subjectId: assignment.subject_id,
      teacherId: assignment.teacher_id,
      requiredJp: jpForAssignment(assignment, classesById, subjectsById, jpLookup)
    }));
}

export type JpProgressStatus = 'kurang' | 'pas' | 'lebih' | 'tanpa_struktur';

export interface JpProgress {
  requirement: TimetableRequirement;
  placedJp: number;
  status: JpProgressStatus;
}

export function jpProgress(
  requirements: TimetableRequirement[],
  entries: TimetableEntry[]
): JpProgress[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = `${entry.class_id}|${entry.subject_id}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return requirements.map((requirement) => {
    const placedJp = counts.get(`${requirement.classId}|${requirement.subjectId}`) ?? 0;
    const status: JpProgressStatus =
      requirement.requiredJp === null
        ? 'tanpa_struktur'
        : placedJp < requirement.requiredJp
          ? 'kurang'
          : placedJp > requirement.requiredJp
            ? 'lebih'
            : 'pas';
    return { requirement, placedJp, status };
  });
}

// ---------------------------------------------------------------------------
// Kendala guru
// ---------------------------------------------------------------------------

export function constraintsForTeacher(
  constraints: TeacherConstraint[],
  teacherId: string
): TeacherConstraint[] {
  return constraints.filter((c) => c.teacher_id === teacherId);
}

/**
 * Alasan statis slot tidak boleh ditempati guru ini (hari libur / batas jam),
 * tanpa menghitung beban hari. null bila boleh.
 */
export function staticConstraintBlock(
  teacherId: string | null,
  slot: TimeSlot,
  constraints: TeacherConstraint[]
): string | null {
  if (!teacherId) return null;
  for (const c of constraintsForTeacher(constraints, teacherId)) {
    const dayMatches = c.day_of_week === null || c.day_of_week === slot.day_of_week;
    if (!dayMatches) continue;
    if (c.kind === 'day_off') return 'guru libur pada hari itu';
    if (c.kind === 'not_before' && c.value !== null && slot.period_number < c.value) {
      return `guru tidak bersedia mengajar sebelum jam ke-${c.value}`;
    }
    if (c.kind === 'not_after' && c.value !== null && slot.period_number > c.value) {
      return `guru tidak bersedia mengajar sesudah jam ke-${c.value}`;
    }
  }
  return null;
}

function maxPeriodsBlock(
  teacherId: string | null,
  slot: TimeSlot,
  constraints: TeacherConstraint[],
  teacherDayCount: number
): boolean {
  if (!teacherId) return false;
  return constraintsForTeacher(constraints, teacherId).some(
    (c) =>
      c.kind === 'max_periods_per_day' &&
      c.value !== null &&
      (c.day_of_week === null || c.day_of_week === slot.day_of_week) &&
      teacherDayCount >= c.value
  );
}

// ---------------------------------------------------------------------------
// Deteksi bentrok & validasi penempatan manual
// ---------------------------------------------------------------------------

export interface TimetableNames {
  className?: (id: string) => string;
  subjectName?: (id: string) => string;
  teacherName?: (id: string | null) => string;
}

export interface PlacementCandidate {
  id?: string;
  time_slot_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string | null;
}

export interface PlacementContext {
  slot: TimeSlot;
  /** Peta semua slot (untuk menghitung beban guru per hari pada jadwal lama). */
  slotsById: Map<string, TimeSlot>;
  requirements: TimetableRequirement[];
  constraints: TeacherConstraint[];
  names?: TimetableNames;
}

/**
 * Validasi satu penempatan terhadap jadwal yang sudah ada.
 * Mengembalikan pesan penolakan berbahasa Indonesia, atau null bila aman.
 * Ini gerbang editor manual: bentrok tidak pernah disimpan.
 */
export function validatePlacement(
  candidate: PlacementCandidate,
  existing: TimetableEntry[],
  ctx: PlacementContext
): string | null {
  const names = ctx.names ?? {};
  const className = names.className?.(candidate.class_id) ?? 'Kelas ini';
  const subjectName = names.subjectName?.(candidate.subject_id) ?? 'Mata pelajaran ini';
  if (!isKbmSlot(ctx.slot)) {
    return `Slot ${slotLabel(ctx.slot)} adalah ${slotKindLabel(ctx.slot.kind).toLowerCase()}, bukan jam pelajaran. Pilih slot KBM lain.`;
  }
  const others = existing.filter((e) => e.id !== candidate.id);
  const classClash = others.find(
    (e) => e.time_slot_id === candidate.time_slot_id && e.class_id === candidate.class_id
  );
  if (classClash) {
    return `${className} sudah terjadwal ${names.subjectName?.(classClash.subject_id) ?? 'pelajaran lain'} pada ${slotLabel(ctx.slot)}. Kosongkan jadwal itu dulu atau pilih jam lain.`;
  }
  if (candidate.teacher_id) {
    const block = staticConstraintBlock(candidate.teacher_id, ctx.slot, ctx.constraints);
    if (block) {
      return `Tidak dapat ditempatkan: ${block} (${slotLabel(ctx.slot)}).`;
    }
    const teacherClash = others.find(
      (e) => e.time_slot_id === candidate.time_slot_id && e.teacher_id === candidate.teacher_id
    );
    if (teacherClash) {
      return `${names.teacherName?.(candidate.teacher_id) ?? 'Guru ini'} sudah mengajar ${names.className?.(teacherClash.class_id) ?? 'kelas lain'} pada ${slotLabel(ctx.slot)}. Pilih jam lain.`;
    }
    const teacherDayCount = others.filter((e) => {
      if (e.teacher_id !== candidate.teacher_id) return false;
      const s = ctx.slotsById.get(e.time_slot_id);
      return s !== undefined && s.day_of_week === ctx.slot.day_of_week;
    }).length;
    if (maxPeriodsBlock(candidate.teacher_id, ctx.slot, ctx.constraints, teacherDayCount)) {
      const rule = constraintsForTeacher(ctx.constraints, candidate.teacher_id).find(
        (c) => c.kind === 'max_periods_per_day'
      );
      return `Tidak dapat ditempatkan: batas maksimal ${rule?.value ?? '?'} JP per hari untuk guru ini sudah tercapai pada ${weekdayLabel(ctx.slot.day_of_week)}.`;
    }
  }
  const requirement = ctx.requirements.find(
    (r) => r.classId === candidate.class_id && r.subjectId === candidate.subject_id
  );
  if (requirement && requirement.requiredJp !== null) {
    const placed = others.filter(
      (e) => e.class_id === candidate.class_id && e.subject_id === candidate.subject_id
    ).length;
    if (placed >= requirement.requiredJp) {
      return `JP ${subjectName} untuk ${className} sudah penuh (${requirement.requiredJp} JP per minggu sesuai struktur kurikulum). Hapus jadwal lain atau ubah strukturnya di tab Jam Mengajar.`;
    }
  }
  return null;
}

/** Semua masalah jadwal yang sudah tersimpan, sebagai daftar pesan Indonesia. */
export function detectTimetableConflicts(
  entries: TimetableEntry[],
  slotsById: Map<string, TimeSlot>,
  options: {
    names?: TimetableNames;
    requirements?: TimetableRequirement[];
    constraints?: TeacherConstraint[];
  } = {}
): string[] {
  const names = options.names ?? {};
  const messages: string[] = [];
  const byClassSlot = new Map<string, TimetableEntry[]>();
  const byTeacherSlot = new Map<string, TimetableEntry[]>();
  const teacherDayCount = new Map<string, number>();
  for (const entry of entries) {
    const slot = slotsById.get(entry.time_slot_id);
    if (!slot) {
      messages.push(
        `Jadwal ${names.subjectName?.(entry.subject_id) ?? 'mata pelajaran'} kelas ${names.className?.(entry.class_id) ?? '?'} merujuk slot yang tidak ditemukan.`
      );
      continue;
    }
    if (!isKbmSlot(slot)) {
      messages.push(
        `${slotLabel(slot)} (${slotKindLabel(slot.kind).toLowerCase()}) terisi ${names.subjectName?.(entry.subject_id) ?? 'pelajaran'} kelas ${names.className?.(entry.class_id) ?? '?'}. Slot non-KBM tidak boleh untuk pelajaran.`
      );
    }
    const classKey = `${entry.time_slot_id}|${entry.class_id}`;
    byClassSlot.set(classKey, [...(byClassSlot.get(classKey) ?? []), entry]);
    if (entry.teacher_id) {
      const teacherKey = `${entry.time_slot_id}|${entry.teacher_id}`;
      byTeacherSlot.set(teacherKey, [...(byTeacherSlot.get(teacherKey) ?? []), entry]);
      const block = staticConstraintBlock(entry.teacher_id, slot, options.constraints ?? []);
      if (block) {
        messages.push(
          `${names.teacherName?.(entry.teacher_id) ?? 'Guru'} terjadwal pada ${slotLabel(slot)}, padahal ${block}.`
        );
      }
      const dayKey = `${entry.teacher_id}|${slot.day_of_week}`;
      teacherDayCount.set(dayKey, (teacherDayCount.get(dayKey) ?? 0) + 1);
    }
  }
  for (const group of byClassSlot.values()) {
    if (group.length > 1) {
      const first = group[0];
      const slot = slotsById.get(first.time_slot_id);
      messages.push(
        `Kelas ${names.className?.(first.class_id) ?? '?'} dobel jadwal pada ${slot ? slotLabel(slot) : 'jam yang sama'}: ${group
          .map((e) => names.subjectName?.(e.subject_id) ?? e.subject_id)
          .join(', ')}.`
      );
    }
  }
  for (const group of byTeacherSlot.values()) {
    if (group.length > 1) {
      const first = group[0];
      const slot = slotsById.get(first.time_slot_id);
      messages.push(
        `${names.teacherName?.(first.teacher_id) ?? 'Guru'} dobel mengajar pada ${slot ? slotLabel(slot) : 'jam yang sama'}: ${group
          .map((e) => `kelas ${names.className?.(e.class_id) ?? '?'}`)
          .join(', ')}.`
      );
    }
  }
  if (options.constraints) {
    const seen = new Set<string>();
    for (const c of options.constraints) {
      if (c.kind !== 'max_periods_per_day' || c.value === null) continue;
      for (const day of c.day_of_week === null ? SCHOOL_DAYS : [c.day_of_week]) {
        const count = teacherDayCount.get(`${c.teacher_id}|${day}`) ?? 0;
        if (count > c.value) {
          const msg = `${names.teacherName?.(c.teacher_id) ?? 'Guru'} mengajar ${count} JP pada ${weekdayLabel(day)}, melebihi batas ${c.value} JP per hari.`;
          if (!seen.has(msg)) {
            seen.add(msg);
            messages.push(msg);
          }
        }
      }
    }
  }
  if (options.requirements) {
    for (const progress of jpProgress(options.requirements, entries)) {
      const label = `${names.subjectName?.(progress.requirement.subjectId) ?? 'Mapel'} kelas ${names.className?.(progress.requirement.classId) ?? '?'}`;
      if (progress.status === 'tanpa_struktur') {
        messages.push(`JP struktur ${label} belum diatur; jadwalnya belum dapat dihitung terhadap struktur.`);
      } else if (progress.status === 'kurang') {
        messages.push(
          `${label} baru terjadwal ${progress.placedJp} dari ${progress.requirement.requiredJp} JP per minggu.`
        );
      } else if (progress.status === 'lebih') {
        messages.push(
          `${label} terjadwal ${progress.placedJp} JP, melebihi struktur ${progress.requirement.requiredJp} JP per minggu.`
        );
      }
    }
  }
  return [...new Set(messages)];
}

// ---------------------------------------------------------------------------
// Generator otomatis (bebas bentrok, multi-coba dengan benih tetap)
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PlannedEntry {
  time_slot_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string | null;
  teaching_assignment_id: string | null;
}

export interface UnplacedRequirement {
  classId: string;
  subjectId: string;
  teacherId: string | null;
  requiredJp: number;
  placedJp: number;
  reason: string;
}

export interface GenerateResult {
  entries: PlannedEntry[];
  unplaced: UnplacedRequirement[];
  complete: boolean;
}

export function generateTimetable(input: {
  slots: TimeSlot[];
  requirements: TimetableRequirement[];
  constraints: TeacherConstraint[];
  names?: TimetableNames;
  seed?: number;
  maxRestarts?: number;
}): GenerateResult {
  const names = input.names ?? {};
  const usableSlots = sortSlots(input.slots).filter(isKbmSlot);
  const maxRestarts = Math.max(1, input.maxRestarts ?? 40);
  const baseSeed = input.seed ?? 1;

  interface Task {
    reqIndex: number;
    requirement: TimetableRequirement;
    feasible: TimeSlot[];
  }
  const tasksAll: Task[] = [];
  const impossible = new Map<number, string>();
  input.requirements.forEach((requirement, reqIndex) => {
    if (!requirement.teacherId) {
      impossible.set(reqIndex, 'guru pengampu belum ditentukan pada penugasan mengajar');
      return;
    }
    if (requirement.requiredJp === null) {
      impossible.set(reqIndex, 'JP belum diatur di struktur kurikulum');
      return;
    }
    const feasible = usableSlots.filter(
      (s) =>
        !staticConstraintBlock(requirement.teacherId, s, input.constraints) &&
        !input.constraints.some(
          (c) =>
            c.teacher_id === requirement.teacherId &&
            c.kind === 'max_periods_per_day' &&
            c.value !== null &&
            c.value <= 0 &&
            (c.day_of_week === null || c.day_of_week === s.day_of_week)
        )
    );
    if (feasible.length < requirement.requiredJp) {
      impossible.set(
        reqIndex,
        `jam yang tersedia untuk guru ini hanya ${feasible.length} slot, kurang dari kebutuhan ${requirement.requiredJp} JP (kendala guru)`
      );
      return;
    }
    for (let i = 0; i < requirement.requiredJp; i += 1) {
      tasksAll.push({ reqIndex, requirement, feasible });
    }
  });

  let bestEntries: PlannedEntry[] = [];
  let bestPlacedByReq = new Map<number, number>();
  let bestTotal = -1;

  for (let restart = 0; restart < maxRestarts; restart += 1) {
    const rng = mulberry32(baseSeed + restart * 7919);
    const ordered = [...tasksAll].sort((a, b) => {
      const ka =
        a.feasible.length * 10 - (a.requirement.requiredJp ?? 0) + rng() * 6;
      const kb =
        b.feasible.length * 10 - (b.requirement.requiredJp ?? 0) + rng() * 6;
      return ka - kb;
    });
    const classSlotBusy = new Set<string>();
    const teacherSlotBusy = new Set<string>();
    const teacherDay = new Map<string, number>();
    const classSubjectDay = new Set<string>();
    const placedByReq = new Map<number, number>();
    const entries: PlannedEntry[] = [];
    for (const task of ordered) {
      const req = task.requirement;
      const teacherId = req.teacherId as string;
      let bestSlot: TimeSlot | null = null;
      let bestScore = Number.POSITIVE_INFINITY;
      for (const slot of task.feasible) {
        if (classSlotBusy.has(`${slot.id}|${req.classId}`)) continue;
        if (teacherSlotBusy.has(`${slot.id}|${teacherId}`)) continue;
        const dayCount = teacherDay.get(`${teacherId}|${slot.day_of_week}`) ?? 0;
        if (maxPeriodsBlock(teacherId, slot, input.constraints, dayCount)) continue;
        const spreadPenalty = classSubjectDay.has(
          `${req.classId}|${req.subjectId}|${slot.day_of_week}`
        )
          ? 6
          : 0;
        const score =
          dayCount * 3 + spreadPenalty + slot.period_number / 100 + rng() * 0.6;
        if (score < bestScore) {
          bestScore = score;
          bestSlot = slot;
        }
      }
      if (!bestSlot) continue;
      classSlotBusy.add(`${bestSlot.id}|${req.classId}`);
      teacherSlotBusy.add(`${bestSlot.id}|${teacherId}`);
      teacherDay.set(
        `${teacherId}|${bestSlot.day_of_week}`,
        (teacherDay.get(`${teacherId}|${bestSlot.day_of_week}`) ?? 0) + 1
      );
      classSubjectDay.add(`${req.classId}|${req.subjectId}|${bestSlot.day_of_week}`);
      placedByReq.set(task.reqIndex, (placedByReq.get(task.reqIndex) ?? 0) + 1);
      entries.push({
        time_slot_id: bestSlot.id,
        class_id: req.classId,
        subject_id: req.subjectId,
        teacher_id: teacherId,
        teaching_assignment_id: req.assignment.id
      });
    }
    if (entries.length > bestTotal) {
      bestTotal = entries.length;
      bestEntries = entries;
      bestPlacedByReq = placedByReq;
      if (entries.length === tasksAll.length) break;
    }
  }

  const unplaced: UnplacedRequirement[] = [];
  input.requirements.forEach((requirement, reqIndex) => {
    const reason = impossible.get(reqIndex);
    if (reason) {
      unplaced.push({
        classId: requirement.classId,
        subjectId: requirement.subjectId,
        teacherId: requirement.teacherId,
        requiredJp: requirement.requiredJp ?? 0,
        placedJp: bestPlacedByReq.get(reqIndex) ?? 0,
        reason: `Tidak dapat dijadwalkan: ${reason}.`
      });
      return;
    }
    const placed = bestPlacedByReq.get(reqIndex) ?? 0;
    const required = requirement.requiredJp ?? 0;
    if (placed < required) {
      unplaced.push({
        classId: requirement.classId,
        subjectId: requirement.subjectId,
        teacherId: requirement.teacherId,
        requiredJp: required,
        placedJp: placed,
        reason: `Tidak ditemukan jam kosong yang cocok tanpa bentrok (kurang ${required - placed} JP) untuk ${names.subjectName?.(requirement.subjectId) ?? 'mapel ini'} kelas ${names.className?.(requirement.classId) ?? '?'}. Tambah slot KBM, longgarkan kendala guru, atau atur manual sisanya.`
      });
    }
  });

  return { entries: bestEntries, unplaced, complete: unplaced.length === 0 };
}

// ---------------------------------------------------------------------------
// Slot bawaan Senin–Sabtu (template yang dapat diubah pengguna)
// ---------------------------------------------------------------------------

export interface DefaultSlotRow {
  day_of_week: number;
  period_number: number;
  starts_at: string;
  ends_at: string;
  kind: TimeSlotKind;
  label: string;
}

function fmt(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function buildDay(input: {
  day: number;
  kbmCount: number;
  start: number;
  head?: { kind: TimeSlotKind; label: string; minutes: number };
  breakAfterKbm: number;
  breakMinutes: number;
}): DefaultSlotRow[] {
  const rows: DefaultSlotRow[] = [];
  let cursor = input.start;
  let period = 0;
  if (input.head) {
    period += 1;
    rows.push({
      day_of_week: input.day,
      period_number: period,
      starts_at: fmt(cursor),
      ends_at: fmt(cursor + input.head.minutes),
      kind: input.head.kind,
      label: input.head.label
    });
    cursor += input.head.minutes;
  }
  for (let i = 1; i <= input.kbmCount; i += 1) {
    period += 1;
    rows.push({
      day_of_week: input.day,
      period_number: period,
      starts_at: fmt(cursor),
      ends_at: fmt(cursor + 40),
      kind: 'kbm',
      label: ''
    });
    cursor += 40;
    if (i === input.breakAfterKbm && i < input.kbmCount) {
      period += 1;
      rows.push({
        day_of_week: input.day,
        period_number: period,
        starts_at: fmt(cursor),
        ends_at: fmt(cursor + input.breakMinutes),
        kind: 'istirahat',
        label: 'Istirahat'
      });
      cursor += input.breakMinutes;
    }
  }
  return rows;
}

export function defaultSlotTemplate(): DefaultSlotRow[] {
  const start = 7 * 60;
  return [
    ...buildDay({
      day: 1,
      kbmCount: 8,
      start,
      head: { kind: 'upacara', label: 'Upacara Bendera', minutes: 40 },
      breakAfterKbm: 4,
      breakMinutes: 15
    }),
    ...buildDay({ day: 2, kbmCount: 8, start, breakAfterKbm: 4, breakMinutes: 15 }),
    ...buildDay({ day: 3, kbmCount: 8, start, breakAfterKbm: 4, breakMinutes: 15 }),
    ...buildDay({ day: 4, kbmCount: 8, start, breakAfterKbm: 4, breakMinutes: 15 }),
    ...buildDay({
      day: 5,
      kbmCount: 6,
      start,
      head: { kind: 'pembiasaan', label: 'Pembiasaan Pagi', minutes: 30 },
      breakAfterKbm: 3,
      breakMinutes: 10
    }),
    ...buildDay({ day: 6, kbmCount: 6, start, breakAfterKbm: 3, breakMinutes: 15 })
  ];
}

/** Baris template yang belum ada (hari+jam ke- belum terpakai), siap disisipkan. */
export function planDefaultSlots(
  existing: TimeSlot[],
  academicYearId: string
): Array<DefaultSlotRow & { academic_year_id: string }> {
  const taken = new Set(existing.map((s) => `${s.day_of_week}|${s.period_number}`));
  return defaultSlotTemplate()
    .filter((row) => !taken.has(`${row.day_of_week}|${row.period_number}`))
    .map((row) => ({ ...row, academic_year_id: academicYearId }));
}

// ---------------------------------------------------------------------------
// Validasi formulir
// ---------------------------------------------------------------------------

export function validateTimeSlot(input: {
  day_of_week: number;
  period_number: number;
  starts_at: string;
  ends_at: string;
  label: string;
  kind: TimeSlotKind;
}): string | null {
  if (input.day_of_week < 1 || input.day_of_week > 7) return 'Hari efektif harus dipilih.';
  if (!Number.isInteger(input.period_number) || input.period_number < 1 || input.period_number > 20) {
    return 'Jam ke- harus bilangan 1–20.';
  }
  if (!input.starts_at || !input.ends_at) return 'Jam mulai dan selesai wajib diisi.';
  if (timeToMinutes(input.ends_at) <= timeToMinutes(input.starts_at)) {
    return 'Jam selesai harus setelah jam mulai.';
  }
  if (input.kind !== 'kbm' && input.label.trim().length < 2) {
    return 'Label slot non-KBM wajib diisi (mis. Upacara Bendera, Istirahat, Pembiasaan).';
  }
  return null;
}

export function validateTeacherConstraint(input: {
  kind: TeacherConstraint['kind'];
  day_of_week: number | null;
  value: number | null;
}): string | null {
  if (input.kind === 'day_off' && input.day_of_week === null) {
    return 'Hari libur guru harus dipilih harinya.';
  }
  if (input.kind !== 'day_off') {
    if (input.value === null || !Number.isInteger(input.value) || input.value < 1) {
      return 'Nilai kendala harus bilangan bulat positif.';
    }
    if (input.kind === 'max_periods_per_day' && input.value > 20) {
      return 'Batas JP per hari maksimal 20.';
    }
    if ((input.kind === 'not_before' || input.kind === 'not_after') && input.value > 20) {
      return 'Jam ke- maksimal 20.';
    }
  }
  return null;
}

export const TEACHER_CONSTRAINT_LABELS: Record<TeacherConstraint['kind'], string> = {
  day_off: 'Hari libur (tidak mengajar)',
  not_before: 'Tidak mengajar sebelum jam ke-',
  not_after: 'Tidak mengajar sesudah jam ke-',
  max_periods_per_day: 'Batas JP per hari'
};

export function teacherConstraintLabel(c: TeacherConstraint): string {
  const base = TEACHER_CONSTRAINT_LABELS[c.kind];
  const day = c.day_of_week === null ? 'semua hari' : weekdayLabel(c.day_of_week);
  return c.kind === 'day_off' ? `${base}: ${day}` : `${base} ${c.value ?? ''} (${day})`;
}
