/* Expands the compact site data (build_site_view.py) into the shapes the
 * browser and bi.js use. Pure: no fetching, no DOM. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.EvidenceView = api;
}(typeof globalThis === "object" ? globalThis : this, () => {
  "use strict";
  const at = (table, index) => index < 0 ? null : table[index];

  function shard(recordId) {
    let value = 0x811c9dc5;
    for (const byte of new TextEncoder().encode(recordId)) value = Math.imul(value ^ byte, 0x01000193) >>> 0;
    return (value % 256).toString(16).padStart(2, "0");
  }

  function expand(core, tables) {
    const names = new Map(core.sources.map(source => [source.id, source]));
    const entities = tables.entities.map(([supplier, key, name]) => {
      const role = supplier ? "supplier" : "buyer";
      return {id: `entity:${role}:${key}`, name, role, source_identifier: key, record_ids: []};
    });
    const party = (ref, recordId) => {
      const [index, name] = Array.isArray(ref) ? ref : [ref, entities[ref].name];
      const entity = entities[index];
      if (entity.record_ids[entity.record_ids.length - 1] !== recordId) entity.record_ids.push(recordId);
      return {id: entity.id, name, role: entity.role, source_identifier: entity.source_identifier};
    };
    const records = tables.records.map(row => {
      const [target, key, title, buyer, suppliers, amount, currency, status, category, award, published, notice, cpv] = row;
      const targetId = tables.targets[target], id = `record:${targetId}:${key}`;
      return {
        id, title, buyer: buyer === -1 ? null : party(buyer, id), suppliers: suppliers.map(ref => party(ref, id)),
        value: amount == null ? null : {amount, currency: at(tables.currencies, currency)},
        status: at(tables.statuses, status), has_cpv: Boolean(cpv),
        classification: {category: at(tables.categories, category)}, dates: {award, published},
        source: {target_id: targetId, notice_url: notice, url: names.get(targetId)?.url}
      };
    });
    tables.entities.forEach((row, index) => {
      for (const record of row[3] || []) entities[index].record_ids.push(records[record].id);
    });
    const changes = tables.changes.map((row, index) => {
      const [type, target, record, time, poll, mode, before, after] = row, targetId = tables.targets[target];
      return {
        id: String(index).padStart(9, "0"), event_type: tables.types[type], target_id: targetId,
        record_id: record < 0 ? null : records[record].id, first_observed_at: time,
        observation_id: `${targetId}:poll:${poll}`, comparison: mode ? {mode, old: before, new: after} : null
      };
    });
    return {manifest: core.manifest, sources: core.sources, entities, records, changes};
  }

  function healthTotals(months) {
    const attempts = months.reduce((sum, row) => sum + row[1], 0), ok = months.reduce((sum, row) => sum + row[2], 0);
    return {attempts, ok, percent: attempts ? Math.floor(ok / attempts * 1000) / 10 : null};
  }

  return {shard, expand, healthTotals};
}));
