import mongoose from 'mongoose';
import { getSubjectModel } from '../../src/models/subject.model.js';
import { getMaterialModel } from '../../src/models/material.model.js';

// Real Mongoose schemas, with an isolated in-memory store for HTTP/file tests.
export function testConnection() {
  const connection = mongoose.createConnection();
  const records = { subjects: [], materials: [] };
  connection.records = records;
  connection.failInsert = false;
  connection.db = { command: async () => ({ ok: 1 }) };
  connection.transaction = async action => {
    const snapshot = Object.fromEntries(Object.entries(records).map(([key, items]) => [key, items.map(item => ({ ...item }))]));
    try { return await action({}); }
    catch (error) { for (const name of Object.keys(records)) records[name] = snapshot[name]; throw error; }
  };
  const getPath = (doc, path) => path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), doc);
  const matches = (item, filter) => Object.entries(filter).every(([key, value]) => {
    if (key === '$or' && Array.isArray(value)) {
      return value.some(branch => matches(item, branch));
    }
    if (key === '$and' && Array.isArray(value)) {
      return value.every(branch => matches(item, branch));
    }
    if (key === '$text' && value && typeof value === 'object') {
      const needle = String(value.$search || '').trim().toLowerCase();
      if (!needle) return true;
      const fields = [
        item.name,
        item.code,
        item.title,
        item.source,
        item.searchText,
        Array.isArray(item.aliases) ? item.aliases.join(' ') : ''
      ].map(field => String(field || '').toLowerCase());
      if (fields.some(field => field.includes(needle))) return true;
      const tokens = needle.split(/\s+/).filter(Boolean);
      const haystack = fields.join(' ');
      return tokens.length > 0 && tokens.every(tok => haystack.includes(tok));
    }
    const fieldVal = key.includes('.') ? getPath(item, key) : item[key];
    if (value instanceof RegExp) {
      return value.test(String(fieldVal ?? ''));
    }
    if (value && typeof value === 'object' && !(value instanceof mongoose.Types.ObjectId) && !(value instanceof Date)) {
      const ops = Object.entries(value).filter(([op]) => op.startsWith('$'));
      if (ops.length > 0) {
        return ops.every(([op, operand]) => {
          if (op === '$in' && Array.isArray(operand)) {
            return operand.some(candidate => String(candidate) === String(fieldVal));
          }
          if (op === '$ne') {
            return fieldVal == null ? operand != null : String(fieldVal) !== String(operand);
          }
          if (op === '$gte') {
            return fieldVal != null && fieldVal >= operand;
          }
          return false;
        });
      }
    }
    return String(fieldVal) === String(value);
  });
  const project = (item, selection) => {
    if (!item) return null;
    if (selection && typeof selection === 'object') return Object.fromEntries(Object.entries(item).filter(([key]) => key === '_id' || selection[key]));
    const copy = { ...item };
    if (selection !== '+filePath') delete copy.filePath;
    delete copy.uploadedBy;
    return copy;
  };
  const REMOVE = Symbol('REMOVE');
  const resolveExpr = (doc, expr) => {
    if (expr === '$$REMOVE') return REMOVE;
    if (typeof expr === 'string' && expr.startsWith('$')) return getPath(doc, expr.slice(1));
    if (Array.isArray(expr)) return expr.map(item => resolveExpr(doc, item));
    if (expr && typeof expr === 'object' && !(expr instanceof mongoose.Types.ObjectId) && !(expr instanceof Date) && !(expr instanceof RegExp)) {
      if ('$in' in expr && Array.isArray(expr.$in)) {
        const [needleExpr, haystackExpr] = expr.$in;
        const needle = resolveExpr(doc, needleExpr);
        const haystack = resolveExpr(doc, haystackExpr);
        return Array.isArray(haystack) && haystack.some(candidate =>
          candidate === needle || (candidate != null && needle != null && String(candidate) === String(needle))
        );
      }
      if ('$cond' in expr) {
        const [condExpr, thenExpr, elseExpr] = Array.isArray(expr.$cond)
          ? expr.$cond
          : [expr.$cond?.if, expr.$cond?.then, expr.$cond?.else];
        return resolveExpr(doc, condExpr) ? resolveExpr(doc, thenExpr) : resolveExpr(doc, elseExpr);
      }
      if ('$size' in expr) {
        const val = resolveExpr(doc, expr.$size);
        return Array.isArray(val) ? val.length : 0;
      }
      return Object.fromEntries(Object.entries(expr).map(([k, v]) => [k, resolveExpr(doc, v)]));
    }
    return expr;
  };
  const projectAggregate = (doc, spec) => {
    if (!doc || !spec || typeof spec !== 'object') return doc;
    const entries = Object.entries(spec);
    const isExclusion = entries.some(([k, v]) => k !== '_id' && (v === 0 || v === false));
    if (isExclusion) {
      const out = { ...doc };
      for (const [k, v] of entries) {
        if (v === 0 || v === false) delete out[k];
      }
      return out;
    }
    const out = {};
    if (spec._id !== 0 && spec._id !== false && !('_id' in spec) && doc._id !== undefined) {
      out._id = doc._id;
    }
    for (const [key, val] of entries) {
      if (val === 0 || val === false) continue;
      if (val === 1 || val === true) {
        const resolved = getPath(doc, key);
        if (resolved !== undefined) out[key] = resolved;
        continue;
      }
      const resolved = resolveExpr(doc, val);
      if (resolved !== REMOVE && resolved !== undefined) {
        out[key] = resolved;
      }
    }
    return out;
  };
  const keyForValue = value => {
    if (value === null) return 'null';
    if (value === undefined) return 'undefined';
    if (value instanceof mongoose.Types.ObjectId) return `oid:${value.toString()}`;
    if (typeof value === 'object') {
      const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
      return `obj:{${entries.map(([k, v]) => `${JSON.stringify(k)}:${keyForValue(v)}`).join(',')}}`;
    }
    return `${typeof value}:${String(value)}`;
  };
  const compareValues = (a, b) => {
    if (a === b) return 0;
    if (a == null) return -1;
    if (b == null) return 1;
    if (a instanceof Date || b instanceof Date) {
      const aTime = a instanceof Date ? a.getTime() : new Date(a).getTime();
      const bTime = b instanceof Date ? b.getTime() : new Date(b).getTime();
      if (!Number.isNaN(aTime) && !Number.isNaN(bTime)) return aTime - bTime;
    }
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b));
  };
  const runAggregate = (items, pipeline) => {
    let docs = items.map(item => ({ ...item }));
    for (const stage of pipeline) {
      if (stage.$match) {
        docs = docs.filter(item => matches(item, stage.$match));
      } else if (stage.$group) {
        const { _id: idSpec, ...accumulators } = stage.$group;
        const groups = new Map();
        for (const doc of docs) {
          const groupId = idSpec === null ? null : resolveExpr(doc, idSpec);
          const groupKey = keyForValue(groupId);
          let entry = groups.get(groupKey);
          if (!entry) {
            entry = { doc: { _id: groupId }, sets: new Map() };
            for (const [field, spec] of Object.entries(accumulators)) {
              if (spec && typeof spec === 'object') {
                if ('$sum' in spec) entry.doc[field] = 0;
                else if ('$max' in spec) entry.doc[field] = null;
                else if ('$addToSet' in spec) {
                  entry.sets.set(field, new Map());
                  entry.doc[field] = [];
                }
              }
            }
            groups.set(groupKey, entry);
          }
          for (const [field, spec] of Object.entries(accumulators)) {
            if (!spec || typeof spec !== 'object') continue;
            if ('$sum' in spec) {
              const inc = typeof spec.$sum === 'number' ? spec.$sum : Number(resolveExpr(doc, spec.$sum) || 0);
              entry.doc[field] += inc;
            } else if ('$max' in spec) {
              const val = resolveExpr(doc, spec.$max);
              if (val !== null && val !== undefined && val !== REMOVE) {
                if (entry.doc[field] === null || compareValues(val, entry.doc[field]) > 0) {
                  entry.doc[field] = val;
                }
              }
            } else if ('$addToSet' in spec) {
              const val = resolveExpr(doc, spec.$addToSet);
              if (val !== undefined && val !== REMOVE) {
                const seen = entry.sets.get(field);
                const valKey = keyForValue(val);
                if (!seen.has(valKey)) {
                  seen.set(valKey, val);
                  entry.doc[field].push(val);
                }
              }
            }
          }
        }
        docs = Array.from(groups.values(), entry => entry.doc);
      } else if (stage.$sort) {
        const order = Object.entries(stage.$sort);
        docs = docs.toSorted((a, b) => {
          for (const [field, dir] of order) {
            const cmp = compareValues(getPath(a, field), getPath(b, field));
            if (cmp !== 0) return cmp * dir;
          }
          return 0;
        });
      } else if (stage.$skip !== undefined) {
        docs = docs.slice(stage.$skip);
      } else if (stage.$limit !== undefined) {
        docs = docs.slice(0, stage.$limit);
      } else if (stage.$project) {
        docs = docs.map(doc => projectAggregate(doc, stage.$project));
      } else {
        throw new Error(`Unsupported test aggregate stage: ${Object.keys(stage).join(', ')}`);
      }
    }
    return docs;
  };
  for (const [name, Model] of [['subjects', getSubjectModel(connection)], ['materials', getMaterialModel(connection)]]) {
    const query = (items, single = false) => {
      let selection; let offset = 0; let limit = items.length;
      const chain = {
        select: value => { selection = value; return chain; },
        sort: order => {
          const entries = Object.entries(order || {});
          items = items.toSorted((a, b) => {
            for (const [field, dir] of entries) {
              const cmp = compareValues(getPath(a, field), getPath(b, field));
              if (cmp !== 0) return cmp * dir;
            }
            return 0;
          });
          return chain;
        },
        skip: value => { offset = value; return chain; },
        limit: value => { limit = value; return chain; },
        lean: async () => single ? project(items[0], selection) : items.slice(offset, offset + limit).map(item => project(item, selection))
      };
      return chain;
    };
    Model.find = filter => query(records[name].filter(item => matches(item, filter)));
    Model.findOne = filter => query(records[name].filter(item => matches(item, filter)), true);
    Model.findById = id => Model.findOne({ _id: id });
    Model.countDocuments = async filter => records[name].filter(item => matches(item, filter)).length;
    Model.aggregate = async pipeline => runAggregate(records[name], pipeline);
    Model.create = async data => {
      if (name === 'materials' && connection.failInsert) throw Error('Private database diagnostic');
      const document = new Model(data);
      await document.validate();
      if (name === 'subjects' && records[name].some(item => item.code === document.code && item.semester === document.semester && item.syllabusVersion === document.syllabusVersion)) throw Object.assign(Error('Duplicate'), { code: 11000 });
      records[name].push(document.toObject());
      return document;
    };
    Model.findByIdAndUpdate = (id, update) => {
      const item = records[name].find(item => matches(item, { _id: id }));
      if (item) Object.assign(item, update.$set);
      return query(item ? [item] : [], true);
    };
    Model.findOneAndUpdate = (filter, update, options = {}) => ({
      lean: async () => {
        if (name === 'materials' && connection.failInsert) throw Error('Private database diagnostic');
        const item = records[name].find(item => matches(item, filter));
        if (!item && !options.upsert) return null;
        const data = { ...(item || filter), ...update.$set };
        for (const key of Object.keys(update.$unset || {})) delete data[key];
        const document = new Model(data);
        await document.validate();
        const stored = document.toObject();
        if (item) Object.assign(item, stored);
        else records[name].push(stored);
        return project(stored);
      }
    });
    Model.updateMany = async (filter, update = {}) => {
      if (name === 'materials' && connection.failInsert) throw Error('Private database diagnostic');
      const matched = records[name].filter(candidate => matches(candidate, filter));
      let modifiedCount = 0;
      for (const item of matched) {
        const setFields = update.$set || (!update.$unset ? update : {});
        const data = { ...item, ...setFields };
        for (const key of Object.keys(update.$unset || {})) delete data[key];
        const document = new Model(data);
        await document.validate();
        const stored = document.toObject();
        for (const key of Object.keys(update.$unset || {})) delete item[key];
        Object.assign(item, stored);
        modifiedCount += 1;
      }
      return { matchedCount: matched.length, modifiedCount };
    };
    Model.bulkWrite = async (ops = []) => {
      if (name === 'materials' && connection.failInsert) throw Error('Private database diagnostic');
      let matchedCount = 0;
      let modifiedCount = 0;
      let upsertedCount = 0;
      for (const op of ops) {
        if (!op?.updateOne) continue;
        const { filter, update = {}, upsert = false } = op.updateOne;
        const item = records[name].find(candidate => matches(candidate, filter));
        if (!item && !upsert) continue;
        if (item) matchedCount += 1;
        const setFields = update.$set || (!update.$unset ? update : {});
        const data = { ...(item || filter), ...setFields };
        for (const key of Object.keys(update.$unset || {})) delete data[key];
        const document = new Model(data);
        await document.validate();
        const stored = document.toObject();
        if (item) {
          for (const key of Object.keys(update.$unset || {})) delete item[key];
          Object.assign(item, stored);
          modifiedCount += 1;
        } else {
          records[name].push(stored);
          upsertedCount += 1;
        }
      }
      return { matchedCount, modifiedCount, upsertedCount };
    };
  }
  return connection;
}
