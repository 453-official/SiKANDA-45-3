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
// Aturan jam per mata pelajaran
// ---------------------------------------------------------------------------

/** PJOK hanya boleh dijadwalkan hingga jam ke- ini. */
export const PJOK_MAX_PERIOD = 4;

/** IPA/Matematika diprioritaskan pagi: slot sesudah jam ke- ini diberi penalti. */
export const MORNING_PREFER_MAX_PERIOD = 4;

export function isPjokSubjectName(name: string): boolean {
  return /pjok|penjas|olahraga/i.test(name);
}

export function isMorningPreferredSubjectName(name: string): boolean {
  const n = name.toLowerCase();
  return (
    /\bipa\b/.test(n) ||
    n.includes('ilmu pengetahuan alam') ||
    n.includes('matematika') ||
    /\bmtk\b/.test(n)
  );
}

function subjectNameOf(
  names: TimetableNames,
  subjectId: string
): string {
  return names.subjectName?.(subjectId) ?? subjectId;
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
  if (
    isPjokSubjectName(subjectNameOf(names, candidate.subject_id)) &&
    ctx.slot.period_number > PJOK_MAX_PERIOD
  ) {
    return `PJOK hanya boleh dijadwalkan hingga jam ke-${PJOK_MAX_PERIOD}. ${slotLabel(ctx.slot)} di luar batas itu — pilih jam lebih awal.`;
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
    if (
      isPjokSubjectName(subjectNameOf(names, entry.subject_id)) &&
      slot.period_number > PJOK_MAX_PERIOD
    ) {
      messages.push(
        `PJOK kelas ${names.className?.(entry.class_id) ?? '?'} terjadwal ${slotLabel(slot)} — PJOK hanya boleh hingga jam ke-${PJOK_MAX_PERIOD}.`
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
  /** Catatan prioritas yang tidak sepenuhnya terpenuhi (mis. IPA/Matematika di luar pagi). */
  warnings: string[];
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
    const subjectName = subjectNameOf(names, requirement.subjectId);
    const pjokOnly = isPjokSubjectName(subjectName);
    const feasible = usableSlots.filter(
      (s) =>
        (!pjokOnly || s.period_number <= PJOK_MAX_PERIOD) &&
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
        pjokOnly
          ? `PJOK hanya boleh hingga jam ke-${PJOK_MAX_PERIOD}; slot yang tersedia hanya ${feasible.length}, kurang dari kebutuhan ${requirement.requiredJp} JP`
          : `jam yang tersedia untuk guru ini hanya ${feasible.length} slot, kurang dari kebutuhan ${requirement.requiredJp} JP (kendala guru)`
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
        const morningPenalty = isMorningPreferredSubjectName(
          subjectNameOf(names, req.subjectId)
        )
          ? slot.period_number * 2
          : 0;
        const score =
          dayCount * 3 + spreadPenalty + morningPenalty + slot.period_number / 100 + rng() * 0.6;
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

  const usableById = new Map(usableSlots.map((s) => [s.id, s]));
  const warnings: string[] = [];
  input.requirements.forEach((requirement) => {
    const subjectName = subjectNameOf(names, requirement.subjectId);
    if (!isMorningPreferredSubjectName(subjectName)) return;
    const lateJp = bestEntries.filter(
      (e) =>
        e.class_id === requirement.classId &&
        e.subject_id === requirement.subjectId &&
        (usableById.get(e.time_slot_id)?.period_number ?? 0) > MORNING_PREFER_MAX_PERIOD
    ).length;
    if (lateJp > 0) {
      warnings.push(
        `${subjectName} kelas ${names.className?.(requirement.classId) ?? '?'}: ${lateJp} JP terjadwal sesudah jam ke-${MORNING_PREFER_MAX_PERIOD} — prioritas pagi (IPA/Matematika) tidak terpenuhi penuh.`
      );
    }
  });

  return { entries: bestEntries, unplaced, warnings, complete: unplaced.length === 0 };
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

// ---------------------------------------------------------------------------
// Excel: baris ekspor dan uraian impor (logika murni; baca/tulis .xlsx di UI)
// ---------------------------------------------------------------------------

export type TimetableSheetRow = Array<string | number>;

export function timetableLongRows(input: {
  slots: TimeSlot[];
  entries: TimetableEntry[];
  names: TimetableNames;
}): TimetableSheetRow[] {
  const slotsById = new Map(input.slots.map((s) => [s.id, s]));
  const rows: TimetableSheetRow[] = [
    ['Hari', 'Jam ke-', 'Mulai', 'Selesai', 'Jenis Slot', 'Kelas', 'Mata Pelajaran', 'Guru']
  ];
  const sorted = [...input.entries].sort((a, b) => {
    const sa = slotsById.get(a.time_slot_id);
    const sb = slotsById.get(b.time_slot_id);
    const dayA = sa?.day_of_week ?? 99;
    const dayB = sb?.day_of_week ?? 99;
    if (dayA !== dayB) return dayA - dayB;
    const perA = sa?.period_number ?? 99;
    const perB = sb?.period_number ?? 99;
    if (perA !== perB) return perA - perB;
    return (input.names.className?.(a.class_id) ?? '').localeCompare(
      input.names.className?.(b.class_id) ?? ''
    );
  });
  for (const entry of sorted) {
    const slot = slotsById.get(entry.time_slot_id);
    if (!slot) continue;
    rows.push([
      weekdayLabel(slot.day_of_week),
      slot.period_number,
      slot.starts_at.slice(0, 5),
      slot.ends_at.slice(0, 5),
      slotKindLabel(slot.kind),
      input.names.className?.(entry.class_id) ?? entry.class_id,
      input.names.subjectName?.(entry.subject_id) ?? entry.subject_id,
      entry.teacher_id ? (input.names.teacherName?.(entry.teacher_id) ?? '') : ''
    ]);
  }
  return rows;
}

export function timetableSlotRows(slots: TimeSlot[]): TimetableSheetRow[] {
  const rows: TimetableSheetRow[] = [
    ['Hari', 'Jam ke-', 'Mulai', 'Selesai', 'Jenis Slot', 'Label', 'Aktif']
  ];
  for (const slot of sortSlots(slots)) {
    rows.push([
      weekdayLabel(slot.day_of_week),
      slot.period_number,
      slot.starts_at.slice(0, 5),
      slot.ends_at.slice(0, 5),
      slotKindLabel(slot.kind),
      slot.label,
      slot.is_active === false ? 'Tidak' : 'Ya'
    ]);
  }
  return rows;
}

export const JP_STATUS_LABELS: Record<JpProgressStatus, string> = {
  pas: 'Pas',
  kurang: 'Kurang',
  lebih: 'Lebih',
  tanpa_struktur: 'Belum diatur'
};

export function timetableJpRows(
  requirements: TimetableRequirement[],
  entries: TimetableEntry[],
  names: TimetableNames
): TimetableSheetRow[] {
  const rows: TimetableSheetRow[] = [
    ['Kelas', 'Mata Pelajaran', 'Guru', 'JP Terjadwal', 'JP Struktur', 'Status']
  ];
  for (const progress of jpProgress(requirements, entries)) {
    const req = progress.requirement;
    rows.push([
      names.className?.(req.classId) ?? req.classId,
      names.subjectName?.(req.subjectId) ?? req.subjectId,
      req.teacherId ? (names.teacherName?.(req.teacherId) ?? '') : 'Belum ditentukan',
      progress.placedJp,
      req.requiredJp ?? '-',
      JP_STATUS_LABELS[progress.status]
    ]);
  }
  return rows;
}

export interface TimetableImportContext {
  slots: TimeSlot[];
  /** Jadwal yang sudah tersimpan untuk tahun ini (baris bentrok ditolak). */
  entries: TimetableEntry[];
  requirements: TimetableRequirement[];
  constraints: TeacherConstraint[];
  classes: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string }>;
  teachers: Array<{ id: string; full_name: string }>;
  names?: TimetableNames;
}

export interface TimetableImportResult {
  planned: PlannedEntry[];
  errors: string[];
}

function normalizeCell(value: unknown): string {
  return String(value ?? '').trim();
}

function parseDayCell(value: string): number | null {
  const text = value.toLowerCase();
  for (const [day, label] of Object.entries(WEEKDAY_LABELS)) {
    if (text === label.toLowerCase()) return Number(day);
  }
  const numeric = Number(text);
  return Number.isInteger(numeric) && numeric >= 1 && numeric <= 7 ? numeric : null;
}

function parsePeriodCell(value: string): number | null {
  const match = value.match(/\d+/);
  if (!match) return null;
  const period = Number(match[0]);
  return period >= 1 && period <= 20 ? period : null;
}

function findByName<T extends { name?: string; full_name?: string }>(
  items: T[],
  wanted: string,
  getName: (item: T) => string
): T | null {
  const target = wanted.trim().toLowerCase();
  return items.find((item) => getName(item).trim().toLowerCase() === target) ?? null;
}

/**
 * Uraikan baris impor Excel (lembar pertama) menjadi jadwal yang aman disimpan.
 * Kolom wajib: Hari, Jam ke-, Kelas, Mata Pelajaran; Guru opsional (kosong =
 * guru penugasan kelas-mapel). Setiap baris melewati validatePlacement yang
 * sama dengan editor manual; baris bermasalah dilaporkan, tidak disimpan.
 */
export function parseTimetableImportRows(
  rawRows: unknown[][],
  ctx: TimetableImportContext
): TimetableImportResult {
  const errors: string[] = [];
  const rows = rawRows.map((row) => (Array.isArray(row) ? row : []).map(normalizeCell));
  const headerIndex = rows.findIndex((row) => {
    const cells = row.map((c) => c.toLowerCase());
    return cells.some((c) => c.includes('hari')) && cells.some((c) => c.includes('kelas'));
  });
  if (headerIndex < 0) {
    return {
      planned: [],
      errors: [
        'Baris judul tidak ditemukan. Lembar pertama harus berisi kolom: Hari, Jam ke-, Kelas, Mata Pelajaran, Guru.'
      ]
    };
  }
  const header = rows[headerIndex].map((c) => c.toLowerCase());
  const col = {
    day: header.findIndex((c) => c.includes('hari')),
    period: header.findIndex((c) => c.includes('jam')),
    className: header.findIndex((c) => c.includes('kelas') || c.includes('rombel')),
    subjectName: header.findIndex(
      (c) => c.includes('mata pelajaran') || c.includes('mapel') || c.includes('pelajaran')
    ),
    teacherName: header.findIndex((c) => c.includes('guru') || c.includes('pengampu'))
  };
  if (col.day < 0 || col.period < 0 || col.className < 0 || col.subjectName < 0) {
    return {
      planned: [],
      errors: [
        'Kolom wajib kurang. Sediakan kolom: Hari, Jam ke-, Kelas, Mata Pelajaran (Guru opsional).'
      ]
    };
  }

  const names: TimetableNames = ctx.names ?? {
    className: (id) => ctx.classes.find((c) => c.id === id)?.name ?? id,
    subjectName: (id) => ctx.subjects.find((s) => s.id === id)?.name ?? id,
    teacherName: (id) =>
      ctx.teachers.find((t) => t.id === id)?.full_name ?? 'Guru?'
  };
  const slotsById = new Map(ctx.slots.map((s) => [s.id, s]));
  const planned: PlannedEntry[] = [];
  const plannedRows: TimetableEntry[] = [];

  rows.forEach((row, index) => {
    if (index <= headerIndex) return;
    if (row.every((c) => c === '')) return;
    const line = index + 1;
    const day = parseDayCell(row[col.day] ?? '');
    const period = parsePeriodCell(row[col.period] ?? '');
    if (day === null || period === null) {
      errors.push(`Baris ${line}: hari atau jam ke- tidak terbaca ("${row[col.day]}", "${row[col.period]}").`);
      return;
    }
    const classRow = findByName(ctx.classes, row[col.className] ?? '', (c) => c.name);
    if (!classRow) {
      errors.push(`Baris ${line}: kelas "${row[col.className]}" tidak ditemukan.`);
      return;
    }
    const subjectRow = findByName(ctx.subjects, row[col.subjectName] ?? '', (s) => s.name);
    if (!subjectRow) {
      errors.push(`Baris ${line}: mata pelajaran "${row[col.subjectName]}" tidak ditemukan.`);
      return;
    }
    const requirement = ctx.requirements.find(
      (r) => r.classId === classRow.id && r.subjectId === subjectRow.id
    );
    const teacherCell = col.teacherName >= 0 ? (row[col.teacherName] ?? '') : '';
    let teacherId: string | null = requirement?.teacherId ?? null;
    if (teacherCell !== '') {
      const teacherRow = findByName(ctx.teachers, teacherCell, (t) => t.full_name);
      if (!teacherRow) {
        errors.push(`Baris ${line}: guru "${teacherCell}" tidak ditemukan.`);
        return;
      }
      teacherId = teacherRow.id;
    }
    const slot = ctx.slots.find(
      (s) => s.day_of_week === day && s.period_number === period
    );
    if (!slot) {
      errors.push(
        `Baris ${line}: slot ${weekdayLabel(day)} jam ke-${period} belum dibuat. Tambahkan slot waktu dulu.`
      );
      return;
    }
    const candidate = {
      id: `import-${line}`,
      time_slot_id: slot.id,
      class_id: classRow.id,
      subject_id: subjectRow.id,
      teacher_id: teacherId
    };
    const invalid = validatePlacement(candidate, [...ctx.entries, ...plannedRows], {
      slot,
      slotsById,
      requirements: ctx.requirements,
      constraints: ctx.constraints,
      names
    });
    if (invalid) {
      errors.push(`Baris ${line}: ${invalid}`);
      return;
    }
    plannedRows.push({
      id: candidate.id,
      academic_year_id: slot.academic_year_id,
      time_slot_id: slot.id,
      class_id: classRow.id,
      subject_id: subjectRow.id,
      teacher_id: teacherId,
      teaching_assignment_id:
        requirement && (requirement.teacherId ?? null) === teacherId
          ? requirement.assignment.id
          : null,
      note: '',
      created_at: '',
      updated_at: ''
    });
    planned.push({
      time_slot_id: slot.id,
      class_id: classRow.id,
      subject_id: subjectRow.id,
      teacher_id: teacherId,
      teaching_assignment_id:
        requirement && (requirement.teacherId ?? null) === teacherId
          ? requirement.assignment.id
          : null
    });
  });

  return { planned, errors };
}
