import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STAFF_CATEGORIES, writeModulesFor } from '../lib/access';

const migrationsDir = resolve(process.cwd(), 'supabase/migrations');
const allSql = readdirSync(migrationsDir)
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) => readFileSync(resolve(migrationsDir, file), 'utf8'))
  .join('\n');

// Definisi terakhir can_write_module (migrasi terbaru menimpa yang lama).
const lastDefinition = allSql.slice(allSql.lastIndexOf('create or replace function public.can_write_module'));
const valuesBlock = lastDefinition.slice(
  lastDefinition.indexOf('from (values'),
  lastDefinition.indexOf(') as v(category, module)')
);
const sqlMatrix = new Map<string, Set<string>>();
for (const match of valuesBlock.matchAll(/\('([a-z_]+)', '([a-z_]+)'\)/g)) {
  const [, category, module] = match;
  if (!sqlMatrix.has(category)) sqlMatrix.set(category, new Set());
  sqlMatrix.get(category)?.add(module);
}

describe('paritas matriks tulis TS dan RLS SQL', () => {
  it('setiap kategori punya daftar modul tulis yang sama persis', () => {
    for (const { id } of STAFF_CATEGORIES) {
      const fromTs = [...writeModulesFor(id)].sort();
      const fromSql = [...(sqlMatrix.get(id) ?? [])].sort();
      expect(fromSql, `kategori ${id}`).toEqual(fromTs);
    }
  });

  it('migrasi menutup tabel kegiatan yang sebelumnya tanpa RLS', () => {
    for (const table of ['activity_committee_members', 'activity_admin_documents', 'activity_legal_references']) {
      expect(allSql).toContain(`alter table public.${table} enable row level security;`);
    }
  });

  it('pengaturan hanya dapat ditulis lewat modul settings (Super Administrator)', () => {
    expect(allSql).toContain("p_module = 'settings' and p.role = 'administrator' and coalesce(p.is_super_admin, false)");
  });
});
