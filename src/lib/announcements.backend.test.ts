// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../functions/src/_shared/admin.js', () => ({ db: {}, requireAdmin: vi.fn() }));
import { manageAnnouncementAction } from '../../functions/src/announcements';

const memory = new Map<string, Record<string, any>>();
let auto = 0;
function docRef(collection: string, id: string): any {
  const path = collection + '/' + id;
  return { id, path,
    get: async () => ({ exists: memory.has(path), id, data: () => memory.get(path) }),
    set: async (row: any) => { memory.set(path, row); },
    update: async (patch: any) => { memory.set(path, { ...memory.get(path), ...patch }); } };
}
function query(collection: string, filters: Array<[string, unknown]> = [], max = Infinity, after: string | null = null): any {
  return {
    where: (field: string, _op: string, value: unknown) => query(collection, [...filters, [field, value]], max, after),
    orderBy: () => query(collection, filters, max, after),
    limit: (n: number) => query(collection, filters, n, after),
    startAfter: (id: string) => query(collection, filters, max, id),
    get: async () => {
      const docs = [...memory.entries()].filter(([path]) => path.startsWith(collection + '/')).map(([path, row]) => ({ id: path.slice(collection.length + 1), ref: docRef(collection, path.slice(collection.length + 1)), data: () => row }))
        .filter(doc => filters.every(([field, value]) => doc.data()[field] === value)).sort((a, b) => a.id.localeCompare(b.id))
        .filter(doc => after === null || doc.id > after).slice(0, max);
      return { docs, size: docs.length };
    },
  };
}
const store: any = {
  collection: (name: string) => ({ ...query(name), doc: (id?: string) => docRef(name, id ?? 'auto' + ++auto) }),
  bulkWriter: () => ({ set: async (ref: any, row: any) => ref.set(row), delete: async (ref: any) => { memory.delete(ref.path); }, close: async () => {} }),
};

beforeEach(() => {
  memory.clear(); auto = 0;
  memory.set('profiles/p-admin', { user_id: 'admin-uid' });
  for (let i = 0; i < 3; i++) memory.set('profiles/p-' + i, { user_id: 'u' + i });
  memory.set('profiles/p-gone', { user_id: 'gone', is_deleted: true });
});

describe('server-written announcements', () => {
  it('publishes an active announcement and notifies every live member once', async () => {
    const result = await manageAnnouncementAction(store, 'admin-uid', { action: 'create', title: ' Big news ', content: 'VYBE MOVE is live', image_url: '', media_type: '' });
    expect(memory.get('announcements/' + result.id)).toMatchObject({ title: 'Big news', is_active: true, author_id: 'p-admin', image_url: null, media_type: 'image' });
    expect(result.notified).toBe(3);
    const rows = [...memory.keys()].filter(key => key.startsWith('notifications/'));
    expect(rows).toHaveLength(3);
    expect(rows.some(key => key.includes('p-admin') || key.includes('p-gone'))).toBe(false);
  });

  it('validates input and removes dismissals and inbox rows on delete', async () => {
    await expect(manageAnnouncementAction(store, 'admin-uid', { action: 'create', title: '', content: 'x' })).rejects.toThrow(/Title/);
    await expect(manageAnnouncementAction(store, 'admin-uid', { action: 'create', title: 't', content: 'x', image_url: 'javascript:alert(1)' })).rejects.toThrow(/https/);
    const { id } = await manageAnnouncementAction(store, 'admin-uid', { action: 'create', title: 't', content: 'x' });
    memory.set('dismissed_announcements/d1', { announcement_id: id, user_id: 'p-0' });
    await manageAnnouncementAction(store, 'admin-uid', { action: 'delete', id });
    expect([...memory.keys()].filter(key => !key.startsWith('profiles/'))).toEqual([]);
  });
});
