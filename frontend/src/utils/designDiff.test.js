import { designDiff } from './designDiff';

const v1 = {
  srs: { title: 'Food' },
  erd_mermaid: 'erDiagram A',
  sql_schema: 'create table a();',
  use_case_diagram_mermaid: 'uc',
  design_model: { entities: [{ name: 'Order' }, { name: 'Coupon' }], use_cases: [{ name: 'Place order' }], actors: [], components: [] },
};

test('lists added and removed parts and the documents that changed', () => {
  const v2 = {
    ...v1,
    erd_mermaid: 'erDiagram A B',
    sql_schema: 'create table a(); create table wallet();',
    design_model: { entities: [{ name: 'order' }, { name: 'Wallet' }], use_cases: [{ name: 'Place order' }], actors: [], components: [] },
  };
  const d = designDiff(v1, v2);
  expect(d.added).toEqual(['Wallet']);
  expect(d.removed).toEqual(['Coupon']);
  expect(d.docs.map((x) => x.label)).toEqual(['ERD', 'SQL']);
});

test('nothing changed gives empty lists', () => {
  expect(designDiff(v1, { ...v1 })).toEqual({ added: [], removed: [], docs: [], more: 0 });
});

test('reads a design model stored as JSON text and handles missing input', () => {
  const v2 = { ...v1, design_model: JSON.stringify({ entities: [{ name: 'Order' }, { name: 'Coupon' }, { name: 'Rider' }] }) };
  expect(designDiff(v1, v2).added).toEqual(['Rider']);
  expect(designDiff(null, v1).added).toEqual([]);
});

test('caps long lists and counts the rest', () => {
  const many = { ...v1, design_model: { entities: ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ name })) } };
  const d = designDiff({ ...v1, design_model: { entities: [] } }, many, { max: 4 });
  expect(d.added).toHaveLength(4);
  expect(d.more).toBe(2);
});
