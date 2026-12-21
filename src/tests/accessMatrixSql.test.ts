import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STAFF_CATEGORIES, writeModulesFor } from '../lib/access';

const sql = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261221000042_module_access_rls.sql'),
  'utf8'
);
const valuesBlock = sql.slice(sql.indexOf('from (values'), sql.indexOf(') as v(category, module)'));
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
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
    }
  });

  it('pengaturan hanya dapat ditulis lewat modul settings (Super Administrator)', () => {
    expect(sql).toContain("p_module = 'settings' and p.role = 'administrator' and coalesce(p.is_super_admin, false)");
  });
});
