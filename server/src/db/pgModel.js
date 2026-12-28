const {
  and,
  or,
  not,
  eq,
  ne,
  gt,
  gte,
  lt,
  lte,
  inArray,
  notInArray,
  isNull,
  isNotNull,
  asc,
  desc,
  sql,
} = require('drizzle-orm');
const { getDb } = require('../config/db');
const { generateId, toApiDoc, toIdString } = require('./helpers');

const mapFieldName = (field) => (field === '_id' ? 'id' : field);

const getColumn = (table, field) => table[mapFieldName(field)];

const isJsonbColumn = (col) => col && col.dataType === 'json';

const buildDottedJsonExpr = (table, dottedPath, value) => {
  const parts = dottedPath.split('.');
  const rootCol = table[parts[0]];
  if (!rootCol) return null;
  let expr = rootCol;
  for (let i = 1; i < parts.length - 1; i += 1) {
    expr = sql`${expr}->${parts[i]}`;
  }
  const lastKey = parts[parts.length - 1];
  if (value === null) {
    return sql`(${expr}->>${lastKey}) IS NULL`;
  }
  if (typeof value === 'boolean') {
    return sql`(${expr}->>${lastKey})::boolean = ${value}`;
  }
  if (typeof value === 'number') {
    return sql`(${expr}->>${lastKey})::numeric = ${value}`;
  }
  if (value instanceof RegExp) {
    const op = value.ignoreCase ? '~*' : '~';
    return sql`(${expr}->>${lastKey}) ${sql.raw(op)} ${value.source}`;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (value.$regex !== undefined) {
      const pattern = value.$regex instanceof RegExp ? value.$regex.source : String(value.$regex);
      const isCaseInsensitive = (value.$options || '').includes('i') || (value.$regex instanceof RegExp && value.$regex.ignoreCase);
      const op = isCaseInsensitive ? '~*' : '~';
      return sql`(${expr}->>${lastKey}) ${sql.raw(op)} ${pattern}`;
    }
    if (value.$in) {
      return sql`(${expr}->>${lastKey}) = ANY(${value.$in.map(String)})`;
    }
    if (value.$ne !== undefined) {
      return sql`(${expr}->>${lastKey}) IS DISTINCT FROM ${String(value.$ne)}`;
    }
    if (value.$exists !== undefined) {
      return value.$exists ? sql`(${expr}->${lastKey}) IS NOT NULL` : sql`(${expr}->${lastKey}) IS NULL`;
    }
  }
  return sql`(${expr}->>${lastKey}) = ${String(value)}`;
};

const buildConditionForField = (table, field, condition) => {
  if (field.includes('.')) {
    return buildDottedJsonExpr(table, field, condition);
  }
  const col = getColumn(table, field);
  if (!col) return null;

  if (condition === null) {
    return isNull(col);
  }

  if (condition instanceof RegExp) {
    const op = condition.ignoreCase ? '~*' : '~';
    return sql`${col} ${sql.raw(op)} ${condition.source}`;
  }

  if (condition instanceof Date || typeof condition !== 'object' || Array.isArray(condition)) {
    if (isJsonbColumn(col)) {
      if (Array.isArray(condition)) {
        return sql`${col}::jsonb @> ${JSON.stringify(condition)}::jsonb`;
      }
      return sql`${col}::jsonb @> ${JSON.stringify([condition])}::jsonb`;
    }
    return eq(col, condition);
  }

  const parts = [];
  if ('$eq' in condition) {
    parts.push(condition.$eq === null ? isNull(col) : eq(col, condition.$eq));
  }
  if ('$ne' in condition) {
    if (condition.$ne === null) {
      parts.push(isNotNull(col));
    } else if (isJsonbColumn(col)) {
      parts.push(sql`NOT (${col}::jsonb @> ${JSON.stringify([condition.$ne])}::jsonb)`);
    } else {
      parts.push(or(ne(col, condition.$ne), isNull(col)));
    }
  }
  if ('$in' in condition) {
    const arr = Array.isArray(condition.$in) ? condition.$in.map(toIdString) : [];
    if (arr.length === 0) {
      parts.push(sql`FALSE`);
    } else if (isJsonbColumn(col)) {
      const orChecks = arr.map((item) => sql`${col}::jsonb @> ${JSON.stringify([item])}::jsonb`);
      parts.push(or(...orChecks));
    } else {
      parts.push(inArray(col, arr));
    }
  }
  if ('$nin' in condition) {
    const arr = Array.isArray(condition.$nin) ? condition.$nin.map(toIdString) : [];
    if (arr.length > 0) {
      if (isJsonbColumn(col)) {
        const orChecks = arr.map((item) => sql`${col}::jsonb @> ${JSON.stringify([item])}::jsonb`);
        parts.push(not(or(...orChecks)));
      } else {
        parts.push(or(notInArray(col, arr), isNull(col)));
      }
    }
  }
  if ('$gt' in condition) parts.push(gt(col, condition.$gt));
  if ('$gte' in condition) parts.push(gte(col, condition.$gte));
  if ('$lt' in condition) parts.push(lt(col, condition.$lt));
  if ('$lte' in condition) parts.push(lte(col, condition.$lte));
  if ('$exists' in condition) {
    parts.push(condition.$exists ? isNotNull(col) : isNull(col));
  }
  if ('$regex' in condition) {
    const pattern = condition.$regex instanceof RegExp ? condition.$regex.source : String(condition.$regex);
    const isCaseInsensitive = (condition.$options || '').includes('i') || (condition.$regex instanceof RegExp && condition.$regex.ignoreCase);
    const op = isCaseInsensitive ? '~*' : '~';
    parts.push(sql`COALESCE(${col}::text, '') ${sql.raw(op)} ${pattern}`);
  }
  if ('$size' in condition && isJsonbColumn(col)) {
    parts.push(sql`jsonb_array_length(${col}) = ${Number(condition.$size)}`);
  }

  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0] : and(...parts);
};

const buildWhere = (table, filter = {}, textSearchFields = []) => {
  if (!filter || typeof filter !== 'object' || Object.keys(filter).length === 0) {
    return undefined;
  }

  const clauses = [];
  for (const [key, value] of Object.entries(filter)) {
    if (value === undefined) continue;
    if (key === '$or' && Array.isArray(value)) {
      const sub = value.map((item) => buildWhere(table, item, textSearchFields)).filter(Boolean);
      if (sub.length > 0) clauses.push(or(...sub));
      continue;
    }
    if (key === '$and' && Array.isArray(value)) {
      const sub = value.map((item) => buildWhere(table, item, textSearchFields)).filter(Boolean);
      if (sub.length > 0) clauses.push(and(...sub));
      continue;
    }
    if (key === '$nor' && Array.isArray(value)) {
      const sub = value.map((item) => buildWhere(table, item, textSearchFields)).filter(Boolean);
      if (sub.length > 0) clauses.push(not(or(...sub)));
      continue;
    }
    if (key === '$text' && value && value.$search && textSearchFields.length > 0) {
      const term = `%${String(value.$search).trim()}%`;
      const textOr = textSearchFields
        .map((f) => getColumn(table, f))
        .filter(Boolean)
        .map((col) => sql`COALESCE(${col}::text, '') ILIKE ${term}`);
      if (textOr.length > 0) clauses.push(or(...textOr));
      continue;
    }
    const cond = buildConditionForField(table, key, value);
    if (cond) clauses.push(cond);
  }

  if (clauses.length === 0) return undefined;
  return clauses.length === 1 ? clauses[0] : and(...clauses);
};

const parseSort = (table, sortSpec) => {
  if (!sortSpec) return [];
  const entries = [];
  if (typeof sortSpec === 'string') {
    for (const token of sortSpec.trim().split(/\s+/).filter(Boolean)) {
      const isDesc = token.startsWith('-');
      const field = isDesc ? token.slice(1) : token.replace(/^\+/, '');
      const col = getColumn(table, field);
      if (col) entries.push(isDesc ? desc(col) : asc(col));
    }
  } else if (typeof sortSpec === 'object') {
    for (const [field, dir] of Object.entries(sortSpec)) {
      const col = getColumn(table, field);
      if (col) entries.push(dir === -1 || dir === 'desc' ? desc(col) : asc(col));
    }
  }
  return entries;
};

const parseSelect = (selectSpec, defaultHidden = []) => {
  const hidden = new Set(defaultHidden);
  let includeOnly = null;

  if (!selectSpec) {
    return { hidden, includeOnly };
  }

  const tokens = typeof selectSpec === 'string'
    ? selectSpec.trim().split(/\s+/).filter(Boolean)
    : Object.entries(selectSpec).map(([k, v]) => (v ? k : `-${k}`));

  for (const token of tokens) {
    if (token.startsWith('+')) {
      hidden.delete(token.slice(1));
    } else if (token.startsWith('-')) {
      hidden.add(token.slice(1));
    } else {
      if (!includeOnly) includeOnly = new Set(['id', '_id']);
      includeOnly.add(mapFieldName(token));
    }
  }

  return { hidden, includeOnly };
};

const applySelect = (doc, selectInfo) => {
  if (!doc || typeof doc !== 'object') return doc;
  const out = toApiDoc(doc);
  if (selectInfo.includeOnly) {
    for (const key of Object.keys(out)) {
      if (key !== '_id' && key !== 'id' && !selectInfo.includeOnly.has(key)) {
        delete out[key];
      }
    }
  }
  for (const h of selectInfo.hidden) {
    delete out[h];
  }
  return out;
};

const setNestedValue = (obj, dottedPath, value) => {
  const parts = dottedPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (!cur[key] || typeof cur[key] !== 'object') {
      cur[key] = {};
    } else {
      cur[key] = Array.isArray(cur[key]) ? [...cur[key]] : { ...cur[key] };
    }
    cur = cur[key];
  }
  cur[parts[parts.length - 1]] = value;
};

const computeUpdatedFields = (table, currentRow, update = {}) => {
  const next = { ...currentRow };
  const hasOperators = Object.keys(update).some((k) => k.startsWith('$'));

  if (!hasOperators) {
    for (const [k, v] of Object.entries(update)) {
      if (k === '_id' || k === 'id') continue;
      if (k.includes('.')) {
        setNestedValue(next, k, v);
      } else if (getColumn(table, k)) {
        next[k] = v;
      }
    }
  } else {
    if (update.$set && typeof update.$set === 'object') {
      for (const [k, v] of Object.entries(update.$set)) {
        if (k === '_id' || k === 'id') continue;
        if (k.includes('.')) {
          setNestedValue(next, k, v);
        } else if (getColumn(table, k)) {
          next[k] = v;
        }
      }
    }
    if (update.$unset && typeof update.$unset === 'object') {
      for (const k of Object.keys(update.$unset)) {
        if (getColumn(table, k)) next[k] = null;
      }
    }
    if (update.$inc && typeof update.$inc === 'object') {
      for (const [k, delta] of Object.entries(update.$inc)) {
        if (getColumn(table, k)) {
          next[k] = Number(next[k] || 0) + Number(delta || 0);
        }
      }
    }
    if (update.$push && typeof update.$push === 'object') {
      for (const [k, val] of Object.entries(update.$push)) {
        const arr = Array.isArray(next[k]) ? [...next[k]] : [];
        if (val && typeof val === 'object' && Array.isArray(val.$each)) {
          arr.push(...val.$each);
        } else {
          arr.push(val);
        }
        next[k] = arr;
      }
    }
    if (update.$addToSet && typeof update.$addToSet === 'object') {
      for (const [k, val] of Object.entries(update.$addToSet)) {
        const arr = Array.isArray(next[k]) ? [...next[k]] : [];
        const items = val && typeof val === 'object' && Array.isArray(val.$each) ? val.$each : [val];
        for (const item of items) {
          const idItem = toIdString(item);
          if (!arr.some((existing) => toIdString(existing) === idItem)) {
            arr.push(item);
          }
        }
        next[k] = arr;
      }
    }
    if (update.$pull && typeof update.$pull === 'object') {
      for (const [k, val] of Object.entries(update.$pull)) {
        const arr = Array.isArray(next[k]) ? next[k] : [];
        const target = toIdString(val);
        next[k] = arr.filter((item) => toIdString(item) !== target);
      }
    }
  }

  if (table.updatedAt) {
    next.updatedAt = new Date();
  }
  return next;
};

const pickTableColumns = (table, data) => {
  const payload = {};
  for (const key of Object.keys(data)) {
    if (table[key]) {
      payload[key] = data[key];
    }
  }
  return payload;
};

const createPgModel = (name, table, options = {}) => {
  const {
    defaultHidden = [],
    textSearchFields = [],
    populateMap = {},
    defaults = {},
    preValidate = null,
    preSave = null,
    methods = {},
    statics = {},
  } = options;

  const modelRegistry = createPgModel._registry;

  const resolvePopulates = async (docs, populates) => {
    if (!docs || docs.length === 0 || !populates || populates.length === 0) return docs;

    for (const pop of populates) {
      const pathName = typeof pop === 'string' ? pop : pop.path;
      const selectSpec = typeof pop === 'object' ? pop.select : undefined;
      const targetModelName = (typeof pop === 'object' && pop.model) || populateMap[pathName];
      const targetModel = modelRegistry.get(targetModelName);
      if (!targetModel) continue;

      const ids = new Set();
      for (const doc of docs) {
        const val = doc[pathName];
        if (Array.isArray(val)) {
          val.forEach((v) => {
            const idStr = toIdString(v);
            if (idStr) ids.add(idStr);
          });
        } else if (val) {
          const idStr = toIdString(val);
          if (idStr) ids.add(idStr);
        }
      }

      if (ids.size === 0) continue;
      let q = targetModel.find({ id: { $in: Array.from(ids) } });
      if (selectSpec) q = q.select(selectSpec);
      const refDocs = await q.lean();
      const byId = new Map(refDocs.map((r) => [String(r.id), r]));

      for (const doc of docs) {
        const val = doc[pathName];
        if (Array.isArray(val)) {
          doc[pathName] = val.map((v) => byId.get(toIdString(v)) || v);
        } else if (val) {
          doc[pathName] = byId.get(toIdString(val)) || null;
        }
      }
    }

    return docs;
  };

  const wrapDoc = (rawRow, selectInfo = parseSelect(null, defaultHidden), isNew = false) => {
    if (!rawRow) return null;
    const state = {
      isNew,
      modified: new Set(),
      original: { ...rawRow },
    };

    const doc = Object.create(Model.prototype);
    Object.assign(doc, applySelect(rawRow, selectInfo));

    Object.defineProperties(doc, {
      _pgState: { value: state, enumerable: false },
      isNew: {
        get: () => state.isNew,
        set: (v) => { state.isNew = Boolean(v); },
        enumerable: false,
      },
      isModified: {
        value: (field) => {
          if (!field) return state.modified.size > 0 || state.isNew;
          if (state.isNew || state.modified.has(field)) return true;
          if (!(field in doc) && defaultHidden.includes(field)) return false;
          return doc[field] !== state.original[field];
        },
        enumerable: false,
      },
      markModified: {
        value: (field) => { state.modified.add(field); },
        enumerable: false,
      },
      invalidate: {
        value: (_field, message) => {
          const err = new Error(message || 'Validation failed');
          err.statusCode = 400;
          throw err;
        },
        enumerable: false,
      },
    });

    for (const [mName, fn] of Object.entries(methods)) {
      Object.defineProperty(doc, mName, {
        value: fn.bind(doc),
        enumerable: false,
        configurable: true,
      });
    }

    return doc;
  };

  class PgQuery {
    constructor(mode, filter = {}) {
      this._mode = mode; // 'many' | 'one'
      this._filter = filter;
      this._sort = null;
      this._skip = 0;
      this._limit = null;
      this._select = null;
      this._populates = [];
      this._lean = false;
    }

    sort(spec) {
      this._sort = spec;
      return this;
    }

    skip(n) {
      this._skip = Math.max(0, Number(n) || 0);
      return this;
    }

    limit(n) {
      this._limit = Math.max(0, Number(n) || 0);
      return this;
    }

    select(spec) {
      this._select = spec;
      return this;
    }

    populate(path, select) {
      if (Array.isArray(path)) {
        this._populates.push(...path);
      } else if (typeof path === 'object' && path !== null) {
        this._populates.push(path);
      } else if (typeof path === 'string') {
        this._populates.push({ path, select });
      }
      return this;
    }

    lean() {
      this._lean = true;
      return this;
    }

    collation() {
      return this;
    }

    session() {
      return this;
    }

    async exec() {
      const db = getDb();
      const whereClause = buildWhere(table, this._filter, textSearchFields);
      const orderByClauses = parseSort(table, this._sort);

      let query = db.select().from(table);
      if (whereClause) query = query.where(whereClause);
      if (orderByClauses.length > 0) query = query.orderBy(...orderByClauses);
      if (this._skip > 0) query = query.offset(this._skip);
      if (this._mode === 'one') {
        query = query.limit(1);
      } else if (this._limit !== null) {
        query = query.limit(this._limit);
      }

      const rows = await query;
      const selectInfo = parseSelect(this._select, defaultHidden);

      if (this._mode === 'one') {
        if (!rows[0]) return null;
        const result = this._lean ? applySelect(rows[0], selectInfo) : wrapDoc(rows[0], selectInfo, false);
        if (this._populates.length > 0) {
          await resolvePopulates([result], this._populates);
        }
        return result;
      }

      const results = rows.map((r) => (this._lean ? applySelect(r, selectInfo) : wrapDoc(r, selectInfo, false)));
      if (this._populates.length > 0) {
        await resolvePopulates(results, this._populates);
      }
      return results;
    }

    then(resolve, reject) {
      return this.exec().then(resolve, reject);
    }

    catch(reject) {
      return this.exec().catch(reject);
    }

    finally(fn) {
      return this.exec().finally(fn);
    }
  }

  function Model(data = {}) {
    if (!(this instanceof Model)) {
      return new Model(data);
    }
    const initial = {
      ...defaults,
      ...data,
    };
    if (!initial.id && table.id) {
      initial.id = initial._id || generateId();
    }
    initial._id = initial.id;
    return wrapDoc(initial, parseSelect('+password +breakPasskey', []), true);
  }

  Model.prototype.toJSON = function toJSON() {
    return applySelect(this, parseSelect(null, defaultHidden));
  };

  Model.prototype.toObject = function toObject() {
    return applySelect(this, parseSelect(null, defaultHidden));
  };

  Model.prototype.populate = async function populate(path, select) {
    const popSpec = typeof path === 'string' ? [{ path, select }] : Array.isArray(path) ? path : [path];
    await resolvePopulates([this], popSpec);
    return this;
  };

  Model.prototype.validate = async function validate() {
    if (preValidate) await preValidate.call(this);
  };

  Model.prototype.save = async function save() {
    const state = this._pgState || { isNew: true, modified: new Set(), original: {} };
    if (preValidate) await preValidate.call(this);
    if (preSave) await preSave.call(this);
    const db = getDb();
    const now = new Date();
    if (table.updatedAt) this.updatedAt = now;

    if (state.isNew) {
      if (!this.id && table.id) {
        this.id = this._id || generateId();
        this._id = this.id;
      }
      if (table.createdAt && !this.createdAt) this.createdAt = now;
      const payload = pickTableColumns(table, this);
      const [inserted] = await db.insert(table).values(payload).returning();
      Object.assign(this, toApiDoc(inserted));
      state.isNew = false;
      state.original = { ...inserted };
      state.modified.clear();
      return this;
    }

    const payload = pickTableColumns(table, this);
    delete payload.id;
    const [updated] = await db
      .update(table)
      .set(payload)
      .where(eq(table.id, this.id || this._id))
      .returning();
    if (updated) {
      Object.assign(this, toApiDoc(updated));
      state.original = { ...updated };
    }
    state.modified.clear();
    return this;
  };

  Model.prototype.deleteOne = async function deleteOne() {
    const db = getDb();
    await db.delete(table).where(eq(table.id, this.id || this._id));
    return { deletedCount: 1 };
  };

  Model.modelName = name;
  Model.table = table;

  Model.exists = async (filter = {}) => {
    const db = getDb();
    const whereClause = buildWhere(table, filter, textSearchFields);
    const q = db.select({ id: table.id }).from(table);
    const rows = whereClause ? await q.where(whereClause).limit(1) : await q.limit(1);
    return rows[0] ? { _id: rows[0].id } : null;
  };

  Model.find = (filter = {}) => new PgQuery('many', filter);

  Model.findOne = (filter = {}) => new PgQuery('one', filter);

  Model.findById = (id) => {
    if (!id) return new PgQuery('one', { id: '__never_match__' });
    return new PgQuery('one', { id: toIdString(id) });
  };

  Model.create = async (input) => {
    if (Array.isArray(input)) {
      const created = [];
      for (const item of input) {
        const doc = new Model(item);
        await doc.save();
        created.push(doc);
      }
      return created;
    }
    const doc = new Model(input);
    await doc.save();
    return doc;
  };

  Model.insertMany = async (items = []) => {
    if (!Array.isArray(items) || items.length === 0) return [];
    return Model.create(items);
  };

  Model.findOneAndUpdate = async (filter, update, opts = {}) => {
    const db = getDb();
    const whereClause = buildWhere(table, filter, textSearchFields);
    const existingRows = whereClause
      ? await db.select().from(table).where(whereClause).limit(1)
      : await db.select().from(table).limit(1);

    if (!existingRows[0]) {
      if (opts.upsert) {
        const seed = { ...(filter || {}) };
        delete seed.$or;
        delete seed.$and;
        const upsertUpdate = update && update.$setOnInsert
          ? { ...update, $set: { ...(update.$setOnInsert || {}), ...(update.$set || {}) } }
          : update;
        const merged = computeUpdatedFields(table, { ...defaults, ...seed }, upsertUpdate);
        if (!merged.id && table.id) merged.id = generateId();
        if (table.createdAt && !merged.createdAt) merged.createdAt = new Date();
        const [inserted] = await db.insert(table).values(pickTableColumns(table, merged)).returning();
        return wrapDoc(inserted, parseSelect(null, defaultHidden), false);
      }
      return null;
    }

    const current = existingRows[0];
    const updatedFields = computeUpdatedFields(table, current, update);
    const payload = pickTableColumns(table, updatedFields);
    delete payload.id;

    const [updated] = await db.update(table).set(payload).where(eq(table.id, current.id)).returning();
    const resultRow = opts.new === false && opts.returnDocument !== 'after' ? current : updated;
    return wrapDoc(resultRow, parseSelect(null, defaultHidden), false);
  };

  Model.findByIdAndUpdate = (id, update, opts = {}) => {
    if (!id) return null;
    return Model.findOneAndUpdate({ id: toIdString(id) }, update, opts);
  };

  Model.updateOne = async (filter, update, opts = {}) => {
    const res = await Model.findOneAndUpdate(filter, update, opts);
    return {
      matchedCount: res ? 1 : 0,
      modifiedCount: res ? 1 : 0,
    };
  };

  Model.updateMany = async (filter, update) => {
    const db = getDb();
    const whereClause = buildWhere(table, filter, textSearchFields);
    const rows = whereClause ? await db.select().from(table).where(whereClause) : await db.select().from(table);
    let modifiedCount = 0;
    for (const row of rows) {
      const updatedFields = computeUpdatedFields(table, row, update);
      const payload = pickTableColumns(table, updatedFields);
      delete payload.id;
      await db.update(table).set(payload).where(eq(table.id, row.id));
      modifiedCount += 1;
    }
    return { matchedCount: rows.length, modifiedCount };
  };

  Model.findOneAndDelete = async (filter) => {
    const db = getDb();
    const whereClause = buildWhere(table, filter, textSearchFields);
    const rows = whereClause
      ? await db.select().from(table).where(whereClause).limit(1)
      : await db.select().from(table).limit(1);
    if (!rows[0]) return null;
    await db.delete(table).where(eq(table.id, rows[0].id));
    return wrapDoc(rows[0], parseSelect(null, defaultHidden), false);
  };

  Model.findByIdAndDelete = (id) => {
    if (!id) return null;
    return Model.findOneAndDelete({ id: toIdString(id) });
  };

  Model.deleteOne = async (filter) => {
    const deleted = await Model.findOneAndDelete(filter);
    return { deletedCount: deleted ? 1 : 0 };
  };

  Model.deleteMany = async (filter = {}) => {
    const db = getDb();
    const whereClause = buildWhere(table, filter, textSearchFields);
    const deleted = whereClause
      ? await db.delete(table).where(whereClause).returning({ id: table.id })
      : await db.delete(table).returning({ id: table.id });
    return { deletedCount: deleted.length };
  };

  Model.countDocuments = async (filter = {}) => {
    const db = getDb();
    const whereClause = buildWhere(table, filter, textSearchFields);
    const q = db.select({ count: sql`count(*)::int` }).from(table);
    const rows = whereClause ? await q.where(whereClause) : await q;
    return rows[0]?.count || 0;
  };

  Model.estimatedDocumentCount = () => Model.countDocuments({});

  Model.distinct = async (field, filter = {}) => {
    const col = getColumn(table, field);
    if (!col) return [];
    const db = getDb();
    const whereClause = buildWhere(table, filter, textSearchFields);
    const q = db.selectDistinct({ val: col }).from(table);
    const rows = whereClause ? await q.where(whereClause) : await q;
    return rows.map((r) => r.val).filter((v) => v !== null && v !== undefined);
  };

  for (const [sName, sVal] of Object.entries(statics)) {
    Model[sName] = sVal;
  }

  modelRegistry.set(name, Model);
  return Model;
};

createPgModel._registry = new Map();

module.exports = {
  createPgModel,
  buildWhere,
};
